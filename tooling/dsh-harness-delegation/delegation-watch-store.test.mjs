/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDelegationWatchStore, validateWatchState } from './delegation-watch-store.js'

const copy = value => structuredClone(value)
const empty = () => ({ version: 1, watches: [], outbox: [] })
const watch = (id = 'watch-1') => ({
  id, parentId: 'parent', childId: `child-${id}`, requestId: `request-${id}`, harnessId: 'claude',
  state: 'active', delivery: 'background', createdAtMs: 100, updatedAtMs: 100, expiresAtMs: 200,
})
const notification = record => ({
  id: 'notice-1', parentId: record.parentId, requestId: 'notice-request-1', state: 'pending',
  templateVersion: 1, payloadDigest: 'digest',
  targets: [{
    watchId: record.id, childId: record.childId, requestId: record.requestId,
    harnessId: record.harnessId, reason: 'terminal',
  }],
})
function gate() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
function memory(saved) {
  return {
    saved: copy(saved),
    writes: [],
    get() { return this.saved },
    async put(_key, value) { this.writes.push(copy(value)); this.saved = copy(value) },
  }
}
async function directory(t) {
  const path = await mkdtemp(join(tmpdir(), 'dsh-watch-store-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}

test('serial transactions wait for persistence and retain preceding committed changes', async () => {
  const table = memory()
  const started = gate()
  const release = gate()
  const put = table.put.bind(table)
  table.put = async (...args) => {
    if (table.writes.length === 0) { started.resolve(); await release.promise }
    return put(...args)
  }
  const store = createDelegationWatchStore({ table })
  const first = store.transact(state => { state.watches.push(watch('first')); return 'first' })
  await started.promise
  let secondStarted = false
  const second = store.transact(state => {
    secondStarted = true
    assert.equal(state.watches[0].id, 'first')
    state.watches.push(watch('second'))
    return 'second'
  })
  assert.equal(secondStarted, false)
  assert.deepEqual(await store.read(), empty())
  release.resolve()
  assert.deepEqual(await Promise.all([first, second]), ['first', 'second'])
  assert.deepEqual((await store.read()).watches.map(item => item.id), ['first', 'second'])
  await store.close()
})

test('update, validation, and uncloneable result failures do not commit or poison storage', async () => {
  const table = memory()
  const store = createDelegationWatchStore({ table })
  await assert.rejects(store.transact(state => {
    state.watches.push(watch())
    throw new Error('update failed')
  }), /update failed/)
  await assert.rejects(store.transact(state => { state.version = 2 }), /invalid-delegation-watch-store/)
  await assert.rejects(store.transact(state => {
    state.watches.push(watch())
    return () => {}
  }), /could not be cloned/)
  await assert.rejects(store.transact(async state => {
    state.watches.push(watch())
    throw new Error('async update failed')
  }), /must be synchronous/)
  assert.deepEqual(await store.read(), empty())
  assert.equal(table.writes.length, 0)
  await store.transact(state => { state.watches.push(watch()) })
  assert.equal(table.writes.length, 1)
  await store.close()
})

test('a rejected persistent write poisons reads and all later queued writes', async () => {
  const table = memory()
  const failure = new Error('storage acknowledgement lost')
  let calls = 0
  table.put = async (_key, value) => {
    calls++
    // A backend may commit before rejecting; stale in-memory recovery must not overwrite it.
    table.saved = copy(value)
    throw failure
  }
  const store = createDelegationWatchStore({ table })
  const first = store.transact(state => { state.watches.push(watch()) })
  let laterRan = false
  const second = store.transact(() => { laterRan = true })
  await assert.rejects(first, error => {
    assert.equal(error.code, 'delegation-watch-store-unknown-state')
    assert.equal(error.cause, failure)
    return true
  })
  await assert.rejects(second, { code: 'delegation-watch-store-unknown-state' })
  await assert.rejects(store.read(), { code: 'delegation-watch-store-unknown-state' })
  await assert.rejects(store.transact(() => {}), { code: 'delegation-watch-store-unknown-state' })
  assert.equal(laterRan, false)
  assert.equal(calls, 1)
  assert.equal(table.saved.watches.length, 1)
  await store.close()
})

test('close drains already queued transactions and rejects only new admissions', async () => {
  const table = memory()
  const started = gate()
  const release = gate()
  const put = table.put.bind(table)
  table.put = async (...args) => { started.resolve(); await release.promise; return put(...args) }
  const store = createDelegationWatchStore({ table })
  const first = store.transact(state => { state.watches.push(watch('first')) })
  const second = store.transact(state => { state.watches.push(watch('second')) })
  await started.promise
  let closed = false
  const closing = store.close().then(() => { closed = true })
  await assert.rejects(store.transact(() => {}), /store-closed/)
  assert.equal(closed, false)
  release.resolve()
  await Promise.all([first, second, closing])
  assert.equal(table.saved.watches.length, 2)
  assert.equal(closed, true)
  await store.close()
})

test('reads, callback results, and backend values cannot alias committed memory', async () => {
  const initial = empty()
  const table = memory(initial)
  const store = createDelegationWatchStore({ table })
  await store.read()
  table.saved.watches.push(watch('external'))
  let draft
  const result = await store.transact(state => {
    state.watches.push(watch())
    draft = state
    return state.watches[0]
  })
  draft.watches[0].parentId = 'mutated-draft'
  result.childId = 'mutated-result'
  table.saved.watches[0].requestId = 'mutated-backend'
  const snapshot = await store.read()
  assert.deepEqual(snapshot.watches, [watch()])
  snapshot.watches.length = 0
  assert.equal((await store.read()).watches.length, 1)
  await store.close()
})

test('table initialization supports asynchronous reads and rejects invalid saved state', async () => {
  const store = createDelegationWatchStore({ table: { get: async () => empty(), put: async () => {} } })
  assert.deepEqual(await store.read(), empty())
  await store.close()
  for (const saved of [null, false, [], { version: 2, watches: [], outbox: [] }]) {
    const bad = createDelegationWatchStore({ table: memory(saved) })
    await assert.rejects(bad.read(), /invalid-delegation-watch-store/)
    await assert.rejects(bad.transact(() => {}), /invalid-delegation-watch-store/)
    await assert.rejects(bad.close(), /invalid-delegation-watch-store/)
  }
  assert.throws(() => createDelegationWatchStore(), /storage-required/)
})

test('schema rejects corrupt identities, states, timestamps, and outbox cross-routing', () => {
  const valid = empty()
  valid.watches.push(watch())
  valid.outbox.push(notification(valid.watches[0]))
  assert.equal(validateWatchState(valid), valid)
  const changes = [
    state => { state.watches.push(copy(state.watches[0])) },
    state => { state.watches[0].id = ' ' },
    state => { state.watches[0].childId = 'parent' },
    state => { state.watches[0].state = 'completed' },
    state => { state.watches[0].delivery = 'sent' },
    state => { state.watches[0].createdAtMs = -1 },
    state => { state.watches[0].updatedAtMs = 99 },
    state => { state.watches[0].expiresAtMs = Infinity },
    state => { state.outbox.push(copy(state.outbox[0])) },
    state => { state.outbox[0].state = 'completed' },
    state => { state.outbox[0].templateVersion = 2 },
    state => { state.outbox[0].targets = [] },
    state => { state.outbox[0].targets = [null] },
    state => { state.outbox[0].targets[0].watchId = 'missing' },
    state => { state.outbox[0].targets[0].reason = 'success' },
    state => { state.outbox[0].parentId = 'other-parent' },
    state => { state.outbox[0].targets[0].childId = 'other-child' },
    state => { state.outbox[0].targets[0].requestId = 'other-request' },
    state => { state.outbox[0].targets[0].harnessId = 'codex' },
    state => { state.outbox[0].targets.push(copy(state.outbox[0].targets[0])) },
  ]
  for (const change of changes) {
    const corrupted = copy(valid)
    change(corrupted)
    assert.throws(() => validateWatchState(corrupted), /invalid-delegation-/)
  }
})

test('file storage round-trips atomically with private files and directories', async t => {
  const root = await directory(t)
  const file = join(root, 'private', 'watch.json')
  const store = createDelegationWatchStore({ file })
  assert.deepEqual(await store.read(), empty())
  await store.transact(state => {
    state.watches.push(watch())
    state.outbox.push(notification(state.watches[0]))
  })
  await store.close()
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  assert.equal((await stat(join(root, 'private'))).mode & 0o777, 0o700)
  assert.deepEqual(await readdir(join(root, 'private')), ['watch.json'])
  const restored = createDelegationWatchStore({ file })
  assert.deepEqual(await restored.read(), JSON.parse(await readFile(file, 'utf8')))
  await restored.close()
})

test('invalid file contents remain intact instead of being silently reset', async t => {
  const root = await directory(t)
  for (const [name, contents] of [['broken', '{'], ['null', 'null'], ['version', '{"version":2}']]) {
    const file = join(root, `${name}.json`)
    await writeFile(file, contents, { mode: 0o600 })
    const store = createDelegationWatchStore({ file })
    await assert.rejects(store.read())
    await assert.rejects(store.transact(() => {}))
    await assert.rejects(store.close())
    assert.equal(await readFile(file, 'utf8'), contents)
  }
})

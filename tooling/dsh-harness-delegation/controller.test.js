/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DelegationController, FileOperationJournal } from './controller.js'

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'delegation-controller-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const records = new Map(); let calls = 0; let sequence = 0; const responses = []
  let finish
  const core = {
    async create(input) { const old = [...records.values()].find(r => r.requestId === input.requestId); if (old) return structuredClone(old); const record = { ...input, hostId: `native-${++sequence}`, nativeRef: `thread-${sequence}`, state: 'ready', events: [], lastOutcome: null }; records.set(record.hostId, record); return structuredClone(record) },
    async read(id) { if (!records.has(id)) throw new Error('not-found'); return structuredClone(records.get(id)) },
    isAttached() { return true }, supportsInteractionResponse() { return true }, async restore() {},
    async send(id, input) { calls++; const record = records.get(id); record.state = 'running'; await new Promise(resolve => { finish = resolve }); record.state = 'ready'; record.lastOutcome = { status: 'completed', text: input.text + ' result' }; return structuredClone(record) },
    async respond(id, requestId, response, requestSequence) { responses.push({ id, requestId, response, requestSequence }) },
    async cancel() { finish?.() },
  }
  const journal = new FileOperationJournal(directory)
  const controller = new DelegationController({ core, journal })
  const parent = { sessionId: 'parent', cwd: '/workspace', permission: 'read-only' }
  return { directory, core, journal, controller, parent, calls: () => calls, responses, finish: () => finish?.() }
}

test('owns durable children by trusted parent rather than caller supplied IDs', async t => {
  const f = await fixture(t)
  const child = await f.controller.create(f.parent, { requestId: 'create-1' })
  assert.equal(child.permission, 'read-only')
  assert.equal((await f.controller.create(f.parent, { requestId: 'create-1' })).hostId, child.hostId)
  const foreign = { ...f.parent, sessionId: 'other' }
  await assert.rejects(f.controller.read(foreign, child.hostId), /not-owned/)
  await assert.rejects(f.controller.cancel(foreign, child.hostId), /not-owned/)
  assert.equal((await f.controller.list(foreign)).length, 0)
  assert.equal((await new DelegationController({ core: f.core, journal: new FileOperationJournal(f.directory) }).list(f.parent))[0].hostId, child.hostId)
})

test('reserves a turn before execution, deduplicates retries and retains its outcome', async t => {
  const f = await fixture(t); const child = await f.controller.create(f.parent, { requestId: 'create' })
  const input = { requestId: 'turn-1', text: 'task' }
  await f.controller.send(f.parent, child.hostId, input)
  await f.controller.send(f.parent, child.hostId, input)
  assert.equal(f.calls(), 1)
  await assert.rejects(f.controller.send(f.parent, child.hostId, { ...input, text: 'changed' }), /request-conflict/)
  await assert.rejects(f.controller.send(f.parent, child.hostId, { requestId: 'turn-2', text: 'next' }), /busy/)
  f.finish(); await f.controller.drain()
  const read = await f.controller.read(f.parent, child.hostId, { requestId: 'turn-1' })
  assert.equal(read.operation.state, 'settled')
  assert.equal(read.operation.outcome.text, 'task result')
  await f.controller.send(f.parent, child.hostId, input)
  assert.equal(f.calls(), 1)
})

test('refuses interrupted reservations after restart without replaying native work', async t => {
  const f = await fixture(t); const child = await f.controller.create(f.parent, { requestId: 'create' })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  const restarted = new DelegationController({ core: f.core, journal: new FileOperationJournal(f.directory) })
  await assert.rejects(restarted.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' }), /unknown-outcome/)
  assert.equal(f.calls(), 1)
  f.finish(); await f.controller.drain()
})

test('keeps failed native execution unknown and refuses another send', async t => {
  const f = await fixture(t); f.core.send = async () => { throw new Error('transport-lost') }
  const child = await f.controller.create(f.parent, { requestId: 'create' })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  await f.controller.drain()
  assert.equal((await f.controller.read(f.parent, child.hostId)).operation.state, 'unknown')
  await assert.rejects(f.controller.send(f.parent, child.hostId, { requestId: 'another', text: 'task' }), /unknown-outcome/)
})

test('reports unanswered current-turn interaction counts without disclosing questions', async t => {
  const f = await fixture(t); const child = await f.controller.create(f.parent, { requestId: 'create' })
  const originalRead = f.core.read.bind(f.core)
  const events = [{ sequence: 0, type: 'server/request', data: { requestId: 'old', method: 'item/tool/requestUserInput', params: { secret: 'OLD_SECRET' } } }]
  f.core.read = async id => ({ ...await originalRead(id), events: structuredClone(events) })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  events.push(
    { sequence: 1, type: 'server/request', data: { requestId: 'answered', method: 'item/commandExecution/requestApproval', params: {} } },
    { sequence: 2, type: 'host/interaction-response', data: { requestSequence: 1, status: 'pending' } },
    { sequence: 3, type: 'server/request', data: { requestId: 'secret-question', method: 'item/tool/requestUserInput', params: { questions: [{ isSecret: true, text: 'PRIVATE_QUESTION' }] } } },
  )
  const view = await f.controller.read(f.parent, child.hostId)
  assert.equal(view.pendingInteractionCount, 1)
  assert.equal(view.requiresHumanInteraction, true)
  assert.equal(view.interactionResponseSupported, true)
  assert.equal(view.executionStatus, 'awaiting-interaction')
  assert.equal(JSON.stringify(view).includes('PRIVATE_QUESTION'), false)
  assert.equal(JSON.stringify(view).includes('secret-question'), false)
  f.finish(); await f.controller.drain()
  assert.equal((await f.controller.read(f.parent, child.hostId)).pendingInteractionCount, 0)
})

test('responds only to a current owned interaction and prevents replay or malformed answers', async t => {
  const f = await fixture(t); const child = await f.controller.create(f.parent, { requestId: 'create' })
  const originalRead = f.core.read.bind(f.core)
  const events = [{ sequence: 2, type: 'server/request', data: { requestId: 'approval-1', method: 'item/commandExecution/requestApproval', params: {} } }]
  f.core.read = async id => ({ ...await originalRead(id), events: structuredClone(events) })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  await assert.rejects(f.controller.respond({ ...f.parent, sessionId: 'other' }, child.hostId, { requestId: 'approval-1', requestSequence: 2, response: { decision: 'accept' } }), /not-owned/)
  await assert.rejects(f.controller.respond(f.parent, child.hostId, { requestId: 'approval-1', requestSequence: 2, response: { decision: 'later' } }), /invalid-interaction-response/)
  await f.controller.respond(f.parent, child.hostId, { requestId: 'approval-1', requestSequence: 2, response: { decision: 'accept' } })
  assert.deepEqual(f.responses, [{ id: child.hostId, requestId: 'approval-1', response: { decision: 'accept' }, requestSequence: 2 }])
  events.push({ sequence: 3, type: 'host/interaction-response', data: { requestSequence: 2, status: 'completed' } })
  await assert.rejects(f.controller.respond(f.parent, child.hostId, { requestId: 'approval-1', requestSequence: 2, response: { decision: 'accept' } }), /request-conflict/)
  f.finish(); await f.controller.drain()
})

test('validates question response shape without exposing question contents', async t => {
  const f = await fixture(t); const child = await f.controller.create(f.parent, { requestId: 'create' })
  const originalRead = f.core.read.bind(f.core)
  const events = [{ sequence: 2, type: 'server/request', data: { requestId: 'question-1', method: 'item/tool/requestUserInput', params: { questions: [{ isSecret: true, text: 'PRIVATE' }] } } }]
  f.core.read = async id => ({ ...await originalRead(id), events: structuredClone(events) })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  await assert.rejects(f.controller.respond(f.parent, child.hostId, { requestId: 'question-1', requestSequence: 2, response: { answers: { q1: ['bad-shape'] } } }), /invalid-interaction-response/)
  await f.controller.respond(f.parent, child.hostId, { requestId: 'question-1', requestSequence: 2, response: { answers: { q1: { answers: ['private answer'] } } } })
  assert.equal(JSON.stringify(await f.controller.read(f.parent, child.hostId)).includes('PRIVATE'), false)
  f.finish(); await f.controller.drain()
})

test('wait times out or aborts without cancelling native work', async t => {
  const f = await fixture(t); const child = await f.controller.create(f.parent, { requestId: 'create' })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  const timed = await f.controller.wait(f.parent, child.hostId, 'turn', { timeoutMs: 1 })
  assert.equal(timed.operation.state, 'reserved')
  const abort = new AbortController()
  const waiting = f.controller.wait(f.parent, child.hostId, 'turn', { timeoutMs: 1000, signal: abort.signal })
  abort.abort()
  await assert.rejects(waiting, error => error.name === 'AbortError')
  assert.equal((await f.controller.read(f.parent, child.hostId)).state, 'running')
  f.finish(); await f.controller.drain()
  assert.equal((await f.controller.wait(f.parent, child.hostId, 'turn', { timeoutMs: 1000 })).operation.state, 'settled')
})

// A missing barrier, an unqueued begin, or a release that clears closing breaks these contracts.
function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

test('reconfiguration excludes admissions but keeps observation and cancellation available', async t => {
  const f = await fixture(t)
  const child = await f.controller.create(f.parent, { requestId: 'create' })
  const release = await f.controller.beginReconfiguration()
  await assert.rejects(f.controller.beginReconfiguration(), { code: 'reconfiguring' })
  await assert.rejects(f.controller.create(f.parent, { requestId: 'blocked' }), { code: 'reconfiguring' })
  await assert.rejects(f.controller.send(f.parent, child.hostId, { requestId: 'blocked', text: 'task' }), { code: 'reconfiguring' })
  assert.equal((await f.controller.read(f.parent, child.hostId)).hostId, child.hostId)
  assert.equal((await f.controller.list(f.parent)).length, 1)
  assert.equal((await f.controller.cancel(f.parent, child.hostId)).hostId, child.hostId)
  release(); release()
  await f.controller.send(f.parent, child.hostId, { requestId: 'allowed', text: 'task' })
  f.finish(); await f.controller.drain()
  assert.equal((await f.controller.read(f.parent, child.hostId)).operation.state, 'settled')
  const releaseNext = await f.controller.beginReconfiguration()
  release() // A stale release must not release a newer lease.
  await assert.rejects(f.controller.create(f.parent, { requestId: 'still-blocked' }), { code: 'reconfiguring' })
  releaseNext()
  assert.ok(await f.controller.create(f.parent, { requestId: 'resumed' }))
})

test('pending work refuses reconfiguration until its durable outcome settles', async t => {
  const f = await fixture(t)
  const child = await f.controller.create(f.parent, { requestId: 'create' })
  await f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' })
  await assert.rejects(f.controller.beginReconfiguration(), { code: 'busy' })
  f.finish(); await f.controller.drain()
  const release = await f.controller.beginReconfiguration()
  release()
})

for (const state of ['reserved', 'unknown']) {
  test(`durable ${state} turns conservatively refuse reconfiguration across all parents`, async t => {
    const f = await fixture(t)
    await f.journal.transaction(data => {
      data.turns.push({ parentId: 'other-parent', hostId: 'unattached-child', requestId: 'turn', text: 'task', state })
    })
    await assert.rejects(f.controller.beginReconfiguration(), { code: 'unknown-outcome' })
    // Refusal does not leave a barrier behind.
    assert.ok(await f.controller.create(f.parent, { requestId: 'allowed' }))
  })
}

for (const admission of ['create', 'send']) {
  test(`begin waits for an earlier ${admission} admission before inspecting work`, async t => {
    const f = await fixture(t)
    const child = await f.controller.create(f.parent, { requestId: 'initial' })
    const entered = deferred(); const proceed = deferred()
    f.controller.policy = async () => { entered.resolve(); await proceed.promise }
    const admitted = admission === 'create'
      ? f.controller.create(f.parent, { requestId: 'earlier' })
      : f.controller.send(f.parent, child.hostId, { requestId: 'earlier', text: 'task' })
    await entered.promise
    const beginning = f.controller.beginReconfiguration()
    let settled = false
    void beginning.then(() => { settled = true }, () => { settled = true })
    await Promise.resolve()
    assert.equal(settled, false)
    proceed.resolve(); await admitted
    if (admission === 'send') {
      await assert.rejects(beginning, { code: 'busy' })
      f.finish(); await f.controller.drain()
    } else {
      const release = await beginning
      assert.equal((await f.controller.list(f.parent)).length, 2)
      release()
    }
  })

  test(`begin atomically blocks a concurrent later ${admission} admission`, async t => {
    const f = await fixture(t)
    const child = await f.controller.create(f.parent, { requestId: 'initial' })
    const entered = deferred(); const proceed = deferred()
    const read = f.journal.read.bind(f.journal)
    f.journal.read = async () => { entered.resolve(); await proceed.promise; return read() }
    const beginning = f.controller.beginReconfiguration()
    await entered.promise
    const admitted = admission === 'create'
      ? f.controller.create(f.parent, { requestId: 'later' })
      : f.controller.send(f.parent, child.hostId, { requestId: 'later', text: 'task' })
    const rejected = assert.rejects(admitted, { code: 'reconfiguring' })
    proceed.resolve()
    const release = await beginning
    await rejected
    release()
    assert.equal((await f.controller.list(f.parent)).length, 1)
    assert.equal((await f.controller.read(f.parent, child.hostId)).operation, null)
  })
}

test('failed journal inspection and failed external edit both allow recovery', async t => {
  const f = await fixture(t)
  const read = f.journal.read.bind(f.journal)
  f.journal.read = async () => { throw new Error('journal-unavailable') }
  await assert.rejects(f.controller.beginReconfiguration(), /journal-unavailable/)
  f.journal.read = read
  const release = await f.controller.beginReconfiguration()
  await assert.rejects((async () => {
    try { throw new Error('edit-failed') } finally { release() }
  })(), /edit-failed/)
  assert.ok(await f.controller.create(f.parent, { requestId: 'recovered' }))
  const next = await f.controller.beginReconfiguration()
  next()
})

test('quiesce and drain complete while external edit still holds the lease', { timeout: 2000 }, async t => {
  const f = await fixture(t)
  const editing = deferred(); const entered = deferred()
  const edit = (async () => {
    const release = await f.controller.beginReconfiguration()
    try { entered.resolve(); await editing.promise } finally { release() }
  })()
  t.after(async () => { editing.resolve(); await edit })
  await entered.promise
  await f.controller.quiesceAdmissions()
  await f.controller.drain()
  await assert.rejects(f.controller.create(f.parent, { requestId: 'blocked' }), { code: 'reconfiguring' })
  editing.resolve(); await edit
  assert.ok(await f.controller.create(f.parent, { requestId: 'after-edit' }))
})

test('stop during begin inspection rejects the lease and cannot be undone', async t => {
  const f = await fixture(t)
  const entered = deferred(); const proceed = deferred()
  const read = f.journal.read.bind(f.journal)
  f.journal.read = async () => { entered.resolve(); await proceed.promise; return read() }
  const beginning = f.controller.beginReconfiguration()
  await entered.promise
  f.controller.stop(); proceed.resolve()
  await assert.rejects(beginning, { code: 'closing' })
  await f.controller.quiesceAdmissions(); await f.controller.drain()
  await assert.rejects(f.controller.create(f.parent, { requestId: 'closed' }), { code: 'closing' })
})

test('lease guard validates ownership and rejects a released or replaced lease', async t => {
  const f = await fixture(t)
  const release = await f.controller.beginReconfiguration()
  assert.equal(release.guard(), undefined)
  release()
  assert.throws(() => release.guard(), { code: 'reconfiguring' })
  const next = await f.controller.beginReconfiguration()
  assert.throws(() => release.guard(), { code: 'reconfiguring' })
  assert.equal(next.guard(), undefined)
  next()
})

test('lease guard gives closing precedence even after release', async t => {
  const f = await fixture(t)
  const release = await f.controller.beginReconfiguration()
  f.controller.stop()
  assert.throws(() => release.guard(), { code: 'closing' })
  release()
  assert.throws(() => release.guard(), { code: 'closing' })
})

test('release after stop never reopens admissions or grants another lease', async t => {
  const f = await fixture(t)
  const child = await f.controller.create(f.parent, { requestId: 'create' })
  const release = await f.controller.beginReconfiguration()
  f.controller.stop()
  await f.controller.quiesceAdmissions(); await f.controller.drain()
  release(); release()
  await assert.rejects(f.controller.beginReconfiguration(), { code: 'closing' })
  await assert.rejects(f.controller.create(f.parent, { requestId: 'closed' }), { code: 'closing' })
  await assert.rejects(f.controller.send(f.parent, child.hostId, { requestId: 'closed', text: 'task' }), { code: 'closing' })
})

test('rejects permission widening and admissions after stop', async t => {
  const f = await fixture(t); const wide = { ...f.parent, permission: 'workspace-write' }
  const child = await f.controller.create(wide, { requestId: 'wide' })
  await assert.rejects(f.controller.send(f.parent, child.hostId, { requestId: 'turn', text: 'task' }), /permission-denied/)
  f.controller.stop()
  await assert.rejects(f.controller.create(f.parent, { requestId: 'new' }), /closing/)
})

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
import { IdleRelease } from './idle-release.js'
import { SessionGate } from './gate.js'
import { createIdleLifecycle } from '../workbench-driver/idle-lifecycle.mjs'

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
function fixture(options = {}) {
  let time = 0, scans = 0, callbacks = 0
  const calls = [], queue = new SessionGate()
  const agent = { status: 'idle', lastActivityAt: 0, record: { state: 'ready', reference: 'native', permission: 'read-only' },
    inbox: { hasPending: false, nextTurn: [], nextStep: [] }, session: { header: {} } }
  const state = { owner: true, record: agent.record }
  const lifecycle = createIdleLifecycle({ agent, owned: () => state.owner, persisted: () => state.record,
    background: () => state.background, subagents: () => state.subagents,
    flush: async () => { calls.push('flush'); if (state.persistError) throw Error('storage'); },
    closeNative: async () => { calls.push('close'); await state.close?.(); },
    closeWriter: async () => { calls.push('writer'); },
    drain: async () => { calls.push('drain'); },
    retire: () => { calls.push('retire'); state.owner = false; }, ...options })
  const handle = { ...lifecycle, harnessId: 'fixture', loadedAt: 0 }
  const handles = new Map([['one', handle]])
  const idle = new IdleRelease({ handles: () => { scans++; return handles }, queue, now: () => time,
    interval: () => { callbacks++; return { unref() {} } }, clear: () => { callbacks-- },
    release: async (id, h) => { await h.releaseIdle(); handles.delete(id) },
    failed: (_id, error) => calls.push(error.message) })
  return { agent, state, handle, handles, idle, queue, calls, time: value => { time = value },
    scans: () => scans, callbacks: () => callbacks }
}
test('disabled has no timer or scans; readonly list never touches activity or opens', async () => {
  const f = fixture()
  await f.idle.check()
  assert.equal(f.scans(), 0)
  assert.equal(f.callbacks(), 0)
  f.time(100)
  assert.equal(f.idle.list()[0].inactiveMs, 100)
  assert.equal(f.idle.list()[0].inactiveMs, 100)
  assert.equal(f.agent.lastActivityAt, 0)
  assert.deepEqual(f.calls, [])
  for (const timeoutMinutes of [4, 1441, 5.5, NaN]) assert.throws(() => f.idle.configure({ enabled: true, timeoutMinutes }))
  f.idle.configure({ enabled: true, timeoutMinutes: 5 })
  assert.equal(f.callbacks(), 1)
  f.idle.configure({ enabled: false, timeoutMinutes: 5 })
  assert.equal(f.callbacks(), 0)
  f.idle.stop()
})
test('idle threshold closes and drains persistence before retiring exact owner', async () => {
  const f = fixture()
  f.idle.configure({ enabled: true, timeoutMinutes: 5 })
  f.time(299999)
  await f.idle.check()
  assert.deepEqual(f.calls, [])
  f.time(300000)
  await f.idle.check()
  assert.deepEqual(f.calls, ['flush', 'close', 'drain', 'flush', 'writer', 'retire'])
  assert.equal(f.handles.size, 0)
  f.idle.stop()
})
test('busy/approval/question activity, inbox, subagent, missing identity, unknown, persistence and background block release', async () => {
  for (const patch of [
    f => { f.agent.status = 'running' }, f => { f.agent.activity = Promise.resolve() },
    f => { f.agent.inbox.hasPending = true }, f => { f.state.subagents = true },
    f => { f.state.record = undefined }, f => { f.state.record = { ...f.agent.record, state: 'unknown' } },
    f => { f.state.record = { ...f.agent.record, permission: undefined } },
    f => { f.agent.blocked = Error('persist') }, f => { f.state.background = true },
    f => { f.state.owner = false },
  ]) {
    const f = fixture()
    patch(f)
    f.idle.configure({ enabled: true, timeoutMinutes: 5 })
    f.time(600000)
    await f.idle.check()
    assert.deepEqual(f.calls, [])
    f.idle.stop()
  }
})
test('queued release rechecks settings/activity and waits behind actual Session operations', async () => {
  const f = fixture(), held = deferred()
  f.idle.configure({ enabled: true, timeoutMinutes: 5 })
  f.time(600000)
  const busy = f.queue.run('one', () => held.promise)
  assert.equal(f.idle.list()[0].reason, 'operation')
  await f.idle.check()
  assert.deepEqual(f.calls, [])
  held.resolve()
  await busy
  // Schedule a candidate, then disable before its queue callback starts.
  const checking = f.idle.check()
  f.idle.configure({ enabled: false, timeoutMinutes: 5 })
  await checking
  assert.deepEqual(f.calls, [])
  f.idle.stop()
})
test('release synchronously fences sends and does not retire after native close timeout or late completion', async () => {
  const held = deferred(), f = fixture({ timeoutMs: 10 })
  f.state.close = () => held.promise
  const release = f.handle.releaseIdle()
  assert.equal(f.agent.closing, true)
  await assert.rejects(release, { code: 'WORKBENCH_RELEASE_TIMEOUT' })
  held.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(f.state.owner, true)
  assert.equal(f.handle.lifecycle().reason, 'close-failed')
  assert.equal(f.calls.includes('retire'), false)
})
test('close/persistence failure retains owner and suppresses retries', async () => {
  for (const kind of ['close', 'persist']) {
    const f = fixture()
    if (kind === 'close') f.state.close = () => { throw Error('close failed') }
    else f.state.persistError = true
    f.idle.configure({ enabled: true, timeoutMinutes: 5 })
    f.time(600000)
    await f.idle.check()
    const calls = [...f.calls]
    await f.idle.check()
    assert.deepEqual(f.calls, calls)
    assert.equal(f.state.owner, true)
    assert.equal(f.handles.size, 1)
    assert.equal(f.idle.list()[0].reason, 'close-failed')
    f.idle.stop()
  }
})
test('writer/drain failures retain blocked owner, and stale or closing ownership cannot release', async () => {
  for (const key of ['closeWriter', 'drain']) {
    const f = fixture({ [key]: async () => { throw Error(key) } })
    await assert.rejects(f.handle.releaseIdle(), new RegExp(key))
    assert.equal(f.state.owner, true)
    assert.equal(f.handle.lifecycle().reason, 'close-failed')
    assert.equal(f.calls.includes('retire'), false)
  }
  const f = fixture()
  f.agent.closing = true
  await assert.rejects(f.handle.releaseIdle(), { code: 'WORKBENCH_BUSY' })
  assert.deepEqual(f.calls, [])
})
test('unknown lifecycle snapshots fail closed; stop is idempotent', async () => {
  const f = fixture()
  f.handle.lifecycle = () => { throw Error('store unavailable') }
  f.idle.configure({ enabled: true, timeoutMinutes: 5 })
  f.time(600000)
  assert.equal(f.idle.list()[0].reason, 'persistence')
  await f.idle.check()
  assert.deepEqual(f.calls, [])
  f.idle.stop()
  f.idle.stop()
})
test('permission change while native close drains blocks retirement', async () => {
  const f = fixture()
  f.state.close = async () => { f.state.record = { ...f.agent.record, permission: 'workspace-write' } }
  await assert.rejects(f.handle.releaseIdle(), { code: 'WORKBENCH_RELEASE_UNCERTAIN' })
  assert.equal(f.state.owner, true)
  assert.equal(f.calls.includes('retire'), false)
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createDshNotificationBridge, notificationText } from './dsh-notification-bridge.js'

const message = (rpcId, text = 'notification') => ({ source: { kind: 'user', rpcId }, content: [{ type: 'text', text }] })
const item = () => ({ parentId: 'parent', requestId: 'notice-1', targets: [
  { childId: 'child', requestId: 'task', harnessId: 'claude-code', taskName: 'Repair parser', reason: 'terminal', status: 'completed' },
] })

function fixture(options = {}) {
  const calls = []
  const state = { events: [], agent: undefined, identity: { sessionId: 'parent', harnessId: 'native' }, archived: false, closes: 0, ...options }
  const bridge = createDshNotificationBridge({
    sessionController: { async prompt(request, signal) { calls.push({ request, signal }); return state.prompt ? state.prompt(request, signal) : { accepted: true } } },
    sessionPersistence: { async open(id, mode) {
      if (state.readError) throw state.readError
      assert.equal(id, 'parent')
      assert.equal(mode, 'read')
      return { header: { id: state.headerId ?? id }, read: async () => ({ eventState: 'detached', events: state.events }), close: async () => { state.closes++ } }
    } },
    agents: { get: () => state.agent },
    readIdentity: async () => state.identity,
    isArchived: async () => state.archived,
    timeoutMs: state.timeoutMs ?? 100,
  })
  return { bridge, calls, state }
}

test('delivers a followup to the original native parent with stable request identity', async () => {
  const { bridge, calls, state } = fixture()
  assert.deepEqual(await bridge.deliver(item()), { state: 'admitted' })
  assert.deepEqual(calls[0].request, { sessionId: 'parent', requestId: 'notice-1', mode: 'followup', content: [
    { type: 'text', text: 'Claude Code「Repair parser」委派任务已结束，待读取结果。' },
  ] })
  assert.ok(calls[0].signal instanceof AbortSignal)
  assert.equal(state.closes, 1)
})

test('notification templates distinguish terminal, native unknown, expiry and unreadable records', () => {
  const input = item()
  input.targets = ['completed', 'failed', 'cancelled', 'unknown'].map(status => ({ harnessId: 'codex', reason: 'terminal', status }))
  input.targets.push({ harnessId: 'codex', reason: 'expired' }, { harnessId: 'claude-code', reason: 'unreadable' })
  const text = notificationText(input)
  assert.match(text, /任务已结束/)
  assert.match(text, /执行失败/)
  assert.match(text, /已取消/)
  assert.match(text, /执行记录异常，实际结果待核查/)
  assert.match(text, /观察已到期，任务可能仍在运行/)
  assert.match(text, /记录暂时无法读取/)
  assert.equal(text.includes('child'), false)
  assert.equal(notificationText(input), notificationText(structuredClone(input)))
  assert.throws(() => notificationText({ targets: [{ reason: 'invented' }] }), /reason/)
})

test('missing, archived, changed and mismatched parent identities never reach prompt', async () => {
  for (const options of [
    { identity: null }, { archived: true }, { identity: { harnessId: 'codex' } },
    { identity: { harnessId: 'native', sessionId: 'other' } }, { headerId: 'other' },
    { readError: Object.assign(new Error('missing'), { name: 'SessionPersistenceNotFoundError' }) },
  ]) {
    const { bridge, calls } = fixture(options)
    await assert.rejects(bridge.deliver(item()), error => error.permanent === true && error.notStarted === true)
    assert.equal(calls.length, 0)
  }
})

test('unreadable preflight is known not started but a prompt error or timeout remains uncertain', async () => {
  const before = fixture({ readError: new Error('read temporarily unavailable') })
  await assert.rejects(before.bridge.deliver(item()), error => error.notStarted === true && error.permanent !== true)
  assert.equal(before.calls.length, 0)
  const after = fixture({ prompt: () => { throw new Error('connection closed after admission') } })
  await assert.rejects(after.bridge.deliver(item()), error => error.notStarted !== true)
  const timeout = fixture({ prompt: () => new Promise(() => {}), timeoutMs: 5 })
  await assert.rejects(timeout.bridge.deliver(item()), error => error.code === 'notification-admission-unknown' && error.notStarted !== true)
  assert.equal(timeout.calls[0].signal.aborted, true)
  const receipt = fixture({ prompt: async () => ({}) })
  await assert.rejects(receipt.bridge.deliver(item()), error => error.code === 'notification-admission-unknown')
})

test('finds exact notification rpcId in live Inbox and persisted user messages', async () => {
  const { bridge, state } = fixture()
  state.agent = { inbox: { nextTurn: [message('notice-1')], nextStep: [] } }
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'admitted' })
  state.agent = undefined
  state.events = [{ type: 'user/message', seq: 1, data: message('notice-1') }]
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'admitted' })
  state.events = [{ type: 'user/message', seq: 1, data: { ...message('other'), content: [{ type: 'text', text: notificationText(item()) }] } }]
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'unknown' })
  state.events = [{ type: 'user/message', seq: 1, data: { ...message('notice-1'), source: { kind: 'developer', rpcId: 'notice-1' } } }]
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'unknown' })
})

test('reconstructs only the currently pending persisted Inbox and treats missing evidence conservatively', async () => {
  const { bridge, state } = fixture()
  state.events = [{ type: 'agent/inbox/spliced', seq: 1, data: { target: 'next-turn', start: 0, removedCount: 0, inserted: [message('notice-1')] } }]
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'admitted' })
  state.events.push({ type: 'agent/inbox/spliced', seq: 2, data: { target: 'next-turn', start: 0, removedCount: 1, inserted: [] } })
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'unknown' })
  state.events.push({ type: 'agent/inbox/spliced', seq: 3, data: { target: 'next-turn', start: 7, removedCount: 1, inserted: [] } })
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'unknown' })
  state.readError = new Error('unreadable')
  assert.deepEqual(await bridge.notificationEvidence(item()), { state: 'unknown' })
})

test('distinguishes exact consumed messages, pending queue and explicit cancellation before consumption', async () => {
  const { bridge, state } = fixture()
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'unknown' })
  state.events = [{ type: 'agent/inbox/spliced', seq: 1, data: { target: 'next-turn', start: 0, inserted: [message('notice-1')] } }]
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'pending' })
  state.events.push({ type: 'agent/inbox/spliced', seq: 2, data: { target: 'next-turn', start: 0, removedCount: 1, inserted: [], outcome: 'canceled' } })
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'cancelled' })
  state.events.push({ type: 'user/message', seq: 3, data: message('notice-1') })
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'consumed' })
})

test('unrelated queue removal and a missing read never prove cancellation or consumption', async () => {
  const { bridge, state } = fixture({ events: [
    { type: 'agent/inbox/spliced', seq: 1, data: { target: 'next-turn', start: 0, inserted: [message('other')] } },
    { type: 'agent/inbox/spliced', seq: 2, data: { target: 'next-turn', start: 0, removedCount: 1, inserted: [], outcome: 'canceled' } },
  ] })
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'unknown' })
  state.agent = { inbox: { nextStep: [message('notice-1')], nextTurn: [] } }
  state.readError = new Error('unreadable')
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'pending' })
  state.agent = undefined
  assert.deepEqual(await bridge.consumptionEvidence(item()), { state: 'unknown' })
})

function synchronousEvents(overrides = {}) {
  const value = { hostId: 'child', requestId: 'task', terminalConfirmed: true, ...overrides }
  return [
    { type: 'tool/call', seq: 10, data: { name: 'harness_session', callId: 'call-1', arguments: JSON.stringify({ action: 'delegate', request_id: 'task', harness: 'codex' }) } },
    { type: 'tool/result', seq: 11, data: { message: { toolCallId: 'call-1', content: [{ type: 'text', text: JSON.stringify(value) }] } } },
  ]
}

test('synchronous ownership requires the exact persisted parent call and a matching confirmed result', async () => {
  const { bridge, state } = fixture({ events: synchronousEvents() })
  const watch = { parentId: 'parent', parentCallId: 'call-1', childId: 'child', requestId: 'task' }
  assert.deepEqual(await bridge.syncEvidence(watch), { state: 'confirmed' })
  for (const override of [{ hostId: 'other' }, { requestId: 'other' }, { terminalConfirmed: false }]) {
    state.events = synchronousEvents(override)
    assert.deepEqual(await bridge.syncEvidence(watch), { state: 'unknown' })
  }
  state.events = synchronousEvents()
  state.events[1].data.message.isError = true
  assert.deepEqual(await bridge.syncEvidence(watch), { state: 'unknown' })
  state.events = synchronousEvents()
  state.events[0].data.name = 'unrelated_tool'
  assert.deepEqual(await bridge.syncEvidence(watch), { state: 'unknown' })
  state.events = synchronousEvents().slice(0, 1)
  assert.deepEqual(await bridge.syncEvidence(watch), { state: 'unknown' })
  state.events = synchronousEvents()
  state.events[0].data.arguments = JSON.stringify({ action: 'read', request_id: 'task', session_id: 'other' })
  assert.deepEqual(await bridge.syncEvidence(watch), { state: 'unknown' })
})

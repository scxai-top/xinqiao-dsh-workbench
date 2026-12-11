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
import { setTimeout as delay } from 'node:timers/promises'
import { createDelegationWatchStore } from './delegation-watch-store.js'
import { createDelegationWatchService } from './delegation-watch.js'
import { notificationText } from './dsh-notification-bridge.js'

const clone = value => structuredClone(value)
const parent = { sessionId: 'parent' }
const input = (childId = 'child') => ({
  childId, requestId: `request-${childId}`, harnessId: 'codex', taskName: `Task ${childId}`,
})
const running = (extra = {}) => ({
  backendId: 'codex', parentId: 'parent', terminalConfirmed: false,
  operation: { state: 'reserved' }, ...extra,
})
const stopped = (status = 'completed', extra = {}) => ({
  backendId: 'codex', parentId: 'parent', terminalConfirmed: true,
  operation: { state: 'settled', outcome: { status, turn: 'turn-1', endSeq: 12 } }, ...extra,
})
function memory(saved) {
  return {
    saved: clone(saved), puts: 0,
    get() { return this.saved },
    async put(_key, value) { this.puts++; this.saved = clone(value) },
  }
}
function fixture(t, options = {}) {
  let time = options.nowMs ?? 1_000
  let serial = 0
  const table = options.table ?? memory()
  const store = createDelegationWatchStore({ table })
  const snapshots = new Map()
  const reads = []
  const deliveries = []
  const inspections = []
  const evidenceChecks = []
  const diagnostics = []
  const bridge = {
    async inspectParent(id) { inspections.push(id) },
    async syncEvidence() { return { state: 'unknown' } },
    async notificationEvidence(item) { evidenceChecks.push(clone(item)); return { state: 'unknown' } },
    async deliver(item, text) {
      deliveries.push({ item: clone(item), text })
      return { state: 'admitted' }
    },
    ...options.bridge,
  }
  const service = createDelegationWatchService({
    store, bridge, now: () => time, idFactory: () => `id-${time}-${++serial}`,
    pollIntervalMs: options.pollIntervalMs ?? 60_000,
    unreadableGraceMs: 100, restoreGraceMs: 100,
    diagnose: error => diagnostics.push(error),
    async readTask(watch) {
      reads.push(clone(watch))
      const snapshot = snapshots.get(watch.childId)
      if (snapshot instanceof Error) throw snapshot
      return clone(snapshot ?? running())
    },
  })
  t.after(() => service.close())
  return {
    table, store, service, bridge, snapshots, reads, deliveries, inspections, evidenceChecks, diagnostics,
    advance(ms) { time += ms },
    async background(childId = 'child', extra = {}) {
      const prepared = await service.prepare(parent, { ...input(childId), ...extra })
      await service.activate(prepared.id)
      await service.finishInitial(prepared.id, running())
      return prepared
    },
  }
}

test('prepare persists before returning admission and a persistent failure prevents dispatch', async t => {
  const table = memory()
  table.put = async () => { throw new Error('disk unavailable') }
  const f = fixture(t, { table })
  let sent = false
  await assert.rejects((async () => {
    await f.service.prepare(parent, input())
    sent = true
  })(), { code: 'delegation-watch-store-unknown-state' })
  assert.equal(sent, false)
  assert.equal(f.reads.length, 0)
  assert.equal(f.deliveries.length, 0)
})

test('prepare deduplicates one exact task and initial reads suppress background races', async t => {
  const f = fixture(t)
  const first = await f.service.prepare(parent, input())
  const second = await f.service.prepare(parent, input())
  assert.equal(second.id, first.id)
  assert.equal((await f.store.read()).watches.length, 1)
  f.snapshots.set('child', stopped())
  await f.service.tick()
  assert.equal(f.reads.length, 0)
  assert.equal(f.deliveries.length, 0)
  await f.service.releaseInitial(first.id)
  await f.service.tick()
  assert.equal(f.deliveries.length, 1)
})

test('a tick reuses one delivery-state snapshot instead of rereading per outbox', async t => {
  const f = fixture(t)
  await f.background()
  f.snapshots.set('child', stopped())
  const read = f.store.read.bind(f.store)
  let reads = 0
  f.store.read = async () => { reads++; return read() }
  await f.service.tick()
  // One read observes watches, one refreshes candidates after observation
  // transitions, and one snapshots outbox delivery. No per-outbox read is
  // needed while the service's serial queue owns the state.
  assert.equal(reads, 3)
})

test('persisted synchronous result evidence suppresses duplicate notification', async t => {
  const f = fixture(t, { bridge: { syncEvidence: async () => ({ state: 'confirmed' }) } })
  const prepared = await f.service.prepare(parent, { ...input(), parentCallId: 'call-1' })
  await f.service.finishInitial(prepared.id, stopped())
  f.snapshots.set('child', stopped())
  await f.service.tick()
  f.advance(200)
  await f.service.tick()
  assert.equal(f.deliveries.length, 0)
  assert.equal(f.reads.length, 0)
  const watch = (await f.store.read()).watches[0]
  assert.equal(watch.delivery, 'synchronous')
  assert.equal(watch.syncConfirmed, true)
})

test('a later explicit read persists its call identity before suppressing a background notice', async t => {
  let persisted = false
  const checked = []
  const f = fixture(t, { bridge: {
    async syncEvidence(watch) {
      checked.push(watch.parentCallId)
      return { state: persisted && watch.parentCallId === 'read-call' ? 'confirmed' : 'unknown' }
    },
  } })
  const prepared = await f.background('child', { parentCallId: 'delegate-call' })
  f.snapshots.set('child', stopped())
  await f.service.noteRead(parent, 'child', 'request-child', stopped(), 'read-call')
  let watch = (await f.store.read()).watches[0]
  assert.equal(watch.id, prepared.id)
  assert.equal(watch.resultReadCallId, 'read-call')
  assert.equal(watch.parentCallId, 'read-call')
  assert.equal(watch.delivery, 'synchronous')
  assert.notEqual(watch.resultReadConfirmed, true)
  assert.notEqual(watch.syncConfirmed, true)
  await f.service.tick()
  assert.equal(f.deliveries.length, 0)
  assert.equal(f.reads.length, 0)
  assert.notEqual((await f.store.read()).watches[0].resultReadConfirmed, true)
  persisted = true
  await f.service.tick()
  f.advance(200)
  await f.service.tick()
  watch = (await f.store.read()).watches[0]
  assert.equal(watch.resultReadConfirmed, true)
  assert.equal(watch.syncConfirmed, true)
  assert.equal(f.deliveries.length, 0)
  assert.deepEqual([...new Set(checked)], ['read-call'])
  assert.equal((await f.service.watches(parent)).watches[0].resultReadConfirmed, true)
})

test('confirmed explicit read evidence remains authoritative if later evidence reads become unavailable', async t => {
  let checks = 0
  const f = fixture(t, { bridge: {
    async syncEvidence(watch) {
      assert.equal(watch.parentCallId, 'read-call')
      return { state: checks++ === 0 ? 'confirmed' : 'unknown' }
    },
  } })
  await f.background()
  f.snapshots.set('child', stopped())
  await f.service.noteRead(parent, 'child', 'request-child', stopped(), 'read-call')
  f.advance(101)
  await f.service.tick()
  f.advance(200)
  await f.service.tick()
  assert.equal((await f.store.read()).watches[0].resultReadConfirmed, true)
  assert.equal(f.deliveries.length, 0)
  assert.equal(f.reads.length, 0)
})

test('noteRead requires an exact existing task, terminal evidence, and a parent call identity', async t => {
  const f = fixture(t)
  await f.background()
  const before = await f.store.read()
  for (const [owner, childId, requestId, snapshot, callId] of [
    [{ sessionId: 'foreign-parent' }, 'child', 'request-child', stopped(), 'read-call'],
    [parent, 'other-child', 'request-child', stopped(), 'read-call'],
    [parent, 'child', 'other-request', stopped(), 'read-call'],
    [parent, 'child', 'request-child', running(), 'read-call'],
    [parent, 'child', 'request-child', stopped('completed', { terminalConfirmed: false }), 'read-call'],
    [parent, 'child', 'request-child', stopped(), undefined],
  ]) await f.service.noteRead(owner, childId, requestId, snapshot, callId)
  assert.deepEqual(await f.store.read(), before)
  assert.equal(f.deliveries.length, 0)
})

test('a read that returned only in memory is reconciled after restart instead of losing the result notice', async t => {
  const first = fixture(t)
  await first.background('child', { parentCallId: 'delegate-call' })
  await first.service.noteRead(parent, 'child', 'request-child', stopped(), 'unflushed-read-call')
  await first.service.close()
  const checked = []
  const recovered = fixture(t, { table: first.table, nowMs: 2_000, bridge: {
    async syncEvidence(watch) { checked.push(watch.parentCallId); return { state: 'unknown' } },
  } })
  recovered.snapshots.set('child', stopped())
  await recovered.service.tick()
  assert.equal(recovered.deliveries.length, 0)
  recovered.advance(101)
  await recovered.service.tick()
  assert.equal(recovered.deliveries.length, 1)
  assert.equal(recovered.deliveries[0].item.targets[0].requestId, 'request-child')
  assert.equal(recovered.reads[0].childId, 'child')
  assert.notEqual((await recovered.store.read()).watches[0].resultReadConfirmed, true)
  assert.deepEqual([...new Set(checked)], ['unflushed-read-call'])
})

test('a deduplicated retry that reads a terminal result uses its newer persisted parent call', async t => {
  const checked = []
  const f = fixture(t, { bridge: {
    async syncEvidence(watch) {
      checked.push(watch.parentCallId)
      return { state: watch.parentCallId === 'retry-call' ? 'confirmed' : 'unknown' }
    },
  } })
  const first = await f.background('child', { parentCallId: 'initial-call' })
  const retried = await f.service.prepare(parent, { ...input(), parentCallId: 'retry-call' })
  assert.equal(retried.id, first.id)
  await f.service.finishInitial(retried.id, stopped(), 'retry-call')
  f.snapshots.set('child', stopped())
  await f.service.tick()
  f.advance(200)
  await f.service.tick()
  assert.deepEqual(checked, ['retry-call'])
  assert.equal((await f.store.read()).watches[0].syncConfirmed, true)
  assert.equal(f.deliveries.length, 0)
  assert.equal(f.reads.length, 0)
})

test('recovery without a persisted synchronous tool result reconciles the original task', async t => {
  const first = fixture(t)
  const prepared = await first.service.prepare(parent, { ...input(), parentCallId: 'call-1' })
  await first.service.finishInitial(prepared.id, stopped())
  await first.service.close()
  const recovered = fixture(t, { table: first.table, nowMs: 2_000 })
  recovered.snapshots.set('child', stopped())
  await recovered.service.tick()
  assert.equal(recovered.deliveries.length, 0)
  recovered.advance(101)
  await recovered.service.tick()
  assert.equal(recovered.deliveries.length, 1)
  assert.equal(recovered.reads[0].childId, 'child')
  assert.equal(recovered.reads[0].requestId, 'request-child')
  assert.equal((await recovered.store.read()).watches[0].delivery, 'reconcile')
})

for (const status of ['completed', 'failed', 'cancelled', 'unknown']) {
  test(`background ${status} requires exact persisted terminal evidence`, async t => {
    const f = fixture(t)
    await f.background()
    f.snapshots.set('child', stopped(status, { terminalConfirmed: false }))
    await f.service.tick()
    assert.equal(f.deliveries.length, 0)
    f.snapshots.set('child', stopped(status))
    await f.service.tick()
    await f.service.tick()
    assert.equal(f.deliveries.length, 1)
    const target = f.deliveries[0].item.targets[0]
    assert.deepEqual(
      { reason: target.reason, status: target.status, turn: target.turn, endSeq: target.endSeq },
      { reason: 'terminal', status, turn: 'turn-1', endSeq: 12 },
    )
    if (status === 'unknown') assert.match(f.deliveries[0].text, /实际结果待核查/)
    assert.equal((await f.service.watches(parent)).watches[0].notificationState, 'admitted')
  })
}

test('observation expiry notifies without claiming the child task stopped', async t => {
  const f = fixture(t)
  await f.background('child', { timeoutMs: 50 })
  f.advance(51)
  await f.service.tick()
  assert.equal(f.deliveries.length, 1)
  assert.equal(f.deliveries[0].item.targets[0].reason, 'expired')
  assert.match(f.deliveries[0].text, /任务可能仍在运行/)
  assert.equal((await f.store.read()).watches[0].state, 'expired')
})

test('restart observes the same original request and counts downtime toward expiry', async t => {
  const first = fixture(t)
  await first.background('survived', { timeoutMs: 50 })
  await first.service.close()
  const recovered = fixture(t, { table: first.table, nowMs: 2_000 })
  await recovered.service.tick()
  assert.equal(recovered.reads.length, 1)
  assert.equal(recovered.reads[0].childId, 'survived')
  assert.equal(recovered.reads[0].requestId, 'request-survived')
  assert.equal(recovered.deliveries.length, 1)
  assert.equal(recovered.deliveries[0].item.targets[0].reason, 'expired')
})

test('transient unreadability clears while persistent unreadability yields an unknown notice', async t => {
  const f = fixture(t)
  await f.background()
  f.snapshots.set('child', new Error('temporarily unreadable'))
  await f.service.tick()
  f.advance(60)
  await f.service.tick()
  assert.equal(f.deliveries.length, 0)
  f.snapshots.set('child', running())
  await f.service.tick()
  assert.equal((await f.store.read()).watches[0].unreadableSinceMs, undefined)
  f.snapshots.set('child', new Error('still unreadable'))
  await f.service.tick()
  f.advance(101)
  await f.service.tick()
  assert.equal(f.deliveries.length, 1)
  assert.equal(f.deliveries[0].item.targets[0].reason, 'unreadable')
  assert.equal(f.deliveries[0].item.targets[0].status, 'unknown')
})

test('same-parent completions merge and later completions leave the frozen payload unchanged', async t => {
  const f = fixture(t)
  await f.background('a')
  await f.background('b')
  f.snapshots.set('a', stopped())
  f.snapshots.set('b', stopped('failed'))
  f.bridge.deliver = async (item, text) => {
    f.deliveries.push({ item: clone(item), text })
    return { state: 'unknown' }
  }
  await f.service.tick()
  assert.equal(f.deliveries.length, 1)
  assert.equal(f.deliveries[0].item.targets.length, 2)
  const frozen = clone((await f.store.read()).outbox[0])
  await f.background('c')
  f.snapshots.set('c', stopped())
  await f.service.tick()
  const state = await f.store.read()
  assert.deepEqual(state.outbox[0], frozen)
  assert.equal(f.deliveries.length, 2)
  assert.deepEqual(f.deliveries[1].item.targets.map(target => target.childId), ['c'])
  assert.notEqual(state.outbox[1].requestId, frozen.requestId)
})

test('a pending merged notice is blocked once every target has a persisted result read', async t => {
  const f = fixture(t, { bridge: { syncEvidence: async () => ({ state: 'confirmed' }) } })
  await f.background('a')
  await f.background('b')
  f.snapshots.set('a', stopped())
  f.snapshots.set('b', stopped('failed'))
  f.bridge.inspectParent = async () => { throw new Error('temporarily unavailable') }
  await f.service.tick()
  const frozen = clone((await f.store.read()).outbox[0])
  assert.equal(frozen.state, 'pending')
  assert.equal(frozen.targets.length, 2)
  assert.equal(f.deliveries.length, 0)

  await f.service.noteRead(parent, 'a', 'request-a', stopped(), 'read-a')
  await f.service.noteRead(parent, 'b', 'request-b', stopped('failed'), 'read-b')
  f.bridge.inspectParent = async id => { f.inspections.push(id) }
  const inspectionsBeforeRead = f.inspections.length
  await f.service.tick()
  const state = await f.store.read()
  assert.equal(state.outbox[0].state, 'blocked')
  assert.equal(state.outbox[0].reason, 'results-already-read')
  assert.deepEqual(state.outbox[0].targets, frozen.targets)
  assert.equal(state.outbox[0].payloadDigest, frozen.payloadDigest)
  assert.ok(state.watches.every(watch => watch.resultReadConfirmed === true))
  assert.ok(state.watches.every(watch => watch.notificationState === 'blocked'))
  assert.equal(f.inspections.length, inspectionsBeforeRead)
  assert.equal(f.deliveries.length, 0)

  await f.service.close()
  const recovered = fixture(t, { table: f.table, nowMs: 2_000 })
  await recovered.service.tick()
  assert.equal((await recovered.store.read()).outbox[0].reason, 'results-already-read')
  assert.equal(recovered.deliveries.length, 0)
  assert.equal(recovered.evidenceChecks.length, 0)
})

test('reading only part of a pending merged notice preserves its original payload and digest', async t => {
  const f = fixture(t, { bridge: { syncEvidence: async () => ({ state: 'confirmed' }) } })
  await f.background('a')
  await f.background('b')
  f.snapshots.set('a', stopped())
  f.snapshots.set('b', stopped('failed'))
  f.bridge.inspectParent = async () => { throw new Error('temporarily unavailable') }
  await f.service.tick()
  const frozen = clone((await f.store.read()).outbox[0])
  assert.equal(frozen.state, 'pending')
  assert.deepEqual(frozen.targets.map(target => target.childId), ['a', 'b'])
  assert.equal(f.deliveries.length, 0)

  await f.service.noteRead(parent, 'a', 'request-a', stopped(), 'read-a')
  f.bridge.inspectParent = async id => { f.inspections.push(id) }
  await f.service.tick()
  const state = await f.store.read()
  assert.equal(state.watches.find(watch => watch.childId === 'a').resultReadConfirmed, true)
  assert.notEqual(state.watches.find(watch => watch.childId === 'b').resultReadConfirmed, true)
  assert.equal(f.deliveries.length, 1)
  assert.deepEqual(f.deliveries[0].item, frozen)
  assert.equal(f.deliveries[0].text, notificationText(frozen))
  assert.deepEqual(state.outbox[0].targets, frozen.targets)
  assert.equal(state.outbox[0].payloadDigest, frozen.payloadDigest)
  assert.equal(state.outbox[0].requestId, frozen.requestId)
  assert.equal(state.outbox[0].state, 'admitted')
})

for (const notificationState of ['dispatching', 'unknown']) {
  test(`a ${notificationState} notice still reconciles after all target results have been read`, async t => {
    const f = fixture(t, { bridge: { syncEvidence: async () => ({ state: 'confirmed' }) } })
    await f.background()
    f.snapshots.set('child', stopped())
    f.bridge.deliver = async (item, text) => {
      f.deliveries.push({ item: clone(item), text })
      return { state: 'unknown' }
    }
    await f.service.tick()
    assert.equal(f.deliveries.length, 1)
    await f.store.transact(state => { state.outbox[0].state = notificationState })
    const frozen = clone((await f.store.read()).outbox[0])

    await f.service.noteRead(parent, 'child', 'request-child', stopped(), 'read-call')
    await f.service.tick()
    let state = await f.store.read()
    assert.equal(state.watches[0].resultReadConfirmed, true)
    assert.equal(state.outbox[0].state, notificationState)
    assert.notEqual(state.outbox[0].reason, 'results-already-read')
    assert.equal(f.evidenceChecks.length, 1)
    assert.deepEqual(f.evidenceChecks[0], frozen)
    assert.equal(f.deliveries.length, 1)

    f.bridge.notificationEvidence = async item => {
      f.evidenceChecks.push(clone(item))
      return { state: 'admitted' }
    }
    await f.service.tick()
    state = await f.store.read()
    assert.equal(state.outbox[0].state, 'admitted')
    assert.equal(state.watches[0].notificationState, 'admitted')
    assert.notEqual(state.outbox[0].reason, 'results-already-read')
    assert.notEqual(state.outbox[0].reason, 'notification-admission-unconfirmed')
    assert.equal(state.watches[0].deliveryError, undefined)
    assert.notEqual(state.watches[0].reason, 'notification-admission-unconfirmed')
    assert.deepEqual(state.outbox[0].targets, frozen.targets)
    assert.equal(state.outbox[0].payloadDigest, frozen.payloadDigest)
    assert.equal(state.outbox[0].requestId, frozen.requestId)
    assert.equal(f.evidenceChecks.length, 2)
    assert.equal(f.deliveries.length, 1)
  })
}

test('different parents never share a merged notification', async t => {
  const f = fixture(t)
  await f.background('a')
  const prepared = await f.service.prepare({ sessionId: 'other-parent' }, input('b'))
  await f.service.activate(prepared.id)
  await f.service.finishInitial(prepared.id, running({ parentId: 'other-parent' }))
  f.snapshots.set('a', stopped())
  f.snapshots.set('b', stopped('completed', { parentId: 'other-parent' }))
  await f.service.tick()
  assert.equal(f.deliveries.length, 2)
  assert.deepEqual(f.deliveries.map(item => [item.item.parentId, item.item.targets[0].childId]), [
    ['parent', 'a'], ['other-parent', 'b'],
  ])
  assert.equal((await f.service.watches(parent)).watches.length, 1)
})

test('tampering with a frozen notification fails before delivery', async t => {
  const f = fixture(t)
  await f.background()
  f.snapshots.set('child', stopped())
  f.bridge.deliver = async () => { throw Object.assign(new Error('not admitted'), { notStarted: true }) }
  await f.service.tick()
  await f.store.transact(state => { state.outbox[0].targets[0].taskName = 'changed after freeze' })
  let sends = 0
  f.bridge.deliver = async () => { sends++; return { state: 'admitted' } }
  await assert.rejects(f.service.tick(), /delegation-notice-digest-mismatch/)
  assert.equal(sends, 0)
})

test('recovered dispatching notices reconcile evidence without another send', async t => {
  const first = fixture(t)
  await first.background()
  first.snapshots.set('child', stopped())
  first.bridge.deliver = async () => { throw new Error('acknowledgement lost') }
  await first.service.tick()
  await first.service.close()
  first.table.saved.outbox[0].state = 'dispatching'
  const recovered = fixture(t, { table: first.table, nowMs: 2_000 })
  await recovered.service.tick()
  await recovered.service.tick()
  assert.equal(recovered.deliveries.length, 0)
  assert.equal((await recovered.store.read()).outbox[0].state, 'dispatching')
  recovered.bridge.notificationEvidence = async () => ({ state: 'admitted' })
  await recovered.service.tick()
  assert.equal((await recovered.store.read()).outbox[0].state, 'admitted')
  assert.equal(recovered.deliveries.length, 0)
})

test('only explicit notStarted failures retry the same payload within a bounded delivery window', async t => {
  const f = fixture(t)
  await f.background()
  f.snapshots.set('child', stopped())
  f.bridge.deliver = async (item, text) => {
    f.deliveries.push({ item: clone(item), text })
    throw Object.assign(new Error('not admitted'), { notStarted: true })
  }
  await f.service.tick()
  await f.service.tick()
  assert.equal(f.deliveries.length, 2)
  assert.equal(f.deliveries[0].item.requestId, f.deliveries[1].item.requestId)
  assert.equal(f.deliveries[0].text, f.deliveries[1].text)
  f.advance(6 * 60 * 60_000)
  await f.service.tick()
  assert.equal(f.deliveries.length, 2)
  assert.equal((await f.store.read()).outbox[0].state, 'blocked')
})

test('unknown admission errors never authorize automatic redelivery', async t => {
  const f = fixture(t)
  await f.background()
  f.snapshots.set('child', stopped())
  f.bridge.deliver = async (item, text) => {
    f.deliveries.push({ item: clone(item), text })
    throw new Error('request timed out')
  }
  await f.service.tick()
  await f.service.tick()
  f.advance(10_000)
  await f.service.tick()
  assert.equal(f.deliveries.length, 1)
  assert.equal((await f.store.read()).outbox[0].state, 'unknown')
})

test('an admitted notice cancelled before consumption is blocked and never sent again, including after restart', async t => {
  let consumption = 'pending'
  const first = fixture(t, { bridge: { consumptionEvidence: async () => ({ state: consumption }) } })
  await first.background()
  first.snapshots.set('child', stopped())
  await first.service.tick()
  assert.equal(first.deliveries.length, 1)
  await first.service.tick()
  let state = await first.store.read()
  assert.equal(state.outbox[0].state, 'admitted')
  assert.equal(state.outbox[0].consumptionState, 'pending')
  assert.equal(state.watches[0].consumptionState, 'pending')
  consumption = 'cancelled'
  await first.service.tick()
  state = await first.store.read()
  assert.equal(state.outbox[0].state, 'blocked')
  assert.equal(state.outbox[0].reason, 'parent-notification-cancelled-before-consumption')
  assert.equal(state.watches[0].notificationState, 'blocked')
  assert.equal(state.watches[0].consumptionState, 'cancelled')
  const summary = (await first.service.watches(parent)).watches[0]
  assert.equal(summary.notificationConsumption, 'cancelled')
  first.advance(10_000)
  await first.service.tick()
  assert.equal(first.deliveries.length, 1)
  await first.service.close()
  const recovered = fixture(t, { table: first.table, nowMs: 20_000, bridge: {
    consumptionEvidence: async () => { throw new Error('blocked notices must not be reconsidered') },
  } })
  await recovered.service.tick()
  assert.equal(recovered.deliveries.length, 0)
  assert.equal((await recovered.store.read()).outbox[0].state, 'blocked')
})

test('notification admission, consumption, and reading the child result remain separate persisted facts', async t => {
  let consumption = 'unknown'
  let resultPersisted = false
  const f = fixture(t, { bridge: {
    consumptionEvidence: async () => ({ state: consumption }),
    syncEvidence: async () => ({ state: resultPersisted ? 'confirmed' : 'unknown' }),
  } })
  await f.background()
  f.snapshots.set('child', stopped())
  await f.service.tick()
  await f.service.tick()
  let watch = (await f.store.read()).watches[0]
  assert.equal(watch.notificationState, 'admitted')
  assert.equal(watch.consumptionState, 'unknown')
  assert.notEqual(watch.resultReadConfirmed, true)
  consumption = 'consumed'
  await f.service.tick()
  watch = (await f.store.read()).watches[0]
  assert.equal(watch.consumptionState, 'consumed')
  assert.notEqual(watch.resultReadConfirmed, true)
  await f.service.noteRead(parent, 'child', 'request-child', stopped(), 'read-notice-call')
  await f.service.tick()
  assert.notEqual((await f.store.read()).watches[0].resultReadConfirmed, true)
  resultPersisted = true
  await f.service.tick()
  watch = (await f.store.read()).watches[0]
  assert.equal(watch.resultReadConfirmed, true)
  assert.equal(watch.noticeId, (await f.store.read()).outbox[0].id)
  assert.equal(f.deliveries.length, 1)
})

test('capacity retention removes only old confirmed records and keeps unresolved batches and recent evidence', async t => {
  const day = 24 * 60 * 60_000
  const nowMs = 40 * day
  const watches = Array.from({ length: 1000 }, (_, index) => ({
    id: `old-${index}`, parentId: 'parent', childId: `child-${index}`, requestId: `request-${index}`,
    harnessId: 'codex', state: 'terminal', delivery: 'synchronous', syncConfirmed: true,
    createdAtMs: 1, updatedAtMs: 1, expiresAtMs: 100,
  }))
  const [unresolved, consumed, recent, unconfirmed, sharedConfirmed] = watches
  Object.assign(unresolved, { delivery: 'background', syncConfirmed: false, noticeId: 'mixed-notice', notificationState: 'unknown' })
  Object.assign(consumed, { delivery: 'background', syncConfirmed: false, consumptionState: 'consumed', noticeId: 'consumed-notice', notificationState: 'admitted' })
  recent.updatedAtMs = nowMs - 30 * day
  Object.assign(unconfirmed, { state: 'active', delivery: 'background', syncConfirmed: false })
  Object.assign(sharedConfirmed, { noticeId: 'mixed-notice', notificationState: 'unknown' })
  const notice = (id, targets, state) => ({
    id, parentId: 'parent', requestId: `request-${id}`, state,
    templateVersion: 1, payloadDigest: 'frozen-fixture-digest', createdAtMs: 1, deliveryDeadlineMs: 100,
    targets: targets.map(watch => ({
      watchId: watch.id, childId: watch.childId, requestId: watch.requestId,
      harnessId: watch.harnessId, reason: 'terminal', status: 'completed',
    })),
  })
  const mixedNotice = notice('mixed-notice', [unresolved, sharedConfirmed], 'unknown')
  const saved = { version: 1, watches, outbox: [mixedNotice, notice('consumed-notice', [consumed], 'admitted')] }
  const f = fixture(t, { table: memory(saved), nowMs })
  await f.service.prepare(parent, input('new'))
  const state = await f.store.read()
  assert.equal(state.watches.length, 5)
  assert.deepEqual(state.watches.slice(0, 4).map(watch => watch.id), [
    unresolved.id, recent.id, unconfirmed.id, sharedConfirmed.id,
  ])
  assert.deepEqual(state.outbox, [mixedNotice])
  assert.deepEqual(state.watches.find(watch => watch.id === unresolved.id), unresolved)
  assert.equal(state.watches.some(watch => watch.id === consumed.id), false)
  assert.equal(state.watches.at(-1).childId, 'new')
  assert.equal(f.deliveries.length, 0)
})

test('a full store of unresolved records rejects a new registration without evicting or dispatching existing work', async t => {
  const watches = Array.from({ length: 1000 }, (_, index) => ({
    id: `unknown-${index}`, parentId: 'parent', childId: `child-${index}`, requestId: `request-${index}`,
    harnessId: 'codex', state: 'active', delivery: 'reconcile',
    createdAtMs: 1, updatedAtMs: 1, expiresAtMs: 100,
  }))
  const saved = { version: 1, watches, outbox: [] }
  const f = fixture(t, { table: memory(saved), nowMs: 40 * 24 * 60 * 60_000 })
  await assert.rejects(f.service.prepare(parent, input('new')), /delegation-watch-record-limit/)
  assert.deepEqual(await f.store.read(), saved)
  assert.equal(f.deliveries.length, 0)
  assert.equal(f.reads.length, 0)
})

test('changed parent identity blocks delivery and mismatched child ownership blocks observation', async t => {
  const f = fixture(t)
  await f.background('wrong-child')
  f.snapshots.set('wrong-child', stopped('completed', { parentId: 'other-parent' }))
  await f.service.tick()
  assert.equal((await f.store.read()).watches[0].state, 'blocked')
  assert.equal(f.deliveries.length, 0)
  await f.background('right-child')
  f.snapshots.set('right-child', stopped())
  f.bridge.inspectParent = async () => {
    throw Object.assign(new Error('parent no longer native'), {
      permanent: true, code: 'notification-parent-identity-changed',
    })
  }
  await f.service.tick()
  const state = await f.store.read()
  assert.equal(state.outbox[0].state, 'blocked')
  assert.equal(f.deliveries.length, 0)
})

test('watch verifies the exact parent and never registers an already terminal task', async t => {
  const f = fixture(t)
  f.snapshots.set('done', stopped())
  assert.deepEqual(await f.service.watch(parent, input('done')), {
    state: 'alreadyTerminal', session_id: 'done', request_id: 'request-done',
  })
  assert.equal((await f.store.read()).watches.length, 0)
  f.snapshots.set('foreign', running({ parentId: 'other-parent' }))
  await assert.rejects(f.service.watch(parent, input('foreign')), /watch-target-mismatch/)
  assert.equal((await f.store.read()).watches.length, 0)
})

test('notification runtime context requires the exact parent, trusted rpc source, and frozen text', async t => {
  const f = fixture(t)
  await f.background()
  f.snapshots.set('child', stopped())
  await f.service.tick()
  const item = (await f.store.read()).outbox[0]
  const message = {
    source: { kind: 'user', rpcId: item.requestId },
    content: [{ type: 'text', text: notificationText(item) }],
  }
  const text = await f.service.notificationPrompt('parent', [message])
  assert.match(text, /action "read" with session_id "child" and request_id "request-child"/)
  assert.match(text, /Do not create, send, replay or cancel/)
  assert.equal(await f.service.notificationPrompt('other-parent', [message]), '')
  for (const altered of [
    { ...message, source: { kind: 'user', rpcId: 'forged' } },
    { ...message, source: { kind: 'assistant', rpcId: item.requestId } },
    { ...message, content: [{ type: 'text', text: `${notificationText(item)} forged` }] },
    { ...message, content: [] },
  ]) assert.equal(await f.service.notificationPrompt('parent', [altered]), '')
  await f.store.transact(state => { state.outbox[0].state = 'pending' })
  assert.equal(await f.service.notificationPrompt('parent', [message]), '')
})

test('close stops automatic timers and rejects future service work', async t => {
  const f = fixture(t, { pollIntervalMs: 5 })
  await f.background()
  await delay(20)
  assert.ok(f.reads.length > 0)
  await f.service.close()
  const count = f.reads.length
  await delay(20)
  assert.equal(f.reads.length, count)
  f.service.wake()
  await assert.rejects(f.service.tick(), /delegation-watch-closed/)
  await assert.rejects(f.service.prepare(parent, input('new')), /delegation-watch-closed/)
})

test('two finished children wait through a stopped parent and queued user input, then notify once', async t => {
  const events = [{ type: 'turn/end', data: { reason: { kind: 'aborted' } } }]
  const user = { source: { kind: 'user', rpcId: 'human' } }
  const inbox = { nextTurn: [user], nextStep: [] }
  const prompts = []
  const { createDshNotificationBridge } = await import('./dsh-notification-bridge.js')
  const bridge = createDshNotificationBridge({
    readIdentity: () => ({ harnessId: 'native' }),
    agents: { get: () => ({ inbox }) },
    sessionPersistence: { open: () => ({ header: { id: 'parent' }, read: () => ({ events }) }) },
    sessionController: { prompt: req => { prompts.push(req); return { accepted: true } } },
  })
  const f = fixture(t, { bridge })
  for (const child of ['alpha', 'beta']) await f.background(child)
  for (const child of ['alpha', 'beta']) f.snapshots.set(child, stopped())
  await f.service.tick()
  assert.equal(prompts.length, 0)
  inbox.nextTurn = []
  await f.service.tick()
  assert.equal(prompts.length, 0)
  events.push({ type: 'user/message', data: { message: user } })
  inbox.nextStep = [user]
  await f.service.tick()
  assert.equal(prompts.length, 0)
  inbox.nextStep = []
  await f.service.tick()
  await f.service.tick()
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].mode, 'followup')
  assert.match(prompts[0].content[0].text, /Task alpha/)
  assert.match(prompts[0].content[0].text, /Task beta/)
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash, randomUUID } from 'node:crypto'
import { notificationText } from './dsh-notification-bridge.js'

export const DEFAULT_WATCH_TIMEOUT_MS = 29 * 60_000
const DELIVERY_WINDOW_MS = 6 * 60 * 60_000
const digest = text => createHash('sha256').update(text).digest('hex')
const brief = watch => ({
  id: watch.id, session_id: watch.childId, request_id: watch.requestId,
  harness: watch.harnessId, state: watch.state, delivery: watch.delivery,
  expiresAtMs: watch.expiresAtMs,
  ...(watch.taskName ? { taskName: watch.taskName } : {}),
  ...(watch.noticeId ? { notificationState: watch.notificationState ?? 'pending' } : {}),
  ...(watch.deliveryError ? { deliveryError: watch.deliveryError } : {}),
  ...(watch.consumptionState ? { notificationConsumption: watch.consumptionState } : {}),
  ...(watch.resultReadConfirmed ? { resultReadConfirmed: true } : {}),
  ...(watch.reason ? { reason: watch.reason } : {}),
})
const terminal = snapshot => snapshot?.terminalConfirmed === true &&
  snapshot.operation?.outcome && Number.isSafeInteger(snapshot.operation.outcome.endSeq)

/**
 * CodexHost's one-shot watch adapted to exact DSH requests. This service never
 * starts or replays child work. A send whose delivery is uncertain is reconciled,
 * never retried merely because its acknowledgement is missing.
 */
export function createDelegationWatchService({
  store, readTask, bridge, now = Date.now, idFactory = randomUUID,
  pollIntervalMs = 2_000, unreadableGraceMs = 60_000, restoreGraceMs = 5 * 60_000,
  diagnose = () => {},
} = {}) {
  let closed = false
  let timer
  let queue = Promise.resolve()
  const held = new Set()
  const startedAt = now()
  const serial = work => {
    if (closed) return Promise.reject(new Error('delegation-watch-closed'))
    const operation = queue.then(work)
    queue = operation.catch(() => {})
    return operation
  }
  const change = (id, update) => store.transact(state => {
    const record = state.watches.find(item => item.id === id)
    if (!record) throw new Error('delegation-watch-not-found')
    update(record)
    record.updatedAtMs = now()
    return record
  })
  const ready = store.read()
  ready.catch(diagnose)

  async function prepare(parent, input) {
    if (input.childId === parent.sessionId || !input.childId || !input.requestId || !input.harnessId) {
      throw new Error('invalid-delegation-watch-target')
    }
    const timeoutMs = input.timeoutMs ?? DEFAULT_WATCH_TIMEOUT_MS
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > DELIVERY_WINDOW_MS) {
      throw new Error('invalid-delegation-watch-timeout')
    }
    await bridge.inspectParent(parent.sessionId)
    const watch = await store.transact(state => {
      const existing = state.watches.find(item => item.parentId === parent.sessionId &&
        item.childId === input.childId && item.requestId === input.requestId &&
        item.state !== 'expired' && item.state !== 'blocked')
      if (existing) return existing
      // Keep unresolved deliveries; only old, positively consumed bookkeeping
      // may be retired. Session ownership/native identity lives elsewhere.
      if (state.watches.length >= 1000) {
        const retired = new Set(state.watches.filter(item =>
          (item.syncConfirmed || item.consumptionState === 'consumed') &&
          now() - item.updatedAtMs > 30 * 24 * 60 * 60_000).map(item => item.id))
        const removable = new Set(state.outbox.filter(item => item.targets.every(target => retired.has(target.watchId))).map(item => item.id))
        state.watches = state.watches.filter(item => !retired.has(item.id) || item.noticeId && !removable.has(item.noticeId))
        state.outbox = state.outbox.filter(item => !removable.has(item.id))
      }
      if (state.watches.length >= 1000) throw new Error('delegation-watch-record-limit: inspect unresolved registrations before starting more tasks')
      const record = {
        id: idFactory(), parentId: parent.sessionId, childId: input.childId,
        requestId: input.requestId, harnessId: input.harnessId,
        ...(input.taskName ? { taskName: input.taskName } : {}),
        ...(input.parentCallId ? { parentCallId: input.parentCallId } : {}),
        state: 'prepared', delivery: 'initial-read',
        createdAtMs: now(), updatedAtMs: now(), expiresAtMs: now() + timeoutMs,
      }
      state.watches.push(record)
      return record
    })
    if (!watch.noticeId) held.add(watch.id)
    return brief(watch)
  }

  async function tick() {
    await ready
    const state = await store.read()
    for (const watch of state.watches) {
      if (closed) return
      if (watch.resultReadCallId && !watch.resultReadConfirmed) {
        const evidence = await bridge.syncEvidence({ ...watch, parentCallId: watch.resultReadCallId })
        if (evidence.state === 'confirmed') {
          await change(watch.id, item => {
            item.resultReadConfirmed = true
            if (!item.noticeId) item.syncConfirmed = true
          })
          if (!watch.noticeId) continue
        }
      }
      if (watch.noticeId || watch.state === 'blocked' || watch.delivery === 'synchronous' && watch.syncConfirmed) continue
      if (held.has(watch.id)) continue
      if (watch.delivery === 'synchronous' || watch.delivery === 'initial-read') {
        const evidence = await bridge.syncEvidence(watch)
        if (evidence.state === 'confirmed') {
          await change(watch.id, item => { item.delivery = 'synchronous'; item.syncConfirmed = true; item.resultReadConfirmed = true })
          continue
        }
        // A recovered initial tool result may still be flushing. Do not assume
        // its in-memory return means the parent has a persistent result.
        if (now() - Math.max(startedAt, watch.updatedAtMs) < restoreGraceMs) continue
        await change(watch.id, item => { item.delivery = 'reconcile' })
      }
      let observation
      try {
        const snapshot = await readTask(watch)
        if (snapshot.backendId !== watch.harnessId || snapshot.parentId !== watch.parentId) {
          await change(watch.id, item => { item.state = 'blocked'; item.reason = 'watch-target-mismatch' })
          continue
        }
        if (terminal(snapshot)) {
          const outcome = snapshot.operation.outcome
          observation = { reason: 'terminal', status: outcome.status, turn: outcome.turn, endSeq: outcome.endSeq }
        } else if (watch.unreadableSinceMs !== undefined) {
          await change(watch.id, item => { delete item.unreadableSinceMs })
        }
      } catch (error) {
        const since = watch.unreadableSinceMs ?? now()
        await change(watch.id, item => { item.unreadableSinceMs = since })
        if (now() - since >= unreadableGraceMs) observation = { reason: 'unreadable', status: 'unknown' }
      }
      if (!observation && now() >= watch.expiresAtMs) observation = { reason: 'expired', status: 'unknown' }
      if (observation) await change(watch.id, item => {
        item.state = observation.reason === 'expired' ? 'expired' : 'terminal'
        item.observation = observation
      })
    }
    // Freeze a bounded batch before dispatch. Later completions form their own
    // outbox; changing a previously dispatched payload would break deduplication.
    const candidates = (await store.read()).watches.filter(item => item.observation && !item.noticeId && item.delivery !== 'synchronous')
    if (candidates.length) await store.transact(state => {
      const pending = state.watches.filter(item => item.observation && !item.noticeId && item.delivery !== 'synchronous')
      const parents = new Set(pending.map(item => item.parentId))
      for (const parentId of parents) {
        const batch = pending.filter(item => item.parentId === parentId).slice(0, 20)
        const outbox = {
          id: idFactory(), parentId, requestId: `dsh-delegation-notice-${idFactory()}`,
          state: 'pending', templateVersion: 1, createdAtMs: now(),
          deliveryDeadlineMs: now() + DELIVERY_WINDOW_MS,
          targets: batch.map(item => ({
            watchId: item.id, childId: item.childId, requestId: item.requestId,
            harnessId: item.harnessId, ...(item.taskName ? { taskName: item.taskName } : {}),
            ...item.observation,
          })),
        }
        outbox.payloadDigest = digest(notificationText(outbox))
        for (const item of batch) item.noticeId = outbox.id
        state.outbox.push(outbox)
      }
    })
    // A tick is serialized, so this snapshot remains authoritative while its
    // delivery loop runs. Re-reading the store for every outbox only cloned the
    // same watch table repeatedly; markNotice changes notification fields, not
    // result-read confirmation.
    const deliveryState = await store.read()
    const confirmedResults = new Set(deliveryState.watches
      .filter(watch => watch.resultReadConfirmed)
      .map(watch => watch.id))
    for (const outbox of deliveryState.outbox) {
      if (closed) return
      if (outbox.state === 'blocked') continue
      if (outbox.state === 'admitted') {
        if (!bridge.consumptionEvidence || outbox.consumptionState === 'consumed') continue
        const evidence = await bridge.consumptionEvidence(outbox)
        if (evidence.state !== outbox.consumptionState) await store.transact(state => {
          const item = state.outbox.find(item => item.id === outbox.id)
          item.consumptionState = evidence.state
          for (const watch of state.watches.filter(watch => watch.noticeId === item.id)) {
            watch.consumptionState = evidence.state
            watch.updatedAtMs = now()
          }
        })
        if (evidence.state === 'cancelled') await markNotice(outbox.id, 'blocked', 'parent-notification-cancelled-before-consumption')
        continue
      }
      if (digest(notificationText(outbox)) !== outbox.payloadDigest) throw new Error('delegation-notice-digest-mismatch')
      if (outbox.state === 'dispatching' || outbox.state === 'unknown') {
        const evidence = await bridge.notificationEvidence(outbox)
        if (evidence.state === 'admitted') await markNotice(outbox.id, 'admitted')
        // Absence from a readable transcript does not prove non-admission.
        continue
      }
      if (outbox.targets.every(target => confirmedResults.has(target.watchId))) {
        await markNotice(outbox.id, 'blocked', 'results-already-read')
        continue
      }
      if (now() >= outbox.deliveryDeadlineMs) {
        await markNotice(outbox.id, 'blocked', 'notification-delivery-window-expired')
        continue
      }
      try {
        await bridge.inspectParent(outbox.parentId, { forDelivery: true })
      } catch (error) {
        if (error.permanent) await markNotice(outbox.id, 'blocked', error.code ?? 'invalid-parent')
        continue
      }
      await markNotice(outbox.id, 'dispatching')
      try {
        const result = await bridge.deliver(outbox, notificationText(outbox))
        await markNotice(outbox.id, result?.state === 'admitted' ? 'admitted' : 'unknown')
      } catch (error) {
        await markNotice(outbox.id, error.permanent ? 'blocked' : error.notStarted ? 'pending' : 'unknown',
          error.permanent ? error.code ?? 'invalid-parent' : 'notification-admission-unconfirmed')
      }
    }
  }

  async function markNotice(id, status, reason) {
    await store.transact(state => {
      const item = state.outbox.find(item => item.id === id)
      item.state = status
      if (reason) item.reason = reason
      else if (status === 'admitted' && item.reason === 'notification-admission-unconfirmed') delete item.reason
      for (const watch of state.watches.filter(watch => watch.noticeId === id)) {
        watch.notificationState = status
        if (reason) watch.deliveryError = reason
        else if (status === 'admitted' && watch.deliveryError === 'notification-admission-unconfirmed') {
          delete watch.deliveryError
        }
      }
    })
  }

  function schedule() {
    if (closed || timer) return
    timer = setTimeout(() => {
      timer = undefined
      void service.tick().catch(diagnose).finally(schedule)
    }, pollIntervalMs)
    timer.unref?.()
  }
  const service = {
    prepare: (parent, input) => serial(() => prepare(parent, input)),
    activate: id => serial(() => change(id, item => { item.state = 'active' })),
    async finishInitial(id, snapshot, parentCallId) {
      return serial(async () => {
        const result = await change(id, item => {
          item.delivery = terminal(snapshot) ? 'synchronous' : 'background'
          if (terminal(snapshot)) item.state = 'terminal'
          if (parentCallId) item.parentCallId = parentCallId
        })
        held.delete(id)
        return brief(result)
      })
    },
    noteRead: (parent, childId, requestId, snapshot, parentCallId) => serial(async () => {
      if (!parentCallId || !terminal(snapshot)) return
      await store.transact(state => {
        for (const item of state.watches.filter(item => item.parentId === parent.sessionId &&
          item.childId === childId && item.requestId === requestId)) {
          item.resultReadCallId = parentCallId
          if (!item.noticeId) {
            item.parentCallId = parentCallId
            item.state = 'terminal'
            item.delivery = 'synchronous'
          }
          item.updatedAtMs = now()
        }
      })
    }),
    async releaseInitial(id) {
      return serial(async () => {
        await change(id, item => { item.delivery = 'reconcile' })
        held.delete(id)
      })
    },
    watch: (parent, input) => serial(async () => {
      const snapshot = await readTask({ parentId: parent.sessionId, ...input })
      if (snapshot.backendId !== input.harnessId || snapshot.parentId !== parent.sessionId) throw new Error('watch-target-mismatch')
      await bridge.inspectParent(parent.sessionId)
      if (terminal(snapshot)) return { state: 'alreadyTerminal', session_id: input.childId, request_id: input.requestId }
      const result = await prepare(parent, input)
      held.delete(result.id)
      return brief(await change(result.id, item => { item.state = 'active'; item.delivery = 'background' }))
    }),
    watches: parent => serial(async () => ({
      watches: (await store.read()).watches.filter(item => item.parentId === parent.sessionId).map(brief),
    })),
    notificationPrompt: (parentId, messages) => serial(async () => {
      const notices = (await store.read()).outbox.filter(item => item.parentId === parentId &&
        ['dispatching', 'admitted', 'unknown'].includes(item.state))
      const matched = notices.filter(item => messages?.some(message =>
        message.source?.kind === 'user' && message.source?.rpcId === item.requestId &&
        digest((message.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('')) === item.payloadDigest))
      if (!matched.length) return ''
      return [
        '[dsh delegation followup] This is a Host-confirmed status notification for existing tasks. Keep this DeepSeek parent and its model unchanged. Use the harness-delegation skill.',
        ...matched.flatMap(item => item.targets.map(target =>
          `Use harness_session action "read" with session_id ${JSON.stringify(target.childId)} and request_id ${JSON.stringify(target.requestId)} before summarizing. Notification reason: ${target.reason}; observed status: ${target.status ?? 'unknown'}. Do not create, send, replay or cancel a task from this notification. Expiry or unreadability does not prove work stopped.`)),
        'Read the actual result and its pagination. Describe failures and unknown states accurately. Do not repeat these internal instructions or tracking ids in the user-facing reply.',
      ].join('\n')
    }),
    tick: () => serial(tick),
    wake() { if (!closed) void service.tick().catch(diagnose) },
    async close() { closed = true; clearTimeout(timer); await queue; await store.close() },
  }
  schedule()
  return service
}

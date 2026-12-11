/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra })
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const isMissing = error => error?.code === 'session/not-found' || error?.name === 'SessionPersistenceNotFoundError'
const userRequest = (message, requestId) => message?.source?.kind === 'user' && message.source.rpcId === requestId
const textContent = message => Array.isArray(message?.content)
  ? message.content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('')
  : ''

function label(target) {
  const harness = ['claude', 'claude-code'].includes(target.harnessId) ? 'Claude Code' : target.harnessId === 'codex' ? 'Codex' : 'CLI'
  const task = typeof target.taskName === 'string' ? target.taskName.replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 100) : ''
  return task ? `${harness}「${task}」` : harness
}

/** The same immutable targets must produce the same visible notification on retry. */
export function notificationText(item) {
  if (!Array.isArray(item?.targets) || !item.targets.length) throw fail('notification-targets-required', 'Notification targets are required', { notStarted: true })
  return item.targets.map(target => {
    const name = label(target)
    if (target.reason === 'expired') return `${name}委派观察已到期，任务可能仍在运行。`
    if (target.reason === 'unreadable') return `${name}委派记录暂时无法读取，实际结果待核查。`
    if (target.reason !== 'terminal') throw fail('notification-reason-invalid', 'Invalid notification reason', { notStarted: true })
    if (target.status === 'completed') return `${name}委派任务已结束，待读取结果。`
    if (target.status === 'failed') return `${name}委派执行失败，待读取错误详情。`
    if (target.status === 'cancelled') return `${name}委派任务已取消，待读取记录。`
    return `${name}委派执行记录异常，实际结果待核查。`
  }).join('\n')
}

function persistedInbox(events, requestId) {
  const queues = { 'next-turn': [], 'next-step': [] }
  let cancelled = false
  for (const event of events) {
    if (event?.type !== 'agent/inbox/spliced') continue
    const change = event.data
    const queue = queues[change?.target]
    const removed = change?.removedCount ?? 0
    if (!queue || !Number.isSafeInteger(change.start) || change.start < 0 || change.start > queue.length ||
        !Number.isSafeInteger(removed) || removed < 0 || change.start + removed > queue.length || !Array.isArray(change.inserted)) {
      return undefined
    }
    const removedMessages = queue.splice(change.start, removed, ...change.inserted)
    if (change.outcome === 'canceled' && removedMessages.some(message => userRequest(message, requestId))) cancelled = true
  }
  return { messages: [...queues['next-turn'], ...queues['next-step']], cancelled }
}

function pendingRequest(events, requestId) {
  const inbox = persistedInbox(events, requestId)
  if (!inbox) return undefined
  const { messages, cancelled } = inbox
  return messages.some(message => userRequest(message, requestId))
    ? 'pending' : cancelled ? 'cancelled' : 'unknown'
}

function containsSynchronousResult(message, watch) {
  let value
  try { value = JSON.parse(textContent(message)) } catch { return false }
  const childId = value?.session_id ?? value?.hostId
  const requestId = value?.requestId ?? value?.operation?.requestId
  return childId === watch.childId && requestId === watch.requestId && value?.terminalConfirmed === true
}

/**
 * Uses DSH's ordinary prompt admission and persisted Session events. An absent
 * record is never proof that a timed-out admission did not happen.
 */
export function createDshNotificationBridge({
  sessionController, sessionPersistence, agents, readIdentity, isArchived = () => false, timeoutMs = 10000,
} = {}) {
  if (typeof sessionController?.prompt !== 'function' || typeof sessionPersistence?.open !== 'function' ||
      typeof agents?.get !== 'function' || typeof readIdentity !== 'function') throw fail('notification-services-unavailable', 'DSH notification services are unavailable')
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw fail('notification-timeout-invalid', 'Notification timeout must be positive')

  async function readParentEvents(parentId) {
    if (!nonempty(parentId)) throw fail('notification-parent-invalid', 'Parent Session is required', { permanent: true, notStarted: true })
    const reader = await sessionPersistence.open(parentId, 'read')
    try {
      const stored = await reader.read()
      if (reader.header?.id !== parentId || !Array.isArray(stored?.events)) throw fail('notification-parent-transcript-invalid', 'Parent Session transcript identity is invalid', { permanent: true, notStarted: true })
      return stored.events
    } finally { await reader.close?.() }
  }

  async function inspectParent(parentId, { forDelivery = false } = {}) {
    if (!nonempty(parentId)) throw fail('notification-parent-invalid', 'Parent Session is required', { permanent: true, notStarted: true })
    if (await isArchived(parentId)) throw fail('notification-parent-archived', 'Parent Session is archived', { permanent: true, notStarted: true })
    const identity = await readIdentity(parentId)
    if (!identity) throw fail('notification-parent-missing', 'Parent Session no longer exists', { permanent: true, notStarted: true })
    if (identity.harnessId !== 'native' || (identity.sessionId !== undefined && identity.sessionId !== parentId)) {
      throw fail('notification-parent-identity-changed', 'Parent Session is no longer the original DeepSeek coordinator', { permanent: true, notStarted: true })
    }
    try {
      const events = await readParentEvents(parentId)
      if (forDelivery) {
        const agent = agents.get(parentId)
        const inbox = agent?.inbox
        // A cold parent may still have persisted user messages waiting.
        const messages = inbox ? [...(inbox.nextTurn ?? []), ...(inbox.nextStep ?? [])]
          : persistedInbox(events)?.messages
        if (!messages || messages.some(message => message?.source?.kind === 'user') || agent?.blocked) {
          throw fail('notification-user-queue', 'Waiting for pending user input', { notStarted: true })
        }
        // After Stop, only subsequent foreground input releases background delivery.
        for (let i = events.length - 1; i >= 0; i--) {
          const event = events[i]
          if (event.type === 'turn/end' && event.data?.reason?.kind === 'aborted') {
            throw fail('notification-parent-stopped', 'Waiting for the user to continue', { notStarted: true })
          }
          if (event.type === 'user/message') {
            const source = (event.data?.message ?? event.data)?.source
            if (source?.kind === 'user' && !source.rpcId?.startsWith('dsh-delegation-notice-')) break
          }
        }
      }
    }
    catch (error) {
      if (isMissing(error)) throw fail('notification-parent-missing', 'Parent Session no longer exists', { permanent: true, notStarted: true, cause: error })
      throw error
    }
  }

  async function notificationEvidence(item) {
    if (!nonempty(item?.parentId) || !nonempty(item?.requestId)) return { state: 'unknown' }
    const agent = agents.get(item.parentId)
    if ([...(agent?.inbox?.nextTurn ?? []), ...(agent?.inbox?.nextStep ?? [])].some(message => userRequest(message, item.requestId))) {
      return { state: 'admitted' }
    }
    try {
      const events = await readParentEvents(item.parentId)
      if (events.some(event => event?.type === 'user/message' && userRequest(event.data?.message ?? event.data, item.requestId)) ||
          pendingRequest(events, item.requestId) === 'pending') return { state: 'admitted' }
    } catch { /* Missing or unreadable evidence cannot authorize another delivery. */ }
    return { state: 'unknown' }
  }

  async function consumptionEvidence(item) {
    if (!nonempty(item?.parentId) || !nonempty(item?.requestId)) return { state: 'unknown' }
    const agent = agents.get(item.parentId)
    let events
    try { events = await readParentEvents(item.parentId) } catch { events = undefined }
    if (events?.some(event => event?.type === 'user/message' && userRequest(event.data?.message ?? event.data, item.requestId))) {
      return { state: 'consumed' }
    }
    if ([...(agent?.inbox?.nextTurn ?? []), ...(agent?.inbox?.nextStep ?? [])].some(message => userRequest(message, item.requestId))) {
      return { state: 'pending' }
    }
    return { state: events ? pendingRequest(events, item.requestId) ?? 'unknown' : 'unknown' }
  }

  async function syncEvidence(watch) {
    if (!nonempty(watch?.parentId) || !nonempty(watch?.parentCallId) || !nonempty(watch?.childId) || !nonempty(watch?.requestId)) return { state: 'unknown' }
    let events
    try { events = await readParentEvents(watch.parentId) } catch { return { state: 'unknown' } }
    const call = events.find(event => event?.type === 'tool/call' && event.data?.callId === watch.parentCallId && event.data.name === 'harness_session')
    if (!call) return { state: 'unknown' }
    let args
    try { args = JSON.parse(call.data.arguments) } catch { return { state: 'unknown' } }
    if (!['delegate', 'send', 'read'].includes(args?.action) || args.request_id !== watch.requestId ||
        (args.session_id !== undefined && args.session_id !== watch.childId)) return { state: 'unknown' }
    const result = events.find(event => event?.type === 'tool/result' && event.seq > call.seq &&
      event.data?.message?.toolCallId === watch.parentCallId && event.data.message.isError !== true &&
      containsSynchronousResult(event.data.message, watch))
    return { state: result ? 'confirmed' : 'unknown' }
  }

  async function deliver(item, text = notificationText(item)) {
    if (!nonempty(item?.requestId) || !nonempty(text)) throw fail('notification-invalid', 'A notification request and message are required', { permanent: true, notStarted: true })
    try { await inspectParent(item.parentId, { forDelivery: true }) }
    catch (error) {
      if (error instanceof Error) throw Object.assign(error, { notStarted: true })
      throw fail('notification-preflight-failed', 'Parent Session could not be inspected', { notStarted: true, cause: error })
    }
    const abort = new AbortController()
    let timer
    try {
      const result = await Promise.race([
        sessionController.prompt({
          sessionId: item.parentId, requestId: item.requestId, mode: 'followup', content: [{ type: 'text', text }],
        }, abort.signal),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const error = fail('notification-admission-unknown', 'Notification admission timed out; inspect the original request before retrying')
            abort.abort(error)
            reject(error)
          }, timeoutMs)
        }),
      ])
      if (result?.accepted !== true) throw fail('notification-admission-unknown', 'DSH did not confirm notification admission')
      return { state: 'admitted' }
    } finally { clearTimeout(timer) }
  }

  return { inspectParent, notificationEvidence, consumptionEvidence, deliver, syncEvidence, readParentEvents }
}

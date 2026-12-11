/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const textFromContent = content => Array.isArray(content)
  ? content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('')
  : ''

const assistantText = event => textFromContent(event?.data?.message?.content)
const isNotFound = error => /not[- ]found|session\/not-found/i.test(String(error?.code ?? error?.message ?? error))
const hashText = text => createHash('sha256').update(text).digest('hex')
const clone = value => structuredClone(value)
const fail = code => Object.assign(new Error(code), { code })
const stableJson = value => Array.isArray(value)
  ? `[${value.map(stableJson).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
    : JSON.stringify(value)

function requestEventFor(events, requestId) {
  if (requestId === undefined) return undefined
  return events.find(event => event?.type === 'user/message' && (
    event.data?.source?.rpcId === requestId || event.data?.message?.source?.rpcId === requestId
  ))
}

function turnStartFor(events, requestEvent) {
  if (!requestEvent) return undefined
  let start
  for (const event of events) {
    if (event.seq > requestEvent.seq) break
    if (event.type === 'turn/start') start = event
  }
  return start?.data?.turn
}

function outcomeFor(events, turn) {
  if (turn === undefined) return undefined
  const end = [...events].reverse().find(event => event?.type === 'turn/end' && event.data?.turn === turn)
  if (!end) return undefined
  const assistant = [...events].reverse().find(event => event?.type === 'assistant/message' && event.data?.turn === turn)
  const reason = end.data?.reason
  const status = reason?.kind === 'completed' ? 'completed'
    : reason?.kind === 'error' ? (reason.error?.code === 'UNKNOWN' ? 'unknown' : 'failed')
      : reason?.kind === 'aborted' ? 'cancelled' : 'unknown'
  return { status, text: assistant ? assistantText(assistant) : '', turn, endSeq: end.seq,
    ...(reason?.kind === 'error' ? { dshError: reason.error?.message ?? 'Harness turn error' } : {}) }
}

// DSH records approvals without a turn field; scope their ID pairs to the
// latest open turn. A stale log alone cannot prove a human is still awaited.
function interactionState(events, start) {
  const approvals = new Set()
  const questions = new Set()
  for (let index = start; index < events.length; index++) {
    const event = events[index]
    if (event.type === 'approval/asked' && typeof event.data?.id === 'string') approvals.add(event.data.id)
    else if (event.type === 'approval/decided') approvals.delete(event.data?.id)
    else if (event.type === 'tool/call' && event.data?.name === 'ask_user_question' &&
        typeof event.data.callId === 'string') questions.add(event.data.callId)
    else if (event.type === 'tool/result') questions.delete(event.data?.message?.toolCallId)
  }
  return approvals.size ? 'waiting-approval' : questions.size ? 'waiting-answer' : 'running'
}

/**
 * Bridge the delegation tool to ordinary DSH Sessions. The session transcript
 * stays in DSH storage; this journal stores ownership and request hashes only.
 */
export function createVisibleHarnessController({ sessionController, sessionPersistence, agents, harnesses, storageFile, workspaceRegistry, assertTargetAvailable } = {}) {
  if (!sessionController || typeof sessionController.create !== 'function' || typeof sessionController.prompt !== 'function') return undefined
  if (!sessionPersistence || typeof sessionPersistence.open !== 'function') return undefined
  if (!agents || typeof agents.get !== 'function') return undefined

  const sessions = new Map()
  const createTasks = new Map()
  const sendTasks = new Map()
  let writeChain = Promise.resolve()
  const key = (parentId, requestId) => `${parentId}\u0000${requestId}`

  const loaded = (async () => {
    if (!storageFile) return
    let document
    try { document = JSON.parse(await readFile(storageFile, 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') return; throw error }
    if (document?.version !== 1 || !Array.isArray(document.sessions)) throw fail('invalid-visible-journal')
    for (const row of document.sessions) {
      if (!row || typeof row.sessionId !== 'string' || typeof row.parentId !== 'string' ||
          typeof row.harness !== 'string' || typeof row.cwd !== 'string' || sessions.has(row.sessionId)) {
        throw fail('invalid-visible-journal')
      }
      const requests = new Map()
      for (const request of row.requests ?? []) {
        if (!request || typeof request.requestId !== 'string' || typeof request.textHash !== 'string' ||
            !['reserved', 'settled', 'unknown'].includes(request.state) || requests.has(request.requestId)) {
          throw fail('invalid-visible-journal')
        }
        // A reservation that survived a process restart has an unknown
        // admission outcome; never replay that prompt automatically.
        requests.set(request.requestId, { ...request, state: request.state === 'reserved' ? 'unknown' : request.state })
      }
      sessions.set(row.sessionId, {
        parentId: row.parentId,
        harness: row.harness,
        cwd: row.cwd,
        createRequestId: row.createRequestId,
        requestedSessionId: row.requestedSessionId ?? row.sessionId,
        createState: row.createState ?? 'settled',
        taskName: row.taskName,
        workspaceId: row.workspaceId,
        createdAtMs: row.createdAtMs,
        updatedAtMs: row.updatedAtMs,
        requests,
      })
    }
  })()

  const persist = () => {
    if (!storageFile) return Promise.resolve()
    const document = {
      version: 1,
      sessions: [...sessions].map(([sessionId, record]) => ({
        sessionId, parentId: record.parentId, harness: record.harness, cwd: record.cwd,
        ...(record.createRequestId === undefined ? {} : { createRequestId: record.createRequestId }),
        ...(record.requestedSessionId === undefined ? {} : { requestedSessionId: record.requestedSessionId }),
        ...(record.createState === undefined ? {} : { createState: record.createState }),
        ...(record.taskName === undefined ? {} : { taskName: record.taskName }),
        ...(record.workspaceId === undefined ? {} : { workspaceId: record.workspaceId }),
        ...(record.createdAtMs === undefined ? {} : { createdAtMs: record.createdAtMs }),
        ...(record.updatedAtMs === undefined ? {} : { updatedAtMs: record.updatedAtMs }),
        requests: [...record.requests].map(([requestId, request]) => ({ requestId, ...request })),
      })),
    }
    const operation = writeChain.then(async () => {
      await mkdir(dirname(storageFile), { recursive: true })
      const temporary = join(dirname(storageFile), `.${randomUUID()}.tmp`)
      const file = await open(temporary, 'wx')
      try { await file.writeFile(JSON.stringify(document)); await file.sync() }
      finally { await file.close() }
      await rename(temporary, storageFile)
    })
    writeChain = operation.then(() => undefined, () => undefined)
    return operation
  }

  const assertOwned = (parentId, sessionId) => {
    const record = sessions.get(sessionId)
    if (record?.parentId !== parentId) throw fail('not-owned')
    return record
  }

  async function readEvents(sessionId) {
    const reader = await sessionPersistence.open(sessionId, 'read')
    try { return await reader.read() }
    finally { await reader.close?.() }
  }

  async function snapshot(parentId, sessionId, requestId) {
    const record = assertOwned(parentId, sessionId)
    const read = await readEvents(sessionId)
    const events = Array.isArray(read?.events) ? read.events : []
    const operation = requestId === undefined ? undefined : record.requests.get(requestId)
    const requestEvent = requestEventFor(events, requestId)
    const agent = agents.get(sessionId)
    const running = agent?.status === 'running' || Boolean(agent?.activity)
    const turn = turnStartFor(events, requestEvent)
    const outcome = outcomeFor(events, turn)
    if (operation && outcome && operation.state !== 'settled') {
      operation.state = 'settled'
      operation.turn = turn
      operation.outcome = outcome
      operation.updatedAtMs = Date.now()
      await persist()
    } else if (operation?.state === 'unknown' && requestEvent) {
      operation.state = 'reserved'
      operation.turn = turn
      await persist()
    } else if (operation?.state === 'reserved' && !requestEvent && !running) {
      operation.state = 'unknown'
      await persist()
    }
    const latestTurn = events.findLast(event => event?.type === 'turn/start')?.data?.turn
    const assistant = requestId === undefined
      ? events.findLast(event => event?.type === 'assistant/message' && event.data?.turn === latestTurn)
      : turn === undefined ? undefined : events.filter(event => event?.type === 'assistant/message' && event.data?.turn === turn).at(-1)
    const latestOutcome = requestId === undefined
      ? outcomeFor(events, latestTurn)
      : undefined
    // Cached journal outcomes cannot prove a turn is still durably readable.
    const confirmedOutcome = outcome ?? latestOutcome
    const blocked = Boolean(agent?.blocked)
    let state = operation?.state ?? (running ? 'running' : 'ready')
    if (operation?.state === 'settled' && !confirmedOutcome) state = 'unknown'
    if (confirmedOutcome) state = confirmedOutcome.status === 'failed' ? 'failed'
      : confirmedOutcome.status === 'completed' ? 'settled'
        : confirmedOutcome.status === 'cancelled' ? 'cancelled' : 'unknown'
    if (blocked) state = 'failed'
    const text = confirmedOutcome?.text ?? (assistant ? assistantText(assistant) : '')
    return {
      hostId: sessionId,
      session_id: sessionId,
      nativeRef: null,
      backendId: record.harness,
      parentId,
      cwd: read?.header?.cwd ?? record.cwd,
      state,
      executionStatus: running ? 'running' : state,
      terminalConfirmed: Boolean(confirmedOutcome),
      ...(record.taskName ? { taskName: record.taskName } : {}),
      operation: operation ? {
        requestId,
        state,
        accepted: true,
        ...(confirmedOutcome ? { outcome: confirmedOutcome } : {}),
      } : null,
      ...(text ? { text } : {}),
      ...(confirmedOutcome ? { lastOutcome: confirmedOutcome } : {}),
      ...(blocked ? { error: String(agent.blocked?.message ?? agent.blocked) } : {}),
      visibleSession: true,
    }
  }

  async function waitForIdle(sessionId, waitMs, signal) {
    const agent = agents.get(sessionId)
    if (!agent?.whenIdle || waitMs <= 0) return false
    const wait = agent.whenIdle()
    let timer
    let onAbort
    try {
      await Promise.race([
        wait,
        new Promise((resolve, reject) => {
          timer = setTimeout(resolve, waitMs)
          onAbort = () => reject(signal?.reason ?? new Error('aborted'))
          signal?.addEventListener('abort', onAbort, { once: true })
        }),
      ])
      return true
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  async function createReserved(parent, record, requestedId) {
    await persist()
    try {
      const result = await sessionController.create({
        sessionId: requestedId,
        ...(record.workspaceId ? { workspaceId: record.workspaceId } : { cwd: record.cwd }),
        agentPreset: `local-harness/${record.harness}`,
      })
      const sessionId = result?.sessionId ?? requestedId
      if (sessionId !== requestedId) sessions.delete(requestedId)
      record.createState = 'settled'
      record.updatedAtMs = Date.now()
      sessions.set(sessionId, record)
      await persist()
      let titleWarning
      if (record.taskName && typeof sessionController.rename === 'function') {
        try { await sessionController.rename({ sessionId, title: record.taskName }) }
        catch { titleWarning = 'Task was created, but its display title could not be updated' }
      }
      return {
        hostId: sessionId,
        session_id: sessionId,
        nativeRef: null,
        backendId: record.harness,
        state: 'ready',
        cwd: record.cwd,
        permission: parent.permission,
        visibleSession: true,
        agentPreset: result?.agentPreset ?? `local-harness/${record.harness}`,
        ...(record.taskName ? { taskName: record.taskName } : {}),
        ...(titleWarning ? { titleWarning } : {}),
      }
    } catch (error) {
      record.createState = 'unknown'
      await persist()
      throw error
    }
  }

  return {
    available: true,
    async create(parent, { requestId, harness = 'codex', cwd, taskName }) {
      await loaded
      if (!harnesses?.includes(harness)) throw fail('harness-unavailable')
      if (typeof requestId !== 'string' || !requestId) throw fail('request-required')
      if (taskName !== undefined && (typeof taskName !== 'string' || !taskName.trim() ||
          taskName.length > 80 || /[\r\n\u0000-\u001f]/u.test(taskName))) throw fail('invalid-task-name')
      taskName = taskName?.trim()
      const createKey = key(parent.sessionId, requestId)
      const fingerprint = stableJson({ harness, cwd })
      const inFlight = createTasks.get(createKey)
      if (inFlight) {
        if (inFlight.fingerprint !== fingerprint) throw fail('request-conflict')
        return clone(await inFlight.task)
      }
      const prior = [...sessions.entries()].find(([, record]) => record.parentId === parent.sessionId && record.createRequestId === requestId)
      if (prior) {
        let [sessionId, record] = prior
        if (record.harness !== harness || record.cwd !== cwd) throw fail('request-conflict')
        if (record.createState !== 'settled') {
          try {
            await readEvents(record.requestedSessionId)
            if (record.requestedSessionId !== sessionId) sessions.delete(sessionId)
            sessionId = record.requestedSessionId
            record.createState = 'settled'
            sessions.set(sessionId, record)
            await persist()
          } catch (error) {
            if (!isNotFound(error) || record.createState === 'unknown') throw fail('unknown-create-outcome')
            const task = createReserved(parent, record, record.requestedSessionId)
            const operation = { task, fingerprint }
            createTasks.set(createKey, operation)
            try { return clone(await task) }
            finally { if (createTasks.get(createKey) === operation) createTasks.delete(createKey) }
          }
        }
        return clone({ hostId: sessionId, session_id: sessionId, nativeRef: null, backendId: harness, state: 'ready', cwd, permission: parent.permission, visibleSession: true, agentPreset: `local-harness/${harness}` })
      }
      const task = (async () => {
        // Definite local prerequisites fail before any durable reservation. A
        // duplicate/recovery above stays readable even if a CLI was uninstalled.
        await assertTargetAvailable?.(harness)
        const requestedId = `dsh-${harness}-${randomUUID()}`
        const workspaces = workspaceRegistry?.list?.() ?? []
        const members = workspaces.filter(workspace => workspace.sessionIds.includes(parent.sessionId))
        const candidates = members.length ? members : workspaces.filter(workspace => workspace.path === cwd)
        const workspaceId = candidates.length === 1 && candidates[0].path === cwd ? candidates[0].id : undefined
        const record = { parentId: parent.sessionId, harness, cwd, taskName, workspaceId,
          createdAtMs: Date.now(), updatedAtMs: Date.now(),
          createRequestId: requestId, requestedSessionId: requestedId, createState: 'reserved', requests: new Map() }
        sessions.set(requestedId, record)
        return createReserved(parent, record, requestedId)
      })()
      const operation = { task, fingerprint }
      createTasks.set(createKey, operation)
      try { return clone(await task) }
      finally { if (createTasks.get(createKey) === operation) createTasks.delete(createKey) }
    },
    async send(parent, sessionId, { requestId, text, attachments = [], signal }) {
      await loaded
      const promptSignal = signal ?? new AbortController().signal
      if (typeof promptSignal.throwIfAborted !== 'function') throw new TypeError('send requires an AbortSignal')
      promptSignal.throwIfAborted()
      const record = assertOwned(parent.sessionId, sessionId)
      if (typeof requestId !== 'string' || !requestId || typeof text !== 'string' ||
          !Array.isArray(attachments) || attachments.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
        throw fail('request-required')
      }
      const promptFiles = attachments.map(item => clone(item))
      const textHash = hashText(stableJson({ text, attachments: promptFiles }))
      const sendKey = key(sessionId, requestId)
      const inFlight = sendTasks.get(sendKey)
      if (inFlight) {
        if (inFlight.textHash !== textHash) throw fail('request-conflict')
        return clone(await inFlight.task)
      }
      const prior = record.requests.get(requestId)
      if (prior) {
        if (prior.textHash !== textHash) throw fail('request-conflict')
        const current = await snapshot(parent.sessionId, sessionId, requestId)
        if (current.operation?.state === 'unknown') throw fail('unknown-outcome')
        return { hostId: sessionId, session_id: sessionId, requestId, state: current.operation?.state ?? prior.state, duplicate: true, visibleSession: true }
      }
      const task = (async () => {
        await assertTargetAvailable?.(record.harness)
        promptSignal.throwIfAborted()
        const active = [...record.requests.values()].find(request => request.state === 'reserved')
        if (active) throw fail('busy')
        if ([...record.requests.values()].some(request => request.state === 'unknown')) throw fail('unknown-outcome')
        const operation = { textHash, state: 'reserved', createdAtMs: Date.now(), updatedAtMs: Date.now() }
        record.requests.set(requestId, operation)
        await persist()
        let dispatched = false
        try {
          promptSignal.throwIfAborted()
          dispatched = true
          await sessionController.prompt({
            sessionId,
            requestId,
            content: [{ type: 'text', text }, ...promptFiles.map(attachment => ({ type: 'file', attachment }))],
            mode: 'followup',
          }, promptSignal)
        } catch (error) {
          if (dispatched) operation.state = 'unknown'
          else record.requests.delete(requestId)
          await persist()
          throw error
        }
        return { hostId: sessionId, session_id: sessionId, requestId, state: 'reserved', duplicate: false, visibleSession: true }
      })()
      const operation = { task, textHash }
      sendTasks.set(sendKey, operation)
      try { return clone(await task) }
      finally { if (sendTasks.get(sendKey) === operation) sendTasks.delete(sendKey) }
    },
    async read(parent, sessionId, { requestId, waitMs = 0, signal } = {}) {
      await loaded
      const record = assertOwned(parent.sessionId, sessionId)
      if (requestId !== undefined && !record.requests.has(requestId)) throw fail('request-not-found')
      await waitForIdle(sessionId, waitMs, signal)
      return snapshot(parent.sessionId, sessionId, requestId)
    },
    async list(parent) {
      await loaded
      const items = []
      for (const [sessionId, record] of sessions) {
        if (record.parentId === parent.sessionId && record.createState === 'settled') {
          items.push(await snapshot(parent.sessionId, sessionId))
        }
      }
      return items
    },
    // Owner management metadata only. Unlike read(), this never reconciles or
    // writes the journal, and never returns prompts, results or native secrets.
    async inspectSessions({ offset = 0, limit = 20, summary = false } = {}) {
      if (!Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isSafeInteger(limit) || limit < 1 || limit > 1000 ||
          typeof summary !== 'boolean') throw fail('invalid-pagination')
      await loaded
      if (summary) return { items: [], total: sessions.size, nextOffset: null, source: 'delegations' }
      const records = [...sessions].sort(([leftId, left], [rightId, right]) =>
        (right.updatedAtMs ?? right.createdAtMs ?? 0) - (left.updatedAtMs ?? left.createdAtMs ?? 0) ||
        leftId.localeCompare(rightId))
      const items = []
      for (const [sessionId, record] of records.slice(offset, offset + limit)) {
        const agent = agents.get(sessionId)
        let state = 'unknown', readable = false
        try {
          const { events = [] } = await readEvents(sessionId)
          readable = true
          const latest = [...record.requests.keys()].at(-1)
          const admitted = latest === undefined || Boolean(requestEventFor(events, latest))
          const start = admitted ? events.findLastIndex(event => event.type === 'turn/start') : -1
          const turn = start < 0 ? undefined : events[start].data?.turn
          const end = turn === undefined ? undefined : [...events].reverse().find(event =>
            event.type === 'turn/end' && event.data?.turn === turn)
          const reason = end?.data?.reason
          if (agent?.blocked) state = 'failed'
          else if (agent?.status === 'running' || agent?.activity) {
            state = start >= 0 && !end ? interactionState(events, start) : 'running'
          }
          else if (reason?.kind === 'completed') state = 'completed'
          else if (reason?.kind === 'aborted') state = 'cancelled'
          else if (reason?.kind === 'error') state = reason.error?.code === 'UNKNOWN' ? 'unknown' : 'failed'
          else if (latest === undefined && turn === undefined && record.createState === 'settled') state = 'idle'
        } catch { /* Missing or unreadable history stays unknown, never healthy. */ }
        items.push({
          hostId: sessionId, backendId: record.harness, parentId: record.parentId,
          cwd: record.cwd, permission: 'inherit-dsh', attached: Boolean(agent),
          taskName: record.taskName ?? null, state, readable,
        })
      }
      return { items, total: records.length,
        nextOffset: offset + items.length < records.length ? offset + items.length : null,
        source: 'delegations' }
    },
    async cancel(parent, sessionId) {
      await loaded
      assertOwned(parent.sessionId, sessionId)
      await sessionController.cancel({ sessionId })
      return snapshot(parent.sessionId, sessionId)
    },
  }
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Durable, parent-owned native delegation without creating DSH Sessions. */
import { mkdir, readFile, open, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const PREFIX = 'dsh-delegation-v1'
const fail = code => { const error = new Error(code); error.code = code; throw error }
const string = value => typeof value === 'string' && value.length > 0
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)

function validateInteractionResponse(method, response) {
  if (!plainObject(response)) fail('invalid-interaction-response')
  let serialized
  try { serialized = JSON.stringify(response) } catch { fail('invalid-interaction-response') }
  if (typeof serialized !== 'string' || serialized.length > 65536) fail('invalid-interaction-response')

  if (method === 'item/commandExecution/requestApproval') {
    const keys = Object.keys(response)
    if (keys.length !== 1 || keys[0] !== 'decision' || !['accept', 'decline'].includes(response.decision)) {
      fail('invalid-interaction-response')
    }
    return response
  }
  if (method === 'item/tool/requestUserInput') {
    const keys = Object.keys(response)
    if (response.cancelled === true) {
      if (keys.length !== 2 || !keys.includes('answers') || !keys.includes('cancelled') || !plainObject(response.answers) || Object.keys(response.answers).length) fail('invalid-interaction-response')
      return { answers: {} }
    }
    if (keys.length !== 1 || keys[0] !== 'answers' || !plainObject(response.answers)) fail('invalid-interaction-response')
    if (Object.keys(response.answers).length === 0) return response
    for (const [questionId, answer] of Object.entries(response.answers)) {
      if (!string(questionId) || !plainObject(answer) || Object.keys(answer).some(key => key !== 'answers') || !Array.isArray(answer.answers) || answer.answers.some(value => typeof value !== 'string' || value.length > 32768)) fail('invalid-interaction-response')
    }
    return response
  }
  fail('unsupported-interaction')
}

/** One writer owns a directory. File sync precedes rename; directory fsync and cross-process locking are not provided. */
export class FileOperationJournal {
  constructor(directory) { this.directory = directory; this.path = join(directory, 'operations.json'); this.writes = Promise.resolve() }
  async load() {
    let data
    try { data = JSON.parse(await readFile(this.path, 'utf8')) }
    catch (error) { if (error.code === 'ENOENT') return { version: 1, sessions: [], turns: [] }; throw error }
    if (data?.version !== 1 || !Array.isArray(data.sessions) || !Array.isArray(data.turns)) fail('invalid-journal')
    const sessions = new Set(); const turns = new Set()
    for (const row of data.sessions) {
      if (!string(row.parentId) || !string(row.hostId) || sessions.has(row.hostId)) fail('invalid-journal')
      sessions.add(row.hostId)
    }
    for (const row of data.turns) {
      const key = JSON.stringify([row.hostId, row.requestId])
      if (!string(row.parentId) || !string(row.hostId) || !string(row.requestId) || !string(row.text) || !['reserved', 'settled', 'unknown'].includes(row.state) || turns.has(key)) fail('invalid-journal')
      if (row.state === 'settled' && (!row.outcome || !['completed', 'cancelled', 'failed'].includes(row.outcome.status) || typeof row.outcome.text !== 'string')) fail('invalid-journal')
      turns.add(key)
    }
    return data
  }
  async read() { await this.writes; return this.load() }
  transaction(update) {
    const operation = this.writes.then(async () => {
      const data = await this.load(); const result = update(data)
      await mkdir(this.directory, { recursive: true })
      const temporary = join(this.directory, `operations.${randomUUID()}.tmp`)
      const file = await open(temporary, 'wx')
      try { await file.writeFile(JSON.stringify(data)); await file.sync() } finally { await file.close() }
      await rename(temporary, this.path)
      return structuredClone(result)
    })
    this.writes = operation.then(() => undefined, () => undefined)
    return operation
  }
}

/** Caller supplies trusted parent authority; model arguments must never supply that first argument. */
export class DelegationController {
  constructor({ core, journal, policy }) { this.core = core; this.journal = journal; this.policy = policy; this.pending = new Map(); this.turnStarts = new Map(); this.admissions = Promise.resolve(); this.closing = false }
  stop() { this.closing = true }
  async quiesceAdmissions() { await this.admissions }
  async drain() { await this.admissions; await Promise.allSettled(this.pending.values()) }
  /** Timeout ends only this wait; cancellation of native execution is a separate action. */
  async wait(parent, id, requestId, { timeoutMs, signal }) {
    await this.owned(parent, id)
    signal?.throwIfAborted()
    const work = this.pending.get(id)
    if (work) {
      let timer; let onAbort
      try {
        await Promise.race([work, new Promise((resolve, reject) => {
          timer = setTimeout(resolve, timeoutMs)
          onAbort = () => reject(signal.reason)
          signal?.addEventListener('abort', onAbort, { once: true })
          if (signal?.aborted) onAbort()
        })])
      } finally { clearTimeout(timer); if (onAbort) signal?.removeEventListener('abort', onAbort) }
    }
    signal?.throwIfAborted()
    return this.read(parent, id, { requestId })
  }
  open() { if (this.closing) fail('closing'); if (this.reconfiguration) fail('reconfiguring') }
  /**
   * Acquire an exclusive, recoverable create/send barrier after earlier admissions.
   * Pending work is busy; any unsettled durable turn is conservatively unknown.
   * Await external edits OUTSIDE serialize, releasing in finally: dispose may itself
   * await quiesceAdmissions/drain. The synchronous, idempotent release only clears
   * this lease and never reopens a stopped controller. release.guard() synchronously
   * checks closing first, then lease ownership, immediately before an external write.
   * Read/list/cancel stay usable.
   */
  beginReconfiguration() {
    return this.serialize(async () => {
      if (this.pending.size) fail('busy')
      const data = await this.journal.read()
      // stop() is synchronous and can race the journal read while admissions wait.
      this.open()
      if (data.turns.some(row => row.state !== 'settled')) fail('unknown-outcome')
      const lease = Symbol('reconfiguration')
      this.reconfiguration = lease
      const release = () => { if (this.reconfiguration === lease) this.reconfiguration = undefined }
      release.guard = () => {
        if (this.closing) fail('closing')
        if (this.reconfiguration !== lease) fail('reconfiguring')
      }
      return release
    })
  }
  serialize(action) {
    const operation = this.admissions.then(() => { this.open(); return action() })
    this.admissions = operation.then(() => undefined, () => undefined)
    return operation
  }
  async owned(parent, id) {
    const record = await this.core.read(id)
    let identity
    try { identity = JSON.parse(record.requestId) } catch { fail('not-owned') }
    if (!Array.isArray(identity) || identity.length !== 3 || identity[0] !== PREFIX || identity[1] !== parent.sessionId) fail('not-owned')
    return record
  }
  async authorize(parent, record) {
    if (record && (record.cwd !== parent.cwd || (parent.permission === 'read-only' && record.permission !== 'read-only'))) fail('permission-denied')
    if (this.policy) await this.policy(parent, record)
  }
  summary(record) {
    let pendingInteractionCount = 0
    const start = this.turnStarts.get(record.hostId)
    if (record.state === 'running' && this.pending.has(record.hostId) && start !== undefined) {
      const events = record.events.slice(start)
      const answered = new Set(events.filter(event => event.type === 'host/interaction-response' && typeof event.data?.requestSequence === 'number').map(event => event.data.requestSequence))
      pendingInteractionCount = events.filter(event => event.type === 'server/request' && !answered.has(event.sequence) && typeof event.data?.requestId === 'string' && typeof event.data?.method === 'string' && event.data.params !== undefined).length
    }
    return { pendingInteractionCount, requiresHumanInteraction: pendingInteractionCount > 0, interactionResponseSupported: this.core.supportsInteractionResponse?.(record.hostId) === true, executionStatus: pendingInteractionCount > 0 ? 'awaiting-interaction' : record.state, hostId: record.hostId, nativeRef: record.nativeRef, backendId: record.backendId, state: record.state, cwd: record.cwd, permission: record.permission, source: record.source, lastOutcome: record.lastOutcome }
  }
  create(parent, input) {
    return this.serialize(async () => {
      await this.authorize(parent)
      const backendId = input.harness ?? 'codex'
      const record = await this.core.create({ backendId, requestId: JSON.stringify([PREFIX, parent.sessionId, input.requestId]), cwd: parent.cwd, permission: parent.permission, ...(input.model === undefined ? {} : { model: input.model }) })
      await this.journal.transaction(data => { if (!data.sessions.some(row => row.hostId === record.hostId)) data.sessions.push({ parentId: parent.sessionId, hostId: record.hostId }); return null })
      return this.summary(record)
    })
  }
  async list(parent) {
    const data = await this.journal.read(); const result = []
    for (const row of data.sessions.filter(row => row.parentId === parent.sessionId)) result.push(this.summary(await this.owned(parent, row.hostId)))
    return result
  }
  async read(parent, id, { requestId } = {}) {
    const record = await this.owned(parent, id); const data = await this.journal.read()
    const rows = data.turns.filter(row => row.hostId === id && row.parentId === parent.sessionId)
    const turn = requestId === undefined ? rows.at(-1) : rows.find(row => row.requestId === requestId)
    const operation = turn ? { requestId: turn.requestId, state: turn.state === 'reserved' && !this.pending.has(id) ? 'unknown' : turn.state, outcome: turn.outcome ?? null } : null
    return { ...this.summary(record), operation }
  }
  send(parent, id, input) {
    return this.serialize(async () => {
      const record = await this.owned(parent, id); await this.authorize(parent, record)
      const data = await this.journal.read()
      const previous = data.turns.find(row => row.hostId === id && row.requestId === input.requestId)
      if (previous) {
        if (previous.parentId !== parent.sessionId || previous.text !== input.text) fail('request-conflict')
        if (previous.state === 'unknown' || (previous.state === 'reserved' && !this.pending.has(id))) fail('unknown-outcome')
        return { hostId: id, requestId: input.requestId, state: previous.state, duplicate: true }
      }
      if (this.pending.has(id)) fail('busy')
      if (data.turns.some(row => row.hostId === id && row.state !== 'settled')) fail('unknown-outcome')
      if (record.state !== 'ready') fail('unknown-outcome')
      if (!this.core.isAttached(id)) await this.core.restore(id)
      await this.journal.transaction(document => { document.turns.push({ parentId: parent.sessionId, hostId: id, requestId: input.requestId, text: input.text, state: 'reserved' }); return null })
      this.turnStarts.set(id, record.events.length)
      const work = this.execute(id, input)
      this.pending.set(id, work)
      void work.finally(() => { this.pending.delete(id); this.turnStarts.delete(id) })
      return { hostId: id, requestId: input.requestId, state: 'reserved', duplicate: false }
    })
  }
  async execute(id, input) {
    try {
      const record = await this.core.send(id, { text: input.text })
      await this.journal.transaction(data => { const row = data.turns.find(turn => turn.hostId === id && turn.requestId === input.requestId); row.state = 'settled'; row.outcome = record.lastOutcome; return null })
    } catch (error) {
      // A retained reservation is itself fail-closed if this uncertain checkpoint cannot be saved.
      try { await this.journal.transaction(data => { data.turns.find(turn => turn.hostId === id && turn.requestId === input.requestId).state = 'unknown'; return null }) }
      catch (persistenceError) { this.lastBackgroundError = new AggregateError([error, persistenceError], 'Delegation outcome could not be persisted') }
    }
  }
  async cancel(parent, id) { await this.owned(parent, id); await this.core.cancel(id); return this.read(parent, id) }
  async respond(parent, id, { requestId, requestSequence, response }) {
    const record = await this.owned(parent, id)
    await this.authorize(parent, record)
    if (!this.pending.has(id) || record.state !== 'running' || this.turnStarts.get(id) === undefined) fail('unknown-outcome')
    if (!string(requestId) || !Number.isSafeInteger(requestSequence) || requestSequence <= this.turnStarts.get(id)) fail('request-conflict')
    const request = record.events.find(event => event.sequence === requestSequence)
    if (request?.type !== 'server/request' || !request.data || typeof request.data !== 'object' || Array.isArray(request.data) || request.data.requestId !== requestId) fail('request-conflict')
    const answered = record.events.some(event => event.type === 'host/interaction-response' && event.data && typeof event.data === 'object' && !Array.isArray(event.data) && event.data.requestSequence === requestSequence)
    if (answered) fail('request-conflict')
    const validated = validateInteractionResponse(request.data.method, response)
    await this.core.respond(id, requestId, validated, requestSequence)
    return this.read(parent, id)
  }
}

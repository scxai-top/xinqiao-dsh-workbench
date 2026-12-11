/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { SessionGate } from './gate.js'
import { fileChangeId, fileChangePathKey } from './file-changes.js'
import { CLI_CATALOG, cliDefinition, publicCli } from '../cli-catalog.js'
import { IdleRelease } from './idle-release.js'
import { validNativeImportId } from '../session-import-id.mjs'
import { sessionImportSources } from '../workbench-driver/harness-session-import.mjs'

export const EXTERNAL_PRESET_PREFIX = 'local-harness/'
export const NATIVE_HARNESS = 'native'
export const failure = (code, message, details = {}) => Object.assign(new Error(message), { code: `local-harness/${code}`, details })
const usageIntegerFields = [
  'inputTokens', 'outputTokens', 'cachedInputTokens', 'cacheWriteInputTokens',
  'totalTokens', 'contextUsedTokens', 'contextWindowTokens', 'timeToFirstOutputMs',
]
const usageNumberFields = ['totalCostUsd', 'outputTokensPerSecond']
const usageFields = new Set([...usageIntegerFields, ...usageNumberFields, 'costSource'])
const fileChangeStatuses = new Set(['inProgress', 'completed', 'failed', 'cancelled'])
const fileTurnStatuses = new Set(['running', 'completed', 'failed', 'cancelled'])
const maxFileChangeTurnBytes = 1_500_000
const maxFileChangeSessionBytes = 4_000_000

export class WorkbenchCore {
  constructor(ctx, { createScope, scopeOf, error = failure, selectionStore, importStore, usageStore, fileChangeStore }) {
    this.ctx = ctx
    this.createScope = createScope
    this.scopeOf = scopeOf
    this.error = error
    this.selectionStore = selectionStore
    this.importStore = importStore
    this.usageStore = usageStore
    this.fileChangeStore = fileChangeStore
    this.gate = new SessionGate()
    this.intent = new AsyncLocalStorage()
    this.adapters = new Map()
    this.knownExternal = new Map()
    this.handles = new Map()
    this.importTasks = new Map()
    this.blocked = new Map()
    this.replacingSessions = new WeakMap()
    this.stopping = false
    this.preflightLifetime = new AbortController()
    this.idleRelease = new IdleRelease({
      handles: () => this.handles,
      queue: this.gate,
      release: async (id, handle) => {
        const release = this.retainReplacement(handle.agent.session)
        try {
          await handle.releaseIdle()
          if (this.handles.get(id) === handle) this.handles.delete(id)
        } finally { release() }
      },
      failed: (id, error) => { this.blocked.set(id, error) },
    })
  }

  configureIdleRelease(settings) { this.idleRelease.configure(settings) }
  loadedSessions() { return this.idleRelease.list() }

  isReplacingSession(session) { return !this.stopping && this.replacingSessions.has(session) }

  retainReplacement(session) {
    this.replacingSessions.set(session, (this.replacingSessions.get(session) ?? 0) + 1)
    let active = true
    return () => {
      if (!active) return
      active = false
      const count = this.replacingSessions.get(session)
      if (count > 1) this.replacingSessions.set(session, count - 1)
      else this.replacingSessions.delete(session)
    }
  }

  async disposeReplacement(handle) {
    const release = this.retainReplacement(handle.agent.session)
    try { await handle.dispose() }
    finally { release() }
  }

  register(adapter) {
    if (!adapter || typeof adapter.id !== 'string' || !adapter.id || adapter.id === NATIVE_HARNESS ||
        typeof adapter.presetId !== 'string' || !adapter.presetId.startsWith(EXTERNAL_PRESET_PREFIX)) {
      throw this.error('adapter-invalid', 'An external adapter needs its own id and local-harness/ preset')
    }
    if (this.adapters.has(adapter.id) || [...this.adapters.values()].some(item => item.presetId === adapter.presetId)) {
      throw this.error('adapter-duplicate', 'Harness or preset already registered')
    }
    const record = { ...adapter, name: adapter.name ?? adapter.id }
    this.adapters.set(record.id, record)
    this.knownExternal.set(record.presetId, record.id)
    return () => { if (this.adapters.get(record.id) === record) this.adapters.delete(record.id) }
  }

  bindController(controller) {
    if (this.controller) throw this.error('controller-duplicate', 'Workbench controller already bound')
    this.controller = controller
    return () => { if (this.controller === controller) this.controller = undefined }
  }

  route(presetId) {
    const known = this.knownExternal.get(presetId)
    if (known) return known
    if (typeof presetId === 'string' && presetId.startsWith(EXTERNAL_PRESET_PREFIX)) {
      throw this.error('adapter-unavailable', 'The persisted external Harness adapter is unavailable', { presetId })
    }
    return NATIVE_HARNESS
  }

  async run(id, operation) {
    if (typeof id !== 'string' || !id) throw this.error('session-required', 'Select a Session first')
    return this.gate.run(id, async () => {
      if (this.stopping) throw this.error('stopping', 'Workbench is stopping')
      this.assertImportReady(id)
      if (this.blocked.has(id)) throw this.error('recovery-required', 'Session recovery failed; sending is blocked', { sessionId: id })
      return operation()
    })
  }

  liveRoute(id) {
    const agent = this.ctx.agents.get(id)
    if (!agent) return undefined
    const presetId = this.ctx.agentPresets.presetForSession(agent.session)
    const harnessId = this.route(presetId)
    const handle = this.handles.get(id)
    if (!handle || handle.agent !== agent || handle.harnessId !== harnessId) {
      throw this.error('driver-mismatch', 'Session selection and owned driver do not match', { sessionId: id })
    }
    return { agent, presetId, harnessId, handle }
  }

  async stored(id) {
    const reader = await this.ctx.sessionPersistence.open(id, 'read')
    try {
      const read = await reader.read()
      const session = this.ctx.sessions.prepare(id, {
        seed: read.events, meta: structuredClone(reader.header),
        inheritedEventCount: reader.inheritedEventCount, eventState: read.eventState,
      })
      return { ...read, header: reader.header, session, presetId: this.ctx.agentPresets.presetForSession(session) }
    } finally { await reader.close() }
  }

  async inspectAdapter(adapter, { sessionId, cwd } = {}, prepared, deferPrepared = false) {
    if (!adapter) return
    // Shared factories inspect only a genuine Session of the target Harness.
    // New identities and cross-Harness replacements are checked after prepare.
    if (adapter.factory.preflight && deferPrepared) return
    let session = prepared
    if (!session && sessionId) {
      const live = this.ctx.agents.get(sessionId)
      if (live) {
        if (this.route(this.ctx.agentPresets.presetForSession(live.session)) === adapter.id) session = live.session
      } else {
        let stored
        try { stored = await this.stored(sessionId) }
        catch (error) { if (error.name !== 'SessionPersistenceNotFoundError') throw error }
        if (stored && this.route(stored.presetId) === adapter.id) session = stored.session
      }
    }
    const signal = this.preflightLifetime.signal
    signal.throwIfAborted()
    if (adapter.factory.preflight) {
      if (session && this.blocked.has(session.id)) throw this.error('recovery-required', 'Session recovery is required')
      if (session) await adapter.factory.preflight({ session, signal, phase: 'describe' })
    } else {
      await adapter.preflight?.({ sessionId, cwd: session?.header.cwd ?? cwd, ...(session ? { session } : {}), signal })
    }
  }

  async target(presetId, context = {}, deferPrepared = false) {
    const resolved = await this.ctx.agentPresets.resolve(presetId)
    if (resolved.broken) throw this.error('preset-unavailable', 'The requested preset is unavailable', { presetId: resolved.id, reason: resolved.broken })
    const harnessId = this.route(resolved.id)
    const adapter = harnessId === NATIVE_HARNESS ? undefined : this.adapters.get(harnessId)
    if (harnessId !== NATIVE_HARNESS && (adapter?.ready !== true || !adapter.factory?.createAgent || !adapter.factory?.resume)) {
      throw this.error('adapter-unavailable', 'The requested Harness driver is unavailable', { harnessId })
    }
    await this.inspectAdapter(adapter, context, undefined, deferPrepared)
    return { presetId: resolved.id, harnessId, adapter }
  }

  placement(agent, request) {
    const id = agent.id
    if (this.ctx.workspaceRegistry.archivedSessionIds.includes(id)) throw this.error('archived', 'Archived Sessions cannot switch Harness')
    const memberships = this.ctx.workspaceRegistry.list().filter(workspace => workspace.sessionIds.includes(id))
    if (memberships.length > 1) throw this.error('placement-invalid', 'Session belongs to more than one Workspace')
    const membership = memberships[0]
    if (membership && membership.path !== agent.session.header.cwd) throw this.error('placement-invalid', 'Workspace and Session directories differ')
    if (request?.workspaceId !== undefined && request.cwd !== undefined) throw this.error('placement-invalid', 'Choose a Workspace or cwd, not both')
    if (request?.workspaceId !== undefined && (!membership || membership.id !== request.workspaceId)) {
      throw this.error('placement-invalid', 'Switching cannot move a draft into another Workspace')
    }
    if (request?.cwd !== undefined && request.cwd !== agent.session.header.cwd) throw this.error('placement-invalid', 'Switching cannot change the draft directory')
    return membership ? { workspaceId: membership.id } : { cwd: agent.session.header.cwd }
  }

  assertBlank(agent) {
    const boundary = this.ctx.agents.turnBoundaryOf(agent.session)
    if (boundary.lastTurn !== 0 || boundary.openTurnStartSeq !== null) throw this.error('history-locked', 'A Session with conversation history cannot switch Harness')
    if (agent.status !== 'idle' || agent.inbox.nextTurn.length || agent.inbox.nextStep.length) throw this.error('busy', 'Wait for pending input and work before switching Harness')
    if (agent.session.header.origin === 'subagent' || this.ctx.agents.list().some(other =>
      this.ctx.agents.isOwnedBy(agent.id, other) || this.ctx.agents.isOwnedBy(other.id, agent))) {
      throw this.error('subagent-owned', 'Subagent Sessions cannot switch Harness')
    }
  }

  async nativePreset(id) {
    const current = this.liveRoute(id)
    if (current?.harnessId === NATIVE_HARNESS) return current.presetId
    const stored = await this.stored(id)
    const candidates = [stored.header.agentPreset, ...stored.events.filter(event => event.type === 'agent-preset/selected').map(event => event.data.agentPreset)]
    for (const candidate of candidates.reverse()) if (candidate && this.route(candidate) === NATIVE_HARNESS) return candidate
    return this.ctx.agentPresets.defaultId
  }

  async create(request, create) {
    const workspace = request.workspaceId === undefined ? undefined : this.ctx.workspaceRegistry.get(request.workspaceId)
    if (request.workspaceId !== undefined && (request.cwd !== undefined || !workspace)) return create()
    const cwd = request.cwd ?? workspace?.path ?? this.ctx.agents.get(request.sessionId)?.session.header.cwd
    const placement = { ...(cwd === undefined ? {} : { cwd }) }
    if (!request.sessionId) {
      if (cwd !== undefined) await this.target(request.agentPreset, placement)
      return create()
    }
    return this.run(request.sessionId, async () => {
      const target = await this.target(request.agentPreset, { sessionId: request.sessionId, ...placement })
      const current = this.liveRoute(request.sessionId)
      if (current && current.harnessId !== target.harnessId) {
        return this.switchOwned(request.sessionId, target, request)
      }
      if (!current) {
        let stored
        try { stored = await this.stored(request.sessionId) }
        catch (error) { if (error.name !== 'SessionPersistenceNotFoundError') throw error }
        if (stored && this.route(stored.presetId) !== target.harnessId) {
          // DSH may nominate an old blank Session for reuse when creating a new chat.
          // Mint a new identity rather than recompose that cold Session's driver.
          const { sessionId: _reuseId, ...freshRequest } = request
          return create(freshRequest)
        }
      }
      return create()
    })
  }

  async switch(request) {
    return this.run(request.sessionId, async () => {
      if (request.revision !== undefined) throw this.error('revision-unsupported', 'This candidate does not accept revisions')
      let presetId = request.presetId
      if (request.harnessId === NATIVE_HARNESS) presetId ??= await this.nativePreset(request.sessionId)
      else {
        const adapter = this.adapters.get(request.harnessId)
        if (!adapter) throw this.error('adapter-unavailable', 'The requested Harness is not registered')
        presetId ??= adapter.presetId
      }
      const current = this.liveRoute(request.sessionId)
      if (!current) throw this.error('cold-switch', 'Open this Session before changing its Harness')
      const target = await this.target(presetId, { sessionId: request.sessionId, cwd: current.agent.session.header.cwd })
      if (target.harnessId !== request.harnessId) throw this.error('preset-mismatch', 'The preset does not belong to the selected Harness')
      if (current.harnessId === target.harnessId) {
        await this.ctx.agentPresets.select(current.agent, target.presetId)
      } else await this.switchOwned(request.sessionId, target)
      return this.describe(request.sessionId)
    })
  }

  async switchOwned(id, target, request) {
    const current = this.liveRoute(id)
    if (!current) throw this.error('cold-switch', 'Switching requires an owned live Session')
    this.assertBlank(current.agent)
    const placement = this.placement(current.agent, request)
    if (!this.controller) throw this.error('controller-unavailable', 'Workbench controller is unavailable')
    await this.rememberModel(id, current.harnessId, current.agent.model.current())
    const previousSelection = await this.modelForHarness(id, current.harnessId, current.agent.session)
    const targetSelection = await this.modelForHarness(id, target.harnessId)
    const preflight = this.createScope(this.ctx, {})
    try { await this.ctx.agentPresets.mount(preflight.ctx, target.presetId) }
    finally { await preflight.dispose() }
    this.assertBlank(current.agent)
    this.placement(current.agent, request)
    if (!await this.ctx.sessions.flush(current.agent.session)) throw this.error('durability-unavailable', 'The draft could not reach a persistence checkpoint')
    const create = (presetId, selection) => this.withIntent(id, presetId, () => this.controller.create({ sessionId: id, ...placement, agentPreset: presetId }), selection)
    let released = false
    try {
      await this.disposeReplacement(current.handle)
      released = true
      const result = await create(target.presetId, targetSelection)
      if (result.sessionId !== id) throw this.error('identity-changed', 'The Host did not retain the draft Session ID')
      const next = this.liveRoute(id)
      if (next?.harnessId !== target.harnessId || next.presetId !== target.presetId) throw this.error('driver-mismatch', 'The replacement did not commit the requested driver')
      await this.ctx.sessions.flush(next.agent.session)
      await this.rememberModel(id, target.harnessId, next.agent.model.current())
      return result
    } catch (cause) {
      try {
        const live = this.ctx.agents.get(id)
        if (!released && live === current.agent && this.handles.get(id) === current.handle) throw cause
        const failedHandle = this.handles.get(id)
        if (failedHandle) await this.disposeReplacement(failedHandle)
        if (this.ctx.agents.get(id)) throw this.error('owner-remains', 'The failed target still owns the Session')
        const restored = await create(current.presetId, previousSelection)
        if (restored.sessionId !== id || this.liveRoute(id)?.harnessId !== current.harnessId) throw this.error('rollback-mismatch', 'Rollback did not restore the original Harness')
        await this.ctx.sessions.flush(this.ctx.agents.get(id).session)
      } catch (rollback) {
        if (rollback === cause && !released) throw cause
        this.blocked.set(id, { cause, rollback })
        throw this.error('rollback-failed', 'Harness switch and recovery failed; sending is blocked', { sessionId: id, reason: String(cause), recovery: String(rollback) })
      }
      throw this.error('switch-failed-restored', 'Harness switch failed; the original Harness was restored', { sessionId: id, reason: String(cause) })
    }
  }

  async withIntent(id, presetId, operation, selection, importedSession, signal) {
    const token = { id, presetId, selection, importedSession, signal, active: true }
    try { return await this.intent.run(token, operation) }
    finally { token.active = false }
  }

  importKey(harnessId, nativeSessionId) {
    return JSON.stringify([harnessId, nativeSessionId])
  }

  assertImportReady(sessionId) {
    if (!/^dsh-[a-z][a-z0-9-]*-import-/.test(sessionId ?? '')) return
    const intent = this.intent.getStore()
    if (intent?.active && intent.id === sessionId && intent.importedSession) return
    const pending = [...(this.importStore?.entries?.() ?? [])].find(([, row]) =>
      row.sessionId === sessionId && row.state !== 'ready')
    if (pending) throw this.error('session-import-uncertain',
      'This imported Session requires reconciliation before opening or sending', { sessionId })
  }

  sessionImportSources() { return sessionImportSources(this.adapters) }

  importFailure(cause, signal) {
    const code = signal?.aborted ? 'cancelled' : ({
      SESSION_IMPORT_BUSY: 'busy', SESSION_IMPORT_CHANGED: 'changed',
      SESSION_IMPORT_IDENTITY: 'identity-mismatch',
      SESSION_IMPORT_CONFIGURATION_UNAVAILABLE: 'configuration-unavailable',
      SESSION_IMPORT_CLOSED: 'unavailable',
    })[cause?.code] ?? 'read-failed'
    return this.error(`session-import-${code}`, 'Native Session import could not be confirmed')
  }

  validateImportSource(adapter, nativeSessionId, source) {
    const candidate = source?.candidate
    const nativeRef = source?.nativeRef
    if (!candidate || candidate.nativeSessionId !== nativeSessionId ||
        typeof candidate.cwd !== 'string' || !isAbsolute(candidate.cwd) ||
        !(candidate.title === null || typeof candidate.title === 'string' && candidate.title.length <= 120) ||
        !Number.isFinite(candidate.updatedAt) ||
        !(candidate.running === null || typeof candidate.running === 'boolean') ||
        nativeRef?.harnessId !== adapter.id || nativeRef.nativeSessionId !== nativeSessionId ||
        nativeRef.formatVersion !== 1 || !Array.isArray(source.history) ||
        source.history.length === 0 || source.history.length > 10000 ||
        source.history.some(message => !message || !['user', 'assistant'].includes(message.role) ||
          typeof message.text !== 'string' || !message.text.trim() || message.text.length > 2000000)) {
      throw this.error('session-import-invalid', 'The Harness returned an invalid Session import source')
    }
    if (source.selection !== undefined && (!source.selection || typeof source.selection !== 'object' ||
        typeof source.selection.provider !== 'string' || typeof source.selection.model !== 'string' ||
        !source.selection.model || Object.keys(source.selection).some(key =>
          !['provider', 'model', 'reasoningEffort', 'serviceTier'].includes(key)))) {
      throw this.error('session-import-invalid', 'The native model selection is invalid')
    }
    if (adapter.id === 'codex' && !source.selection) {
      throw this.error('session-import-configuration-unavailable', 'The Codex source has no confirmed model selection')
    }
    return { candidate: { ...candidate }, nativeRef: { ...nativeRef },
      history: source.history.map(message => ({ role: message.role, text: message.text })),
      ...(source.selection ? { selection: structuredClone(source.selection) } : {}) }
  }

  async listSessionImports({ harnessId = 'claude', query = '', offset = 0, limit = 50, signal } = {}) {
    const adapter = this.adapters.get(harnessId)
    if (!adapter?.sessionImport?.listCandidates || !adapter.sessionImport.resolveCandidate ||
        adapter.sessionImport.available === false) {
      throw this.error('session-import-unavailable', 'Session import is not supported by the selected Harness')
    }
    if (typeof query !== 'string' || query.length > 256 || query.includes('\0') ||
        !Number.isSafeInteger(offset) || offset < 0 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw this.error('session-import-invalid', 'Invalid Session import query')
    }
    signal = signal ? AbortSignal.any([signal, this.preflightLifetime.signal]) : this.preflightLifetime.signal
    let result, page
    try {
      signal.throwIfAborted()
      if (adapter.sessionImport.paged === true) {
        if (typeof this.importStore?.entries !== 'function') throw new Error('Import mapping enumeration is unavailable')
        const excludeNativeIds = [...this.importStore.entries()].map(([, row]) => row)
          .filter(row => row.harnessId === harnessId).map(row => row.nativeSessionId)
        result = await adapter.sessionImport.listCandidates({ query, offset, limit, excludeNativeIds, signal })
        page = result?.value
      } else result = await adapter.sessionImport.listCandidates({ signal })
      signal.throwIfAborted()
    } catch (cause) { throw this.importFailure(cause, signal) }
    const rows = page?.candidates ?? result?.value
    if (result?.ok !== true || !Array.isArray(rows) || rows.length > (page ? limit : 10000) ||
        page && (!Number.isSafeInteger(page.total) || page.total < rows.length)) {
      throw this.error('session-import-read-failed', 'Harness Sessions could not be listed')
    }
    const ids = new Set()
    const needle = query.trim().toLowerCase()
    const candidates = []
    for (const candidate of rows) {
      if (!candidate || !validNativeImportId(harnessId, candidate.nativeSessionId) ||
          typeof candidate.cwd !== 'string' || !isAbsolute(candidate.cwd) ||
          !(candidate.title === null || typeof candidate.title === 'string' && candidate.title.length <= 120) ||
          !Number.isFinite(candidate.updatedAt) ||
          !(candidate.running === null || typeof candidate.running === 'boolean') ||
          ids.has(candidate.nativeSessionId)) {
        throw this.error('session-import-invalid', 'The Harness returned invalid Session candidates')
      }
      ids.add(candidate.nativeSessionId)
      const key = this.importKey(harnessId, candidate.nativeSessionId)
      if (!page && this.importStore?.get(key)) continue
      if (needle && ![candidate.title, candidate.nativeSessionId, candidate.cwd].some(value => value?.toLowerCase().includes(needle))) continue
      candidates.push({
        nativeSessionId: candidate.nativeSessionId,
        title: candidate.title,
        cwd: candidate.cwd,
        updatedAt: candidate.updatedAt,
        running: candidate.running,
      })
    }
    candidates.sort((left, right) => right.updatedAt - left.updatedAt || left.nativeSessionId.localeCompare(right.nativeSessionId, 'en'))
    return page ? { candidates, total: page.total } : { candidates: candidates.slice(offset, offset + limit), total: candidates.length }
  }

  importSession(request) {
    const harnessId = request.harnessId ?? 'claude'
    const nativeSessionId = request.nativeSessionId
    if (!validNativeImportId(harnessId, nativeSessionId)) {
      return Promise.reject(this.error('session-import-invalid', 'A valid native Session ID is required'))
    }
    const key = this.importKey(harnessId, nativeSessionId)
    const pending = this.importTasks.get(key)
    if (pending) return pending
    const signal = request.signal ? AbortSignal.any([request.signal, this.preflightLifetime.signal]) : this.preflightLifetime.signal
    const task = this.importSessionOnce(harnessId, nativeSessionId, key, signal).finally(() => {
      if (this.importTasks.get(key) === task) this.importTasks.delete(key)
    })
    this.importTasks.set(key, task)
    return task
  }

  async importSessionOnce(harnessId, nativeSessionId, key, signal) {
    const adapter = this.adapters.get(harnessId)
    if (!adapter?.sessionImport?.resolveCandidate || !adapter.factory?.createAgent ||
        adapter.sessionImport.available === false) {
      throw this.error('session-import-unavailable', 'Session import is not supported by the selected Harness')
    }
    const existing = this.importStore?.get(key)
    if (existing?.state === 'ready') {
      return { sessionId: existing.sessionId, harnessId, title: existing.title, cwd: existing.cwd, imported: true }
    }
    if (existing) {
      throw this.error('session-import-uncertain', 'A previous import has an unconfirmed outcome; inspect the recorded DSH Session before retrying', {
        sessionId: existing.sessionId,
      })
    }
    let resolved
    try {
      signal.throwIfAborted()
      resolved = await adapter.sessionImport.resolveCandidate(nativeSessionId, { signal })
      signal.throwIfAborted()
    } catch (cause) { throw this.importFailure(cause, signal) }
    if (resolved?.ok !== true) {
      const code = resolved?.error?.code === 'sessionNotFound' ? 'session-import-stale' : 'session-import-read-failed'
      throw this.error(code, code === 'session-import-stale' ? 'The selected Harness Session no longer exists' : 'The selected Harness Session could not be revalidated')
    }
    let source = this.validateImportSource(adapter, nativeSessionId, resolved.value)
    if (source.candidate.running === true) throw this.error('session-import-busy', 'A running Harness Session cannot be imported')
    if (adapter.sessionImport.prepareImport) {
      try {
        const checked = await adapter.sessionImport.prepareImport(resolved.value, { signal })
        signal.throwIfAborted()
        source = this.validateImportSource(adapter, nativeSessionId, checked)
      } catch (cause) { throw this.importFailure(cause, signal) }
      if (source.candidate.running === true) throw this.error('session-import-busy', 'A running Harness Session cannot be imported')
    }
    if (!this.controller?.create || !this.importStore?.put) throw this.error('session-import-unavailable', 'The DSH Session import service is unavailable')
    // Native preflight needs the real prepared target Session, inside Driver
    // construction. Discovery cannot invent a Session or a permission grant.
    signal.throwIfAborted()
    const sessionId = `dsh-${harnessId}-import-${randomUUID()}`
    const reservation = {
      harnessId,
      nativeSessionId,
      sessionId,
      title: source.candidate.title,
      cwd: source.candidate.cwd,
      state: 'reserved',
    }
    await this.importStore.put(key, reservation)
    try {
      const created = await this.withIntent(sessionId, adapter.presetId, () => this.controller.create({
        sessionId,
        cwd: source.candidate.cwd,
        agentPreset: adapter.presetId,
      }), source.selection, {
        harnessId,
        nativeRef: source.nativeRef,
        history: source.history,
      }, signal)
      signal.throwIfAborted()
      if (created?.sessionId !== sessionId || this.liveRoute(sessionId)?.harnessId !== harnessId) {
        throw this.error('session-import-identity-mismatch', 'The imported DSH Session did not retain the requested Harness identity')
      }
      const agent = this.ctx.agents.get(sessionId)
      if (!await this.ctx.sessions.flush(agent.session)) {
        throw this.error('durability-unavailable', 'The imported Session could not reach a persistence checkpoint')
      }
      await this.rememberModel(sessionId, harnessId, agent.model.current())
      signal.throwIfAborted()
      await this.importStore.put(key, { ...reservation, state: 'ready' })
      return { sessionId, harnessId, title: source.candidate.title, cwd: source.candidate.cwd, imported: false }
    } catch (cause) {
      await this.importStore.put(key, { ...reservation, state: 'unknown' }).catch(() => {})
      throw this.error('session-import-uncertain', 'Session import outcome is unconfirmed; inspect the recorded DSH Session before retrying', {
        sessionId,
      })
    }
  }

  async recordUsage({ sessionId, harnessId, turn, usage }) {
    if (!this.usageStore || typeof sessionId !== 'string' || !sessionId ||
        typeof harnessId !== 'string' || !harnessId || !Number.isSafeInteger(turn) || turn < 1 ||
        !usage || typeof usage !== 'object' || Array.isArray(usage) ||
        Object.keys(usage).some(field => !usageFields.has(field))) {
      throw this.error('usage-invalid', 'Native Harness usage data is invalid')
    }
    const live = this.liveRoute(sessionId)
    if (live.harnessId !== harnessId) throw this.error('usage-identity-mismatch', 'Usage does not belong to the current Harness Session')
    const row = {}
    for (const field of usageIntegerFields) {
      if (usage[field] === undefined) continue
      if (!Number.isSafeInteger(usage[field]) || usage[field] < 0) {
        throw this.error('usage-invalid', 'Native Harness token usage is invalid')
      }
      row[field] = usage[field]
    }
    for (const field of usageNumberFields) {
      if (usage[field] === undefined) continue
      if (typeof usage[field] !== 'number' || !Number.isFinite(usage[field]) || usage[field] < 0) {
        throw this.error('usage-invalid', 'Native Harness usage measurement is invalid')
      }
      row[field] = usage[field]
    }
    if ((row.cachedInputTokens ?? 0) + (row.cacheWriteInputTokens ?? 0) > (row.inputTokens ?? 0) ||
        ((row.contextUsedTokens === undefined) !== (row.contextWindowTokens === undefined)) ||
        (row.contextWindowTokens !== undefined && row.contextWindowTokens < 1) ||
        (row.totalCostUsd !== undefined && usage.costSource !== 'native') ||
        (usage.costSource !== undefined && (usage.costSource !== 'native' || row.totalCostUsd === undefined))) {
      throw this.error('usage-invalid', 'Native Harness usage fields are inconsistent')
    }
    if (row.inputTokens !== undefined && row.outputTokens !== undefined) {
      const totalTokens = row.inputTokens + row.outputTokens
      if (Number.isSafeInteger(totalTokens) && row.totalTokens !== undefined && row.totalTokens !== totalTokens) {
        throw this.error('usage-invalid', 'Native Harness token totals are inconsistent')
      }
      if (Number.isSafeInteger(totalTokens) && row.totalTokens === undefined) row.totalTokens = totalTokens
      if (!Number.isSafeInteger(totalTokens) && row.totalTokens !== undefined) {
        throw this.error('usage-invalid', 'Native Harness token totals are inconsistent')
      }
    }
    if (usage.costSource !== undefined) row.costSource = usage.costSource
    const previous = this.usageStore.get(sessionId)
    if (previous && previous.harnessId !== harnessId) {
      throw this.error('usage-identity-mismatch', 'Stored usage belongs to another Harness Session')
    }
    const turns = [...(previous?.turns ?? [])]
    const index = turns.findIndex(item => item.turn === turn)
    const entry = { turn, recordedAtMs: Date.now(), ...row }
    if (index >= 0) {
      const existing = turns[index]
      if (JSON.stringify({ ...existing, recordedAtMs: 0 }) !== JSON.stringify({ ...entry, recordedAtMs: 0 })) {
        throw this.error('usage-conflict', 'A different usage record already exists for this turn')
      }
      return true
    }
    turns.push(entry)
    turns.sort((left, right) => left.turn - right.turn)
    const truncated = previous?.truncated === true || turns.length > 1000
    if (turns.length > 1000) turns.splice(0, turns.length - 1000)
    await this.usageStore.put(sessionId, { harnessId, turns, truncated })
    return true
  }

  async usage(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId || !this.usageStore) return null
    const identity = await this.identity(sessionId)
    if (!identity || identity.harnessId === NATIVE_HARNESS) return null
    const stored = this.usageStore.get(sessionId)
    if (!stored || stored.harnessId !== identity.harnessId || !Array.isArray(stored.turns) || !stored.turns.length) return null
    const latest = stored.turns.at(-1)
    const sum = field => {
      if (stored.truncated || stored.turns.some(entry => !Number.isSafeInteger(entry[field]))) return undefined
      const total = stored.turns.reduce((value, entry) => value + entry[field], 0)
      return Number.isSafeInteger(total) ? total : undefined
    }
    const session = {}
    for (const field of ['inputTokens', 'outputTokens', 'cachedInputTokens', 'cacheWriteInputTokens', 'totalTokens']) {
      const value = sum(field)
      if (value !== undefined) session[field] = value
    }
    const totalCostUsd = stored.truncated || stored.turns.some(entry => entry.costSource !== 'native' || typeof entry.totalCostUsd !== 'number')
      ? undefined : stored.turns.reduce((value, entry) => value + entry.totalCostUsd, 0)
    if (Number.isFinite(totalCostUsd)) {
      session.totalCostUsd = totalCostUsd
      session.costSource = 'native'
    }
    return {
      harnessId: stored.harnessId,
      turnsObserved: stored.turns.length,
      truncated: stored.truncated === true,
      session,
      latest: { ...latest },
    }
  }

  async recordFileChange({ sessionId, harnessId, turn, itemId, status, changes }) {
    if (!this.fileChangeStore || typeof sessionId !== 'string' || !sessionId ||
        typeof harnessId !== 'string' || !harnessId || harnessId === NATIVE_HARNESS ||
        !Number.isSafeInteger(turn) || turn < 1 || typeof itemId !== 'string' ||
        !itemId.trim() || itemId.length > 256 || !fileChangeStatuses.has(status) ||
        !Array.isArray(changes) || changes.length > 100) {
      throw this.error('file-change-invalid', 'Native file change data is invalid')
    }
    const live = this.liveRoute(sessionId)
    if (live.harnessId !== harnessId ||
        Number.isSafeInteger(live.agent.lastTurn) && live.agent.lastTurn !== turn) {
      throw this.error('file-change-identity-mismatch', 'File changes do not belong to the current Harness turn')
    }
    const files = changes.map(change => {
      if (!change || typeof change !== 'object' || Array.isArray(change) ||
          typeof change.path !== 'string' || !change.path.trim() || change.path.length > 2048 ||
          /[\0\r\n]/u.test(change.path) || typeof change.diff !== 'string' ||
          change.diff.length > 200000) {
        throw this.error('file-change-invalid', 'Native file change data is invalid')
      }
      const kindValue = typeof change.kind === 'string' ? change.kind : change.kind?.type
      if (!['add', 'update', 'delete'].includes(kindValue)) {
        throw this.error('file-change-invalid', 'Native file change kind is invalid')
      }
      const movePath = typeof change.movePath === 'string' ? change.movePath :
        typeof change.kind?.move_path === 'string' ? change.kind.move_path : undefined
      if (movePath !== undefined && (!movePath.trim() || movePath.length > 2048 || /[\0\r\n]/u.test(movePath))) {
        throw this.error('file-change-invalid', 'Native file change path is invalid')
      }
      return {
        path: change.path,
        pathKey: fileChangePathKey(change.path, live.agent.session.header.cwd),
        kind: kindValue,
        ...(movePath === undefined ? {} : { movePath }),
        diff: change.diff,
      }
    })
    if (Buffer.byteLength(JSON.stringify(files)) > maxFileChangeTurnBytes) {
      throw this.error('file-change-too-large', 'Native file changes exceed the per-turn limit')
    }
    const previous = this.fileChangeStore.get(sessionId)
    if (previous && previous.harnessId !== harnessId) {
      throw this.error('file-change-identity-mismatch', 'Stored file changes belong to another Harness Session')
    }
    const turns = structuredClone(previous?.turns ?? [])
    let target = turns.find(entry => entry.turn === turn)
    if (!target) {
      if (turns.some(entry => entry.turn > turn)) {
        throw this.error('file-change-turn-stale', 'Native file change belongs to an older turn')
      }
      target = { turn, updatedAtMs: Date.now(), status: 'running', items: [] }
      turns.push(target)
    }
    if (target.status !== 'running') {
      throw this.error('file-change-turn-closed', 'Native file change arrived after the turn ended')
    }
    const existing = target.items.find(entry => entry.itemId === itemId)
    const normalized = { itemId, status, files }
    if (existing) {
      if (existing.status !== 'inProgress' && status === 'inProgress') {
        throw this.error('file-change-stale', 'A stale file change update was received')
      }
      Object.assign(existing, normalized)
    }
    else {
      if (target.items.length >= 100) throw this.error('file-change-too-many-items', 'The turn has too many file change items')
      target.items.push(normalized)
    }
    target.updatedAtMs = Date.now()
    if (Buffer.byteLength(JSON.stringify(target)) > maxFileChangeTurnBytes) {
      throw this.error('file-change-too-large', 'Native file changes exceed the per-turn limit')
    }
    turns.sort((left, right) => left.turn - right.turn)
    let truncated = previous?.truncated === true
    while (turns.length > 50 || Buffer.byteLength(JSON.stringify({ harnessId, turns, truncated })) > maxFileChangeSessionBytes) {
      if (turns.length <= 1) throw this.error('file-change-too-large', 'Stored file changes exceed the Session limit')
      turns.shift()
      truncated = true
    }
    await this.fileChangeStore.put(sessionId, { harnessId, turns, truncated })
    return true
  }

  async recordFileChangeTurn({ sessionId, harnessId, turn, status }) {
    if (!this.fileChangeStore || typeof sessionId !== 'string' || !sessionId ||
        typeof harnessId !== 'string' || !harnessId || harnessId === NATIVE_HARNESS ||
        !Number.isSafeInteger(turn) || turn < 1 || !fileTurnStatuses.has(status)) {
      throw this.error('file-change-invalid', 'Native file change turn state is invalid')
    }
    const live = this.liveRoute(sessionId)
    if (live.harnessId !== harnessId ||
        Number.isSafeInteger(live.agent.lastTurn) && live.agent.lastTurn !== turn) {
      throw this.error('file-change-identity-mismatch', 'File changes do not belong to the current Harness turn')
    }
    const previous = this.fileChangeStore.get(sessionId)
    if (!previous || previous.harnessId !== harnessId) return false
    const turns = structuredClone(previous.turns)
    const target = turns.find(entry => entry.turn === turn)
    if (!target) return false
    if (target.status !== 'running') return target.status === status
    target.status = status
    target.updatedAtMs = Date.now()
    await this.fileChangeStore.put(sessionId, { ...previous, turns })
    return true
  }

  async fileChanges(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId || !this.fileChangeStore) return null
    const identity = await this.identity(sessionId)
    if (!identity) return null
    const stored = this.fileChangeStore.get(sessionId)
    if (!stored || stored.harnessId !== identity.harnessId) {
      return { sessionId, harnessId: identity.harnessId, truncated: false, turns: [] }
    }
    const turns = stored.turns.map(entry => {
      const groups = new Map()
      for (const item of entry.items) {
        if (item.status !== 'completed' && item.status !== 'inProgress') continue
        for (const change of item.files) {
          const group = groups.get(change.pathKey) ?? {
            fileId: fileChangeId(change.pathKey),
            path: change.path,
            kind: change.kind,
            ...(change.movePath ? { movePath: change.movePath } : {}),
            status: item.status,
            itemCount: 0,
          }
          group.itemCount += 1
          group.kind = change.kind
          if (change.movePath) group.movePath = change.movePath
          if (item.status === 'inProgress') group.status = 'inProgress'
          groups.set(change.pathKey, group)
        }
      }
      return {
        turn: entry.turn,
        updatedAtMs: entry.updatedAtMs,
        status: entry.status,
        files: [...groups.values()],
      }
    }).filter(entry => entry.files.length > 0).sort((left, right) => right.turn - left.turn)
    return { sessionId, harnessId: stored.harnessId, truncated: stored.truncated, turns }
  }

  async fileChange(sessionId, { turn, fileId } = {}) {
    if (typeof sessionId !== 'string' || !sessionId || !Number.isSafeInteger(turn) ||
        turn < 1 || typeof fileId !== 'string' || !/^[a-f0-9]{64}$/u.test(fileId) || !this.fileChangeStore) {
      throw this.error('file-change-invalid', 'A valid file change is required')
    }
    const identity = await this.identity(sessionId)
    if (!identity || identity.harnessId === NATIVE_HARNESS) return null
    const stored = this.fileChangeStore.get(sessionId)
    if (!stored || stored.harnessId !== identity.harnessId) return null
    const entry = stored.turns.find(item => item.turn === turn)
    if (!entry) return null
    const items = []
    for (const item of entry.items) {
      if (item.status !== 'completed' && item.status !== 'inProgress') continue
      const changes = item.files.filter(change => fileChangeId(change.pathKey) === fileId)
      if (changes.length) {
        items.push({
          itemId: item.itemId,
          status: item.status,
          files: changes.map(({ path, kind, movePath, diff }) => ({
            path, kind, ...(movePath ? { movePath } : {}), diff,
          })),
        })
      }
    }
    return items.length ? { sessionId, harnessId: stored.harnessId, turn, fileId, items } : null
  }

  async invokeFactory(nativeFactory, method, ownerCtx, options) {
    const id = options.resumeSessionId ?? options.sessionId
    return this.run(id, async () => {
      const intent = this.intent.getStore()
      const stored = !(intent?.active && intent.id === id) && method === 'resume' ? await this.stored(id) : undefined
      const presetId = intent?.active && intent.id === id ? intent.presetId : method === 'createAgent' ? options.meta?.agentPreset : stored.presetId
      const target = await this.target(presetId, { sessionId: id, cwd: options.meta?.cwd ?? stored?.header.cwd }, true)
      // Cold selection sidecars (including Fast) need the real catalog before
      // validation. The Driver checks again with its own prepared Session.
      if (stored && target.adapter?.factory.preflight) await this.inspectAdapter(target.adapter, { sessionId: id }, stored.session)
      const factory = target.harnessId === NATIVE_HARNESS ? nativeFactory : target.adapter.factory
      const switching = intent?.active && intent.id === id
      // External model settings can exceed the fields retained by DSH's selection projection.
      const workbenchSelection = switching
        ? intent.selection
        : method === 'resume' && target.harnessId !== NATIVE_HARNESS
          ? await this.modelForHarness(id, target.harnessId, stored.session)
          : undefined
      const replacements = new Map()
      const retain = session => {
        if (!replacements.has(session)) replacements.set(session, this.retainReplacement(session))
      }
      // Factories publish a Session before setup, and may dispose it if publication fails.
      const stop = switching ? this.ctx.on('session/created', session => {
        if (this.intent.getStore() === intent && intent.active && session.id === id) retain(session)
      }, { global: true, prepend: true }) : undefined
      let input = { ...options }
      delete input.workbenchImport
      delete input.workbenchSelection
      if (intent?.active && intent.id === id && intent.importedSession) {
        input = { ...input, workbenchImport: intent.importedSession }
      }
      if (intent?.active && intent.id === id && intent.signal) {
        input.signal = options.signal ? AbortSignal.any([options.signal, intent.signal]) : intent.signal
      }
      if (workbenchSelection) input = { ...input, workbenchSelection: { ...workbenchSelection } }
      if (switching) input = { ...input, setup: async (agentCtx, agent) => {
        retain(agent.session)
        const commit = await options.setup?.(agentCtx, agent)
        if (intent.selection) agent.model.select(intent.selection)
        return commit
      } }
      let owned
      try { owned = await factory[method](ownerCtx, input) }
      finally {
        stop?.()
        for (const release of replacements.values()) release()
      }
      let disposing
      const handle = { agent: owned.agent, harnessId: target.harnessId, loadedAt: Date.now(),
        ...(typeof owned.lifecycle === 'function' ? { lifecycle: () => owned.lifecycle() } : {}),
        ...(target.harnessId !== NATIVE_HARNESS && typeof owned.releaseIdle === 'function'
          ? { releaseIdle: () => owned.releaseIdle() } : {}),
        dispose: () => disposing ??= (async () => {
        try { await owned.dispose() }
        finally { if (this.handles.get(id) === handle) this.handles.delete(id) }
      })() }
      this.handles.set(id, handle)
      return handle
    })
  }

  selectPreset(agent, presetId, select) {
    return this.run(agent.id, async () => {
      const current = this.liveRoute(agent.id)
      if (!current) throw this.error('session-not-live', 'The selected Session is no longer live')
      const target = await this.target(presetId, { sessionId: agent.id, cwd: current.agent.session.header.cwd })
      if (current.harnessId !== target.harnessId) {
        await this.switchOwned(agent.id, target)
        return target.presetId
      }
      this.assertBlank(current.agent)
      return select(current.agent)
    })
  }

  guardMount(context, presetId, mount) {
    const scoped = this.scopeOf(context)
    const live = scoped?.id && this.ctx.agents.get(scoped.id)
    if (!live || live !== scoped) return mount()
    return this.run(live.id, async () => {
      const current = this.liveRoute(live.id)
      const target = await this.target(presetId, { sessionId: live.id, cwd: live.session.header.cwd })
      if (current.agent !== live || target.harnessId !== current.harnessId) throw this.error('selection-entry-required', 'Cross-Harness preset mounting requires the unified selector')
      this.assertBlank(live)
      return mount()
    })
  }

  admit(id, operation) {
    return this.run(id, async () => { this.liveRoute(id); return operation() })
  }

  nativeModel(id, operation) {
    return this.run(id, async () => {
      const current = this.liveRoute(id)
      const presetId = current?.presetId ?? (await this.stored(id)).presetId
      if (this.route(presetId) !== NATIVE_HARNESS) throw this.error('external-model-entry-required', 'Use this Harness model selector')
      const result = await operation()
      const live = this.liveRoute(id)
      if (live) {
        await this.ctx.sessions.flush(live.agent.session)
        await this.rememberModel(id, NATIVE_HARNESS, live.agent.model.current())
      }
      return result
    })
  }

  async selectModel(request) {
    return this.run(request.sessionId, async () => {
      const current = this.liveRoute(request.sessionId)
      if (!current) throw this.error('session-not-live', 'Open this Session before selecting a model')
      if (current.harnessId === NATIVE_HARNESS) return this.nativeModel(request.sessionId, () => this.controller.selectModel(request))
      const adapter = this.adapters.get(current.harnessId)
      const state = await this.modelState(current.harnessId, current.agent.session)
      const group = state?.models?.groups?.find(item => item.id === request.provider)
      const model = group?.models.find(item => item.id === request.model)
      if (!model || request.reasoningEffort !== undefined && !model.reasoning?.efforts.some(item => item.id === request.reasoningEffort) ||
          request.serviceTier !== undefined && request.serviceTier !== null && request.serviceTier !== model.fastServiceTier) {
        throw this.error('model-unavailable', 'This model is not offered by the selected Harness')
      }
      const selected = { provider: request.provider, model: request.model,
        ...(request.reasoningEffort === undefined ? {} : { reasoningEffort: request.reasoningEffort }),
        ...(request.serviceTier === undefined ? {} : { serviceTier: request.serviceTier }) }
      state.validateSelection?.(selected)
      await adapter.selectModel?.(current.agent, selected)
      current.agent.model.select(selected)
      await this.ctx.sessions.flush(current.agent.session)
      await this.rememberModel(request.sessionId, current.harnessId, selected)
      return { selected }
    })
  }

  async modelState(harnessId, session) {
    if (harnessId === NATIVE_HARNESS) {
      const models = await this.controller?.modelCatalog()
      return { models, defaultSelection: models?.default }
    }
    const adapter = this.adapters.get(harnessId)
    if (adapter?.factory.modelState) {
      if (!session || this.routeForDisplay(this.ctx.agentPresets.presetForSession(session)) !== harnessId) return undefined
      return { ...adapter.factory.modelState({ session }), scoped: true }
    }
    return { models: adapter?.models, defaultSelection: adapter?.defaultSelection }
  }

  async modelCatalog(harnessId, session) {
    return (await this.modelState(harnessId, session))?.models
  }

  modelBelongs(catalog, selection) {
    if (!selection) return false
    const model = catalog?.groups?.find(group => group.id === selection.provider)?.models.find(item => item.id === selection.model)
    return Boolean(model && model.available !== false &&
      (selection.reasoningEffort === undefined || model.reasoning?.efforts.some(item => item.id === selection.reasoningEffort)) &&
      (selection.serviceTier === undefined || selection.serviceTier === null || selection.serviceTier === model.fastServiceTier))
  }

  async rememberModel(id, harnessId, selection) {
    if (!this.selectionStore) return
    const session = this.ctx.agents.get(id)?.session
    const state = await this.modelState(harnessId, session)
    if (!this.modelBelongs(state?.models, selection)) return
    state.validateSelection?.(selection)
    const previous = this.selectionStore.get(id) ?? { selections: {} }
    await this.selectionStore.put(id, { selections: { ...previous.selections, [harnessId]: { ...selection } } })
  }

  async modelForHarness(id, harnessId, session) {
    let stored
    session ??= this.ctx.agents.get(id)?.session
    if (!session) {
      try { stored = await this.stored(id); session = stored.session }
      catch (error) { if (error.name !== 'SessionPersistenceNotFoundError') throw error }
    }
    const state = await this.modelState(harnessId, session)
    // A replacement's target Session is not prepared yet. Pass only its trusted
    // sidecar; the Driver validates it after inspecting the actual target.
    if (!state) return this.selectionStore?.get(id)?.selections[harnessId]
    const catalog = state.models
    const accept = selection => {
      if (!this.modelBelongs(catalog, selection)) {
        if (state.scoped) throw this.error('model-unavailable', 'The saved selection is not offered by this target Session')
        return false
      }
      state.validateSelection?.(selection)
      return true
    }
    const saved = this.selectionStore?.get(id)?.selections[harnessId]
    if (saved && accept(saved)) return saved
    // Do not prepare a second Session while the requested ID is live. The
    // public Session API rejects duplicate prepares; sidecar/fallback selection
    // is sufficient during an in-process Harness switch. Persisted events are
    // inspected only for cold recovery.
    if (!this.ctx.agents.get(id)) {
      if (!stored) {
        // Reuse the exact prepared Session already inspected by this factory.
        stored = { events: session?.snapshotEvents?.() ?? [] }
        if (!session?.snapshotEvents) {
          try { stored = await this.stored(id) } catch (error) { if (error.name !== 'SessionPersistenceNotFoundError') throw error }
        }
      }
      for (const event of [...(stored?.events ?? [])].reverse()) {
        if (event.type === 'model/selection' && accept(event.data)) return event.data
      }
    }
    const fallback = state.defaultSelection
    if (fallback && accept(fallback)) return fallback
    if (harnessId !== NATIVE_HARNESS && !catalog?.groups?.some(group => group.models.length)) return undefined
    throw this.error('model-unavailable', 'Select an available model for the target Harness before switching')
  }

  async describe(sessionId) {
    return sessionId ? this.gate.run(sessionId, () => this.describeOwned(sessionId)) : this.describeOwned()
  }

  async describeOwned(sessionId) {
    if (sessionId) this.assertImportReady(sessionId)
    const roster = await this.ctx.agentPresets.list()
    const presets = rows => rows.map(row => ({ id: row.id, name: row.name ?? row.id, available: !row.broken, ...(row.broken ? { reason: row.broken } : {}) }))
    const harnesses = [{ id: NATIVE_HARNESS, name: 'DeepSeek Harness', available: true, presets: presets(roster.filter(row => this.routeForDisplay(row.id) === NATIVE_HARNESS)) }]
    for (const adapter of this.adapters.values()) harnesses.push({
      id: adapter.id, name: adapter.name, available: adapter.ready === true, testOnly: adapter.testOnly === true,
      ...(cliDefinition(adapter.id)?{catalog:publicCli(cliDefinition(adapter.id))}:{}),
      ...(adapter.ready === true ? {} : { reason: adapter.reason ?? 'Driver unavailable' }),
      presets: presets(roster.filter(row => row.id === adapter.presetId)),
    })
    for (const row of CLI_CATALOG) if (!this.adapters.has(row.id)) harnesses.push({
      id:row.id,name:row.name,available:false,reason:row.implemented?'Driver unavailable':'Adapter not implemented',
      catalog:publicCli(row),presets:[],
    })
    if (!sessionId) return { harnesses }
    let live
    try { live = this.liveRoute(sessionId) } catch (error) {
      return { harnesses, session: { id: sessionId, harnessId: null, presetId: null, blank: false, canSwitch: false, reason: error.message } }
    }
    const stored = live ? undefined : await this.stored(sessionId)
    const session = live?.agent.session ?? stored.session
    const presetId = live?.presetId ?? stored.presetId
    const harnessId = this.routeForDisplay(presetId)
    const boundary = this.ctx.agents.turnBoundaryOf(session)
    const blank = boundary.lastTurn === 0 && boundary.openTurnStartSeq === null
    let reason
    try {
      if (!live) throw this.error('session-not-live', 'Open this Session before switching Harness')
      if (this.blocked.has(sessionId)) throw this.error('recovery-required', 'Session recovery is required')
      this.assertBlank(live.agent); this.placement(live.agent)
    } catch (error) { reason = error.message }
    if (harnessId !== NATIVE_HARNESS) {
      await this.inspectAdapter(this.adapters.get(harnessId), { sessionId }, session)
    }
    const state = await this.modelState(harnessId, session)
    const models = state?.models
    const selected = live?.agent.model.current() ??
      (harnessId === NATIVE_HARNESS ? undefined : await this.modelForHarness(sessionId, harnessId, session))
    if (state?.scoped && selected) {
      if (!this.modelBelongs(models, selected)) throw this.error('model-unavailable', 'The current selection is not offered by this target Session')
      state.validateSelection?.(selected)
    }
    const workspaces = this.ctx.workspaceRegistry.list()
    const memberships = workspaces.filter(workspace => workspace.sessionIds.includes(sessionId))
    const candidates = memberships.length ? memberships : workspaces.filter(workspace => workspace.path === session.header.cwd)
    const workspaceId = candidates.length === 1 && candidates[0].path === session.header.cwd ? candidates[0].id : undefined
    return { harnesses, session: { id: sessionId, harnessId, presetId, blank, canSwitch: !reason,
      ...(workspaceId === undefined ? {} : { workspaceId }), ...(reason ? { reason } : {}) },
    ...(models ? { models } : {}), ...(selected ? { selected } : {}) }
  }

  async identity(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId) throw this.error('session-required', 'Select a Session first')
    const live = this.ctx.agents.get(sessionId)
    let presetId
    if (live) presetId = this.ctx.agentPresets.presetForSession(live.session)
    else {
      try { presetId = (await this.stored(sessionId)).presetId }
      catch (error) { if (error.name === 'SessionPersistenceNotFoundError') return null; throw error }
    }
    return { sessionId, presetId: presetId ?? null, harnessId: this.routeForDisplay(presetId) }
  }

  routeForDisplay(presetId) {
    try { return this.route(presetId) } catch { return 'unavailable-external' }
  }

  async dispose() {
    this.idleRelease.stop()
    this.stopping = true
    this.preflightLifetime.abort({ kind: 'disposed' })
    await Promise.allSettled([...this.importTasks.values()])
    await this.gate.drain()
    const outcomes = await Promise.allSettled([...this.handles.values()].map(handle => handle.dispose()))
    this.intent.disable()
    const failures = outcomes.filter(item => item.status === 'rejected').map(item => item.reason)
    if (failures.length) throw new AggregateError(failures, 'Workbench driver disposal failed')
  }
}

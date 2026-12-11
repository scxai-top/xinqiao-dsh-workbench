/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const fail = (code, message = code) => { throw Object.assign(new Error(message), { code }) }
const check = signal => signal?.throwIfAborted()
const inside = (root, file) => {
  const relative = path.relative(root, file)
  return relative === '' || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}
const fingerprint = info => [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join(':')
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const title = text => typeof text === 'string' ? text.replace(/[\0\s]+/gu, ' ').trim().slice(0, 120) || null : null

// Thread IDs are native opaque identities, not file paths or necessarily UUIDs.
export const validCodexImportId = value => typeof value === 'string' &&
  /^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/u.test(value) && value !== '.' && value !== '..'

/** Read-only App Server connection. spawn is the trusted configured DSH subprocess launcher. */
class HistoryConnection {
  constructor(handle, timeoutMs, maxFrameBytes) {
    this.handle = handle
    this.timeoutMs = timeoutMs
    this.maxFrameBytes = maxFrameBytes
    this.pending = new Map()
    this.sequence = 0
    this.buffer = ''
    this.onData = chunk => {
      this.buffer += chunk
      try {
        for (;;) {
          const end = this.buffer.indexOf('\n')
          if (Buffer.byteLength(end < 0 ? this.buffer : this.buffer.slice(0, end)) > maxFrameBytes) fail('SESSION_IMPORT_LIMIT')
          if (end < 0) break
          const line = this.buffer.slice(0, end)
          this.buffer = this.buffer.slice(end + 1)
          if (!line.trim()) continue
          const message = JSON.parse(line)
          if (!record(message)) fail('SESSION_IMPORT_PROTOCOL')
          if (message.method) {
            // History discovery has no approval/UI consumer and cannot authorize native work.
            if (message.id !== undefined) this.write({ id: message.id, error: { code: -32601, message: 'Read-only history client' } }).catch(error => this.fail(error))
            continue
          }
          const pending = this.pending.get(message.id)
          if (!pending) continue
          this.pending.delete(message.id)
          clearTimeout(pending.timer)
          if (message.error) pending.reject(Object.assign(new Error('Codex history request failed'), {
            code: message.error.code === -32601 ? 'SESSION_IMPORT_UNSUPPORTED' : 'SESSION_IMPORT_RPC',
          }))
          else if (!Object.hasOwn(message, 'result')) pending.reject(Object.assign(new Error('Invalid history reply'), { code: 'SESSION_IMPORT_PROTOCOL' }))
          else pending.resolve(message.result)
        }
      } catch (error) {
        this.fail(error.code ? error : Object.assign(new Error('Invalid Codex history frame'), { code: 'SESSION_IMPORT_PROTOCOL' }))
      }
    }
    this.onError = error => this.fail(error)
    let diagnosticBytes = 0
    this.onStderr = chunk => {
      diagnosticBytes += Buffer.byteLength(chunk)
      if (diagnosticBytes > 8192) this.fail(Object.assign(new Error('History diagnostics exceeded the byte limit'), { code: 'SESSION_IMPORT_LIMIT' }))
    }
    handle.stdout.setEncoding('utf8')
    handle.stdout.on('data', this.onData)
    handle.stdout.on('error', this.onError)
    handle.stdin.on('error', this.onError)
    handle.stderr?.on('data', this.onStderr)
    handle.stderr?.on('error', this.onError)
    this.done = Promise.resolve(handle.done)
    void this.done.then(() => this.fail(Object.assign(new Error('Codex history process exited'), { code: 'SESSION_IMPORT_DISCONNECTED' })), this.onError)
  }

  fail(error) {
    this.failure ??= error
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(this.failure)
    }
    this.pending.clear()
  }

  write(message) {
    return new Promise((resolve, reject) => this.handle.stdin.write(`${JSON.stringify(message)}\n`, error => error ? reject(error) : resolve()))
  }

  request(method, params) {
    if (this.failure) return Promise.reject(this.failure)
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(Object.assign(new Error('Codex history control request timed out'), { code: 'SESSION_IMPORT_TIMEOUT' })), this.timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      void this.write({ id, method, params }).catch(error => this.fail(error))
    })
  }

  close() {
    if (this.closed) return Promise.resolve()
    if (this.closing) return this.closing
    this.fail(Object.assign(new Error('History connection closed'), { code: 'SESSION_IMPORT_CLOSED' }))
    this.closing = (async () => {
      this.handle.terminate()
      try { await this.done } catch {}
      if (!await this.handle.waitForExit()) fail('SESSION_IMPORT_CLEANUP', 'Managed history process exit is unconfirmed; retry importer.close()')
      this.closed = true
      this.handle.stdout.off('data', this.onData)
      this.handle.stdout.off('error', this.onError)
      this.handle.stdin.off('error', this.onError)
      this.handle.stderr?.off('data', this.onStderr)
      this.handle.stderr?.off('error', this.onError)
    })().finally(() => { this.closing = undefined })
    return this.closing
  }
}

/**
 * No directory traversal: official thread/list discovers identities; thread/read supplies the
 * exact rollout. Only that confined rollout is read for identity/configuration evidence.
 * This helper is not registered automatically and does not claim external writer ownership.
 */
export class CodexSessionImportIndex {
  constructor({ spawn, cwd, codexHome, allowedRoots, timeoutMs = 10000, maxFrameBytes = 8 * 1024 * 1024,
    maxPages = 100, maxCandidates = 10000, maxRolloutBytes = 64 * 1024 * 1024 }) {
    if (typeof spawn !== 'function' || !path.isAbsolute(cwd ?? '') || !path.isAbsolute(codexHome ?? '') ||
        !Array.isArray(allowedRoots) || !allowedRoots.length || allowedRoots.some(root => !path.isAbsolute(root)) ||
        [timeoutMs, maxFrameBytes, maxPages, maxCandidates, maxRolloutBytes].some(value => !Number.isSafeInteger(value) || value <= 0)) {
      throw new TypeError('Codex import requires a trusted launcher, native home, allowed cwd roots and positive limits')
    }
    Object.assign(this, { spawn, cwd, codexHome, allowedRoots: [...allowedRoots], timeoutMs, maxFrameBytes, maxPages, maxCandidates, maxRolloutBytes })
    this.connections = new Set()
    this.operations = new Set()
    this.lifetime = new AbortController()
  }

  async allowedCwd(cwd) {
    if (!path.isAbsolute(cwd ?? '')) fail('SESSION_IMPORT_CWD')
    const actual = await realpath(cwd)
    if (!(await stat(actual)).isDirectory()) fail('SESSION_IMPORT_CWD')
    const roots = await Promise.all(this.allowedRoots.map(root => realpath(root)))
    if (!roots.some(root => inside(root, actual))) fail('SESSION_IMPORT_SCOPE')
    return actual
  }

  connection(operation, signal) {
    check(signal)
    check(this.lifetime.signal)
    const combined = signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal
    const task = (async () => {
      await this.allowedCwd(this.cwd)
      check(combined)
      if ([...this.connections].some(rpc => rpc.cleanupFailed)) fail('SESSION_IMPORT_CLEANUP')
      const handle = await this.spawn({ cwd: this.cwd, signal: combined })
      const rpc = new HistoryConnection(handle, this.timeoutMs, this.maxFrameBytes)
      this.connections.add(rpc)
      const abort = () => rpc.fail(combined.reason)
      combined.addEventListener('abort', abort, { once: true })
      let result, failure
      try {
        check(combined)
        await rpc.request('initialize', { clientInfo: { name: 'dsh-history-import', version: '1.0.0' } })
        await rpc.write({ method: 'initialized', params: {} })
        result = await operation(rpc, combined)
        check(combined)
      } catch (error) { failure = error }
      finally {
        combined.removeEventListener('abort', abort)
        try { await rpc.close(); this.connections.delete(rpc) }
        catch (error) {
          rpc.cleanupFailed = true
          failure = failure ? new AggregateError([failure, error], 'History read and cleanup failed') : error
        }
      }
      if (failure) throw failure
      return result
    })()
    this.operations.add(task)
    void task.finally(() => this.operations.delete(task)).catch(() => {})
    return task
  }

  async candidate(thread) {
    if (!record(thread) || !validCodexImportId(thread.id) || !Number.isFinite(thread.updatedAt * 1000) ||
        typeof thread.updatedAt !== 'number' || thread.updatedAt < 0) fail('SESSION_IMPORT_PROTOCOL')
    await this.allowedCwd(thread.cwd)
    const status = thread.status?.type
    return { nativeSessionId: thread.id, cwd: thread.cwd, title: title(thread.name) ?? title(thread.preview),
      updatedAt: thread.updatedAt * 1000, running: status === 'active' ? true : null }
  }

  // Official thread/list may contain multiple persisted segments for one ID.
  // File names alone cannot prove that identity: inspect a bounded first record
  // under the same native roots used by resolve(), without loading transcripts.
  async segmentIdentity(thread, signal) {
    check(signal)
    if (!path.isAbsolute(thread.path ?? '')) fail('SESSION_IMPORT_IDENTITY')
    let handle
    try {
      const file = await realpath(thread.path)
      const home = await realpath(this.codexHome)
      const roots = await Promise.all(['sessions', 'archived_sessions'].map(name =>
        realpath(path.join(home, name)).catch(error => { if (error.code === 'ENOENT') return null; throw error })))
      const locator = await lstat(thread.path)
      if (locator.isSymbolicLink() || !roots.some(root => root && inside(home, root) && inside(root, file) && root !== file)) fail('SESSION_IMPORT_IDENTITY')
      handle = await open(file, 'r')
      const before = await handle.stat()
      if (!before.isFile() || before.size <= 0) fail('SESSION_IMPORT_IDENTITY')
      const buffer = Buffer.alloc(Math.min(before.size, 65536))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
      const prefix = buffer.subarray(0, bytesRead).toString('utf8')
      const newline = prefix.indexOf('\n')
      if (newline < 0 && before.size > bytesRead) fail('SESSION_IMPORT_IDENTITY')
      const metadata = JSON.parse(newline < 0 ? prefix : prefix.slice(0, newline))
      if (metadata?.type !== 'session_meta' || metadata.payload?.id !== thread.id || metadata.payload?.cwd !== thread.cwd) fail('SESSION_IMPORT_IDENTITY')
      check(signal)
      if (fingerprint(before) !== fingerprint(await handle.stat()) || fingerprint(before) !== fingerprint(await stat(file)) ||
          fingerprint(locator) !== fingerprint(await lstat(thread.path)) || file !== await realpath(thread.path)) fail('SESSION_IMPORT_CHANGED')
    } catch (error) {
      if (signal?.aborted || ['ENOENT', 'SESSION_IMPORT_CHANGED', 'SESSION_IMPORT_IDENTITY'].includes(error.code)) throw error
      fail('SESSION_IMPORT_IDENTITY')
    } finally { await handle?.close() }
  }

  async list({ query = '', offset = 0, limit = 50, cwd, signal, excludeNativeIds = [] } = {}) {
    if (typeof query !== 'string' || query.length > 256 || !Number.isSafeInteger(offset) || offset < 0 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
        !Array.isArray(excludeNativeIds) || excludeNativeIds.length > this.maxCandidates ||
        excludeNativeIds.some(id => !validCodexImportId(id))) fail('SESSION_IMPORT_QUERY')
    const excluded = new Set(excludeNativeIds)
    if (cwd !== undefined) await this.allowedCwd(cwd)
    const filterCwd = cwd
    return this.connection(async (rpc, activeSignal) => {
      const identities = new Map()
      const cursors = new Set()
      let cursor = null, scanned = 0
      for (let page = 0; page < this.maxPages; page++) {
        check(activeSignal)
        const value = await rpc.request('thread/list', { cursor, limit: 100, archived: false,
          sortKey: 'updated_at', sortDirection: 'desc', cwd: filterCwd ? [filterCwd] : null })
        if (!record(value) || !Array.isArray(value.data) || value.data.length > 100 ||
            !(value.nextCursor === null || typeof value.nextCursor === 'string' && value.nextCursor.length > 0 && value.nextCursor.length <= 8192)) fail('SESSION_IMPORT_PROTOCOL')
        for (const thread of value.data) {
          if (++scanned > this.maxCandidates) fail('SESSION_IMPORT_LIMIT')
          let candidate
          try { candidate = await this.candidate(thread) }
          catch (error) {
            if (!['SESSION_IMPORT_SCOPE', 'ENOENT', 'ENOTDIR'].includes(error.code)) throw error
          }
          const previous = identities.get(thread.id)
          if (!previous) {
            identities.set(thread.id, { cwd: thread.cwd, path: thread.path, candidate, conflict: false, paths: new Set() })
          } else {
            // Native pages can overlap. Only an exact cwd and concrete locator confirm identity;
            // mutable list metadata is not authority for choosing between different rollouts.
            previous.conflict ||= previous.cwd !== thread.cwd ||
              typeof thread.path !== 'string' || !path.isAbsolute(thread.path) ||
              typeof previous.path !== 'string' || !path.isAbsolute(previous.path)
            // Entirely out-of-scope identities contribute no candidate. Retain their conflict
            // so a later in-scope occurrence cannot silently claim that same ID.
            if (previous.conflict && (previous.candidate || candidate)) fail('SESSION_IMPORT_IDENTITY')
            if (!previous.conflict && previous.path !== thread.path && (previous.candidate || candidate)) {
              previous.segmented = true
              for (const locator of [previous.path, thread.path]) if (!previous.paths.has(locator)) {
                try {
                  await this.segmentIdentity({ ...thread, path: locator }, activeSignal)
                  previous.paths.add(locator)
                } catch (error) {
                  // Native indexes may retain old segment locators after a
                  // rotation. A missing segment is not identity evidence; only
                  // metadata-confirmed remaining segments can keep this ID.
                  if (error.code !== 'ENOENT') throw error
                }
              }
            }
            if (candidate) {
              const latest = !previous.candidate || candidate.updatedAt > previous.candidate.updatedAt
                ? candidate : previous.candidate
              previous.candidate = { ...latest,
                running: candidate.running === true || previous.candidate?.running === true ? true : null }
            }
          }
          if (filterCwd && candidate && candidate.cwd !== filterCwd) fail('SESSION_IMPORT_PROTOCOL')
        }
        if (value.nextCursor === null) {
          const needle = query.trim().toLowerCase()
          const rows = [...identities.values()].flatMap(({ candidate, segmented, paths }) => candidate &&
            (!segmented || paths.size > 0) &&
            !excluded.has(candidate.nativeSessionId) &&
            (!needle || [candidate.title, candidate.cwd, candidate.nativeSessionId].some(text => text?.toLowerCase().includes(needle)))
            ? [candidate] : [])
          rows.sort((a, b) => b.updatedAt - a.updatedAt || a.nativeSessionId.localeCompare(b.nativeSessionId, 'en'))
          return { candidates: rows.slice(offset, offset + limit), total: rows.length }
        }
        if (cursors.has(value.nextCursor)) fail('SESSION_IMPORT_CURSOR')
        cursors.add(value.nextCursor)
        cursor = value.nextCursor
      }
      fail('SESSION_IMPORT_LIMIT', 'Native history exceeds bounded discovery; narrow cwd or increase trusted limits')
    }, signal)
  }

  async rollout(thread, signal) {
    if (!path.isAbsolute(thread.path ?? '')) fail('SESSION_IMPORT_SOURCE')
    const file = await realpath(thread.path)
    const home = await realpath(this.codexHome)
    const nativeRoots = await Promise.all(['sessions', 'archived_sessions'].map(name => realpath(path.join(home, name)).catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })))
    if (!nativeRoots.some(root => root && inside(home, root) && inside(root, file) && root !== file)) fail('SESSION_IMPORT_SCOPE')
    if ((await lstat(thread.path)).isSymbolicLink()) fail('SESSION_IMPORT_SCOPE')
    const before = await stat(file)
    if (!before.isFile() || before.size <= 0 || before.size > this.maxRolloutBytes) fail('SESSION_IMPORT_SOURCE')
    const stream = createReadStream(file, { encoding: 'utf8', signal, end: before.size - 1 })
    const lines = createInterface({ input: stream, crlfDelay: Infinity })
    const hash = createHash('sha256')
    let metadata
    let configuration = {}
    try {
      for await (const line of lines) {
        check(signal)
        hash.update(line).update('\n')
        if (!line.trim()) continue
        let entry
        try { entry = JSON.parse(line) } catch { fail('SESSION_IMPORT_CORRUPT') }
        if (!record(entry) || !record(entry.payload)) fail('SESSION_IMPORT_CORRUPT')
        if (!metadata) {
          if (entry.type !== 'session_meta' || entry.payload.id !== thread.id ||
              entry.payload.cwd !== thread.cwd) fail('SESSION_IMPORT_IDENTITY')
          metadata = entry.payload
        } else if (entry.type === 'session_meta') fail('SESSION_IMPORT_IDENTITY')
        // These are observed native settings, never permission grants from imported text.
        const settings = entry.type === 'turn_context' ? entry.payload :
          entry.type === 'event_msg' && entry.payload.type === 'thread_settings_applied' ? entry.payload.thread_settings : null
        if (record(settings)) {
          if (entry.type === 'turn_context' || settings.model && settings.model !== configuration.model) configuration = {}
          if (typeof settings.model === 'string' && settings.model) configuration.model = settings.model
          if (typeof settings.effort === 'string') configuration.reasoningEffort = settings.effort
          if (Object.hasOwn(settings, 'serviceTier') && (settings.serviceTier === null || typeof settings.serviceTier === 'string')) configuration.serviceTier = settings.serviceTier
        }
      }
    } finally { lines.close(); stream.destroy() }
    if (!metadata || fingerprint(before) !== fingerprint(await stat(file)) || file !== await realpath(thread.path)) fail('SESSION_IMPORT_CHANGED')
    return { file, evidence: { fingerprint: fingerprint(before), sha256: hash.digest('hex') }, configuration }
  }

  resolve(nativeSessionId, signal) {
    if (!validCodexImportId(nativeSessionId)) return Promise.reject(Object.assign(new Error('Invalid native Thread ID'), { code: 'SESSION_IMPORT_IDENTITY' }))
    return this.connection(async (rpc, activeSignal) => {
      const result = await rpc.request('thread/read', { threadId: nativeSessionId, includeTurns: true })
      const thread = result?.thread
      if (thread?.id !== nativeSessionId) fail('SESSION_IMPORT_IDENTITY')
      const candidate = await this.candidate(thread)
      if (!Array.isArray(thread.turns) || thread.turns.length > 10000 || thread.turns.some(turn => !record(turn))) fail('SESSION_IMPORT_CORRUPT')
      if (candidate.running === true || thread.turns.some(turn => ['inProgress', 'running'].includes(turn.status))) fail('SESSION_IMPORT_BUSY')
      const { file, evidence, configuration } = await this.rollout(thread, activeSignal)
      const confirmed = await rpc.request('thread/read', { threadId: nativeSessionId, includeTurns: true })
      if (digest(confirmed?.thread ?? null) !== digest(thread) ||
          evidence.fingerprint !== fingerprint(await stat(file)) || file !== await realpath(thread.path)) fail('SESSION_IMPORT_CHANGED')
      const history = []
      let chars = 0
      for (const turn of thread.turns) {
        if (!Array.isArray(turn.items)) fail('SESSION_IMPORT_CORRUPT')
        for (const item of turn.items) {
          if (!record(item)) fail('SESSION_IMPORT_CORRUPT')
          let text, role
          if (item.type === 'userMessage') {
            role = 'user'
            if (!Array.isArray(item.content) || item.content.some(block => block.type !== 'text' || typeof block.text !== 'string')) fail('SESSION_IMPORT_HISTORY_UNSUPPORTED')
            text = item.content?.filter(block => block.type === 'text').map(block => block.text).join('')
          } else if (item.type === 'agentMessage') { role = 'assistant'; text = item.text }
          if (typeof text !== 'string' || !text.trim()) continue
          if (typeof item.id !== 'string' || !item.id) fail('SESSION_IMPORT_CORRUPT')
          chars += text.length
          if (chars > 2_000_000 || history.length >= 10000) fail('SESSION_IMPORT_LIMIT')
          history.push({ role, text, nativeIds: [item.id] })
        }
      }
      if (!history.some(message => message.role === 'user')) fail('SESSION_IMPORT_EMPTY')
      if (!configuration.model) fail('SESSION_IMPORT_CONFIGURATION_UNAVAILABLE')
      const source = { candidate, nativeRef: { harnessId: 'codex', nativeSessionId, formatVersion: 1 },
        reference: nativeSessionId, history, selection: { provider: 'codex', ...configuration } }
      return { ...source, revision: digest({ ...source, evidence }) }
    }, signal)
  }

  /** Optional read-only revalidation. The Host owns reservation, deduplication and commit. */
  async prepareImport(source, { signal } = {}) {
    check(signal); check(this.lifetime.signal)
    if (source?.nativeRef?.harnessId !== 'codex' || !validCodexImportId(source.nativeRef.nativeSessionId) ||
        source.nativeRef.formatVersion !== 1 || source.reference !== source.nativeRef.nativeSessionId ||
        source.candidate?.nativeSessionId !== source.reference || !path.isAbsolute(source.candidate?.cwd ?? '') ||
        typeof source.revision !== 'string' || !/^[a-f0-9]{64}$/u.test(source.revision)) fail('SESSION_IMPORT_IDENTITY')
    const current = await this.resolve(source.nativeRef.nativeSessionId, signal)
    if (source.revision !== current.revision || source.candidate.cwd !== current.candidate.cwd) fail('SESSION_IMPORT_CHANGED')
    check(signal); check(this.lifetime.signal)
    // running:null is unknown external activity, not a global lock or a reason to invent one.
    // Actual admission still needs exact resume/idle checks in the production native writer.
    return current
  }

  async close() {
    this.lifetime.abort(Object.assign(new Error('Codex importer closed'), { code: 'SESSION_IMPORT_CLOSED' }))
    await Promise.allSettled([...this.operations])
    const failures = []
    for (const rpc of this.connections) {
      try { await rpc.close(); this.connections.delete(rpc) } catch (error) { failures.push(error) }
    }
    if (failures.length) throw new AggregateError(failures, 'History processes still require cleanup')
  }
}

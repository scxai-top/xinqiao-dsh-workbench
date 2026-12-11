/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash, randomUUID } from 'node:crypto'
import { chmod, lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'

const FORMAT = 1
const HOST = /^(?:[A-Za-z0-9_.-]+@)?(?:[A-Za-z0-9][A-Za-z0-9._-]*|\[[0-9A-Fa-f:]+\])$/
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DIAGNOSTICS = new Set(['ssh-unavailable', 'ssh-authentication', 'ssh-host-key', 'ssh-timeout', 'ssh-failed', 'ssh-response-invalid', 'ssh-cleanup'])
export const REMOTE_CONNECTION_CAPABILITIES = Object.freeze({
  targetManagement: true,
  versionDiagnostics: true,
  remoteWorkbench: false,
  reason: 'remote-host-transport-required',
})
const remoteProbe = [
  'printf "DSH_REMOTE_DIAG_V1\\n"',
  'uname -s 2>/dev/null || printf "unknown\\n"',
  'node --version 2>/dev/null || printf "missing\\n"',
  'codex --version 2>/dev/null || printf "missing\\n"',
  'claude --version 2>/dev/null || printf "missing\\n"',
  'printf "DSH_REMOTE_DIAG_END\\n"',
  '',
].join('\n')

const fail = code => { throw Object.assign(new Error(code), { remoteConnectionCode: code }) }
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function normalizeDraft(draft, id = randomUUID()) {
  if (!isRecord(draft) || Object.keys(draft).some(key => !['name', 'host', 'port', 'identityPath'].includes(key)) ||
      typeof draft.name !== 'string' || typeof draft.host !== 'string' ||
      !(draft.identityPath == null || typeof draft.identityPath === 'string')) fail('invalid')
  const name = draft.name.trim()
  const host = draft.host.trim()
  const port = draft.port === '' || draft.port === null || draft.port === undefined ? null : draft.port
  const identityPath = typeof draft.identityPath === 'string' ? draft.identityPath.trim() || null : null
  if (!name || name.length > 80 || /[\0\r\n]/.test(name) ||
      !HOST.test(host) || host.startsWith('-') ||
      (port !== null && (!Number.isSafeInteger(port) || port < 1 || port > 65535)) ||
      (identityPath !== null && (identityPath.length > 4096 || /[\0\r\n]/.test(identityPath) ||
        !(isAbsolute(identityPath) || /^~\/[A-Za-z0-9_./-]+$/.test(identityPath))))) fail('invalid')
  return {
    id,
    name,
    host,
    port,
    identityPath,
    lastCheckedAt: null,
    status: 'unchecked',
    remote: null,
    diagnostic: null,
  }
}

function validConnection(value) {
  if (!isRecord(value) || !ID.test(value.id) || typeof value.name !== 'string' ||
      !value.name || value.name.length > 80 || /[\0\r\n]/.test(value.name) || !HOST.test(value.host) || value.host.startsWith('-') ||
      !(value.port === null || Number.isSafeInteger(value.port) && value.port >= 1 && value.port <= 65535) ||
      !(value.identityPath === null || typeof value.identityPath === 'string' && value.identityPath.length <= 4096 && !/[\0\r\n]/.test(value.identityPath) &&
        (isAbsolute(value.identityPath) || /^~\/[A-Za-z0-9_./-]+$/.test(value.identityPath))) ||
      !(value.lastCheckedAt === null || Number.isSafeInteger(value.lastCheckedAt) && value.lastCheckedAt >= 0) ||
      !['unchecked', 'ready', 'failed'].includes(value.status) ||
      !(value.remote === null || isRecord(value.remote)) ||
      !(value.diagnostic === null || DIAGNOSTICS.has(value.diagnostic))) return false
  if (value.remote !== null && (
    !['macOS', 'Linux', 'other', 'unknown'].includes(value.remote.platform) ||
    !(value.remote.nodeVersion === null || typeof value.remote.nodeVersion === 'string' &&
      /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value.remote.nodeVersion)) ||
    !isRecord(value.remote.harnesses) ||
    !['codex', 'claude'].every(id => value.remote.harnesses[id] &&
      typeof value.remote.harnesses[id].available === 'boolean' &&
      (value.remote.harnesses[id].version === null || typeof value.remote.harnesses[id].version === 'string'))
  )) return false
  return true
}

function snapshot(connections) {
  return {
    revision: createHash('sha256').update(JSON.stringify(connections)).digest('hex'),
    items: structuredClone(connections),
  }
}

function parseProbe(output) {
  const begin = output.lastIndexOf('DSH_REMOTE_DIAG_V1\n')
  const end = output.indexOf('DSH_REMOTE_DIAG_END', begin)
  if (begin < 0 || end < 0) fail('ssh-response-invalid')
  const lines = output.slice(begin + 'DSH_REMOTE_DIAG_V1\n'.length, end).trim().split(/\r?\n/u)
  if (lines.length !== 4) fail('ssh-response-invalid')
  const [platformName, nodeOutput, codexOutput, claudeOutput] = lines
  const match = (text, pattern) => pattern.exec(text)?.[1] ?? null
  const nodeVersion = match(nodeOutput, /^v?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/u)
  const codexVersion = match(codexOutput, /\bcodex(?:-cli)?\s+(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/iu)
  const claudeVersion = match(claudeOutput, /\b(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s+\(Claude Code\)/u)
  return {
    platform: platformName === 'Darwin' ? 'macOS' : platformName === 'Linux' ? 'Linux' : platformName === 'missing' ? 'unknown' : 'other',
    nodeVersion,
    harnesses: {
      codex: { available: codexVersion !== null, version: codexVersion },
      claude: { available: claudeVersion !== null, version: claudeVersion },
    },
  }
}

function diagnosticFor(error) {
  if (DIAGNOSTICS.has(error?.remoteConnectionCode)) return error.remoteConnectionCode
  const code = error?.code
  if (code === 'ENOENT' || code === 'EACCES') return 'ssh-unavailable'
  if (code === 'ETIMEDOUT' || code === 'timeout') return 'ssh-timeout'
  return 'ssh-failed'
}

export function createRemoteConnectionsManager({ filePath, subprocess, timeoutMs = 12000 }) {
  if (typeof filePath !== 'string' || !isAbsolute(filePath) || !subprocess ||
      typeof subprocess.resolveExecutable !== 'function' || typeof subprocess.spawn !== 'function' ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 120000) {
    throw new TypeError('Remote connections require an absolute store path and DSH subprocess service')
  }
  const lifetime = new AbortController()
  const cleanups = new Set()
  const pending = new Set()
  let tail = Promise.resolve()
  const serial = task => {
    const next = tail.then(task)
    tail = next.catch(() => {})
    return next
  }

  async function read() {
    const metadata = await lstat(filePath).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error))
    if (!metadata) return []
    const directory = await lstat(dirname(filePath)).catch(() => null)
    if (!directory?.isDirectory() || directory.isSymbolicLink() ||
        (directory.mode & 0o077) !== 0 ||
        (typeof process.getuid === 'function' && directory.uid !== process.getuid()) ||
        !metadata.isFile() || metadata.isSymbolicLink() || (metadata.mode & 0o077) !== 0 ||
        (typeof process.getuid === 'function' && metadata.uid !== process.getuid())) fail('store-invalid')
    let value
    try { value = JSON.parse(await readFile(filePath, 'utf8')) } catch { fail('store-invalid') }
    if (!isRecord(value) || value.format !== FORMAT || !Array.isArray(value.connections) ||
        value.connections.length > 100 || value.connections.some(item => !validConnection(item)) ||
        new Set(value.connections.map(item => item.id)).size !== value.connections.length) fail('store-invalid')
    return value.connections
  }

  async function write(connections) {
    await mkdir(dirname(filePath), { recursive: true, mode: 0o700 })
    const directory = await lstat(dirname(filePath))
    if (!directory.isDirectory() || directory.isSymbolicLink() ||
        (typeof process.getuid === 'function' && directory.uid !== process.getuid())) fail('store-invalid')
    await chmod(dirname(filePath), 0o700)
    const temporary = join(dirname(filePath), `.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, `${JSON.stringify({ format: FORMAT, connections }, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
      await chmod(temporary, 0o600)
      await rename(temporary, filePath)
      await chmod(filePath, 0o600)
    } finally {
      await rm(temporary, { force: true })
    }
  }

  async function runSsh(connection, signal) {
    signal.throwIfAborted()
    if (cleanups.size) fail('ssh-cleanup')
    let executable
    try { executable = await subprocess.resolveExecutable('ssh') } catch { fail('ssh-unavailable') }
    signal.throwIfAborted()
    if (!executable) fail('ssh-unavailable')
    const argv = [executable, '-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
      '-o', 'ConnectionAttempts=1', '-o', 'StrictHostKeyChecking=yes', '-o', 'UpdateHostKeys=no']
    if (connection.port !== null) argv.push('-p', String(connection.port))
    if (connection.identityPath) argv.push('-i', connection.identityPath)
    argv.push(connection.host, 'sh -s')
    const environment = {}
    for (const key of ['HOME', 'PATH', 'USER', 'LOGNAME', 'SSH_AUTH_SOCK']) {
      const value = process.env[key]
      if (typeof value === 'string' && value && !/[\0\r\n]/.test(value)) environment[key] = value
    }
    const abort = new AbortController()
    const combined = AbortSignal.any([signal, abort.signal])
    const handle = subprocess.spawn({
      argv,
      cwd: dirname(filePath),
      env: environment,
      graceMs: 1000,
      signal: combined,
      stdio: { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' },
    })
    const done = Promise.resolve(handle.done)
    let cleaning
    let cleaned = false
    const cleanup = () => {
      if (cleaned) return Promise.resolve()
      if (cleaning) return cleaning
      cleaning = (async () => {
        if (!combined.aborted) handle.terminate()
        // done alone confirms only the direct command; DSH also owns its descendant range.
        try { await done } catch {}
        if (typeof handle.waitForExit !== 'function' || !await handle.waitForExit()) fail('ssh-cleanup')
        cleaned = true
        cleanups.delete(cleanup)
      })().catch(() => fail('ssh-cleanup')).finally(() => { cleaning = undefined })
      return cleaning
    }
    cleanups.add(cleanup)
    const readBounded = async (stream, limit) => {
      if (!stream) fail('ssh-failed')
      let text = ''
      stream.setEncoding('utf8')
      for await (const chunk of stream) {
        text += chunk
        if (text.length > limit) fail('ssh-response-invalid')
      }
      return text
    }
    const output = readBounded(handle.stdout, 16384)
    const diagnostics = readBounded(handle.stderr, 8192)
    const processResult = done.catch(error => { throw error })
    let timer
    let timedOut = false
    let rejectCancelled
    const cancelled = new Promise((_, reject) => { rejectCancelled = reject })
    const cancel = () => rejectCancelled(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      signal.throwIfAborted()
      if (!handle.stdin || !handle.stdout) fail('ssh-failed')
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true
          abort.abort(new Error('timeout'))
          reject(Object.assign(new Error('timeout'), { remoteConnectionCode: 'ssh-timeout' }))
        }, timeoutMs)
      })
      handle.stdin.end(remoteProbe)
      const [text, stderr, result] = await Promise.race([
        Promise.all([output, diagnostics, processResult]),
        deadline,
        cancelled,
      ])
      if (result.exitCode !== 0) {
        if (/host key verification failed/i.test(stderr)) fail('ssh-host-key')
        if (/permission denied/i.test(stderr)) fail('ssh-authentication')
        fail('ssh-failed')
      }
      return parseProbe(text)
    } catch (error) {
      if (timedOut) throw Object.assign(new Error('ssh-timeout'), { remoteConnectionCode: 'ssh-timeout' })
      throw error
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      await cleanup()
    }
  }

  return {
    capabilities: REMOTE_CONNECTION_CAPABILITIES,
    async close() {
      lifetime.abort(Object.assign(new Error('Remote diagnostics closed'), { code: 'REMOTE_CLOSED' }))
      await Promise.allSettled([...pending])
      const results = await Promise.allSettled([...cleanups].map(cleanup => cleanup()))
      if (results.some(result => result.status === 'rejected')) fail('ssh-cleanup')
    },
    async list() { return snapshot(await read()) },
    async save({ expectedRevision, draft, id }) {
      return serial(async () => {
        const connections = await read()
        if (snapshot(connections).revision !== expectedRevision) fail('conflict')
        const previousIndex = id === undefined ? -1 : connections.findIndex(item => item.id === id)
        if (id !== undefined && previousIndex < 0) fail('not-found')
        const item = normalizeDraft(draft, id ?? randomUUID())
        if (connections.some((connection, index) => index !== previousIndex && connection.name.toLowerCase() === item.name.toLowerCase())) fail('duplicate-name')
        const next = [...connections]
        if (previousIndex < 0) next.push(item)
        else next[previousIndex] = item
        if (next.length > 100) fail('limit')
        await write(next)
        return snapshot(next)
      })
    },
    async remove({ expectedRevision, id }) {
      return serial(async () => {
        const connections = await read()
        if (snapshot(connections).revision !== expectedRevision) fail('conflict')
        if (!ID.test(id)) fail('invalid')
        const next = connections.filter(item => item.id !== id)
        if (next.length === connections.length) fail('not-found')
        await write(next)
        return snapshot(next)
      })
    },
    probe({ expectedRevision, id, signal }) {
      const combined = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal
      const task = serial(async () => {
        combined.throwIfAborted()
        const connections = await read()
        if (snapshot(connections).revision !== expectedRevision) fail('conflict')
        const index = connections.findIndex(item => item.id === id)
        if (index < 0) fail('not-found')
        let remote = null
        let diagnostic = null
        try { remote = await runSsh(connections[index], combined) } catch (error) { diagnostic = diagnosticFor(error) }
        // Cancelled or disposed views do not publish a late ready/failed result.
        combined.throwIfAborted()
        const next = [...connections]
        next[index] = {
          ...connections[index],
          lastCheckedAt: Date.now(),
          status: remote ? 'ready' : 'failed',
          remote,
          diagnostic,
        }
        await write(next)
        return { ...snapshot(next), diagnostic }
      })
      pending.add(task)
      void task.finally(() => pending.delete(task)).catch(() => {})
      return task
    },
  }
}

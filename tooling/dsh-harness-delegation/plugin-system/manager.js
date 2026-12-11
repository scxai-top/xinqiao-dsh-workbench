/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, join } from 'node:path'
import { mkdir as defaultMkdir, readFile as defaultReadFile, rename as defaultRename, writeFile as defaultWriteFile } from 'node:fs/promises'
import { comparePluginVersions, normalizePluginManifest } from './manifest.js'

const STATE_VERSION = '1.0.0'

export class PluginManagerError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'PluginManagerError'
    this.code = code
    Object.assign(this, details)
  }
}

const fail = (code, message, details = {}) => { throw new PluginManagerError(code, message, details) }
const freeze = value => Object.freeze(value)
const now = () => new Date().toISOString()

function validateState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || input.schemaVersion !== STATE_VERSION || !input.plugins || typeof input.plugins !== 'object' || Array.isArray(input.plugins)) fail('PLUGIN_STATE_CORRUPT', 'plugin state file has an invalid shape')
  const plugins = {}
  for (const [id, state] of Object.entries(input.plugins)) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) fail('PLUGIN_STATE_CORRUPT', `plugin state for ${id} is invalid`, { id })
    const manifest = normalizePluginManifest(state.manifest)
    if (manifest.id !== id || typeof state.installed !== 'boolean' || typeof state.enabled !== 'boolean' || typeof state.installedAt !== 'string' || typeof state.updatedAt !== 'string') fail('PLUGIN_STATE_CORRUPT', `plugin state for ${id} is invalid`, { id })
    let archive
    if (state.archive !== undefined) {
      if (!state.archive || typeof state.archive !== 'object' || Array.isArray(state.archive) ||
        Object.keys(state.archive).some(key => !['file', 'sha256', 'size'].includes(key)) ||
        typeof state.archive.file !== 'string' || !state.archive.file || state.archive.file.startsWith('/') ||
        state.archive.file.split('/').some(part => !part || part === '.' || part === '..') ||
        !/^[a-f0-9]{64}$/i.test(state.archive.sha256) ||
        !Number.isSafeInteger(state.archive.size) || state.archive.size < 1) {
        fail('PLUGIN_STATE_CORRUPT', `plugin archive state for ${id} is invalid`, { id })
      }
      archive = { file: state.archive.file, sha256: state.archive.sha256.toLowerCase(), size: state.archive.size }
    }
    plugins[id] = { installed: state.installed, enabled: state.enabled, version: manifest.version, manifest, installedAt: state.installedAt, updatedAt: state.updatedAt, ...(archive ? { archive } : {}) }
  }
  return { schemaVersion: STATE_VERSION, plugins }
}

export function createPluginManager(options = {}) {
  const storageFile = options.storageFile
  if (typeof storageFile !== 'string' || !isAbsolute(storageFile)) fail('PLUGIN_STORAGE_FILE_INVALID', 'storageFile must be an absolute path')
  const archiveDirectory = options.archiveDirectory ?? join(dirname(storageFile), 'archives')
  if (typeof archiveDirectory !== 'string' || !isAbsolute(archiveDirectory)) fail('PLUGIN_ARCHIVE_DIRECTORY_INVALID', 'archiveDirectory must be an absolute path')
  const readFile = options.readFile ?? defaultReadFile
  const writeFile = options.writeFile ?? defaultWriteFile
  const rename = options.rename ?? defaultRename
  const mkdir = options.mkdir ?? defaultMkdir
  const clock = options.clock ?? now
  let state = { schemaVersion: STATE_VERSION, plugins: {} }
  let loaded = false
  let operation = Promise.resolve()

  const snapshotState = () => freeze({ schemaVersion: state.schemaVersion, plugins: freeze(Object.fromEntries(Object.entries(state.plugins).sort(([a], [b]) => a.localeCompare(b)).map(([id, value]) => [id, freeze({ ...value, manifest: value.manifest })]))) })
  const requireLoaded = () => { if (!loaded) fail('PLUGIN_MANAGER_NOT_LOADED', 'call load() before using the manager') }
  const requirePlugin = id => { const item = state.plugins[id]; if (!item) fail('PLUGIN_NOT_FOUND', `plugin ${id} is not installed`, { id }); return item }

  async function persist(next) {
    await mkdir(dirname(storageFile), { recursive: true, mode: 0o700 })
    const temporary = join(dirname(storageFile), `.${storageFile.split('/').pop()}.${process.pid}.${randomUUID()}.tmp`)
    try {
      await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
      await rename(temporary, storageFile)
    } catch (error) {
      try { await options.rm?.(temporary) } catch {}
      throw new PluginManagerError('PLUGIN_STATE_WRITE_FAILED', 'could not atomically persist plugin state', { cause: error })
    }
  }

  async function enqueue(task) {
    const result = operation.then(task, task)
    operation = result.catch(() => {})
    return result
  }

  async function load() {
    return enqueue(async () => {
      try {
        const text = await readFile(storageFile, 'utf8')
        state = validateState(JSON.parse(text))
      } catch (error) {
        if (error?.code === 'ENOENT') { state = { schemaVersion: STATE_VERSION, plugins: {} }; loaded = true; return snapshotState() }
        if (error instanceof PluginManagerError && error.code === 'PLUGIN_STATE_CORRUPT') throw error
        fail('PLUGIN_STATE_CORRUPT', 'plugin state file could not be read safely', { cause: error })
      }
      loaded = true
      return snapshotState()
    })
  }

  async function install(input, { enabled = true, allowDowngrade = false, archive } = {}) {
    return enqueue(async () => {
      requireLoaded()
      const manifest = normalizePluginManifest(input)
      const previous = state.plugins[manifest.id]
      if (previous && comparePluginVersions(manifest.version, previous.version) < 0 && !allowDowngrade) fail('PLUGIN_DOWNGRADE_REJECTED', `plugin ${manifest.id} cannot be downgraded`, { id: manifest.id, currentVersion: previous.version, requestedVersion: manifest.version })
      const next = { ...state, plugins: { ...state.plugins } }
      const timestamp = clock()
      if (archive !== undefined) {
        if (!archive || typeof archive !== 'object' || Array.isArray(archive) ||
          Object.keys(archive).some(key => !['file', 'sha256', 'size'].includes(key)) ||
          typeof archive.file !== 'string' || !archive.file || archive.file.startsWith('/') ||
          archive.file.split('/').some(part => !part || part === '.' || part === '..') ||
          !/^[a-f0-9]{64}$/i.test(archive.sha256) || !Number.isSafeInteger(archive.size) || archive.size < 1) {
          fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive metadata is invalid', { id: manifest.id })
        }
      }
      next.plugins[manifest.id] = { installed: true, enabled: Boolean(enabled), version: manifest.version, manifest, installedAt: previous?.installedAt ?? timestamp, updatedAt: timestamp,
        ...(archive ? { archive: { file: archive.file, sha256: archive.sha256.toLowerCase(), size: archive.size } } : previous?.archive ? { archive: previous.archive } : {}) }
      await persist(next)
      state = next
      return freeze({ ...next.plugins[manifest.id], manifest })
    })
  }

  async function setEnabled(id, enabled) {
    return enqueue(async () => {
      requireLoaded()
      const previous = requirePlugin(id)
      const next = { ...state, plugins: { ...state.plugins, [id]: { ...previous, enabled: Boolean(enabled), updatedAt: clock() } } }
      await persist(next)
      state = next
      return freeze({ ...next.plugins[id], manifest: next.plugins[id].manifest })
    })
  }

  async function remove(id) {
    return enqueue(async () => {
      requireLoaded()
      requirePlugin(id)
      for (const item of Object.values(state.plugins)) for (const dependency of item.manifest.dependencies) if (dependency.id === id && !dependency.optional) fail('PLUGIN_DEPENDENCY_PROTECTED', `plugin ${id} is required by ${item.manifest.id}`, { id, dependent: item.manifest.id })
      const next = { ...state, plugins: { ...state.plugins } }
      delete next.plugins[id]
      await persist(next)
      state = next
      return freeze({ removed: true, id })
    })
  }

  function get(id) { requireLoaded(); const item = state.plugins[id]; return item ? freeze({ ...item, manifest: item.manifest }) : undefined }
  function list() { requireLoaded(); return freeze(Object.values(snapshotState().plugins)) }
  function validate() {
    requireLoaded()
    const diagnostics = []
    for (const item of Object.values(state.plugins)) {
      for (const dependency of item.manifest.dependencies) {
        const target = state.plugins[dependency.id]
        if (!target && !dependency.optional) diagnostics.push({ code: 'missing', id: item.manifest.id, dependency: dependency.id })
        else if (target && item.enabled && (!target.installed || !target.enabled) && !dependency.optional) diagnostics.push({ code: target.installed ? 'disabled' : 'missing', id: item.manifest.id, dependency: dependency.id })
      }
    }
    const visiting = new Set(), visited = new Set()
    const walk = (id, path) => {
      if (visiting.has(id)) { diagnostics.push({ code: 'cycle', id, cycle: [...path.slice(path.indexOf(id)), id] }); return }
      if (visited.has(id)) return
      visiting.add(id)
      for (const dependency of state.plugins[id]?.manifest.dependencies ?? []) if (state.plugins[dependency.id]) walk(dependency.id, [...path, dependency.id])
      visiting.delete(id); visited.add(id)
    }
    for (const id of Object.keys(state.plugins)) walk(id, [id])
    return freeze(diagnostics.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))
  }

  return Object.freeze({ load, snapshot: snapshotState, install, enable: id => setEnabled(id, true), disable: id => setEnabled(id, false), remove, get, list, validate, archiveDirectory, async drain() { await operation } })
}

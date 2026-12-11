/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash } from 'node:crypto'

export const PLUGIN_MANIFEST_VERSION = '1.0.0'

const ID = /^[a-z][a-z0-9._-]{0,63}$/u
const VERSION = /^\d+\.\d+\.\d+$/u
const ROUTE = /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/u
const STORAGE = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/u
const PACKAGE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u
const SHA256 = /^[a-f0-9]{64}$/iu
const SOURCE_TYPES = new Set(['file', 'url', 'registry'])
const RELOAD_MODES = new Set(['hot', 'restart-required'])
const MANIFEST_KEYS = new Set([
  'manifestVersion', 'id', 'packageName', 'displayName', 'version', 'hostContractVersion',
  'dshCompatibility', 'entry', 'capabilities', 'storageNamespace', 'routes', 'dependencies',
  'source', 'integrity', 'reload',
])

export class PluginManifestError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'PluginManifestError'
    this.code = code
    Object.assign(this, details)
  }
}

const fail = (code, message, details = {}) => { throw new PluginManifestError(code, message, details) }

function text(value, field, max = 256) {
  if (typeof value !== 'string' || value.length === 0 || value.trim() !== value || value.length > max) {
    fail('PLUGIN_MANIFEST_INVALID', `${field} must be non-empty trimmed text of at most ${max} characters`, { field, received: value })
  }
  return value
}

function exactVersion(value, field) {
  text(value, field, 32)
  if (!VERSION.test(value)) fail('PLUGIN_VERSION_INVALID', `${field} must use numeric major.minor.patch form`, { field, received: value })
  return value
}

function relativeEntry(value) {
  text(value, 'entry', 256)
  if (!value.startsWith('./') || value.includes('\\') || value.split('/').includes('..')) {
    fail('PLUGIN_ENTRY_INVALID', 'entry must be a relative package path below the plugin root', { field: 'entry', received: value })
  }
  return value
}

function route(value, field) {
  text(value, field, 256)
  if (!ROUTE.test(value) || value.includes('//') || value.includes('..') || value.includes('?') || value.includes('#') || /%2e|%2f/iu.test(value)) {
    fail('PLUGIN_ROUTE_INVALID', `${field} must be an absolute route without query, fragment, or traversal`, { field, received: value })
  }
  return value
}

function storageNamespace(value) {
  text(value, 'storageNamespace', 256)
  if (!STORAGE.test(value)) fail('PLUGIN_STORAGE_NAMESPACE_INVALID', 'storageNamespace must be a relative path below the plugin data root', { field: 'storageNamespace', received: value })
  return value
}

function sortedUniqueStrings(value, field, pattern = null) {
  if (!Array.isArray(value)) fail('PLUGIN_MANIFEST_INVALID', `${field} must be an array`, { field, received: value })
  const result = []
  const seen = new Set()
  for (const item of value) {
    text(item, `${field} entry`, 128)
    if (pattern && !pattern.test(item)) fail('PLUGIN_MANIFEST_INVALID', `${field} contains an invalid entry`, { field, received: item })
    if (!seen.has(item)) { seen.add(item); result.push(item) }
  }
  return result.sort()
}

function dependencies(value, pluginId) {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail('PLUGIN_DEPENDENCIES_INVALID', 'dependencies must be an array', { field: 'dependencies' })
  const result = value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail('PLUGIN_DEPENDENCY_INVALID', 'dependency must be an object', { field: `dependencies[${index}]` })
    const keys = Object.keys(item)
    for (const key of keys) if (!['id', 'range', 'optional'].includes(key)) fail('PLUGIN_UNKNOWN_FIELD', `Unknown dependency field ${key}`, { field: `dependencies[${index}].${key}` })
    const id = text(item.id, `dependencies[${index}].id`, 64)
    if (!ID.test(id)) fail('PLUGIN_DEPENDENCY_INVALID', 'dependency id is invalid', { field: `dependencies[${index}].id`, received: id })
    if (id === pluginId) fail('PLUGIN_DEPENDENCY_SELF', 'plugin cannot depend on itself', { field: `dependencies[${index}].id`, id })
    const range = text(item.range, `dependencies[${index}].range`, 256)
    const optional = item.optional === undefined ? false : item.optional
    if (typeof optional !== 'boolean') fail('PLUGIN_DEPENDENCY_INVALID', 'dependency optional must be boolean', { field: `dependencies[${index}].optional` })
    return Object.freeze({ id, range, optional })
  })
  const seen = new Set()
  for (const item of result) {
    if (seen.has(item.id)) fail('PLUGIN_DEPENDENCY_DUPLICATE', `dependency ${item.id} is declared more than once`, { id: item.id })
    seen.add(item.id)
  }
  return result.sort((left, right) => left.id.localeCompare(right.id))
}

function source(value) {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('PLUGIN_SOURCE_INVALID', 'source must be an object', { field: 'source' })
  for (const key of Object.keys(value)) if (!['type', 'location'].includes(key)) fail('PLUGIN_UNKNOWN_FIELD', `Unknown source field ${key}`, { field: `source.${key}` })
  const type = value.type
  if (!SOURCE_TYPES.has(type)) fail('PLUGIN_SOURCE_INVALID', 'source.type is unsupported', { field: 'source.type', received: type })
  return Object.freeze({ type, location: text(value.location, 'source.location', 2048) })
}

function integrity(value) {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('PLUGIN_INTEGRITY_INVALID', 'integrity must be an object', { field: 'integrity' })
  for (const key of Object.keys(value)) if (!['algorithm', 'value'].includes(key)) fail('PLUGIN_UNKNOWN_FIELD', `Unknown integrity field ${key}`, { field: `integrity.${key}` })
  if (value.algorithm !== 'sha256' || typeof value.value !== 'string' || !SHA256.test(value.value)) {
    fail('PLUGIN_INTEGRITY_INVALID', 'integrity must contain a sha256 value', { field: 'integrity' })
  }
  return Object.freeze({ algorithm: 'sha256', value: value.value.toLowerCase() })
}

export function normalizePluginManifest(input, options = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('PLUGIN_MANIFEST_INVALID', 'manifest must be an object')
  for (const key of Object.keys(input)) if (!MANIFEST_KEYS.has(key)) fail('PLUGIN_UNKNOWN_FIELD', `Unknown plugin manifest field ${key}`, { field: key })
  const manifestVersion = input.manifestVersion ?? PLUGIN_MANIFEST_VERSION
  if (manifestVersion !== PLUGIN_MANIFEST_VERSION) fail('PLUGIN_MANIFEST_VERSION_UNSUPPORTED', 'unsupported plugin manifest version', { received: manifestVersion, expected: PLUGIN_MANIFEST_VERSION })
  const id = text(input.id, 'id', 64)
  if (!ID.test(id)) fail('PLUGIN_ID_INVALID', 'id must be a lowercase plugin identifier', { field: 'id', received: id })
  const packageName = text(input.packageName, 'packageName', 256)
  if (!PACKAGE.test(packageName)) fail('PLUGIN_PACKAGE_NAME_INVALID', 'packageName must be a valid npm package name', { field: 'packageName', received: packageName })
  const displayName = text(input.displayName, 'displayName', 128)
  const version = exactVersion(input.version, 'version')
  const hostContractVersion = exactVersion(input.hostContractVersion, 'hostContractVersion')
  const dshCompatibility = text(input.dshCompatibility, 'dshCompatibility', 256)
  const entry = relativeEntry(input.entry)
  const capabilities = sortedUniqueStrings(input.capabilities ?? [], 'capabilities', /^[a-z][a-z0-9._:-]{0,63}$/u)
  const routes = sortedUniqueStrings(input.routes, 'routes').map((value, index) => route(value, `routes[${index}]`))
  if (routes.length === 0) fail('PLUGIN_ROUTES_INVALID', 'routes must contain at least one route', { field: 'routes' })
  const reload = input.reload
  if (!reload || typeof reload !== 'object' || Array.isArray(reload) || Object.keys(reload).some(key => key !== 'mode') || !RELOAD_MODES.has(reload.mode)) {
    fail('PLUGIN_RELOAD_INVALID', 'reload.mode must be hot or restart-required', { field: 'reload.mode', received: reload?.mode })
  }
  const normalized = {
    manifestVersion: PLUGIN_MANIFEST_VERSION,
    id,
    packageName,
    displayName,
    version,
    hostContractVersion,
    dshCompatibility,
    entry,
    capabilities: Object.freeze(capabilities),
    storageNamespace: storageNamespace(input.storageNamespace),
    routes: Object.freeze(routes),
    dependencies: Object.freeze(dependencies(input.dependencies, id)),
    reload: Object.freeze({ mode: reload.mode }),
  }
  const sourceValue = source(input.source)
  const integrityValue = integrity(input.integrity)
  if (sourceValue) normalized.source = sourceValue
  if (integrityValue) normalized.integrity = integrityValue
  if (options.requireSource === true && !sourceValue) fail('PLUGIN_SOURCE_REQUIRED', 'source is required for this operation', { field: 'source' })
  return deepFreeze(normalized)
}

export function manifestFromPackageJson(packageJson, source) {
  if (!packageJson || typeof packageJson !== 'object' || Array.isArray(packageJson)) fail('PLUGIN_PACKAGE_INVALID', 'package.json must be an object')
  const plugin = packageJson.dsh?.plugin
  if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin)) fail('PLUGIN_PACKAGE_PLUGIN_METADATA_MISSING', 'package.json.dsh.plugin is required')
  const exports = packageJson.exports
  const entry = plugin.entry ?? (typeof exports === 'object' && typeof exports['.'] === 'string' ? exports['.'] : undefined)
  return normalizePluginManifest({
    ...plugin,
    packageName: plugin.packageName ?? packageJson.name,
    version: plugin.version ?? packageJson.version,
    entry,
    ...(source === undefined ? {} : { source }),
  })
}

export function comparePluginVersions(left, right) {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

export function routeClaimsOverlap(left, right) {
  const a = left.endsWith('/') ? left : `${left}\u0000`
  const b = right.endsWith('/') ? right : `${right}\u0000`
  return left.endsWith('/') ? right.startsWith(left) : right.endsWith('/') ? left.startsWith(right) : a === b
}

export function storagePathsOverlap(left, right) {
  return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`)
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return Object.freeze(value)
  for (const child of Object.values(value)) deepFreeze(child)
  return Object.freeze(value)
}

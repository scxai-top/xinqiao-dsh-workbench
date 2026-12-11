/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { normalizePluginManifest, routeClaimsOverlap, storagePathsOverlap } from './manifest.js'

export class PluginRegistryError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'PluginRegistryError'
    this.code = code
    Object.assign(this, details)
  }
}

const fail = (code, message, details = {}) => { throw new PluginRegistryError(code, message, details) }
const snapshot = entry => Object.freeze({ manifest: entry.manifest, owner: entry.owner, enabled: entry.enabled })

function routeList(value) {
  if (value === undefined) return []
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') return [...(value.exact ?? []), ...(value.prefixes ?? [])]
  fail('PLUGIN_RESERVED_ROUTES_INVALID', 'reservedRoutes must be an array or an exact/prefix object')
}

export function createPluginRegistry(options = {}) {
  const entries = new Map()
  const reservedRoutes = routeList(options.reservedRoutes)
  const reservedStorage = options.reservedStorageNamespaces ?? []
  if (!Array.isArray(reservedStorage)) fail('PLUGIN_RESERVED_STORAGE_INVALID', 'reservedStorageNamespaces must be an array')
  const reservedRouteValues = reservedRoutes.map((route, index) => {
    if (typeof route !== 'string' || !route.startsWith('/')) fail('PLUGIN_RESERVED_ROUTES_INVALID', `reserved route ${index} is invalid`)
    return route
  })
  const reservedStorageValues = reservedStorage.map((path, index) => {
    if (typeof path !== 'string' || !path || path.startsWith('/') || path.includes('..')) fail('PLUGIN_RESERVED_STORAGE_INVALID', `reserved storage namespace ${index} is invalid`)
    return path
  })

  function assertAvailable(manifest, ignoreId) {
    for (const route of manifest.routes) {
      for (const reserved of reservedRouteValues) if (routeClaimsOverlap(route, reserved)) fail('PLUGIN_ROUTE_RESERVED', `route ${route} overlaps reserved route ${reserved}`, { id: manifest.id, route, reservedRoute: reserved })
    }
    for (const reserved of reservedStorageValues) if (storagePathsOverlap(manifest.storageNamespace, reserved)) fail('PLUGIN_STORAGE_RESERVED', `storage namespace ${manifest.storageNamespace} overlaps reserved namespace ${reserved}`, { id: manifest.id, storageNamespace: manifest.storageNamespace, reservedStorageNamespace: reserved })
    for (const entry of entries.values()) {
      if (entry.manifest.id === ignoreId) continue
      if (entry.manifest.packageName === manifest.packageName) fail('PLUGIN_PACKAGE_DUPLICATE', `package ${manifest.packageName} is already registered`, { id: manifest.id, existingId: entry.manifest.id })
      if (storagePathsOverlap(entry.manifest.storageNamespace, manifest.storageNamespace)) fail('PLUGIN_STORAGE_OVERLAP', `storage namespace ${manifest.storageNamespace} overlaps ${entry.manifest.id}`, { id: manifest.id, existingId: entry.manifest.id })
      for (const route of manifest.routes) for (const existingRoute of entry.manifest.routes) if (routeClaimsOverlap(route, existingRoute)) fail('PLUGIN_ROUTE_OVERLAP', `route ${route} overlaps ${entry.manifest.id}`, { id: manifest.id, existingId: entry.manifest.id, route, existingRoute })
    }
  }

  function register(input, { owner = 'unknown', enabled = true } = {}) {
    const manifest = normalizePluginManifest(input, options.manifestOptions)
    if (entries.has(manifest.id)) fail('PLUGIN_ID_DUPLICATE', `plugin ${manifest.id} is already registered`, { id: manifest.id })
    assertAvailable(manifest)
    const token = Symbol(manifest.id)
    const entry = { manifest, owner, enabled: Boolean(enabled), token }
    entries.set(manifest.id, entry)
    return Object.freeze({ ...snapshot(entry), token, unregister: () => unregister(manifest.id, token) })
  }

  function unregister(id, token) {
    const entry = entries.get(id)
    if (!entry || entry.token !== token) return Object.freeze({ removed: false, id })
    entries.delete(id)
    return Object.freeze({ removed: true, id })
  }

  function setEnabled(id, enabled) {
    const entry = entries.get(id)
    if (!entry) fail('PLUGIN_NOT_FOUND', `plugin ${id} is not registered`, { id })
    entry.enabled = Boolean(enabled)
    return snapshot(entry)
  }

  function get(id) { const entry = entries.get(id); return entry ? snapshot(entry) : undefined }
  function list() { return Object.freeze([...entries.values()].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id)).map(snapshot)) }
  function has(id) { return entries.has(id) }
  function resolve(id) { return get(id) }

  function validateDependencies() {
    const diagnostics = []
    for (const entry of entries.values()) {
      for (const dependency of entry.manifest.dependencies) {
        const target = entries.get(dependency.id)
        if (!target) {
          if (!dependency.optional) diagnostics.push({ code: 'missing', id: entry.manifest.id, dependency: dependency.id, optional: false })
        } else if (entry.enabled && !target.enabled && !dependency.optional) {
          diagnostics.push({ code: 'disabled', id: entry.manifest.id, dependency: dependency.id })
        }
      }
    }
    const visiting = new Set()
    const visited = new Set()
    const walk = (id, path) => {
      if (visiting.has(id)) {
        const cycle = [...path.slice(path.indexOf(id)), id]
        diagnostics.push({ code: 'cycle', id, cycle })
        return
      }
      if (visited.has(id)) return
      visiting.add(id)
      const entry = entries.get(id)
      for (const dependency of entry?.manifest.dependencies ?? []) if (entries.has(dependency.id)) walk(dependency.id, [...path, dependency.id])
      visiting.delete(id)
      visited.add(id)
    }
    for (const id of entries.keys()) walk(id, [id])
    return Object.freeze(diagnostics.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))
  }

  return Object.freeze({ register, unregister, setEnabled, get, list, has, resolve, validateDependencies, get reservedRoutes() { return Object.freeze([...reservedRouteValues]) }, get reservedStorageNamespaces() { return Object.freeze([...reservedStorageValues]) } })
}

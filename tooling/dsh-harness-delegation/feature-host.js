/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { isAbsolute, relative, resolve } from 'node:path'

const CONTRACT_VERSION = '1.1.0'
const LEGACY_CONTRACT_VERSION = '1.0.0'
const DEFAULT_STORAGE_NAMESPACE_PREFIX = ''
const DEFAULT_ROUTE_PREFIX = '/api/local-harness/'
const DEFAULT_ROUTE_ROOTS = Object.freeze(['/api/'])
import { CORE_ROUTE_RESERVATIONS, CORE_STORAGE_RESERVATIONS, CORE_LEGACY_STORAGE_OWNERS, CORE_FEATURE_OWNERS } from './core-reservations.js'
const FEATURE_ID_PATTERN = /^[a-z][a-z0-9._-]{0,63}$/u
const CAPABILITY_PATTERN = /^[a-z][a-z0-9._:-]{0,63}$/u
const STORAGE_PATH_PATTERN = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/u
const ROUTE_PATH_PATTERN = /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/
const FEATURE_KEYS = new Set([
  'contractVersion', 'id', 'displayName', 'capabilities', 'storageNamespace',
  'route', 'routes', 'routePrefix', 'routePrefixes', 'cleanup',
])

/** Stable version of the localHarnessFeatureHost contract. */
export const LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION = CONTRACT_VERSION
/** Storage declarations are relative to the plugin data directory. */
export const LOCAL_HARNESS_FEATURE_STORAGE_NAMESPACE_PREFIX = DEFAULT_STORAGE_NAMESPACE_PREFIX
/** Legacy default route prefix for prefix-style feature declarations. */
export const LOCAL_HARNESS_FEATURE_ROUTE_PREFIX = DEFAULT_ROUTE_PREFIX
/** Default route roots accepted by the Host for exact and prefix claims. */
export const LOCAL_HARNESS_FEATURE_ROUTE_ROOTS = DEFAULT_ROUTE_ROOTS
export { CORE_ROUTE_RESERVATIONS, CORE_STORAGE_RESERVATIONS, CORE_LEGACY_STORAGE_OWNERS, CORE_FEATURE_OWNERS }

export class LocalHarnessFeatureHostError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'LocalHarnessFeatureHostError'
    this.code = code
    Object.assign(this, details)
  }
}

function fail(code, message, details) {
  throw new LocalHarnessFeatureHostError(code, message, details)
}

function text(value, field, { max = 256 } = {}) {
  if (typeof value !== 'string' || value.trim() !== value || value.length === 0 || value.length > max) {
    fail('FEATURE_DESCRIPTOR_INVALID', field + ' must be non-empty trimmed text of at most ' + max + ' characters', { field })
  }
  return value
}

function version(value, field = 'contractVersion') {
  text(value, field, { max: 32 })
  if (!VERSION_PATTERN.test(value)) fail('FEATURE_CONTRACT_VERSION_INVALID', field + ' must use numeric major.minor.patch form', { field, received: value })
  return value
}

function pathSegments(value) {
  return value.split('/').filter(Boolean)
}

function routePath(value, field, { exact = false } = {}) {
  text(value, field, { max: 256 })
  if (!ROUTE_PATH_PATTERN.test(value) || /%2e|%2f/iu.test(value) || value.includes('//') || value.includes('..') || value.includes('?') || value.includes('#')) {
    fail('FEATURE_ROUTE_INVALID', field + ' must be an absolute route without query, fragment, or traversal segments', { field, received: value })
  }
  const trailing = value.endsWith('/')
  if (exact === true && trailing) fail('FEATURE_ROUTE_INVALID', field + ' must be an exact route without a trailing slash', { field, received: value })
  if (exact === false && !trailing) fail('FEATURE_ROUTE_PREFIX_INVALID', field + ' must be a slash-terminated route prefix', { field, received: value })
  if (pathSegments(value).length === 0) fail('FEATURE_ROUTE_INVALID', field + ' must contain a route segment', { field, received: value })
  return value
}

function storagePath(value) {
  text(value, 'storageNamespace', { max: 256 })
  if (!STORAGE_PATH_PATTERN.test(value)) {
    fail('FEATURE_STORAGE_NAMESPACE_INVALID', 'storageNamespace must be a relative path under the plugin data directory', { received: value })
  }
  return value
}

function storagePrefix(value) {
  if (value === '') return value
  return storagePath(value)
}

function storagePathsOverlap(left, right) {
  const leftSegments = left.split('/')
  const rightSegments = right.split('/')
  return startsWithSegments(leftSegments, rightSegments) || startsWithSegments(rightSegments, leftSegments)
}

function normalizeRouteRoots(value) {
  const roots = value === undefined ? DEFAULT_ROUTE_ROOTS : value
  if (!Array.isArray(roots) || roots.length === 0 || roots.length > 32) {
    fail('FEATURE_ROUTE_ROOTS_INVALID', 'routeRoots must be a non-empty array of at most 32 route prefixes')
  }
  const normalized = []
  const seen = new Set()
  for (const root of roots) {
    const candidate = routePath(root, 'routeRoots entry')
    if (!candidate.endsWith('/')) fail('FEATURE_ROUTE_ROOTS_INVALID', 'routeRoots entries must be slash-terminated prefixes', { received: candidate })
    const segments = pathSegments(candidate)
    const featureSegment = segments[1]
    const isDefaultApiRoot = segments.length === 1 && segments[0] === 'api'
    const isLocalHarnessRoot = segments[0] === 'api' && (
      featureSegment === 'local-harness' || /^local-harness-[a-z][a-z0-9._-]*$/u.test(featureSegment ?? '')
    )
    if (!isDefaultApiRoot && !isLocalHarnessRoot) {
      fail('FEATURE_ROUTE_ROOTS_INVALID', 'routeRoots entries must stay within the local harness namespace', { received: candidate })
    }
    if (!seen.has(candidate)) {
      seen.add(candidate)
      normalized.push(candidate)
    }
  }
  return Object.freeze(normalized)
}

function normalizeRouteClaims(feature) {
  const exact = []
  const prefixes = []
  const seen = new Set()
  const add = (value, kind, field) => {
    const route = routePath(value, field, { exact: kind === 'exact' })
    const key = kind + ':' + route
    if (seen.has(key)) fail('FEATURE_ROUTE_OVERLAP', 'feature declares duplicate ' + kind + ' route "' + route + '"', { route, kind })
    seen.add(key)
    const target = kind === 'exact' ? exact : prefixes
    target.push(route)
  }
  if (feature.route !== undefined) add(feature.route, 'exact', 'route')
  if (feature.routes !== undefined) {
    if (!Array.isArray(feature.routes) || feature.routes.length === 0 || feature.routes.length > 64) fail('FEATURE_ROUTES_INVALID', 'routes must be a non-empty array of exact routes')
    for (const route of feature.routes) add(route, 'exact', 'routes entry')
  }
  if (feature.routePrefix !== undefined) add(feature.routePrefix, 'prefix', 'routePrefix')
  if (feature.routePrefixes !== undefined) {
    if (!Array.isArray(feature.routePrefixes) || feature.routePrefixes.length === 0 || feature.routePrefixes.length > 64) fail('FEATURE_ROUTE_PREFIXES_INVALID', 'routePrefixes must be a non-empty array of route prefixes')
    for (const prefix of feature.routePrefixes) add(prefix, 'prefix', 'routePrefixes entry')
  }
  if (exact.length === 0 && prefixes.length === 0) fail('FEATURE_ROUTES_INVALID', 'feature must declare at least one exact route or route prefix')
  return { exact, prefixes }
}

function routeClaimList(claims) {
  const exact = claims.exact ?? claims.routes ?? []
  const prefixes = claims.prefixes ?? claims.routePrefixes ?? []
  return [
    ...exact.map(path => ({ path, kind: 'exact' })),
    ...prefixes.map(path => ({ path, kind: 'prefix' })),
  ]
}

function startsWithSegments(candidate, prefix) {
  return prefix.every((segment, index) => candidate[index] === segment)
}

function routeClaimsOverlap(left, right) {
  const leftSegments = pathSegments(left.path)
  const rightSegments = pathSegments(right.path)
  if (left.kind === 'exact' && right.kind === 'exact') return leftSegments.length === rightSegments.length && startsWithSegments(leftSegments, rightSegments)
  if (left.kind === 'prefix' && right.kind === 'prefix') {
    return startsWithSegments(leftSegments, rightSegments) || startsWithSegments(rightSegments, leftSegments)
  }
  const exact = left.kind === 'exact' ? leftSegments : rightSegments
  const prefix = left.kind === 'prefix' ? leftSegments : rightSegments
  return exact.length > prefix.length && startsWithSegments(exact, prefix)
}

function routeAllowed(claim, roots, featureId) {
  const claimSegments = pathSegments(claim.path)
  const firstFeatureSegment = claimSegments[1]
  const expectedPrefix = 'local-harness-' + featureId
  const localHarnessShape = claimSegments[0] === 'api' && typeof firstFeatureSegment === 'string' && (
    firstFeatureSegment === expectedPrefix || firstFeatureSegment.startsWith(expectedPrefix + '-')
  )
  return localHarnessShape && roots.some(root => startsWithSegments(claimSegments, pathSegments(root)))
}

function routeReservationsOverlap(claim, reserved) {
  return routeClaimsOverlap(claim, { path: reserved, kind: reserved.endsWith('/') ? 'prefix' : 'exact' })
}

function descriptorSnapshot(descriptor) {
  return Object.freeze({
    contractVersion: descriptor.contractVersion,
    id: descriptor.id,
    displayName: descriptor.displayName,
    capabilities: Object.freeze([...descriptor.capabilities]),
    storageNamespace: descriptor.storageNamespace,
    routes: Object.freeze([...descriptor.routes]),
    routePrefixes: Object.freeze([...descriptor.routePrefixes]),
  })
}

/**
 * Validate and normalize one feature registration without importing or opening feature code.
 * Storage is declared relative to the plugin data directory. Routes may be exact paths or
 * slash-terminated prefixes and are checked against the Host's route roots.
 */
export function validateLocalHarnessFeature(feature, {
  contractVersion = CONTRACT_VERSION,
  storageNamespacePrefix = DEFAULT_STORAGE_NAMESPACE_PREFIX,
  routeRoots = DEFAULT_ROUTE_ROOTS,
  routePrefix: legacyRouteRoot,
  reservedRoutes = CORE_ROUTE_RESERVATIONS,
  reservedStorage = CORE_STORAGE_RESERVATIONS,
} = {}) {
  version(contractVersion)
  const namespacePrefix = storagePrefix(storageNamespacePrefix)
  const roots = normalizeRouteRoots(legacyRouteRoot === undefined ? routeRoots : [legacyRouteRoot])
  if (!feature || typeof feature !== 'object' || Array.isArray(feature)) fail('FEATURE_DESCRIPTOR_INVALID', 'feature registration must be an object')
  try {
    for (const key of Object.keys(feature)) if (!FEATURE_KEYS.has(key)) fail('FEATURE_DESCRIPTOR_UNKNOWN_FIELD', 'feature registration contains unknown field "' + key + '"', { field: key })
  } catch (error) {
    if (error instanceof LocalHarnessFeatureHostError) throw error
    fail('FEATURE_DESCRIPTOR_INVALID', 'feature registration could not be inspected')
  }
  const receivedVersion = version(feature.contractVersion)
  if (receivedVersion !== contractVersion && !(contractVersion === CONTRACT_VERSION && receivedVersion === LEGACY_CONTRACT_VERSION)) {
    fail('FEATURE_CONTRACT_VERSION_MISMATCH', 'feature contract ' + receivedVersion + ' is incompatible with Host contract ' + contractVersion, {
      expected: contractVersion,
      received: receivedVersion,
      featureId: typeof feature.id === 'string' ? feature.id : undefined,
    })
  }
  const id = text(feature.id, 'id', { max: 64 })
  if (!FEATURE_ID_PATTERN.test(id)) fail('FEATURE_ID_INVALID', 'id must start with a lowercase letter and contain only lowercase letters, digits, dot, underscore, or hyphen', { featureId: id })
  const displayName = text(feature.displayName, 'displayName', { max: 120 })
  if (!Array.isArray(feature.capabilities) || feature.capabilities.length > 32) fail('FEATURE_CAPABILITIES_INVALID', 'capabilities must be an array with at most 32 entries', { featureId: id })
  const capabilities = []
  const seenCapabilities = new Set()
  for (const capability of feature.capabilities) {
    if (typeof capability !== 'string' || !CAPABILITY_PATTERN.test(capability)) fail('FEATURE_CAPABILITIES_INVALID', 'capability for feature "' + id + '" has unsupported syntax', { featureId: id })
    if (seenCapabilities.has(capability)) fail('FEATURE_CAPABILITIES_INVALID', 'feature "' + id + '" declares duplicate capability "' + capability + '"', { featureId: id, capability })
    seenCapabilities.add(capability)
    capabilities.push(capability)
  }
  const namespace = storagePath(feature.storageNamespace)
  const expectedStorage = 'features/' + id
  const legacyOwner = CORE_LEGACY_STORAGE_OWNERS[namespace]
  if (namespace !== expectedStorage && legacyOwner !== id) {
    fail('FEATURE_STORAGE_NAMESPACE_INVALID', 'feature "' + id + '" must use exactly ' + expectedStorage + ' or its assigned legacy storage path', { featureId: id, received: namespace })
  }
  if (namespacePrefix && namespace !== namespacePrefix && !namespace.startsWith(namespacePrefix + '/')) {
    fail('FEATURE_STORAGE_NAMESPACE_INVALID', 'feature "' + id + '" must use storage path below "' + namespacePrefix + '"', { featureId: id, expectedPrefix: namespacePrefix, received: namespace })
  }
  const claims = normalizeRouteClaims(feature)
  for (const claim of routeClaimList(claims)) {
    const reservedMatch = [...(reservedRoutes.exact ?? []), ...(reservedRoutes.prefixes ?? [])].find(reserved => routeReservationsOverlap(claim, reserved))
    if (reservedMatch) fail('FEATURE_ROUTE_RESERVED', 'feature route conflicts with a core reserved route', { featureId: id, route: claim.path, reservedRoute: reservedMatch })
    if (!routeAllowed(claim, roots, id)) fail('FEATURE_ROUTE_ROOT_INVALID', 'feature "' + id + '" route "' + claim.path + '" is outside Host route roots', { featureId: id, route: claim.path, kind: claim.kind })
  }
  const allClaims = routeClaimList(claims)
  for (let index = 0; index < allClaims.length; index += 1) {
    for (let other = index + 1; other < allClaims.length; other += 1) {
      if (routeClaimsOverlap(allClaims[index], allClaims[other])) fail('FEATURE_ROUTE_OVERLAP', 'feature "' + id + '" declares overlapping routes', { featureId: id, routes: [allClaims[index], allClaims[other]] })
    }
  }
  if (feature.cleanup !== undefined && typeof feature.cleanup !== 'function') fail('FEATURE_LIFECYCLE_INVALID', 'feature "' + id + '" cleanup must be a function', { featureId: id })
  return Object.freeze({
    contractVersion: receivedVersion,
    id,
    displayName,
    capabilities: Object.freeze(capabilities),
    storageNamespace: namespace,
    routes: Object.freeze(claims.exact),
    routePrefixes: Object.freeze(claims.prefixes),
    cleanup: feature.cleanup,
  })
}

function cleanupFailure(featureId, error) {
  const message = error instanceof Error && error.message ? error.message : String(error)
  return Object.freeze({ featureId, code: 'FEATURE_CLEANUP_FAILED', message })
}

/**
 * Create the explicit, process-local registry exposed as localHarnessFeatureHost.
 * It stores metadata and cleanup callbacks only; it does not load modules or expose Host internals.
 */
export function createLocalHarnessFeatureHost({
  contractVersion = CONTRACT_VERSION,
  storageDirectory,
  storageNamespacePrefix = DEFAULT_STORAGE_NAMESPACE_PREFIX,
  routeRoots = DEFAULT_ROUTE_ROOTS,
  routePrefixes,
  routePrefix,
} = {}) {
  version(contractVersion)
  if (typeof storageDirectory !== 'string' || !isAbsolute(storageDirectory)) fail('FEATURE_STORAGE_DIRECTORY_INVALID', 'storageDirectory must be an absolute path')
  const trustedStorageDirectory = resolve(storageDirectory)
  const namespacePrefix = storagePrefix(storageNamespacePrefix)
  const configuredRoots = routePrefix !== undefined
    ? [routePrefix]
    : routePrefixes !== undefined
      ? routePrefixes
      : routeRoots
  const roots = normalizeRouteRoots(configuredRoots)
  const entries = new Map()
  const inactiveOwners = new Map()
  let state = 'open'
  let closePromise

  const assertOpen = () => {
    if (state !== 'open') fail('FEATURE_HOST_CLOSED', 'feature Host is ' + state, { state })
  }
  const assertCompatible = received => {
    const candidate = version(received)
    if (candidate !== contractVersion && !(contractVersion === CONTRACT_VERSION && candidate === LEGACY_CONTRACT_VERSION)) fail('FEATURE_CONTRACT_VERSION_MISMATCH', 'feature contract ' + candidate + ' is incompatible with Host contract ' + contractVersion, { expected: contractVersion, received: candidate })
    return true
  }
  const ownership = featureId => {
    const expectedOwner = Object.hasOwn(CORE_FEATURE_OWNERS, featureId) ? CORE_FEATURE_OWNERS[featureId] : undefined
    const entry = entries.get(featureId)
    const observedInactiveOwners = inactiveOwners.get(featureId)
    const inactiveOwnerList = observedInactiveOwners
      ? [...new Set(observedInactiveOwners.values())]
      : []
    return Object.freeze({
      featureId,
      expectedOwner,
      activeOwner: entry?.owner,
      inactiveOwners: Object.freeze(inactiveOwnerList),
      state: entry ? 'active' : expectedOwner ? 'inactive' : 'absent',
    })
  }
  const unregister = async (id, token) => {
    const entry = entries.get(id)
    if (!entry || token !== undefined && entry.token !== token) return Object.freeze({ removed: false, featureId: id })
    entries.delete(id)
    if (entry.descriptor.cleanup) {
      try {
        await entry.descriptor.cleanup()
      } catch (error) {
        return Object.freeze({ removed: true, featureId: id, failure: cleanupFailure(id, error) })
      }
    }
    return Object.freeze({ removed: true, featureId: id })
  }
  const close = () => {
    if (closePromise) return closePromise
    state = 'closing'
    closePromise = (async () => {
      const failures = []
      for (const [id, entry] of [...entries].reverse()) {
        entries.delete(id)
        if (!entry.descriptor.cleanup) continue
        try {
          await entry.descriptor.cleanup()
        } catch (error) {
          failures.push(cleanupFailure(id, error))
        }
      }
      inactiveOwners.clear()
      state = 'closed'
      return Object.freeze({ closed: true, failures: Object.freeze(failures) })
    })()
    return closePromise
  }

  return Object.freeze({
    contractVersion,
    storageNamespacePrefix: namespacePrefix,
    routeRoots: roots,
    routePrefix: roots.includes(DEFAULT_ROUTE_PREFIX) ? DEFAULT_ROUTE_PREFIX : roots[0],
    get state() { return state },
    assertCompatible,
    register(feature, { owner } = {}) {
      assertOpen()
      const descriptor = validateLocalHarnessFeature(feature, { contractVersion, storageNamespacePrefix: namespacePrefix, routeRoots: roots })
      const expectedOwner = Object.hasOwn(CORE_FEATURE_OWNERS, descriptor.id) ? CORE_FEATURE_OWNERS[descriptor.id] : undefined
      if (expectedOwner && (typeof owner !== 'string' || owner.trim() === '')) {
        fail('FEATURE_OWNER_INVALID', 'owner must be a non-empty string for core feature "' + descriptor.id + '"', { featureId: descriptor.id })
      }
      if (expectedOwner && owner !== expectedOwner) {
        let owners = inactiveOwners.get(descriptor.id)
        if (!owners) {
          owners = new Map()
          inactiveOwners.set(descriptor.id, owners)
        }
        const token = Symbol(descriptor.id)
        owners.set(token, owner)
        let removed = false
        return Object.freeze({
          featureId: descriptor.id,
          active: false,
          reason: 'FEATURE_OWNER_INACTIVE',
          unregister: async () => {
            if (removed) return Object.freeze({ removed: false, featureId: descriptor.id })
            removed = true
            owners.delete(token)
            if (owners.size === 0) inactiveOwners.delete(descriptor.id)
            return Object.freeze({ removed: true, featureId: descriptor.id })
          },
        })
      }
      if (entries.has(descriptor.id)) fail('FEATURE_ID_DUPLICATE', 'feature identity "' + descriptor.id + '" is already registered', { featureId: descriptor.id })
      const claims = routeClaimList(descriptor)
      for (const entry of entries.values()) {
        if (storagePathsOverlap(descriptor.storageNamespace, entry.descriptor.storageNamespace)) {
          fail('FEATURE_STORAGE_OVERLAP', 'feature storage path "' + descriptor.storageNamespace + '" overlaps feature "' + entry.descriptor.id + '" storage path "' + entry.descriptor.storageNamespace + '"', {
            featureId: descriptor.id,
            existingFeatureId: entry.descriptor.id,
            storageNamespace: descriptor.storageNamespace,
            existingStorageNamespace: entry.descriptor.storageNamespace,
          })
        }
        for (const existing of entry.claims) {
          for (const incoming of claims) {
            if (routeClaimsOverlap(existing, incoming)) fail('FEATURE_ROUTE_OVERLAP', 'feature route "' + incoming.path + '" overlaps feature "' + entry.descriptor.id + '" route "' + existing.path + '"', {
              featureId: descriptor.id,
              existingFeatureId: entry.descriptor.id,
              route: incoming.path,
              existingRoute: existing.path,
            })
          }
        }
      }
      const storageDirectory = resolve(trustedStorageDirectory, descriptor.storageNamespace)
      const storageRelativePath = relative(trustedStorageDirectory, storageDirectory)
      if (!storageRelativePath || (storageRelativePath.startsWith('../') || storageRelativePath.startsWith('..\\')) || storageRelativePath === '..' || isAbsolute(storageRelativePath)) {
        fail('FEATURE_STORAGE_NAMESPACE_INVALID', 'feature storage path must remain under the trusted storage directory', { featureId: descriptor.id, storageNamespace: descriptor.storageNamespace })
      }
      const token = Symbol(descriptor.id)
      entries.set(descriptor.id, { descriptor, claims, token, owner })
      return Object.freeze({
        featureId: descriptor.id,
        storageDirectory,
        unregister: () => unregister(descriptor.id, token),
      })
    },
    ownership,
    has(id) {
      return typeof id === 'string' && entries.has(id)
    },
    get(id) {
      const entry = entries.get(id)
      return entry ? descriptorSnapshot(entry.descriptor) : undefined
    },
    list() {
      return Object.freeze([...entries.values()].map(entry => descriptorSnapshot(entry.descriptor)))
    },
    close,
  })
}

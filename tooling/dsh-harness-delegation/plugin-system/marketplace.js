/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import { comparePluginVersions } from './manifest.js'
import { importPluginArchive, pluginArchiveLimits } from './archive.js'

const CONTRACT_VERSION = '1.0.0'
const CATALOG_MAX_BYTES = 1024 * 1024
const MAX_DESCRIPTION = 2000
const ID = /^[a-z][a-z0-9._-]{0,63}$/u
const VERSION = /^\d+\.\d+\.\d+$/u
const SHA256 = /^[a-f0-9]{64}$/iu
const CATEGORY = /^[a-z][a-z0-9._-]{0,31}$/u

export class PluginMarketplaceError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'PluginMarketplaceError'
    this.code = code
    Object.assign(this, details)
  }
}

const fail = (code, message, details = {}) => { throw new PluginMarketplaceError(code, message, details) }
const text = (value, field, max) => {
  if (typeof value !== 'string' || value.length === 0 || value.trim() !== value || value.length > max || /[\0\r\n]/u.test(value)) {
    fail('PLUGIN_MARKETPLACE_INVALID', `${field} is invalid`, { field })
  }
  return value
}

function httpsUrl(value, field) {
  let url
  try { url = new URL(text(value, field, 2048)) } catch { fail('PLUGIN_MARKETPLACE_INVALID', `${field} must be a valid HTTPS URL`, { field }) }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) {
    fail('PLUGIN_MARKETPLACE_INVALID', `${field} must be an HTTPS URL without credentials or a fragment`, { field })
  }
  return url.href
}

function normalizeArchive(value, validateUrl) {
  if (value === undefined || value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('PLUGIN_MARKETPLACE_INVALID', 'archive is invalid')
  const keys = Object.keys(value)
  if (keys.some(key => !['url', 'size', 'sha256'].includes(key)) || typeof value.url !== 'string' ||
      !Number.isSafeInteger(value.size) || value.size < 1 || value.size > pluginArchiveLimits.maxBytes || !SHA256.test(value.sha256)) {
    fail('PLUGIN_MARKETPLACE_INVALID', 'archive metadata is invalid')
  }
  const url = validateUrl ? validateUrl(value.url) : httpsUrl(value.url, 'archive.url')
  return Object.freeze({ url, size: value.size, sha256: value.sha256.toLowerCase() })
}

export function normalizeMarketplaceItem(input, { validateArchiveUrl } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace item is invalid')
  const allowed = new Set(['id', 'displayName', 'description', 'version', 'publisher', 'category', 'dshCompatibility', 'hostContractVersion', 'repositoryUrl', 'documentationUrl', 'archive', 'featured'])
  if (Object.keys(input).some(key => !allowed.has(key))) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace item contains an unknown field')
  const id = text(input.id, 'id', 64)
  if (!ID.test(id)) fail('PLUGIN_MARKETPLACE_INVALID', 'id is invalid')
  const version = text(input.version, 'version', 32)
  if (!VERSION.test(version)) fail('PLUGIN_MARKETPLACE_INVALID', 'version is invalid')
  const category = text(input.category ?? 'other', 'category', 32)
  if (!CATEGORY.test(category)) fail('PLUGIN_MARKETPLACE_INVALID', 'category is invalid')
  const item = {
    id,
    displayName: text(input.displayName, 'displayName', 128),
    description: text(input.description ?? '', 'description', MAX_DESCRIPTION),
    version,
    publisher: text(input.publisher ?? 'Community', 'publisher', 128),
    category,
    dshCompatibility: text(input.dshCompatibility ?? '*', 'dshCompatibility', 256),
    hostContractVersion: text(input.hostContractVersion ?? '1.1.0', 'hostContractVersion', 32),
    featured: input.featured === true,
  }
  for (const key of ['repositoryUrl', 'documentationUrl']) if (input[key] !== undefined) item[key] = httpsUrl(input[key], key)
  const archive = normalizeArchive(input.archive, validateArchiveUrl)
  if (archive) item.archive = archive
  return Object.freeze(item)
}

export function normalizeMarketplaceCatalog(input, options = {}) {
  const value = Array.isArray(input) ? { items: input } : input
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace catalog is invalid')
  if (value.contractVersion !== undefined && value.contractVersion !== CONTRACT_VERSION) fail('PLUGIN_MARKETPLACE_INVALID', 'unsupported marketplace contract')
  if (!Array.isArray(value.items) || value.items.length > 500) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace catalog items are invalid')
  const items = value.items.map(item => normalizeMarketplaceItem(item, options)).sort((left, right) => left.id.localeCompare(right.id) || comparePluginVersions(right.version, left.version))
  const seen = new Set()
  for (const item of items) {
    const key = `${item.id}@${item.version}`
    if (seen.has(key)) fail('PLUGIN_MARKETPLACE_DUPLICATE', `marketplace item ${key} is duplicated`, { id: item.id, version: item.version })
    seen.add(key)
  }
  return Object.freeze({ contractVersion: CONTRACT_VERSION, items: Object.freeze(items) })
}

function catalogBytes(value) {
  const bytes = Buffer.from(JSON.stringify({ contractVersion: CONTRACT_VERSION, items: value.items }, null, 2) + '\n')
  if (bytes.byteLength > CATALOG_MAX_BYTES) fail('PLUGIN_MARKETPLACE_TOO_LARGE', 'marketplace catalog is too large')
  return bytes
}

async function readCatalog(file) {
  try {
    const text = await readFile(file, 'utf8')
    if (Buffer.byteLength(text) > CATALOG_MAX_BYTES) fail('PLUGIN_MARKETPLACE_TOO_LARGE', 'marketplace catalog is too large')
    return normalizeMarketplaceCatalog(JSON.parse(text))
  } catch (error) {
    if (error?.code === 'ENOENT') return normalizeMarketplaceCatalog({ items: [] })
    if (error instanceof PluginMarketplaceError) throw error
    fail('PLUGIN_MARKETPLACE_INVALID', 'cached marketplace catalog cannot be read safely', { cause: error })
  }
}

async function persistCatalog(file, catalog) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = join(dirname(file), `.${file.split('/').pop()}.${process.pid}.tmp`)
  try {
    await writeFile(temporary, catalogBytes(catalog), { encoding: 'utf8', mode: 0o600 })
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    fail('PLUGIN_MARKETPLACE_WRITE_FAILED', 'marketplace catalog could not be saved', { cause: error })
  }
}

async function consume(response, limit, signal, receive) {
  if (!response.ok || !response.body) fail('PLUGIN_MARKETPLACE_UNAVAILABLE', 'marketplace source did not return a body')
  let size = 0
  for await (const chunk of response.body) {
    signal?.throwIfAborted()
    size += chunk.byteLength
    if (size > limit) {
      await response.body.cancel().catch(() => {})
      fail('PLUGIN_MARKETPLACE_TOO_LARGE', 'marketplace response is too large')
    }
    await receive(chunk)
  }
  return size
}

export function createHttpsPluginMarketplaceProvider({ catalogUrl, allowedOrigins = [], fetch = globalThis.fetch } = {}) {
  if (typeof fetch !== 'function') fail('PLUGIN_MARKETPLACE_SOURCE_INVALID', 'marketplace fetch is unavailable')
  const initial = new URL(catalogUrl)
  const allowed = new Set(allowedOrigins.length ? allowedOrigins : [initial.origin])
  const validateUrl = value => {
    let url
    try { url = new URL(value) } catch { fail('PLUGIN_MARKETPLACE_SOURCE_INVALID', 'marketplace URL is invalid') }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowed.has(url.origin)) fail('PLUGIN_MARKETPLACE_SOURCE_INVALID', 'marketplace URL is outside the trusted origins')
    return url.href
  }
  const catalogEndpoint = validateUrl(catalogUrl)
  const archives = new Map()
  const request = async (url, signal) => {
    for (let redirect = 0; redirect <= 3; redirect++) {
      signal?.throwIfAborted()
      const response = await fetch(validateUrl(url), { signal, redirect: 'manual' })
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel().catch(() => {})
        if (!location || redirect === 3) fail('PLUGIN_MARKETPLACE_SOURCE_INVALID', 'marketplace redirect is invalid')
        url = new URL(location, url).href
        continue
      }
      return response
    }
    fail('PLUGIN_MARKETPLACE_SOURCE_INVALID', 'marketplace redirect limit exceeded')
  }
  return Object.freeze({
    source: { type: 'https', location: catalogEndpoint },
    async list({ signal } = {}) {
      const response = await request(catalogEndpoint, signal)
      const chunks = []
      await consume(response, CATALOG_MAX_BYTES, signal, chunk => { chunks.push(Buffer.from(chunk)) })
      let data
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (error) { fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace catalog is not valid JSON', { cause: error }) }
      const catalog = normalizeMarketplaceCatalog(data, { validateArchiveUrl: validateUrl })
      archives.clear()
      for (const item of catalog.items) if (item.archive) archives.set(`${item.id}@${item.version}`, item.archive.url)
      return catalog
    },
    async download({ item, destination, signal }) {
      if (!item?.archive || typeof destination !== 'string' || !isAbsolute(destination)) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace download arguments are invalid')
      const configured = archives.get(`${item.id}@${item.version}`)
      const url = configured ?? validateUrl(item.archive.url)
      if (configured && url !== item.archive.url) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace item is not from the current catalog')
      const file = createWriteStream(destination, { flags: 'wx', mode: 0o600 })
      const hash = createHash('sha256')
      let size = 0
      try {
        const response = await request(url, signal)
        await consume(response, item.archive.size, signal, async chunk => {
          size += chunk.byteLength
          hash.update(chunk)
          if (!file.write(chunk)) await new Promise(resolve => file.once('drain', resolve))
        })
        await new Promise((resolve, reject) => { file.end(error => error ? reject(error) : resolve()) })
      } catch (error) {
        file.destroy()
        await rm(destination, { force: true }).catch(() => {})
        throw error
      }
      if (size !== item.archive.size || hash.digest('hex') !== item.archive.sha256) {
        await rm(destination, { force: true }).catch(() => {})
        fail('PLUGIN_MARKETPLACE_INTEGRITY', 'marketplace archive checksum does not match')
      }
    },
  })
}

export function createPluginMarketplace({ directory, manager, provider, clock = () => new Date().toISOString() } = {}) {
  if (typeof directory !== 'string' || !isAbsolute(directory) || !manager) fail('PLUGIN_MARKETPLACE_INVALID', 'marketplace arguments are invalid')
  const catalogFile = join(directory, 'catalog.json')
  const archiveDirectory = manager.archiveDirectory
  let catalog = normalizeMarketplaceCatalog({ items: [] })
  let loaded = false
  let lastSyncedAt = null
  let operation = Promise.resolve()

  const enqueue = task => {
    const result = operation.then(task, task)
    operation = result.catch(() => {})
    return result
  }
  const view = () => {
    const installed = new Map(manager.list().map(item => [item.manifest.id, item]))
    const items = catalog.items.map(item => {
      const current = installed.get(item.id)
      const installedVersion = current?.version ?? null
      return {
        ...item,
        archive: item.archive ? { size: item.archive.size, sha256: item.archive.sha256 } : null,
        installed: Boolean(current?.installed),
        enabled: current?.enabled ?? false,
        installedVersion,
        updateAvailable: Boolean(installedVersion && comparePluginVersions(item.version, installedVersion) > 0),
      }
    })
    return {
      contractVersion: CONTRACT_VERSION,
      source: { configured: Boolean(provider), ...(provider?.source ?? {}), lastSyncedAt },
      items,
      cached: loaded,
    }
  }
  async function load() {
    return enqueue(async () => {
      catalog = await readCatalog(catalogFile)
      loaded = true
      return view()
    })
  }
  async function refresh() {
    return enqueue(async () => {
      if (!provider?.list) fail('PLUGIN_MARKETPLACE_SOURCE_UNCONFIGURED', 'marketplace source is not configured')
      const next = normalizeMarketplaceCatalog(await provider.list({}))
      await persistCatalog(catalogFile, next)
      catalog = next
      loaded = true
      lastSyncedAt = clock()
      return view()
    })
  }
  async function install(id, version) {
    return enqueue(async () => {
      if (!provider?.download) fail('PLUGIN_MARKETPLACE_SOURCE_UNCONFIGURED', 'marketplace source is not configured')
      if (typeof id !== 'string' || typeof version !== 'string') fail('PLUGIN_MARKETPLACE_INVALID', 'plugin id and version are required')
      const item = catalog.items.find(candidate => candidate.id === id && candidate.version === version)
      if (!item) fail('PLUGIN_MARKETPLACE_NOT_FOUND', 'marketplace plugin was not found')
      if (!item.archive) fail('PLUGIN_MARKETPLACE_NOT_INSTALLABLE', 'marketplace plugin has no install archive')
      await mkdir(directory, { recursive: true, mode: 0o700 })
      const temporaryDirectory = await mkdtemp(join(directory, 'download-'))
      const temporary = join(temporaryDirectory, `${item.id}-${item.version}.tgz`)
      try {
        await provider.download({ item, destination: temporary })
        const result = await importPluginArchive({
          file: temporary,
          filename: `${item.id}-${item.version}.tgz`,
          expectedSha256: item.archive.sha256,
          archiveDirectory,
          manager,
        })
        return { ...result, marketplace: { id: item.id, version: item.version } }
      } finally {
        await rm(temporaryDirectory, { recursive: true, force: true })
      }
    })
  }
  return Object.freeze({
    load,
    view,
    refresh,
    install,
    async drain() { await operation },
    get catalogFile() { return catalogFile },
  })
}

export const pluginMarketplaceLimits = Object.freeze({ catalogMaxBytes: CATALOG_MAX_BYTES })

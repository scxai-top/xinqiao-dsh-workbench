/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { archiveTool,executeArchive } from '../platform-runtime.js'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, rename } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { manifestFromPackageJson, normalizePluginManifest } from './manifest.js'

const execute = promisify(execFile)
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024
const MAX_UNPACKED_BYTES = 256 * 1024 * 1024
const MAX_ENTRIES = 4096
const MAX_PATH_LENGTH = 512
const TAR_TOOL=archiveTool()
const TAR_ENV=TAR_TOOL.env

export class PluginArchiveError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'PluginArchiveError'
    this.code = code
    Object.assign(this, details)
  }
}

const fail = (code, message, details = {}) => { throw new PluginArchiveError(code, message, details) }
const safeArchivePath = value => {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_PATH_LENGTH ||
    !value.startsWith('package/') || value.includes('\\') || /[:\0\r\n]/u.test(value)) return false
  if (value === 'package/') return true
  const parts = value.split('/')
  if (value.endsWith('/')) parts.pop()
  return parts.length > 1 && !parts.some(part => !part || part === '.' || part === '..' ||
    process.platform==='win32' && (/[. ]$/u.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part)))
}

async function digestFile(file) {
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(file)) {
    size += chunk.byteLength
    if (size > MAX_ARCHIVE_BYTES) fail('PLUGIN_ARCHIVE_TOO_LARGE', 'plugin archive exceeds the upload limit')
    hash.update(chunk)
  }
  return { size, sha256: hash.digest('hex') }
}

async function inspectAndExtract(file, staging) {
  const options = { env: TAR_ENV, timeout: 15000, maxBuffer: 8 * 1024 * 1024,...(process.platform==='win32'?{input:await readFile(file)}:{}) }
  const archive=process.platform==='win32'?'-':file
  let listing, verbose
  try {
    listing = (await executeArchive(TAR_TOOL.command, ['-tzf', archive], options)).stdout.trim().split(/\r?\n/u).filter(Boolean)
    verbose = (await executeArchive(TAR_TOOL.command, ['-tvzf', archive], options)).stdout.trim().split(/\r?\n/u).filter(Boolean)
  } catch (error) {
    fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive is not a readable gzip tar archive', { cause: error })
  }
  if (!listing.length || listing.length > MAX_ENTRIES || new Set(listing).size !== listing.length || listing.some(value => !safeArchivePath(value)) ||
    listing.filter(value => value === 'package/package.json').length !== 1) {
    fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive contains an invalid package layout')
  }
  if (verbose.length !== listing.length || verbose.some(line => !['-', 'd'].includes(line[0]))) {
    fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive contains unsupported links or special files')
  }
  try {
    await executeArchive(TAR_TOOL.command, process.platform==='win32'?['-xzf','-']:['-xzf',file,'-C',staging], { ...options,...(process.platform==='win32'?{cwd:staging}:{}),maxBuffer:1024*1024 })
  } catch (error) {
    fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive could not be extracted safely', { cause: error })
  }
  const packageRoot = join(staging, 'package')
  let total = 0
  let files = 0
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive contains a symbolic link')
      if (entry.isDirectory()) await walk(path)
      else if (entry.isFile()) {
        files++
        if (files > MAX_ENTRIES) fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive contains too many files')
        total += (await stat(path)).size
        if (total > MAX_UNPACKED_BYTES) fail('PLUGIN_ARCHIVE_TOO_LARGE', 'plugin archive expands beyond the upload limit')
      } else fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive contains an unsupported file type')
    }
  }
  await walk(packageRoot)
  return packageRoot
}

function uploadedFilename(value) {
  const name = basename(String(value || '').replaceAll('\\', '/'))
  if (!name || name.length > 256 || /[\0\r\n]/u.test(name) || !/\.(?:tgz|tar\.gz)$/iu.test(name)) {
    fail('PLUGIN_ARCHIVE_INVALID', 'upload must be a .tgz or .tar.gz plugin archive')
  }
  return name
}

export async function importPluginArchive({ file, filename, expectedSha256, archiveDirectory, manager }) {
  if (typeof file !== 'string' || typeof archiveDirectory !== 'string' || !manager) fail('PLUGIN_ARCHIVE_INVALID', 'plugin archive import arguments are invalid')
  const name = uploadedFilename(filename)
  const digest = await digestFile(file)
  if (expectedSha256 !== undefined && (!/^[a-f0-9]{64}$/iu.test(expectedSha256) || expectedSha256.toLowerCase() !== digest.sha256)) {
    fail('PLUGIN_ARCHIVE_INTEGRITY', 'plugin archive checksum does not match the supplied SHA-256')
  }
  const staging = await mkdtemp(join(dirname(archiveDirectory), '.plugin-upload-'))
  let destination
  let copied = false
  try {
    const packageRoot = await inspectAndExtract(file, staging)
    let packageJson
    try { packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8')) } catch (error) {
      fail('PLUGIN_PACKAGE_INVALID', 'plugin archive package.json is invalid', { cause: error })
    }
    const baseManifest = manifestFromPackageJson(packageJson, { type: 'file', location: name })
    const manifest = normalizePluginManifest({ ...baseManifest, integrity: { algorithm: 'sha256', value: digest.sha256 } })
    const relativeArchive = join(manifest.id, `${manifest.version}.tgz`)
    destination = join(archiveDirectory, relativeArchive)
    await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
    try {
      const existing = await digestFile(destination)
      if (existing.sha256 !== digest.sha256 || existing.size !== digest.size) fail('PLUGIN_VERSION_CONFLICT', 'a different archive with this plugin version is already stored', { id: manifest.id, version: manifest.version })
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      await rename(file, destination)
      await chmod(destination, 0o600)
      copied = true
    }
    const installed = await manager.install(manifest, { archive: { file: relativeArchive, sha256: digest.sha256, size: digest.size } })
    return { status: 'installed', plugin: installed, archive: { file: relativeArchive, sha256: digest.sha256, size: digest.size }, reloadImpact: 'restart-required' }
  } catch (error) {
    if (copied) await rm(destination, { force: true }).catch(() => {})
    throw error
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

export const pluginArchiveLimits = Object.freeze({ maxBytes: MAX_ARCHIVE_BYTES, maxUnpackedBytes: MAX_UNPACKED_BYTES })

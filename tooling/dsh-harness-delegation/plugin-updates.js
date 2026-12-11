/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { archiveTool,executeArchive } from './platform-runtime.js'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, lstat, chmod, rm, open,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { installationVersion, newerInstallationVersion } from './installation-version.js'

const execute = promisify(execFile)
const fail = code => { throw Object.assign(new Error(code), { managementCode: code }) }
const name = '@local/dsh-harness-delegation'
const terminal = new Set(['succeeded', 'restart-required', 'failed', 'cancelled'])
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const publicError = error => ['timeout', 'cancelled', 'release-invalid', 'integrity', 'not-newer', 'install-failed',
  'unknown', 'source-unconfigured', 'installer-unavailable','github-auth-required','github-access-denied','github-network','github-platform-missing','unsupported-platform','busy','conflict'].includes(error?.managementCode) ? error.managementCode : 'unavailable'

/** Explicit opt-in Host provider; no URL defaults and no request-supplied channel. */
export function createHttpsPluginUpdateProvider({ channelUrl, allowedOrigins, fetch = globalThis.fetch,
  platform = process.platform, arch = process.arch }) {
  const releases = new Map()
  const allowed = new Set(allowedOrigins)
  const validateUrl = value => {
    let url
    try { url = new URL(value) } catch { fail('release-invalid') }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowed.has(url.origin)) fail('release-invalid')
    return url.href
  }
  const channel = validateUrl(channelUrl)
  async function consume(url, signal, limit, receive) {
    for (let redirects = 0; redirects <= 3; redirects++) {
      signal.throwIfAborted()
      const response = await fetch(validateUrl(url), { signal, redirect: 'manual' })
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location || redirects === 3) fail('release-invalid')
        url = validateUrl(new URL(location, url).href)
        continue
      }
      if (!response.ok || !response.body) fail('unavailable')
      let count = 0
      for await (const chunk of response.body) {
        signal.throwIfAborted()
        count += chunk.byteLength
        if (count > limit) { await response.body.cancel().catch(() => {}); fail('integrity') }
        await receive(chunk)
      }
      signal.throwIfAborted()
      return count
    }
  }
  return {
    async check({ signal }) {
      const chunks = []
      await consume(channel, signal, 256 * 1024, chunk => chunks.push(Buffer.from(chunk)))
      let data
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { fail('release-invalid') }
      const release = releaseMetadata(data, platform, arch)
      const url = validateUrl(data.downloadUrl)
      releases.clear()
      releases.set(`${release.version}:${release.sha256}`, url)
      return release
    },
    async download({ release, destination, signal }) {
      const url = releases.get(`${release.version}:${release.sha256}`)
      if (!url) fail('release-invalid')
      const file = await open(destination, 'wx', 0o600)
      try {
        const size = await consume(url, signal, release.size, async chunk => {
          let offset = 0
          while (offset < chunk.byteLength) offset += (await file.write(chunk, offset, chunk.byteLength - offset)).bytesWritten
        })
        if (size !== release.size) fail('integrity')
      } finally { await file.close() }
    },
  }
}

function releaseMetadata(value, platform, arch) {
  try { installationVersion(value?.version) } catch { fail('release-invalid') }
  if (value.name !== name || value.platform !== platform || value.arch !== arch ||
      typeof value.releaseNotes !== 'string' || value.releaseNotes.length > 100000 ||
      !/^[a-f0-9]{64}$/.test(value.sha256) || !Number.isSafeInteger(value.size) ||
      value.size < 1 || value.size > 400 * 1024 * 1024) fail('release-invalid')
  return Object.freeze({ name, version: value.version, platform, arch, releaseNotes: value.releaseNotes,
    sha256: value.sha256, size: value.size })
}

/** Reads archive metadata without extracting files or executing package code. */
export async function verifyPluginArchive(file, release, { platform = process.platform, arch = process.arch, signal } = {}) {
  const stat = await lstat(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== release.size) fail('integrity')
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk)
  if (hash.digest('hex') !== release.sha256) fail('integrity')
  const tool=archiveTool()
  const options = { signal, timeout: 15000, maxBuffer: 10 * 1024 * 1024,env:tool.env,...(process.platform==='win32'?{input:await readFile(file)}:{}) }
  const archive=process.platform==='win32'?'-':file
  const { stdout: listing } = await executeArchive(tool.command, ['-tzf', archive], options)
  const names = listing.trim().split(/\r?\n/)
  if (names.some(item => !item.startsWith('package/') || /[\\\0]/.test(item) || item.split('/').includes('..')) ||
      names.filter(item => item === 'package/package.json').length !== 1) fail('release-invalid')
  const { stdout } = await executeArchive(tool.command, ['-xOzf', archive, 'package/package.json'], { ...options, maxBuffer: 1024 * 1024 })
  let manifest
  try { manifest = JSON.parse(stdout) } catch { fail('release-invalid') }
  if (manifest.name !== name || manifest.version !== release.version ||
      !Array.isArray(manifest.os) || !manifest.os.includes(platform) || manifest.os.includes(`!${platform}`) ||
      !Array.isArray(manifest.cpu) || !manifest.cpu.includes(arch) || manifest.cpu.includes(`!${arch}`) ||
      !manifest.dsh?.bundle?.patch || !manifest.engines?.dsh) fail('release-invalid')
  return manifest
}

/** No default network source. A future channel is a trusted Host dependency. */
export function createPluginUpdates({ directory, currentVersion, provider, installer, installerReason = 'installer-unavailable',
  platform = process.platform, arch = process.arch, timeoutMs = 300000, now = Date.now }) {
  installationVersion(currentVersion)
  let latest = null, checkedAt = null, operation = null, installation = null, controller, pending, uncertain = false
  const installationFence = () => installation?.application === 'restart-required' ? 'restart-required' : 'runtime-reload-required'
  const phase = (value, extra = {}) => { operation = { ...operation, phase: value, updatedAt: now(), ...extra } }
  const view = () => {
    const recovery=installer?.recovery?.()
    if(!pending&&recovery?.application==='restart-required'){
      installation=recovery
      uncertain=false
      if(operation?.action==='start'&&operation.phase==='failed'&&operation.error?.code==='unknown')phase('restart-required',{error:undefined})
    }
    const recovering=Boolean(recovery&&['installing','unknown'].includes(recovery.application))
    const available = Boolean(latest && newerInstallationVersion(installation?.version ?? currentVersion, latest.version))
    const data = {
      contractVersion: '2.0.0', currentVersion,
      capabilities: { check: provider ? { available: true } : { available: false, reason: 'source-unconfigured' },
        install: !provider ? { available: false, reason: 'source-unconfigured' } :
          uncertain||recovering ? { available: false, reason: 'reconciliation-required' } :
            installation ? { available: false, reason: installationFence() } :
            installer ? { available: true } : { available: false, reason: installerReason } },
      ...(provider?.source?{source:provider.source}:{}),
      latest: latest ? { version: latest.version, releaseNotes: latest.releaseNotes } : null,
      checkedAt, updateAvailable: available, operation: operation ? { ...operation } : null,
      installation: installation ? { ...installation } : null,
    }
    return { ...data, revision: digest(data) }
  }
  async function perform(action, operationId, signal) {
    const assertCurrent = () => {
      signal.throwIfAborted()
      if (operation.id !== operationId) fail('cancelled')
    }
    let stage, installUnconfirmed = false
    try {
      assertCurrent()
      if (action === 'check') {
        latest = null
        const result = releaseMetadata(await provider.check({ signal }), platform, arch)
        assertCurrent()
        latest = result
        checkedAt = now()
      } else {
        const release = latest
        await mkdir(directory, { recursive: true, mode: 0o700 })
        stage = await mkdtemp(join(directory, 'plugin-update-'))
        const archive = join(stage, 'package.tgz')
        assertCurrent()
        phase('downloading')
        await provider.download({ release, destination: archive, signal })
        assertCurrent()
        phase('verifying')
        await verifyPluginArchive(archive, release, { platform, arch, signal })
        await chmod(archive, 0o600)
        assertCurrent()
        phase('preparing')
        await installer.prepare?.({ signal })
        assertCurrent()
        phase('installing')
        // Cancellation after entering the official installer is not a rollback.
        installUnconfirmed = true
        const result = await installer.install(archive, { expected: { name, version: release.version },release })
        assertCurrent()
        if (result?.application === 'failed') {
          installUnconfirmed = false
          phase('failed', { error: { code: 'install-failed' } })
          return
        }
        if (!['applied', 'restart-required'].includes(result?.application)) fail('unknown')
        installation = { version: release.version, application: result.application, appliedAt: now() }
        installUnconfirmed = false
        phase(result.application === 'restart-required' ? 'restart-required' : 'succeeded')
        return
      }
      phase('succeeded')
    } catch(error) {
      if(action==='start'&&error.installNotStarted){
        installUnconfirmed=false
        phase('failed',{error:{code:publicError(error)}})
      }
      throw error
    } finally {
      // An unknown install may still be consuming the archive; retain its staging.
      if(action==='start')await installer?.finish?.({installed:Boolean(installation),uncertain:installUnconfirmed||uncertain})
      if (stage && !installUnconfirmed && !uncertain) await rm(stage, { recursive: true, force: true })
    }
  }
  function start(action, expectedRevision) {
    if (!['check', 'start'].includes(action)) fail('invalid')
    if (pending) {
      if (operation.action === action) return view()
      fail('busy')
    }
    if (expectedRevision !== view().revision) fail('conflict')
    if (!provider) fail('source-unconfigured')
    if (action === 'start') {
      if (uncertain||installer?.recovery?.()?.application==='unknown'||installer?.recovery?.()?.application==='installing') fail('unknown')
      if (installation) fail(installationFence())
      if (!installer) fail('installer-unavailable')
      if (!latest || !newerInstallationVersion(currentVersion, latest.version)) fail('not-newer')
    }
    controller = new AbortController()
    const operationId = randomUUID()
    operation = { id: operationId, action, phase: action === 'check' ? 'checking' : 'downloading', startedAt: now(), updatedAt: now() }
    const signal = controller.signal
    let timer
    const aborted = new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    timer = setTimeout(() => controller.abort(Object.assign(new Error('timeout'), { managementCode: 'timeout' })),
      action === 'check' ? Math.min(timeoutMs, 15000) : timeoutMs)
    pending = Promise.race([perform(action, operationId, signal), aborted]).catch(error => {
      if (operation.phase === 'installing') {
        uncertain = true
        phase('failed', { error: { code: 'unknown' } })
      } else phase(error?.managementCode === 'cancelled' ? 'cancelled' : 'failed', { error: { code: publicError(error) } })
    }).finally(() => { clearTimeout(timer); pending = undefined })
    return view()
  }
  function cancel(id) {
    if (!pending || operation?.id !== id || terminal.has(operation.phase)) fail('conflict')
    if (operation.phase === 'installing') fail('too-late')
    controller.abort(Object.assign(new Error('cancelled'), { managementCode: 'cancelled' }))
    return view()
  }
  return { view, start, cancel, async drain() { await pending },
    async dispose() { if (pending && operation.phase !== 'installing') controller.abort(Object.assign(new Error('cancelled'), { managementCode: 'cancelled' })); await pending } }
}

export function officialPluginInstaller(ctx) {
  const manager = ctx.get('pluginManager')
  if (ctx.get('hmr') !== undefined) return { reason: 'host-hmr-replacement-unsupported' }
  if (typeof manager?.installBundle !== 'function') return { reason: 'installer-unavailable' }
  return { installer: { install: (archive, { expected }) => manager.installBundle(archive, { expected, requestId: randomUUID() }) } }
}

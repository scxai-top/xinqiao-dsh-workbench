/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs, { mkdir, mkdtemp, writeFile, readFile, copyFile, access, rm } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createPluginUpdates, verifyPluginArchive, createHttpsPluginUpdateProvider } from './plugin-updates.js'

async function fixture(t, overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-plugin-update-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const manifest = { name: '@local/dsh-harness-delegation', version: '0.1.9-preview.28',
    os: [process.platform], cpu: [process.arch], dsh: { bundle: { patch: './cordis.patch.yml' } }, engines: { dsh: '>=0.2.2-rc.1 <0.3.0' } }
  await mkdir(join(directory, 'package'))
  await writeFile(join(directory, 'package/package.json'), JSON.stringify({ ...manifest, ...overrides.manifest }))
  const file = join(directory, 'package.tgz')
  execFileSync('tar', ['-czf', file, '-C', directory, 'package'], { env: { ...process.env, COPYFILE_DISABLE: '1' } })
  const bytes = await readFile(file)
  const release = { name: manifest.name, version: manifest.version, platform: process.platform, arch: process.arch,
    sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length, releaseNotes: '# Local fixture' }
  const calls = []
  const provider = { check: async () => release, download: async ({ destination }) => {
    calls.push('download'); await copyFile(file, destination)
  }, ...overrides.provider }
  const installer = { prepare: async () => { calls.push('prepare') },
    install: async (archive, options) => {
      assert.equal(options.expected.name, manifest.name)
      assert.equal(options.expected.version, release.version)
      assert.deepEqual(await readFile(archive), bytes)
      calls.push('install')
      return { application: 'restart-required' }
    }, ...overrides.installer }
  const updates = createPluginUpdates({ directory, currentVersion: '0.1.9-preview.27', provider, installer, ...overrides.options })
  return { updates, release, calls, file, directory }
}
async function check(manager) { manager.start('check', manager.view().revision); await manager.drain() }
function holdUpdateStaging(t, directory) {
  const entered = Promise.withResolvers()
  const stage = Promise.withResolvers()
  const original = mkdtemp
  const mock = t.mock.method(fs, 'mkdtemp', (prefix, ...args) => {
    if (prefix !== join(directory, 'plugin-update-')) return original(prefix, ...args)
    entered.resolve()
    return stage.promise
  })
  syncBuiltinESMExports()
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports() })
  return { entered: entered.promise, async resume() {
    stage.resolve(join(directory, 'plugin-update-staged'))
    // Flush the continuation of perform(), not just its already-settled race.
    await new Promise(resolve => setImmediate(resolve))
  } }
}
test('verified newer archive uses distinct download/verify/prepare/install and waits for restart', async t => {
  const f = await fixture(t)
  await check(f.updates)
  assert.equal(f.updates.view().updateAvailable, true)
  f.updates.start('start', f.updates.view().revision)
  await f.updates.drain()
  assert.equal(f.updates.view().operation.phase, 'restart-required')
  assert.deepEqual(f.calls, ['download', 'prepare', 'install'])
  assert.doesNotMatch(JSON.stringify(f.updates.view()), /package.tgz|sha256|argv|expected/)
})
test('same/older versions and prerelease ordering never create a downgrade install', async t => {
  for (const [currentVersion, version, expected] of [
    ['1.2.0', '1.2.0', false], ['1.3.0', '1.2.0', false],
    ['1.2.0', '1.2.0-beta.1', false], ['1.2.0-beta.2', '1.2.0-beta.10', true],
    ['1.2.0-beta.2', '1.2.0', true],
  ]) {
    const f = await fixture(t, { options: { currentVersion } })
    f.release.version = version
    await check(f.updates)
    assert.equal(f.updates.view().updateAvailable, expected)
    if (!expected) assert.throws(() => f.updates.start('start', f.updates.view().revision), { managementCode: 'not-newer' })
    assert.deepEqual(f.calls, [])
  }
})
test('successful installation fact survives successful/failed checks and fences every further install', async t => {
  for (const application of ['restart-required', 'applied']) {
    let installs = 0
    const f = await fixture(t, { installer: { install: async () => { installs++; return { application } } } })
    await check(f.updates)
    f.updates.start('start', f.updates.view().revision)
    await f.updates.drain()
    const installed = f.updates.view().installation
    assert.equal(installed.version, f.release.version)
    assert.equal(installed.application, application)
    assert.equal(f.updates.view().currentVersion, '0.1.9-preview.27')
    await check(f.updates)
    assert.deepEqual(f.updates.view().installation, installed)
    assert.equal(f.updates.view().updateAvailable, false)
    const reason = application === 'applied' ? 'runtime-reload-required' : 'restart-required'
    assert.equal(f.updates.view().capabilities.install.reason, reason)
    assert.throws(() => f.updates.start('start', f.updates.view().revision), { managementCode: reason })
    // A subsequent discovery failure must not erase the Host's applied fact.
    f.release.version = 'invalid'
    await check(f.updates)
    assert.equal(f.updates.view().operation.phase, 'failed')
    assert.deepEqual(f.updates.view().installation, installed)
    assert.throws(() => f.updates.start('start', f.updates.view().revision), { managementCode: reason })
    assert.equal(installs, 1)
  }
})
test('throw or malformed install result retains archive before reporting unknown, including after check', async t => {
  for (const application of ['throw', 'malformed']) {
    let archive
    const f = await fixture(t, { installer: { install: async file => {
      archive = file
      if (application === 'throw') throw Error('ambiguous installation')
      return {}
    } } })
    await check(f.updates)
    f.updates.start('start', f.updates.view().revision)
    await f.updates.drain()
    assert.equal(f.updates.view().operation.error.code, 'unknown')
    await access(archive)
    await check(f.updates)
    assert.equal(f.updates.view().capabilities.install.reason, 'reconciliation-required')
    assert.throws(() => f.updates.start('start', f.updates.view().revision), { managementCode: 'unknown' })
    await access(archive)
  }
})
test('identity/platform/hash verification prevents installer calls and failure can retry', async t => {
  for (const kind of ['identity', 'platform', 'hash']) {
    const f = await fixture(t, { manifest: kind === 'identity' ? { name: 'wrong' } :
      kind === 'platform' ? { cpu: ['wrong'] } : {} })
    if (kind === 'hash') f.release.sha256 = '0'.repeat(64)
    await check(f.updates)
    f.updates.start('start', f.updates.view().revision)
    await f.updates.drain()
    assert.equal(f.updates.view().operation.phase, 'failed')
    assert.ok(['integrity', 'release-invalid'].includes(f.updates.view().operation.error.code))
    assert.deepEqual(f.calls, ['download'])
    f.updates.start('start', f.updates.view().revision)
    await f.updates.drain()
    assert.deepEqual(f.calls, ['download', 'download'])
  }
})
test('bounded source check cancels/clears flight even when provider ignores the signal', async t => {
  const timeoutMs = 1000
  const f = await fixture(t, { provider: { check: () => new Promise(() => {}) }, options: { timeoutMs } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const timedOut = f.updates.start('check', f.updates.view().revision).operation
  t.mock.timers.tick(timeoutMs)
  await f.updates.drain()
  assert.equal(f.updates.view().operation.phase, 'failed')
  assert.equal(f.updates.view().operation.error.code, 'timeout')
  const next = f.updates.start('check', f.updates.view().revision).operation
  assert.notEqual(next.id, timedOut.id)
  f.updates.cancel(next.id)
  await f.updates.drain()
  assert.equal(f.updates.view().operation.phase, 'cancelled')
  assert.equal(f.updates.view().operation.error.code, 'cancelled')
})
test('synchronous cancel prevents download and stays terminal after staging returns', async t => {
  const f = await fixture(t)
  await check(f.updates)
  const staging = holdUpdateStaging(t, f.directory)
  const { operation } = f.updates.start('start', f.updates.view().revision)
  f.updates.cancel(operation.id)
  await f.updates.drain()
  const cancelled = f.updates.view().operation
  assert.equal(cancelled.phase, 'cancelled')
  assert.equal(cancelled.error.code, 'cancelled')
  assert.deepEqual(f.calls, [])

  await staging.entered
  await staging.resume()
  assert.deepEqual(f.updates.view().operation, cancelled)
  assert.deepEqual(f.calls, [])
})
test('a cancelled update cannot overwrite the next check when staging returns', async t => {
  const nextRelease = Promise.withResolvers()
  let checks = 0
  const f = await fixture(t, { provider: { check: () => ++checks === 1 ? f.release : nextRelease.promise } })
  t.after(() => f.updates.dispose())
  await check(f.updates)
  const staging = holdUpdateStaging(t, f.directory)
  const { operation } = f.updates.start('start', f.updates.view().revision)
  await staging.entered
  f.updates.cancel(operation.id)
  await f.updates.drain()
  const checking = f.updates.start('check', f.updates.view().revision).operation
  assert.notEqual(checking.id, operation.id)
  assert.equal(checking.phase, 'checking')

  await staging.resume()
  assert.deepEqual(f.updates.view().operation, checking)
  assert.deepEqual(f.calls, [])
  nextRelease.resolve(f.release)
  await f.updates.drain()
  assert.equal(f.updates.view().operation.id, checking.id)
  assert.equal(f.updates.view().operation.phase, 'succeeded')
})
test('uncertain installer is fenced, not advertised as rollback; late result cannot report success', async t => {
  const timeoutMs = 1000
  const entered = Promise.withResolvers()
  const result = Promise.withResolvers()
  const f = await fixture(t, { options: { timeoutMs }, installer: {
    install: () => {
      entered.resolve()
      return result.promise
    },
  } })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await check(f.updates)
  const { operation } = f.updates.start('start', f.updates.view().revision)
  // Real filesystem/archive work must finish before the virtual deadline fires.
  await Promise.race([entered.promise, f.updates.drain()])
  assert.equal(f.updates.view().operation.phase, 'installing')
  assert.throws(() => f.updates.cancel(operation.id), { managementCode: 'too-late' })
  t.mock.timers.tick(timeoutMs)
  await f.updates.drain()
  const failed = f.updates.view()
  assert.equal(failed.operation.phase, 'failed')
  assert.equal(failed.operation.error.code, 'unknown')
  assert.deepEqual(failed.capabilities.install, { available: false, reason: 'reconciliation-required' })
  assert.equal(failed.installation, null)
  assert.throws(() => f.updates.start('start', failed.revision), { managementCode: 'unknown' })
  result.resolve({ application: 'applied' })
  // Let the late install continuation run without advancing any timers.
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(f.updates.view(), failed)
})
test('archive parser refuses package version mismatch independently of provider', async t => {
  const f = await fixture(t)
  await assert.rejects(verifyPluginArchive(f.file, { ...f.release, version: '9.0.0' }), { managementCode: 'release-invalid' })
})
test('HTTPS provider bounds source/artifact, checks redirects and never accepts arbitrary artifact input', async t => {
  const f = await fixture(t), requests = []
  const metadata = { ...f.release, downloadUrl: 'https://releases.example.test/archive.tgz' }
  const signal = new AbortController().signal
  let oversized = false
  const provider = createHttpsPluginUpdateProvider({ channelUrl: 'https://releases.example.test/channel.json',
    allowedOrigins: ['https://releases.example.test'], fetch: async (url, options) => {
      assert.equal(options.signal, signal)
      requests.push(url)
      return new Response(url.endsWith('.json') ? JSON.stringify(metadata) :
        oversized ? Buffer.alloc(f.release.size + 1) : await readFile(f.file))
    } })
  const release = await provider.check({ signal })
  assert.equal('downloadUrl' in release, false)
  await provider.download({ release, destination: join(f.directory, 'copy.tgz'), signal })
  await verifyPluginArchive(join(f.directory, 'copy.tgz'), release, { signal })
  oversized = true
  await assert.rejects(provider.download({ release, destination: join(f.directory, 'oversized.tgz'), signal }), { managementCode: 'integrity' })
  await assert.rejects(provider.download({ release: { ...release, sha256: '0'.repeat(64) },
    destination: join(f.directory, 'forged.tgz'), signal }), { managementCode: 'release-invalid' })
  const redirects = createHttpsPluginUpdateProvider({ channelUrl: 'https://releases.example.test/channel.json',
    allowedOrigins: ['https://releases.example.test'], fetch: async () => new Response(null, {
      status: 302, headers: { location: 'https://other.example.test/channel.json' },
    }) })
  await assert.rejects(redirects.check({ signal }), { managementCode: 'release-invalid' })
  assert.equal(requests.length, 3)
})
test('official failed install remains retryable; thrown/uncertain install is handled separately', async t => {
  const f = await fixture(t, { installer: { install: async () => ({ application: 'failed' }) } })
  await check(f.updates)
  for (let attempt = 0; attempt < 2; attempt++) {
    f.updates.start('start', f.updates.view().revision)
    await f.updates.drain()
    assert.equal(f.updates.view().operation.error.code, 'install-failed')
    assert.equal(f.updates.view().capabilities.install.available, true)
  }
})
test('confirmed failure before worker launch remains retryable and calls installer cleanup',async t=>{
 let finishes=[]
 const f=await fixture(t,{installer:{install:async()=>{throw Object.assign(Error('busy'),{managementCode:'busy',installNotStarted:true})},finish:async result=>finishes.push(result)}})
 await check(f.updates)
 f.updates.start('start',f.updates.view().revision);await f.updates.drain()
 assert.equal(f.updates.view().operation.error.code,'busy')
 assert.equal(f.updates.view().capabilities.install.available,true)
 assert.deepEqual(finishes,[{installed:false,uncertain:false}])
})

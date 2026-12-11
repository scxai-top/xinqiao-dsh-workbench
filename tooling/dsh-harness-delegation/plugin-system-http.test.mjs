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
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createPluginManager } from './plugin-system/manager.js'
import { createPluginRegistry } from './plugin-system/registry.js'
import { registerPluginManagementRoute } from './plugin-system/http.js'
import { apply as remoteConnectionsApply } from './packages/dsh-feature-remote-connections/host.js'
import { pluginManifest as remoteConnectionsManifest } from './packages/dsh-feature-remote-connections/plugin-manifest.js'

const ownerConnection = () => ({
  requestRejection: () => undefined,
  admit: () => ({ peer: { principal: { kind: 'owner' } } }),
})
const execute = promisify(execFile)

const pluginManifest = (id, overrides = {}) => ({
  manifestVersion: '1.0.0',
  id,
  packageName: `@local/${id}`,
  displayName: id,
  version: '1.0.0',
  hostContractVersion: '1.1.0',
  dshCompatibility: '*',
  entry: './index.js',
  capabilities: ['test'],
  storageNamespace: `plugins/${id}`,
  routes: [`/api/plugins/${id}`],
  dependencies: [],
  reload: { mode: 'hot' },
  ...overrides,
})

async function managerFixture(t, registry = createPluginRegistry()) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-plugin-http-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const manager = createPluginManager({ storageFile: join(directory, 'plugins.json') })
  await manager.load()
  return { manager, registry }
}

function routeFixture(manager, registry, marketplace) {
  const routes = new Map()
  const ctx = {
    connection: {
      ...ownerConnection(),
      fetch: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } },
    },
  }
  registerPluginManagementRoute(ctx, { getRuntime: () => ({ pluginManager: manager, pluginRegistry: registry }), getMarketplace: () => marketplace })
  const fetch = routes.get('/api/local-harness-plugins').fetch
  fetch.upload = routes.get('/api/local-harness-plugins/upload').fetch
  fetch.marketplace = routes.get('/api/local-harness-plugin-marketplace').fetch
  return fetch
}

async function responseJson(response) {
  return { status: response.status, body: await response.json() }
}

test('GET plugin management returns manager, diagnostics, and registry snapshots', async t => {
  const { manager, registry } = await managerFixture(t)
  await manager.install(pluginManifest('alpha'))
  const fetch = routeFixture(manager, registry)

  const result = await responseJson(await fetch(new Request('http://localhost/api/local-harness-plugins')))

  assert.equal(result.status, 200)
  assert.deepEqual(result.body.plugins.map(plugin => plugin.manifest.id), ['alpha'])
  assert.deepEqual(result.body.diagnostics, [])
  assert.deepEqual(result.body.registered, [])
})

test('POST enable, disable, and remove validates input and reports reload impact', async t => {
  const { manager, registry } = await managerFixture(t)
  await manager.install(pluginManifest('hot-plugin'), { enabled: false })
  const restartManifest = pluginManifest('restart-plugin', { reload: { mode: 'restart-required' } })
  await manager.install(restartManifest)
  const fetch = routeFixture(manager, registry)
  const post = body => fetch(new Request('http://localhost/api/local-harness-plugins', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))

  const enabled = await responseJson(await post({ action: 'enable', id: 'hot-plugin' }))
  assert.equal(enabled.status, 200)
  assert.equal(enabled.body.status, 'saved')
  assert.equal(enabled.body.action, 'enable')
  assert.equal(enabled.body.plugin.manifest.id, 'hot-plugin')
  assert.equal(enabled.body.reloadImpact, 'hot')
  assert.equal((await post({ action: 'enable', id: 'hot-plugin' })).status, 200)
  const disabled = await responseJson(await post({ action: 'disable', id: 'hot-plugin' }))
  assert.equal(disabled.status, 200)
  assert.equal(disabled.body.reloadImpact, 'hot')
  const removed = await responseJson(await post({ action: 'remove', id: 'restart-plugin' }))
  assert.equal(removed.status, 200)
  assert.equal(removed.body.reloadImpact, 'restart-required')
  assert.equal(manager.get('restart-plugin'), undefined)
})

test('POST rejects invalid input, missing plugins, and dependency-protected removal', async t => {
  const { manager, registry } = await managerFixture(t)
  await manager.install(pluginManifest('base'))
  await manager.install(pluginManifest('consumer', { dependencies: [{ id: 'base', range: '^1.0.0' }] }))
  const fetch = routeFixture(manager, registry)
  const post = body => fetch(new Request('http://localhost/api/local-harness-plugins', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))

  for (const body of [
    null,
    {},
    { action: 'unknown', id: 'base' },
    { action: 'enable', id: '' },
    { action: 'enable', id: 'base', extra: true },
  ]) assert.equal((await post(body)).status, 400)

  const missing = await responseJson(await post({ action: 'disable', id: 'missing' }))
  assert.deepEqual(missing, { status: 404, body: { error: { code: 'not-found' } } })
  const protectedRemoval = await responseJson(await post({ action: 'remove', id: 'base' }))
  assert.deepEqual(protectedRemoval, { status: 409, body: { error: { code: 'dependency-protected' } } })
})

test('plugin management rejects non-owner peers, query strings, and malformed JSON', async t => {
  const { manager, registry } = await managerFixture(t)
  const fetch = routeFixture(manager, registry)

  const nonOwnerCtx = {
    connection: {
      requestRejection: () => undefined,
      admit: () => ({ peer: { principal: { kind: 'user' } } }),
      fetch: { register(route) { return route } },
    },
  }
  const nonOwnerRoutes = new Map()
  nonOwnerCtx.connection.fetch.register = route => { nonOwnerRoutes.set(route.path, route); return () => {} }
  registerPluginManagementRoute(nonOwnerCtx, { getRuntime: () => ({ pluginManager: manager, pluginRegistry: registry }) })
  assert.deepEqual(await responseJson(await nonOwnerRoutes.get('/api/local-harness-plugins').fetch(new Request('http://localhost/api/local-harness-plugins'))), {
    status: 403,
    body: { error: { code: 'unavailable' } },
  })

  assert.equal((await fetch(new Request('http://localhost/api/local-harness-plugins?x=1'))).status, 400)
  const malformed = await responseJson(await fetch(new Request('http://localhost/api/local-harness-plugins', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  })))
  assert.equal(malformed.status, 400)
  assert.deepEqual(malformed.body, { error: { code: 'invalid' } })
})

test('plugin upload verifies an archive, stores it, and returns restart-required', async t => {
  const { manager, registry } = await managerFixture(t)
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-upload-fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const packageRoot = join(root, 'package')
  await mkdir(packageRoot, { recursive: true })
  await writeFile(join(packageRoot, 'package.json'), JSON.stringify({
    name: '@local/dsh-feature-upload', version: '0.0.1', type: 'module', exports: { '.': './index.js' }, files: ['index.js'],
    dsh: { plugin: { id: 'upload', displayName: 'Upload', hostContractVersion: '1.1.0', dshCompatibility: '*', entry: './index.js', capabilities: ['test'], storageNamespace: 'plugins/upload', routes: ['/api/plugins/upload'], reload: { mode: 'restart-required' } } },
  }))
  await writeFile(join(packageRoot, 'index.js'), 'export const uploaded = true\n')
  const archive = join(root, 'upload.tgz')
  await execute('tar', ['-czf', archive, '-C', root, 'package'])
  const upload = new FormData()
  upload.append('file', new Blob([await readFile(archive)], { type: 'application/gzip' }), 'upload.tgz')
  const fetch = routeFixture(manager, registry)
  const result = await responseJson(await fetch.upload(new Request('http://localhost/api/local-harness-plugins/upload', { method: 'POST', body: upload })))
  assert.equal(result.status, 201)
  assert.equal(result.body.status, 'installed')
  assert.equal(result.body.reloadImpact, 'restart-required')
  assert.equal(result.body.plugin.manifest.id, 'upload')
  assert.equal(manager.get('upload').archive.file, 'upload/0.0.1.tgz')
  assert.equal((await responseJson(await fetch(new Request('http://localhost/api/local-harness-plugins')))).body.upload.available, true)
})

test('plugin upload rejects malformed archives and checksum mismatches', async t => {
  const { manager, registry } = await managerFixture(t)
  const fetch = routeFixture(manager, registry)
  const malformed = new FormData()
  malformed.append('file', new Blob(['not a tar archive']), 'broken.tgz')
  const invalid = await responseJson(await fetch.upload(new Request('http://localhost/api/local-harness-plugins/upload', { method: 'POST', body: malformed })))
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.error.code, 'invalid')
  const checksum = new FormData()
  checksum.append('file', new Blob(['not a tar archive']), 'broken.tgz')
  checksum.append('sha256', '0'.repeat(64))
  const mismatch = await responseJson(await fetch.upload(new Request('http://localhost/api/local-harness-plugins/upload', { method: 'POST', body: checksum })))
  assert.equal(mismatch.status, 400)
  assert.equal(mismatch.body.error.code, 'invalid')
})

test('plugin marketplace route exposes refresh and install actions', async t => {
  const { manager, registry } = await managerFixture(t)
  const calls = []
  const marketplace = {
    view: () => ({ contractVersion: '1.0.0', source: { configured: true, lastSyncedAt: null }, items: [], cached: true }),
    refresh: async () => { calls.push({ action: 'refresh' }); return { contractVersion: '1.0.0', source: { configured: true, lastSyncedAt: 'now' }, items: [], cached: true } },
    install: async (id, version) => { calls.push({ action: 'install', id, version }); return { status: 'installed', plugin: { manifest: { id, version } } } },
  }
  const fetch = routeFixture(manager, registry, marketplace)
  assert.equal((await responseJson(await fetch.marketplace(new Request('http://localhost/api/local-harness-plugin-marketplace')))).status, 200)
  const refreshed = await responseJson(await fetch.marketplace(new Request('http://localhost/api/local-harness-plugin-marketplace', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'refresh' }),
  })))
  assert.equal(refreshed.status, 200)
  const installed = await responseJson(await fetch.marketplace(new Request('http://localhost/api/local-harness-plugin-marketplace', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'install', id: 'alpha', version: '1.0.0' }),
  })))
  assert.equal(installed.status, 201)
  assert.deepEqual(calls, [{ action: 'refresh' }, { action: 'install', id: 'alpha', version: '1.0.0' }])
  assert.equal((await fetch.marketplace(new Request('http://localhost/api/local-harness-plugin-marketplace?x=1'))).status, 400)
})

function remoteContext(registry) {
  const effects = []
  const routes = []
  const featureRegistration = {
    active: true,
    storageDirectory: '/tmp/dsh-remote-connections-test',
    unregister: async () => { await featureRegistration.cleanup?.(); return { removed: true } },
  }
  const ctx = {
    connection: { fetch: { register(route) { routes.push(route); return () => {} } } },
    subprocess: {},
    effect(fn) { effects.push(fn); return fn },
    get(key) {
      if (key === 'localHarnessFeatureHost') return { register(descriptor) { featureRegistration.cleanup = descriptor.cleanup; return featureRegistration } }
      if (key === 'localHarnessPluginRegistry') return registry
      return undefined
    },
  }
  return { ctx, effects, routes, featureRegistration }
}

test('remote-connections registers and cleans up its manifest through the injected registry', async () => {
  const registry = createPluginRegistry()
  const { ctx, effects, featureRegistration } = remoteContext(registry)
  remoteConnectionsApply(ctx)
  assert.deepEqual(registry.get(remoteConnectionsManifest.id), {
    manifest: remoteConnectionsManifest,
    owner: 'feature-package',
    enabled: true,
  })
  const cleanup = effects[0]?.()
  assert.equal(typeof cleanup, 'function')
  await cleanup()
  assert.equal(registry.has(remoteConnectionsManifest.id), false)
})

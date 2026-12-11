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
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPluginManager, PluginManagerError } from './plugin-system/manager.js'
import { createPluginRegistry } from './plugin-system/registry.js'
import { manifestFromPackageJson, normalizePluginManifest } from './plugin-system/manifest.js'

const manifest = (overrides = {}) => normalizePluginManifest({
  id: 'alpha', packageName: '@local/plugin-alpha', displayName: 'Alpha', version: '1.0.0',
  hostContractVersion: '1.1.0', dshCompatibility: '>=0.2.2-rc.1 <0.3.0', entry: './index.js',
  capabilities: ['panel'], storageNamespace: 'plugins/alpha', routes: ['/api/plugins/alpha'],
  reload: { mode: 'restart-required' }, ...overrides,
})

async function managerFixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-system-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const manager = createPluginManager({ storageFile: join(root, 'plugins.json'), ...options })
  await manager.load()
  return { root, manager }
}

test('normalizes manifests and package metadata', () => {
  const value = normalizePluginManifest({ ...manifest(), capabilities: ['z', 'z', 'a'] })
  assert.deepEqual(value.capabilities, ['a', 'z'])
  const fromPackage = manifestFromPackageJson({ name: '@local/plugin-alpha', version: '1.0.0', exports: { '.': './index.js' }, dsh: { plugin: { id: 'alpha', displayName: 'Alpha', hostContractVersion: '1.1.0', dshCompatibility: '*', storageNamespace: 'plugins/alpha', routes: ['/api/plugins/alpha'], reload: { mode: 'hot' } } } })
  assert.equal(fromPackage.entry, './index.js')
  assert.equal(fromPackage.packageName, '@local/plugin-alpha')
})

test('rejects unsafe manifest fields', () => {
  assert.throws(() => manifest({ id: 'Alpha' }), { code: 'PLUGIN_ID_INVALID' })
  assert.throws(() => manifest({ routes: ['/api/alpha?x=1'] }), { code: 'PLUGIN_ROUTE_INVALID' })
  assert.throws(() => manifest({ storageNamespace: '../escape' }), { code: 'PLUGIN_STORAGE_NAMESPACE_INVALID' })
  assert.throws(() => manifest({ unknown: true }), { code: 'PLUGIN_UNKNOWN_FIELD' })
})

test('registry rejects route and storage collisions and uses registration tokens', () => {
  const registry = createPluginRegistry({ reservedRoutes: ['/api/core/'], reservedStorageNamespaces: ['core'] })
  const first = registry.register(manifest())
  assert.throws(() => registry.register(manifest({ id: 'beta', packageName: '@local/plugin-beta', storageNamespace: 'plugins/alpha', routes: ['/api/plugins/beta'] })), { code: 'PLUGIN_STORAGE_OVERLAP' })
  assert.throws(() => registry.register(manifest({ id: 'beta', packageName: '@local/plugin-beta', storageNamespace: 'plugins/beta', routes: ['/api/plugins/alpha'] })), { code: 'PLUGIN_ROUTE_OVERLAP' })
  assert.throws(() => registry.register(manifest({ id: 'beta', packageName: '@local/plugin-beta', storageNamespace: 'plugins/beta', routes: ['/api/core/plugin'] })), { code: 'PLUGIN_ROUTE_RESERVED' })
  const second = registry.register(manifest({ id: 'beta', packageName: '@local/plugin-beta', storageNamespace: 'plugins/beta', routes: ['/api/plugins/beta'] }))
  assert.deepEqual(registry.unregister('alpha', second.token), { removed: false, id: 'alpha' })
  assert.deepEqual(first.unregister(), { removed: true, id: 'alpha' })
  assert.equal(registry.has('beta'), true)
})

test('registry reports missing, disabled and cyclic dependencies', () => {
  const registry = createPluginRegistry()
  registry.register(manifest({ dependencies: [{ id: 'missing', range: '^1.0.0' }] }))
  registry.register(manifest({ id: 'beta', packageName: '@local/plugin-beta', storageNamespace: 'plugins/beta', routes: ['/api/plugins/beta'], dependencies: [{ id: 'alpha', range: '^1.0.0' }] }), { enabled: false })
  registry.register(manifest({ id: 'gamma', packageName: '@local/plugin-gamma', storageNamespace: 'plugins/gamma', routes: ['/api/plugins/gamma'], dependencies: [{ id: 'beta', range: '^1.0.0' }] }))
  assert.deepEqual(registry.validateDependencies(), [
    { code: 'disabled', id: 'gamma', dependency: 'beta' },
    { code: 'missing', id: 'alpha', dependency: 'missing', optional: false },
  ])
})

test('manager persists state atomically and separates state from runtime', async t => {
  const { root, manager } = await managerFixture(t)
  const installed = await manager.install(manifest())
  assert.equal(installed.enabled, true)
  assert.equal(manager.get('alpha').version, '1.0.0')
  assert.equal(manager.get('alpha').runtime, undefined)
  const persisted = JSON.parse(await readFile(join(root, 'plugins.json'), 'utf8'))
  assert.equal(persisted.plugins.alpha.installed, true)
  assert.equal(persisted.plugins.alpha.enabled, true)
  await manager.disable('alpha')
  assert.equal(manager.get('alpha').enabled, false)
  await manager.enable('alpha')
  assert.equal(manager.get('alpha').enabled, true)
})

test('manager rejects downgrade and protects required dependencies', async t => {
  const { manager } = await managerFixture(t)
  await manager.install(manifest({ id: 'base', packageName: '@local/plugin-base', storageNamespace: 'plugins/base', routes: ['/api/plugins/base'] }))
  await manager.install(manifest({ id: 'consumer', packageName: '@local/plugin-consumer', storageNamespace: 'plugins/consumer', routes: ['/api/plugins/consumer'], dependencies: [{ id: 'base', range: '^1.0.0' }] }))
  await assert.rejects(manager.install(manifest({ id: 'base', packageName: '@local/plugin-base', version: '0.9.0', storageNamespace: 'plugins/base', routes: ['/api/plugins/base'] })), { code: 'PLUGIN_DOWNGRADE_REJECTED' })
  await assert.rejects(manager.remove('base'), { code: 'PLUGIN_DEPENDENCY_PROTECTED' })
})

test('manager fails closed on corrupted state', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-plugin-corrupt-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const storageFile = join(root, 'plugins.json')
  await (await import('node:fs/promises')).writeFile(storageFile, '{broken', 'utf8')
  const manager = createPluginManager({ storageFile })
  await assert.rejects(manager.load(), error => error instanceof PluginManagerError && error.code === 'PLUGIN_STATE_CORRUPT')
  assert.equal(manager.snapshot().plugins && Object.keys(manager.snapshot().plugins).length, 0)
})

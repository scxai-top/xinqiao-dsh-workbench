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
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHttpsPluginMarketplaceProvider, createPluginMarketplace, normalizeMarketplaceCatalog } from './plugin-system/marketplace.js'
import { createPluginManager } from './plugin-system/manager.js'

const execute = promisify(execFile)

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-marketplace-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const packageRoot = join(root, 'package')
  await mkdir(packageRoot, { recursive: true })
  await writeFile(join(packageRoot, 'package.json'), JSON.stringify({
    name: '@local/market-alpha', version: '1.0.0', type: 'module', exports: { '.': './index.js' },
    dsh: { plugin: { id: 'market-alpha', displayName: 'Market Alpha', hostContractVersion: '1.1.0', dshCompatibility: '*', entry: './index.js', capabilities: ['test'], storageNamespace: 'plugins/market-alpha', routes: ['/api/plugins/market-alpha'], reload: { mode: 'restart-required' } } },
  }))
  await writeFile(join(packageRoot, 'index.js'), 'export const value = true\n')
  const archive = join(root, 'market-alpha.tgz')
  await execute('tar', ['-czf', archive, '-C', root, 'package'])
  const bytes = await readFile(archive)
  const item = normalizeMarketplaceCatalog({ items: [{
    id: 'market-alpha', displayName: 'Market Alpha', description: 'Fixture plugin', version: '1.0.0', publisher: 'Fixture', category: 'tools',
    dshCompatibility: '*', hostContractVersion: '1.1.0', archive: { url: 'https://market.example.test/market-alpha.tgz', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') },
  }] }).items[0]
  const manager = createPluginManager({ storageFile: join(root, 'plugins.json'), archiveDirectory: join(root, 'archives') })
  await manager.load()
  const marketplace = createPluginMarketplace({
    directory: join(root, 'marketplace'),
    manager,
    provider: {
      source: { type: 'fixture', location: 'fixture://catalog' },
      async list() { return { contractVersion: '1.0.0', items: [item] } },
      async download({ destination }) { await writeFile(destination, bytes, { flag: 'wx', mode: 0o600 }) },
    },
  })
  return { root, manager, marketplace, item }
}

test('marketplace caches a trusted catalog and annotates installed versions', async t => {
  const f = await fixture(t)
  assert.deepEqual((await f.marketplace.load()).items, [])
  const view = await f.marketplace.refresh()
  assert.equal(view.source.configured, true)
  assert.equal(view.items[0].id, 'market-alpha')
  assert.equal(view.items[0].installed, false)
  assert.equal(view.items[0].archive.url, undefined)
  const cached = JSON.parse(await readFile(f.marketplace.catalogFile, 'utf8'))
  assert.equal(cached.items[0].id, 'market-alpha')
})

test('marketplace downloads, revalidates, and imports a plugin archive', async t => {
  const f = await fixture(t)
  await f.marketplace.load()
  await f.marketplace.refresh()
  const result = await f.marketplace.install('market-alpha', '1.0.0')
  assert.equal(result.status, 'installed')
  assert.equal(result.marketplace.id, 'market-alpha')
  assert.equal(f.manager.get('market-alpha').archive.file, 'market-alpha/1.0.0.tgz')
  assert.equal(f.marketplace.view().items[0].installed, true)
  assert.equal(f.marketplace.view().items[0].installedVersion, '1.0.0')
})

test('marketplace rejects duplicate releases and source-less refresh', async t => {
  assert.throws(() => normalizeMarketplaceCatalog({ items: [
    { id: 'alpha', displayName: 'Alpha', description: 'Fixture', version: '1.0.0', archive: null },
    { id: 'alpha', displayName: 'Alpha', description: 'Fixture', version: '1.0.0', archive: null },
  ] }), { code: 'PLUGIN_MARKETPLACE_DUPLICATE' })
  const root = await mkdtemp(join(tmpdir(), 'dsh-marketplace-empty-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const manager = createPluginManager({ storageFile: join(root, 'plugins.json'), archiveDirectory: join(root, 'archives') })
  await manager.load()
  const marketplace = createPluginMarketplace({ directory: join(root, 'marketplace'), manager })
  await marketplace.load()
  await assert.rejects(marketplace.refresh(), { code: 'PLUGIN_MARKETPLACE_SOURCE_UNCONFIGURED' })
})

test('HTTPS marketplace provider keeps catalog and archive URLs on the allowlist', async t => {
  const f = await fixture(t)
  const bytes = await readFile(join(f.root, 'market-alpha.tgz'))
  const catalog = JSON.stringify({ contractVersion: '1.0.0', items: [f.item] })
  const provider = createHttpsPluginMarketplaceProvider({
    catalogUrl: 'https://market.example.test/catalog.json',
    allowedOrigins: ['https://market.example.test'],
    fetch: async url => url.endsWith('/catalog.json')
      ? new Response(catalog, { status: 200 })
      : new Response(bytes, { status: 200 }),
  })
  const listed = await provider.list()
  assert.equal(listed.items[0].id, 'market-alpha')
  const destination = join(f.root, 'downloaded.tgz')
  await provider.download({ item: listed.items[0], destination })
  assert.deepEqual(await readFile(destination), bytes)
  await assert.rejects(provider.download({ item: { ...listed.items[0], archive: { ...listed.items[0].archive, url: 'https://evil.example.test/a.tgz' } }, destination: join(f.root, 'evil.tgz') }), { code: 'PLUGIN_MARKETPLACE_INVALID' })
})

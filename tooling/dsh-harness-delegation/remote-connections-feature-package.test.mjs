import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createLocalHarnessFeatureHost } from './feature-host.js'
import { packageFeature } from './package-plugin.mjs'

const root = fileURLToPath(new URL('./packages/dsh-feature-remote-connections/', import.meta.url))
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

test('remote-connections is independently cold-loadable through its public entry and contract', async () => {
  assert.equal(manifest.name, '@local/dsh-feature-remote-connections')
  assert.equal(manifest.exports['.'], './index.js')
  assert.ok(manifest.files.includes('cordis.patch.yml'))
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dependencies, undefined)
  assert.equal(manifest.bundledDependencies, undefined)
  assert.equal(manifest.peerDependencies['@local/dsh-harness-delegation'], undefined)
  const feature = await import(pathToFileURL(join(root, 'index.js')).href + `?cold=${Date.now()}`)
  assert.equal(feature.name, 'local-harness-feature-remote-connections')
  assert.deepEqual(feature.inject, ['connection', 'subprocess', 'localHarnessFeatureHost', 'localHarnessPluginRegistry'])
  assert.equal(feature.descriptor.contractVersion, '1.1.0')
  assert.deepEqual(feature.descriptor.routes, ['/api/local-harness-remote-connections'])
  assert.equal(feature.descriptor.storageNamespace, 'remote-connections')
})

test('remote-connections rejects a 1.0.0 Feature Host before side effects', async t => {
  const storageDirectory = await mkdtemp(join(tmpdir(), 'dsh legacy feature host '))
  t.after(() => rm(storageDirectory, { recursive: true, force: true }))
  const localHarnessFeatureHost = createLocalHarnessFeatureHost({
    contractVersion: '1.0.0',
    storageDirectory,
  })
  const { apply } = await import(pathToFileURL(join(root, manifest.exports['.'])).href)
  const registerRoute = t.mock.fn()
  const effect = t.mock.fn(fn => fn())
  // Constructing the manager reads ctx.subprocess even before any SSH invocation.
  const getSubprocess = t.mock.fn()
  const ctx = {
    localHarnessFeatureHost,
    connection: { fetch: { register: registerRoute } },
    effect,
    get subprocess() { return getSubprocess() },
  }

  assert.throws(() => apply(ctx), {
    code: 'FEATURE_CONTRACT_VERSION_MISMATCH',
    expected: '1.0.0',
    received: '1.1.0',
    featureId: 'remote-connections',
  })
  assert.equal(registerRoute.mock.callCount(), 0)
  assert.equal(effect.mock.callCount(), 0)
  assert.equal(getSubprocess.mock.callCount(), 0)
  assert.deepEqual(await readdir(storageDirectory), [])
})

test('packageFeature creates an isolated remote-connections archive', async t => {
  const parent = await mkdtemp(join(tmpdir(), 'dsh remote feature package '))
  t.after(() => rm(parent, { recursive: true, force: true }))
  const output = join(parent, 'release')
  const result = await packageFeature({ root, output })
  const emittedManifest = JSON.parse(await readFile(join(output, 'MANIFEST.json'), 'utf8'))
  assert.equal(emittedManifest.version, '0.2.1')
  assert.deepEqual(emittedManifest, result.manifest)
  assert.equal(result.entryImported, true)
  assert.equal(result.manifest.name, manifest.name)
  assert.equal(result.manifest.version, manifest.version)
  assert.deepEqual(result.manifest.peerDependencies, manifest.peerDependencies)
  assert.ok(result.files.includes('index.js'))
  assert.ok(result.files.includes('cordis.patch.yml'))
  assert.ok(!result.files.some(file => file.includes('dsh-harness-delegation')))
  const patch = await readFile(join(output, 'package', 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /name: '@local\/dsh-feature-remote-connections'/)
  assert.doesNotMatch(patch, /@local\/dsh-harness-delegation/)
})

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
import {
  LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION,
  LOCAL_HARNESS_FEATURE_ROUTE_ROOTS,
  LocalHarnessFeatureHostError,
  createLocalHarnessFeatureHost,
  validateLocalHarnessFeature,
} from './feature-host.js'
import { CORE_ROUTE_RESERVATIONS } from './core-reservations.js'
import { descriptor as remoteConnections } from './packages/dsh-feature-remote-connections/index.js'

const TEST_STORAGE_DIRECTORY = '/tmp/dsh-feature-host-test'

const feature = (overrides = {}) => ({
  contractVersion: LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION,
  id: 'example',
  displayName: 'Example Feature',
  capabilities: ['read', 'write'],
  storageNamespace: 'features/example',
  routes: ['/api/local-harness-example'],
  ...overrides,
})

const hasCode = code => error => error instanceof LocalHarnessFeatureHostError && error.code === code

test('feature Host registers and exposes a frozen public descriptor', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  const registration = host.register(feature())
  assert.equal(host.contractVersion, '1.1.0')
  assert.equal(host.state, 'open')
  assert.equal('storageDirectory' in host, false)
  assert.equal(Object.hasOwn(host, 'storageDirectory'), false)
  assert.deepEqual(host.list(), [{
    contractVersion: '1.1.0',
    id: 'example',
    displayName: 'Example Feature',
    capabilities: ['read', 'write'],
    storageNamespace: 'features/example',
    routes: ['/api/local-harness-example'],
    routePrefixes: [],
  }])
  assert.deepEqual(host.get('example'), host.list()[0])
  assert.equal(Object.isFrozen(host.list()), true)
  assert.equal(Object.isFrozen(host.get('example')), true)
  assert.equal(Object.isFrozen(host.get('example').capabilities), true)
  assert.equal(Object.isFrozen(host.get('example').routes), true)
  assert.equal(registration.featureId, 'example')
  assert.equal(typeof registration.unregister, 'function')
})

test('feature identity is explicit and duplicate registration fails deterministically', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  host.register(feature())
  assert.throws(() => host.register(feature({ displayName: 'Other' })), hasCode('FEATURE_ID_DUPLICATE'))
  assert.equal(host.list().length, 1)
  assert.throws(() => host.register(feature({ id: 'Example' })), hasCode('FEATURE_ID_INVALID'))
  assert.throws(() => host.register(feature({ extra: true })), hasCode('FEATURE_DESCRIPTOR_UNKNOWN_FIELD'))
})

test('incompatible contract versions fail before registration with expected and received versions', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  assert.equal(host.assertCompatible('1.0.0'), true)
  assert.equal(host.assertCompatible('1.1.0'), true)
  assert.throws(() => host.assertCompatible('2.0.0'), error => {
    assert.equal(error.code, 'FEATURE_CONTRACT_VERSION_MISMATCH')
    assert.equal(error.expected, '1.1.0')
    assert.equal(error.received, '2.0.0')
    return true
  })
  assert.throws(() => host.register(feature({ contractVersion: '2.0.0' })), hasCode('FEATURE_CONTRACT_VERSION_MISMATCH'))
  assert.deepEqual(host.list(), [])
})

test('core reservations reject legacy descriptors and preserve segment-safe binding', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, routeRoots: LOCAL_HARNESS_FEATURE_ROUTE_ROOTS })
  const remote = host.register(remoteConnections, { owner: 'feature-package' })
  assert.equal(remote.featureId, 'remote-connections')
  assert.equal(remote.storageDirectory, TEST_STORAGE_DIRECTORY + '/remote-connections')
  assert.throws(() => host.register(feature({
    id: 'sub2api',
    displayName: 'Sub2API',
    capabilities: ['read'],
    storageNamespace: 'preferences/sub2api.json',
    routePrefixes: ['/api/local-harness-sub2api/'],
    routes: ['/api/local-harness-sub2api-config'],
  })), hasCode('FEATURE_ROUTE_RESERVED'))
  assert.throws(() => validateLocalHarnessFeature(feature({
    id: 'other', storageNamespace: 'features/other', routes: ['/api/local-harness-example'],
  })), hasCode('FEATURE_ROUTE_ROOT_INVALID'))
  assert.doesNotThrow(() => validateLocalHarnessFeature(feature({
    id: 'segment-safe', storageNamespace: 'features/segment-safe', routes: ['/api/local-harness-segment-safe-configured'],
  })))
})

test('route prefixes overlap only on path segments, while exact sibling routes coexist', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, routeRoots: ['/api/'], reservedRoutes: { exact: [], prefixes: [] } })
  host.register(feature({ id: 'fam', storageNamespace: 'features/fam', routes: undefined, routePrefixes: ['/api/local-harness-fam-x/'] }))
  assert.throws(() => host.register(feature({
    id: 'fam-x', storageNamespace: 'features/fam-x', routes: ['/api/local-harness-fam-x/child'],
  })), hasCode('FEATURE_ROUTE_OVERLAP'))
  assert.doesNotThrow(() => host.register(feature({
    id: 'sibling', storageNamespace: 'features/sibling', routes: ['/api/local-harness-sibling'],
  })))
})

test('route claims stay inside the local harness namespace and reject encoded traversal', () => {
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: undefined, routePrefixes: ['/api/plugin-manager/'] })), hasCode('FEATURE_ROUTE_ROOT_INVALID'))
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: ['/api/local-harnessx'] })), hasCode('FEATURE_ROUTE_ROOT_INVALID'))
  assert.throws(() => createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, routeRoots: ['/api/plugin-manager/'] }), hasCode('FEATURE_ROUTE_ROOTS_INVALID'))
  const customHost = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, routeRoots: ['/api/local-harness-custom/'] })
  assert.deepEqual(customHost.routeRoots, ['/api/local-harness-custom/'])
  assert.doesNotThrow(() => customHost.register(feature({
    id: 'custom',
    storageNamespace: 'features/custom',
    routes: ['/api/local-harness-custom/status'],
  })))
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: ['/api/local-harness-%2e%2e'] })), hasCode('FEATURE_ROUTE_INVALID'))
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: ['/api/local-harness-%2Fsecret'] })), hasCode('FEATURE_ROUTE_INVALID'))
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: ['/api/local-harness-sub2api?query'] })), hasCode('FEATURE_ROUTE_INVALID'))
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: ['/api/local-harness-sub2api#fragment'] })), hasCode('FEATURE_ROUTE_INVALID'))
  assert.throws(() => validateLocalHarnessFeature(feature({ routes: ['/api/local-harness-sub2api/../secret'] })), hasCode('FEATURE_ROUTE_INVALID'))
  assert.throws(() => createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, routeRoots: ['/api/local-harness'] }), hasCode('FEATURE_ROUTE_PREFIX_INVALID'))
  assert.throws(() => createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, routePrefix: '/api/local-harness' }), hasCode('FEATURE_ROUTE_PREFIX_INVALID'))
})

test('storage declarations use the strict allowlist and reject overlaps', () => {
  assert.doesNotThrow(() => validateLocalHarnessFeature(feature({ storageNamespace: 'features/example' })))
  assert.doesNotThrow(() => validateLocalHarnessFeature(feature({
    id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'],
  }), { reservedRoutes: { exact: [], prefixes: [] } }))
  assert.doesNotThrow(() => validateLocalHarnessFeature(feature({
    id: 'sub2api', storageNamespace: 'preferences/sub2api.json', routes: ['/api/local-harness-sub2api'],
  }), { reservedRoutes: { exact: [], prefixes: [] } }))
  for (const storageNamespace of ['native', 'preferences', 'features/other', 'anything']) {
    assert.throws(() => validateLocalHarnessFeature(feature({ storageNamespace })), hasCode('FEATURE_STORAGE_NAMESPACE_INVALID'))
  }
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, reservedRoutes: { exact: [], prefixes: [] } })
  host.register(feature({ id: 'one', storageNamespace: 'features/one', routes: ['/api/local-harness-one'] }))
  assert.throws(() => host.register(feature({ id: 'two', storageNamespace: 'features/one', routes: ['/api/local-harness-two'] })), hasCode('FEATURE_STORAGE_NAMESPACE_INVALID'))
})

test('cleanup is awaited in reverse order, failures are reported, and close is idempotent', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  const calls = []
  host.register(feature({ id: 'first', storageNamespace: 'features/first', routes: ['/api/local-harness-first'], cleanup: async () => { calls.push('first') } }))
  host.register(feature({ id: 'second', storageNamespace: 'features/second', routes: ['/api/local-harness-second'], cleanup: () => { calls.push('second'); throw new Error('cleanup failed') } }))
  const result = await host.close()
  assert.deepEqual(calls, ['second', 'first'])
  assert.equal(result.closed, true)
  assert.deepEqual(result.failures, [{ featureId: 'second', code: 'FEATURE_CLEANUP_FAILED', message: 'cleanup failed' }])
  assert.equal(host.state, 'closed')
  assert.equal((await host.close()), result)
  assert.throws(() => host.register(feature()), hasCode('FEATURE_HOST_CLOSED'))
})

test('missing storageDirectory fails closed', () => {
  assert.throws(() => createLocalHarnessFeatureHost(), hasCode('FEATURE_STORAGE_DIRECTORY_INVALID'))
  assert.throws(() => createLocalHarnessFeatureHost({ storageDirectory: 'relative-root' }), hasCode('FEATURE_STORAGE_DIRECTORY_INVALID'))
})

test('registration returns a storage directory below the trusted root', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: '/tmp/dsh-feature-root' })
  const registration = host.register(feature())
  assert.deepEqual(Object.keys(registration).sort(), ['featureId', 'storageDirectory', 'unregister'])
  assert.equal(registration.storageDirectory, '/tmp/dsh-feature-root/features/example')
  assert.equal(registration.storageDirectory.startsWith('/tmp/dsh-feature-root/'), true)
})

test('legacy descriptors are accepted while unrelated contract versions fail', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: '/tmp/dsh-feature-root' })
  assert.doesNotThrow(() => host.register(feature({ contractVersion: '1.0.0' })))
  assert.throws(() => host.register(feature({ id: 'other', contractVersion: '1.2.0' })), hasCode('FEATURE_CONTRACT_VERSION_MISMATCH'))
})

test('storage paths cannot escape the trusted root', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: '/tmp/dsh-feature-root' })
  assert.throws(() => host.register(feature({ storageNamespace: '../escape' })), hasCode('FEATURE_STORAGE_NAMESPACE_INVALID'))
})

test('registration unregister is bound to its own instance and cannot remove a later same-id registration', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  let firstCalls = 0
  let secondCalls = 0
  const first = host.register(feature({ cleanup: () => { firstCalls += 1 } }))
  assert.deepEqual(await first.unregister(), { removed: true, featureId: 'example' })
  const second = host.register(feature({ cleanup: () => { secondCalls += 1 } }))
  assert.deepEqual(await first.unregister(), { removed: false, featureId: 'example' })
  assert.equal(host.has('example'), true)
  assert.equal(firstCalls, 1)
  assert.equal(secondCalls, 0)
  assert.deepEqual(await second.unregister(), { removed: true, featureId: 'example' })
  assert.equal(secondCalls, 1)
})

test('explicit unregister safely runs cleanup and never rejects on cleanup failure', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  let calls = 0
  const registration = host.register(feature({ cleanup: async () => { calls += 1; throw new Error('stop failed') } }))
  const result = await registration.unregister()
  assert.deepEqual(result, { removed: true, featureId: 'example', failure: { featureId: 'example', code: 'FEATURE_CLEANUP_FAILED', message: 'stop failed' } })
  assert.equal(calls, 1)
  assert.equal(host.has('example'), false)
  assert.deepEqual(await host.close(), { closed: true, failures: [] })
})

test('the public Host service cannot unregister another feature without its registration handle', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  const registration = host.register(feature())
  assert.equal('unregister' in host, false)
  assert.equal(host.has('example'), true)
  assert.deepEqual(await registration.unregister(), { removed: true, featureId: 'example' })
})

test('default core exact and prefix reservations reject every reserved route', () => {
  for (const route of [
    ...CORE_ROUTE_RESERVATIONS.exact,
    '/api/local-harness/workbench',
    '/api/local-harness-sub2api/status',
  ]) {
    assert.throws(() => validateLocalHarnessFeature(feature({
      id: 'reserved',
      storageNamespace: 'features/reserved',
      routes: [route],
    })), hasCode('FEATURE_ROUTE_RESERVED'))
  }
  assert.throws(() => validateLocalHarnessFeature(feature({
    id: 'reserved',
    storageNamespace: 'features/reserved',
    routes: undefined,
    routePrefixes: ['/api/local-harness/'],
  })), hasCode('FEATURE_ROUTE_RESERVED'))
})

test('encoded traversal, query, fragment, and repeated slash remain rejected', () => {
  for (const route of [
    '/api/local-harness-x/%2e%2e/secret',
    '/api/local-harness-x/%2Fsecret',
    '/api/local-harness-x?query',
    '/api/local-harness-x#fragment',
    '/api//local-harness-x',
  ]) {
    assert.throws(() => validateLocalHarnessFeature(feature({ id: 'x', storageNamespace: 'features/x', routes: [route] })), hasCode('FEATURE_ROUTE_INVALID'))
  }
})

test('strict storage rejects every non-own and non-legacy path', () => {
  for (const storageNamespace of [
    'native', 'native-launchers', 'delegations', 'claude-shell', 'tools',
    'usage-statistics', 'plugin-updates', 'visible-sessions.json',
    'delegation-watches.json', 'preferences/general.json',
    'preferences/cli-display.json', 'preferences', 'features/someone-else', 'other',
  ]) {
    assert.throws(() => validateLocalHarnessFeature(feature({ storageNamespace })), hasCode('FEATURE_STORAGE_NAMESPACE_INVALID'))
  }
})

test('feature ownership is deterministic and exposes a narrow diagnostic projection', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, reservedRoutes: { exact: [], prefixes: [] } })
  assert.deepEqual(host.ownership('remote-connections'), { featureId: 'remote-connections', expectedOwner: 'feature-package', activeOwner: undefined, inactiveOwners: [], state: 'inactive' })
  const inactive = host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner: 'suite-bridge' })
  assert.deepEqual(inactive, {
    featureId: 'remote-connections',
    active: false,
    reason: 'FEATURE_OWNER_INACTIVE',
    unregister: inactive.unregister,
  })
  assert.equal(host.has('remote-connections'), false)
  assert.deepEqual(host.list(), [])
  assert.deepEqual(host.ownership('remote-connections'), { featureId: 'remote-connections', expectedOwner: 'feature-package', activeOwner: undefined, inactiveOwners: ['suite-bridge'], state: 'inactive' })
  assert.deepEqual(await inactive.unregister(), { removed: true, featureId: 'remote-connections' })
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, [])

  const active = host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner: 'feature-package' })
  assert.equal(active.featureId, 'remote-connections')
  assert.deepEqual(host.ownership('remote-connections'), { featureId: 'remote-connections', expectedOwner: 'feature-package', activeOwner: 'feature-package', inactiveOwners: [], state: 'active' })
  assert.deepEqual(host.ownership('unknown-feature'), { featureId: 'unknown-feature', expectedOwner: undefined, activeOwner: undefined, inactiveOwners: [], state: 'absent' })
  const observed = host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner: 'suite-bridge' })
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, ['suite-bridge'])
  await active.unregister()
  assert.deepEqual(host.ownership('remote-connections'), { featureId: 'remote-connections', expectedOwner: 'feature-package', activeOwner: undefined, inactiveOwners: ['suite-bridge'], state: 'inactive' })
  await observed.unregister()
  await host.close()
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, [])
})


test('owner lookup treats inherited names as absent', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, reservedRoutes: { exact: [], prefixes: [] } })
  assert.deepEqual(host.ownership('constructor'), { featureId: 'constructor', expectedOwner: undefined, activeOwner: undefined, inactiveOwners: [], state: 'absent' })
})

test('duplicate inactive registrations retain one owner record and unregister independently', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, reservedRoutes: { exact: [], prefixes: [] } })
  const make = owner => host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner })
  const first = make('suite-bridge'); const second = make('suite-bridge'); const third = make('other-package')
  const ownership = host.ownership('remote-connections')
  assert.deepEqual(ownership.inactiveOwners, ['suite-bridge', 'other-package'])
  assert.equal(Object.isFrozen(ownership.inactiveOwners), true)
  assert.deepEqual(await first.unregister(), { removed: true, featureId: 'remote-connections' })
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, ['suite-bridge', 'other-package'])
  assert.deepEqual(await first.unregister(), { removed: false, featureId: 'remote-connections' })
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, ['suite-bridge', 'other-package'])
  assert.deepEqual(await second.unregister(), { removed: true, featureId: 'remote-connections' })
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, ['other-package'])
  assert.deepEqual(await third.unregister(), { removed: true, featureId: 'remote-connections' })
  assert.deepEqual(host.ownership('remote-connections').inactiveOwners, [])
})

test('core feature registrations require a non-empty owner', () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, reservedRoutes: { exact: [], prefixes: [] } })
  for (const options of [{}, { owner: '' }, { owner: '   ' }]) {
    assert.throws(() => host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), options), hasCode('FEATURE_OWNER_INVALID'))
  }
  const unknown = host.register(feature({ id: 'example' }))
  assert.equal(unknown.active, undefined)
  assert.equal(host.has('example'), true)
})

test('inactive records are cleared by close without affecting active owner', async () => {
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY, reservedRoutes: { exact: [], prefixes: [] } })
  host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner: 'suite-bridge' })
  host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner: 'other-package' })
  const active = host.register(feature({ id: 'remote-connections', storageNamespace: 'remote-connections', routes: ['/api/local-harness-remote-connections'] }), { owner: 'feature-package' })
  await host.close()
  assert.deepEqual(host.ownership('remote-connections'), { featureId: 'remote-connections', expectedOwner: 'feature-package', activeOwner: undefined, inactiveOwners: [], state: 'inactive' })
  await active.unregister().catch(() => {})
})
test('both owner load orders converge on the independent feature package', async () => {
  for (const first of ['suite-bridge', 'feature-package']) {
    const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
    const second = first === 'feature-package' ? 'suite-bridge' : 'feature-package'
    const registrations = new Map([first, second].map(owner => [owner, host.register(remoteConnections, { owner })]))
    assert.deepEqual(host.ownership('remote-connections'), { featureId: 'remote-connections', expectedOwner: 'feature-package', activeOwner: 'feature-package', inactiveOwners: ['suite-bridge'], state: 'active' })
    assert.equal(host.list().length, 1)
    assert.equal(registrations.get('feature-package').featureId, 'remote-connections')
    assert.equal(registrations.get('suite-bridge').active, false)
    await host.close()
  }
})

test('standalone descriptor retains its established route and storage identifiers', async () => {
  assert.equal(remoteConnections.id, 'remote-connections')
  assert.deepEqual(remoteConnections.routes, ['/api/local-harness-remote-connections'])
  assert.equal(remoteConnections.storageNamespace, 'remote-connections')
  const host = createLocalHarnessFeatureHost({ storageDirectory: TEST_STORAGE_DIRECTORY })
  const registration = host.register(remoteConnections, { owner: 'feature-package' })
  assert.equal(host.has('remote-connections'), true)
  assert.equal(registration.featureId, 'remote-connections')
  assert.equal(host.ownership('remote-connections').state, 'active')
  assert.deepEqual(await registration.unregister(), { removed: true, featureId: 'remote-connections' })
})

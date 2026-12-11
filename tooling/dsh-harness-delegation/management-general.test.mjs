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
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from './management.js'

async function fixture(t, extras = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-general-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const routes = new Map(), calls = []
  const state = { principal: 'owner' }
  const services = {
    localHarnessRuntime: { generation: 'one', config: { directory }, controller: {} },
    localHarnessWorkbench: {
      configureIdleRelease: value => { calls.push(value) },
      loadedSessions: () => [{ sessionId: 'one', harnessId: 'fixture', state: 'idle', reason: 'disabled',
        lastActivityAt: 1, inactiveMs: 2 }],
    }, ...extras,
  }
  apply({ get: key => services[key], effect: callback => callback(),
    connection: { requestRejection: () => undefined, admit: () => ({ peer: { principal: { kind: state.principal } } }),
      fetch: { register: route => { routes.set(route.path, route); return () => {} } } } })
  const request = async (path, body, query = '') => {
    const response = await routes.get(`/api/local-harness-${path}`).fetch(new Request(`http://localhost/api/local-harness-${path}${query}`,
      { method: body === undefined ? 'GET' : 'POST', ...(body ? { body: JSON.stringify(body) } : {}) }))
    return { status: response.status, body: await response.json() }
  }
  return { directory, request, calls, services, state }
}
test('General production route persists CAS partial settings without reconciliation or preference loss', async t => {
  const f = await fixture(t)
  const preferences = join(f.directory, 'preferences')
  await mkdir(preferences, { mode: 0o700 })
  const saved = { format: 1, future: 'keep', settings: { future: 12, idleRelease: { enabled: false, timeoutMinutes: 10, future: true } } }
  await writeFile(join(preferences, 'general.json'), JSON.stringify(saved), { mode: 0o600 })
  const first = await f.request('general')
  assert.equal(first.status, 200)
  assert.equal(first.body.contractVersion, '2.0.0')
  const next = await f.request('general', { expectedRevision: first.body.revision, changes: { idleRelease: { enabled: true } } })
  assert.equal(next.status, 200)
  assert.equal(next.body.reloadImpact, 'none')
  assert.deepEqual(f.calls, [{ enabled: true, timeoutMinutes: 10 }])
  const persisted = JSON.parse(await readFile(join(preferences, 'general.json')))
  assert.equal(persisted.future, 'keep')
  assert.equal(persisted.settings.future, 12)
  assert.equal(persisted.settings.idleRelease.future, true)
  assert.equal((await f.request('general', { expectedRevision: first.body.revision, changes: { idleRelease: { enabled: false } } })).status, 409)
  assert.equal((await f.request('general')).body.settings.idleRelease.enabled, true)
  assert.equal((await f.request('general', { expectedRevision: next.body.revision, changes: { idleRelease: { timeoutMinutes: 4 } } })).status, 400)
})
test('loaded route is bounded/read-only and new routes enforce owner before service reads', async t => {
  const f = await fixture(t)
  assert.equal((await f.request('loaded-sessions')).body.total, 1)
  assert.equal((await f.request('loaded-sessions', undefined, '?offset=1&limit=1')).body.items.length, 0)
  for (const query of ['?limit=0', '?offset=1000001', '?offset=0&offset=1', '?session=forged'])
    assert.equal((await f.request('loaded-sessions', undefined, query)).status, 400)
  assert.deepEqual(f.calls, [])
  f.state.principal = 'api'
  for (const path of ['general', 'loaded-sessions', 'plugin-updates']) assert.equal((await f.request(path)).status, 403)
})
test('production updates never claims latest when channel is unconfigured; rejects arbitrary source', async t => {
  const f = await fixture(t,{localHarnessPluginUpdateProvider:null})
  const first = await f.request('plugin-updates')
  assert.equal(first.body.contractVersion, '2.0.0')
  assert.equal(first.body.installation, null)
  assert.equal(first.body.latest, null)
  assert.deepEqual(first.body.capabilities.check, { available: false, reason: 'source-unconfigured' })
  const body = { action: 'check', expectedRevision: first.body.revision }
  assert.equal((await f.request('plugin-updates', body)).body.error.code, 'source-unconfigured')
  assert.equal((await f.request('plugin-updates', { ...body, source: '/arbitrary' })).status, 400)
})
test('production updates defaults to the original GitHub release source without checking on GET', async t => {
  const f = await fixture(t)
  const first = await f.request('plugin-updates')
  assert.equal(first.status,200)
  assert.deepEqual(first.body.capabilities.check,{available:true})
  assert.equal(first.body.source.repository,'scxai-top/deepseek-harness-delegation')
  assert.equal(first.body.source.url,'https://github.com/scxai-top/deepseek-harness-delegation')
  assert.equal(first.body.latest,null)
  assert.equal(first.body.operation,null)
})
test('production updates check is single-flight, reports failure, permits retry and blocks HMR replacement', async t => {
  let resolve, calls = 0
  const f = await fixture(t, { hmr: {}, pluginManager: { installBundle() { throw Error('must not install') } },
    localHarnessPluginUpdateProvider: { check: () => { calls++; return new Promise(done => { resolve = done }) } } })
  const first = await f.request('plugin-updates')
  assert.equal(first.body.capabilities.install.reason, 'host-hmr-replacement-unsupported')
  const body = { action: 'check', expectedRevision: first.body.revision }
  const [a, b] = await Promise.all([f.request('plugin-updates', body), f.request('plugin-updates', body)])
  assert.equal(a.status, 202); assert.equal(b.status, 202); assert.equal(calls, 1)
  resolve({})
  await new Promise(done => setImmediate(done))
  const failed = await f.request('plugin-updates')
  assert.equal(failed.body.operation.phase, 'failed')
  assert.equal(failed.body.operation.error.code, 'release-invalid')
  const retry = await f.request('plugin-updates', { ...body, expectedRevision: failed.body.revision })
  assert.equal(retry.status, 202)
  assert.equal(calls, 2)
  const cancelled = await f.request('plugin-updates', { action: 'cancel', operationId: retry.body.operation.id })
  assert.equal(cancelled.status, 202)
  resolve({})
})

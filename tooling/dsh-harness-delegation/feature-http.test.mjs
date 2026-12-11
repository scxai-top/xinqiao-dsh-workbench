/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'; import assert from 'node:assert/strict'; import { json } from './feature-http.js'
test('feature http JSON helper disables caching',()=>assert.equal(json({ok:true}).headers.get('cache-control'),'no-store'))
import { authorize, readBody } from './feature-http.js'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CORE_ROUTE_RESERVATIONS } from './core-reservations.js'
import { createLocalHarnessFeatureHost } from './feature-host.js'
import { apply as managementApply } from './management.js'
import { installConsole } from './console-host.js'
import { apply as workbenchApply } from './workbench-http.js'
import { apply as featureApply, descriptor } from './packages/dsh-feature-remote-connections/index.js'
test('feature HTTP rejects non-owner and malformed bodies', async () => {
 const ctx={connection:{requestRejection:()=>undefined,admit:()=>({peer:{principal:{kind:'api'}}})}}
 assert.equal(authorize(ctx,new Request('http://x')).status,403)
 await assert.rejects(readBody(new Request('http://x',{method:'POST',body:'x'})))
})
test('feature HTTP rejects empty, oversized and invalid UTF-8 bodies', async () => {
 await assert.rejects(readBody(new Request('http://x',{method:'POST'})))
 await assert.rejects(readBody(new Request('http://x',{method:'POST',body:'x'.repeat(65537)})))
 const body=new Uint8Array([0xff]); await assert.rejects(readBody(new Request('http://x',{method:'POST',body})))
})

function registrationFixture(storageDirectory) {
 const routes = new Map(), cleanups = []
 const host = createLocalHarnessFeatureHost({ storageDirectory })
 const ctx = {
  get: key => key === 'localHarnessFeatureHost' ? host : undefined,
  effect(fn) { const cleanup = fn(); cleanups.push(cleanup); return cleanup },
  connection: { fetch: { register(route) {
   assert.equal(routes.has(route.path), false, `duplicate route: ${route.path}`)
   routes.set(route.path, route)
   return () => routes.delete(route.path)
  } } },
 }
 return { host, ctx, routes, cleanups }
}

test('route inventory separates suite registrations from the independent feature', async t => {
 const { host, ctx, routes } = registrationFixture(tmpdir())
 t.after(() => host.close())
 managementApply(ctx)
 installConsole(ctx, {})
 workbenchApply(ctx)
 const assertInventory = exactPaths => {
  const exact = new Set(exactPaths)
  for (const path of exact) assert.ok(routes.has(path), `missing exact registration ${path}`)
  const matches = path => exact.has(path) || CORE_ROUTE_RESERVATIONS.prefixes.some(prefix => path === prefix.slice(0, -1) || path.startsWith(prefix))
  assert.ok([...routes.keys()].every(matches))
  assert.equal(matches('/api/undeclared'), false)
 }
 assertInventory(CORE_ROUTE_RESERVATIONS.exact)
 featureApply(ctx)
 assertInventory([...CORE_ROUTE_RESERVATIONS.exact, ...descriptor.routes])
})

test('an obsolete suite-bridge owner is inert alongside the active feature package', async t => {
 const directory = await mkdtemp(join(tmpdir(), 'dsh-owner-test-'))
 const { host, ctx, routes, cleanups } = registrationFixture(directory)
 t.after(async () => { await host.close(); await rm(directory, { recursive: true, force: true }) })
 Object.defineProperty(ctx, 'subprocess', { get() { assert.fail('registering owners must not access subprocess') } })
 featureApply(ctx)
 const activeRoute = routes.get(descriptor.routes[0])
 // Simulate a stale owner request without loading the removed bridge module.
 const inactive = featureApply(ctx, { owner: 'suite-bridge' })
 assert.equal(inactive.active, false)
 assert.equal(inactive.reason, 'FEATURE_OWNER_INACTIVE')
 assert.deepEqual(host.ownership(descriptor.id), { featureId: descriptor.id, expectedOwner: 'feature-package', activeOwner: 'feature-package', inactiveOwners: ['suite-bridge'], state: 'active' })
 assert.deepEqual([...routes.keys()], descriptor.routes)
 assert.equal(routes.get(descriptor.routes[0]), activeRoute)
 assert.deepEqual(await readdir(directory), [])
 await cleanups.at(-1)()
 assert.deepEqual(host.ownership(descriptor.id).inactiveOwners, [])
 assert.equal(routes.get(descriptor.routes[0]), activeRoute)
})

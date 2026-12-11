/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { apply } from '../../../management.js'
import { resolveConfig } from '../../../host-helpers.js'
import { createImportHost } from './import-host.mjs'
import { createLocalHarnessFeatureHost } from '../../../feature-host.js'
import { apply as applyRemoteFeature } from '../../../packages/dsh-feature-remote-connections/index.js'

// Real management routes and disk stores; only DSH services are isolated test boundaries.
export async function createProductionApi(output) {
  await mkdir(output, { recursive: true })
  const directory = await mkdtemp(join(output, 'owner-'))
  const routes = new Map(), audit = [], pending = new Set(), cleanups = []
  const host = createImportHost()
  const featureHost = createLocalHarnessFeatureHost({ storageDirectory: directory })
  let principal = 'owner'
  const entry = { options: { id: 'local-dsh-harness-delegation', name: '@local/dsh-harness-delegation',
    config: { directory, argv: ['fixture-codex'], promptOrder: 100, graceMs: 1000, rpcTimeoutMs: 30000,
      maxFrameBytes: 1048576, stderrMaxBytes: 65536, maxTaskChars: 10000, maxResultChars: 10000,
      maxOutputChars: 100000, maxListItems: 50, maxWaitMs: 1000, toolTimeoutMs: 5000 } } }
  let generation = 1, edits = 0
  const controller = { closing: false, async beginReconfiguration() {
    const release = () => {}
    release.guard = () => {}
    return release
  } }
  let runtime = { generation: String(generation), controller, config: resolveConfig(entry.options.config) }
  apply({
    effect(fn) { cleanups.push(fn()) },
    get(key) { return key === 'localHarnessRuntime' ? runtime : key === 'localHarnessWorkbench' ? host.core : key === 'localHarnessFeatureHost' ? featureHost : undefined },
    connection: {
      requestRejection() {},
      admit() { return { peer: { principal: { kind: principal } } } },
      fetch: { register(route) { routes.set(route.path, route); return () => {} } },
    },
    subprocess: {
      async resolveExecutable() { throw Object.assign(Error('No executables in isolated fixture'), { code: 'ENOENT' }) },
      spawn() { throw Error('Fixture must never spawn') },
    },
    configEditor: {
      entries() { return [entry] },
      configuration() { return [{ entry, inherited: {}, override: {} }] },
      async edit(target, change) {
        if (target !== entry) throw Error('Unexpected configuration entry')
        entry.options.config = change(entry.options.config, {})
        edits++
        runtime = { generation: String(++generation), controller, config: resolveConfig(entry.options.config) }
      },
    },
    // No sessionPersistence: a real Usage request must return unavailable before reading personal sources.
  })
  applyRemoteFeature({
    effect(fn) { cleanups.push(fn()) },
    get(key) { return key === 'localHarnessRuntime' ? runtime : key === 'localHarnessFeatureHost' ? featureHost : undefined },
    connection: { fetch: { register(route) { routes.set(route.path, route); return () => {} } }, requestRejection() {}, admit() { return { peer: { principal: { kind: principal } } } } },
    subprocess: { async resolveExecutable() { throw Object.assign(Error('No executables in isolated fixture'), { code: 'ENOENT' }) }, spawn() { throw Error('Fixture must never spawn') } },
  })
  return {
    directory, audit, routes, host,
    setPrincipal(value) { principal = value },
    get edits() { return edits },
    get imports() { return [...host.mappings.values()].filter(row => row.state === 'ready').length },
    fetch(request) {
      const path = new URL(request.url).pathname, route = routes.get(path)
      audit.push({ method: request.method, path, query: new URL(request.url).search })
      const task = Promise.resolve(route ? route.fetch(request) : Response.json({ error: { code: 'fixture-route-unavailable' } }, { status: 404 }))
      pending.add(task)
      task.finally(() => pending.delete(task)).catch(() => {})
      return task
    },
    async settled() { while (pending.size) await Promise.allSettled([...pending]) },
    async close() {
      while (pending.size) await Promise.allSettled([...pending])
      for (const cleanup of cleanups.reverse()) await cleanup?.()
      await host.close()
      await rm(directory, { recursive: true, force: true })
    },
  }
}

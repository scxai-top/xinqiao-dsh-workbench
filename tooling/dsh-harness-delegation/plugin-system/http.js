/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { authorize, json, readBody } from '../feature-http.js'
import { importPluginArchive, pluginArchiveLimits } from './archive.js'

const ACTIONS = new Set(['enable', 'disable', 'remove'])
const MARKETPLACE_ACTIONS = new Set(['refresh', 'install'])

export function registerPluginManagementRoute(ctx, { getRuntime, getMarketplace } = {}) {
  const managementCleanup = ctx.connection.fetch.register({
    path: '/api/local-harness-plugins',
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    async fetch(request) {
      const denied = authorize(ctx, request)
      if (denied) return denied
      try {
        if (!['GET', 'POST'].includes(request.method) || new URL(request.url).search) return json({ error: { code: 'invalid' } }, 400)
        const runtime = getRuntime?.()
        const manager = runtime?.pluginManager
        if (!manager) return json({ error: { code: 'unavailable' } }, 503)
        if (request.method === 'GET') return json(snapshot(manager, runtime.pluginRegistry))
        const body = await readBody(request)
        if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['action', 'id'].includes(key)) || !ACTIONS.has(body.action) || typeof body.id !== 'string' || !body.id) return json({ error: { code: 'invalid' } }, 400)
        const result = body.action === 'enable' ? await manager.enable(body.id) : body.action === 'disable' ? await manager.disable(body.id) : await manager.remove(body.id)
        return json({ status: 'saved', action: body.action, plugin: result, reloadImpact: result.manifest?.reload?.mode === 'hot' ? 'hot' : 'restart-required' })
      } catch (error) {
        const code = error?.code === 'PLUGIN_MANIFEST_INVALID' || error?.remoteConnectionCode === 'invalid' ? 'invalid' : error?.code === 'PLUGIN_NOT_FOUND' ? 'not-found' : error?.code === 'PLUGIN_DEPENDENCY_PROTECTED' ? 'dependency-protected' : 'unavailable'
        return json({ error: { code } }, code === 'invalid' ? 400 : code === 'not-found' ? 404 : code === 'dependency-protected' ? 409 : 503)
      }
    },
  })
  const uploadCleanup = ctx.connection.fetch.register({
    path: '/api/local-harness-plugins/upload',
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      const denied = authorize(ctx, request)
      if (denied) return denied
      try {
        const url = new URL(request.url)
        if (request.method !== 'POST' || url.search) return json({ error: { code: 'invalid' } }, 400)
        if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;')) return json({ error: { code: 'invalid' } }, 400)
        const length = request.headers.get('content-length')
        if (length !== null && (!/^\d+$/u.test(length) || Number(length) > pluginArchiveLimits.maxBytes + 1024 * 1024)) return json({ error: { code: 'too-large' } }, 413)
        const runtime = getRuntime?.()
        const manager = runtime?.pluginManager
        if (!manager) return json({ error: { code: 'unavailable' } }, 503)
        const form = await request.formData()
        const file = form.get('file')
        if (form.getAll('file').length !== 1 || [...form.keys()].some(key => !['file', 'sha256'].includes(key))) return json({ error: { code: 'invalid' } }, 400)
        if (!file || typeof file.arrayBuffer !== 'function' || typeof file.name !== 'string' || file.size < 1 || file.size > pluginArchiveLimits.maxBytes) return json({ error: { code: 'invalid' } }, 400)
        const temporaryDirectory = manager.archiveDirectory
        const temporary = `${temporaryDirectory}/.incoming-${randomUUID()}.tgz`
        await mkdir(temporaryDirectory, { recursive: true, mode: 0o700 })
        try {
          await writeFile(temporary, Buffer.from(await file.arrayBuffer()), { mode: 0o600, flag: 'wx' })
          const expectedSha256 = form.get('sha256')
          const result = await importPluginArchive({ file: temporary, filename: file.name, expectedSha256: expectedSha256 || undefined, archiveDirectory: temporaryDirectory, manager })
          return json(result, 201)
        } finally { await rm(temporary, { force: true }) }
      } catch (error) {
        const code = error?.code === 'PLUGIN_ARCHIVE_TOO_LARGE' ? 'too-large' :
          ['PLUGIN_ARCHIVE_INVALID', 'PLUGIN_PACKAGE_INVALID', 'PLUGIN_MANIFEST_INVALID', 'PLUGIN_MANIFEST_VERSION_UNSUPPORTED', 'PLUGIN_SOURCE_INVALID', 'PLUGIN_INTEGRITY_INVALID', 'PLUGIN_ARCHIVE_INTEGRITY'].includes(error?.code) ? 'invalid' :
            error?.code === 'PLUGIN_VERSION_CONFLICT' ? 'version-conflict' : error?.code === 'PLUGIN_DOWNGRADE_REJECTED' ? 'downgrade' : 'unavailable'
        return json({ error: { code } }, code === 'too-large' ? 413 : code === 'invalid' ? 400 : code === 'version-conflict' || code === 'downgrade' ? 409 : 503)
      }
    },
  })
  const marketplaceCleanup = ctx.connection.fetch.register({
    path: '/api/local-harness-plugin-marketplace',
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    async fetch(request) {
      const denied = authorize(ctx, request)
      if (denied) return denied
      try {
        if (!['GET', 'POST'].includes(request.method) || new URL(request.url).search) return json({ error: { code: 'invalid' } }, 400)
        const marketplace = getMarketplace?.()
        if (!marketplace) return json({ error: { code: 'unavailable' } }, 503)
        if (request.method === 'GET') return json(marketplace.view())
        const body = await readBody(request)
        if (!body || typeof body !== 'object' || Array.isArray(body) || !MARKETPLACE_ACTIONS.has(body.action)) return json({ error: { code: 'invalid' } }, 400)
        if (body.action === 'refresh') {
          if (Object.keys(body).length !== 1) return json({ error: { code: 'invalid' } }, 400)
          return json(await marketplace.refresh())
        }
        if (Object.keys(body).some(key => !['action', 'id', 'version'].includes(key)) || typeof body.id !== 'string' || !body.id || typeof body.version !== 'string' || !body.version) {
          return json({ error: { code: 'invalid' } }, 400)
        }
        return json(await marketplace.install(body.id, body.version), 201)
      } catch (error) {
        const code = error?.code === 'PLUGIN_MARKETPLACE_SOURCE_UNCONFIGURED' ? 'source-unconfigured' :
          error?.code === 'PLUGIN_MARKETPLACE_NOT_FOUND' ? 'not-found' :
            error?.code === 'PLUGIN_MARKETPLACE_NOT_INSTALLABLE' ? 'not-installable' :
              ['PLUGIN_MARKETPLACE_INVALID', 'PLUGIN_MARKETPLACE_SOURCE_INVALID', 'PLUGIN_MARKETPLACE_INTEGRITY'].includes(error?.code) ? 'invalid' :
                error?.code === 'PLUGIN_VERSION_CONFLICT' ? 'version-conflict' : error?.code === 'PLUGIN_DOWNGRADE_REJECTED' ? 'downgrade' : 'unavailable'
        return json({ error: { code } }, code === 'invalid' ? 400 : code === 'not-found' ? 404 : code === 'not-installable' || code === 'version-conflict' || code === 'downgrade' ? 409 : code === 'source-unconfigured' ? 503 : 503)
      }
    },
  })
  return () => { managementCleanup?.(); uploadCleanup?.(); marketplaceCleanup?.() }
}

function snapshot(manager, registry) {
  return {
    plugins: manager.list().map(item => ({ ...item, id: item.manifest.id })),
    diagnostics: manager.validate(),
    registered: registry?.list?.() ?? [],
    upload: { available: true, maxBytes: pluginArchiveLimits.maxBytes, formats: ['tgz', 'tar.gz'] },
  }
}

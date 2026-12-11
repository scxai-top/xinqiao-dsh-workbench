/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { join } from 'node:path'
import { createRemoteConnectionsManager, REMOTE_CONNECTION_CAPABILITIES } from './remote-connections.mjs'
import { descriptor } from './descriptor.js'
import { pluginManifest } from './plugin-manifest.js'
import { authorize, json, readBody } from './feature-http.js'

export const name = 'local-harness-feature-remote-connections'
export const inject = ['connection', 'subprocess', 'localHarnessFeatureHost', 'localHarnessPluginRegistry']

export function apply(ctx, config = {}) {
  let manager
  let remoteConnectionOperation = null
  let closed = false
  const featureRuntime = config.featureRuntime ?? ctx.get?.('localHarnessFeatureRuntime') ?? config.featureHost ?? ctx.get?.('localHarnessFeatureHost') ?? ctx.localHarnessFeatureHost
  const owner = config.owner ?? 'feature-package'
  const pluginRegistry = config.pluginRegistry ?? ctx.localHarnessPluginRegistry ?? safeGet(ctx, 'localHarnessPluginRegistry')
  const pluginRegistration = pluginRegistry?.register(pluginManifest, { owner })
  const registration = featureRuntime.register({ ...descriptor, cleanup: async () => { closed = true; await manager?.close(); await pluginRegistration?.unregister?.() } }, { owner })
  ctx.effect(() => registration.unregister)
  if (registration.active === false) return registration
  const getManager = () => manager ??= createRemoteConnectionsManager({
    filePath: join(registration.storageDirectory, 'connections.json'),
    subprocess: ctx.subprocess,
  })
  ctx.effect(() => ctx.connection.fetch.register({
    path: descriptor.routes[0], methods: ['GET', 'POST'], requestBody: 'buffered',
    async fetch(request) {
      let ownsOperation = false
      try {
        const denied = authorize(ctx, request)
        if (denied) return denied
        if (!['GET', 'POST'].includes(request.method)) return json({ error: { code: 'invalid' } }, 405)
        if (new URL(request.url).search) return json({ error: { code: 'invalid' } }, 400)
        if (closed) throw Object.assign(new Error('closed'), { remoteConnectionCode: 'closed' })
        const service = getManager()
        if (request.method === 'GET') return json({ ...await service.list(), operation: remoteConnectionOperation, capabilities: REMOTE_CONNECTION_CAPABILITIES })
        if (remoteConnectionOperation) return json({ error: { code: 'busy' } }, 409)
        const body = await readBody(request)
        if (!body || !['save', 'remove', 'probe'].includes(body.action) || typeof body.expectedRevision !== 'string' || !/^[a-f0-9]{64}$/.test(body.expectedRevision)) throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' })
        if (body.action === 'save') {
          if (Object.keys(body).some(key => !['action', 'expectedRevision', 'id', 'draft'].includes(key)) || (body.id !== undefined && (typeof body.id !== 'string' || !ID.test(body.id)))) throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' })
        } else if (Object.keys(body).some(key => !['action', 'expectedRevision', 'id'].includes(key)) || typeof body.id !== 'string' || !ID.test(body.id)) throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' })
        remoteConnectionOperation = body.action
        ownsOperation = true
        const result = body.action === 'save'
          ? await service.save({ expectedRevision: body.expectedRevision, ...(body.id ? { id: body.id } : {}), draft: body.draft })
          : body.action === 'remove'
            ? await service.remove({ expectedRevision: body.expectedRevision, id: body.id })
            : await service.probe({ expectedRevision: body.expectedRevision, id: body.id, signal: request.signal })
        return json({ ...result, operation: null })
      } catch (error) {
        const code = error?.remoteConnectionCode ?? (request.signal.aborted ? 'cancelled' : 'unavailable')
        const status = code === 'invalid' ? 400 : code === 'cancelled' ? 499 : ['conflict', 'busy', 'duplicate-name', 'not-found'].includes(code) ? 409 : code === 'closed' ? 503 : 503
        return json({ error: { code } }, status)
      } finally {
        if (ownsOperation && remoteConnectionOperation) remoteConnectionOperation = null
      }
    },
  }))
  return registration
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function safeGet(ctx, key) {
  try { return ctx.get?.(key) } catch { return undefined }
}

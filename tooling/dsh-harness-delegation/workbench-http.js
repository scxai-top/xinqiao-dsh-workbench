/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Owner-authenticated transport for the native conversation workbench. */
export const name = 'local-harness-workbench-http'
export const inject = ['connection', 'localHarnessWorkbench']

const json = (value, status = 200) => Response.json(value, {
  status, headers: { 'cache-control': 'no-store' },
})
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const validText = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 256 && value.trim() === value && !/[\x00-\x1f\x7f]/.test(value)
const invalid = () => { throw Object.assign(new Error('Invalid workbench request'), { workbenchHttp: 'invalid' }) }

async function readBody(request) {
  const maximum = 8192
  const length = request.headers.get('content-length')
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum)) invalid()
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') invalid()
  if (!request.body?.getReader) invalid()
  const reader = request.body.getReader()
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maximum) { await reader.cancel(); invalid() }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
  catch { invalid() }
}

function validateAction(body) {
  if (!object(body) || !validText(body.sessionId)) invalid()
  if (body.action === 'switch') {
    if (Object.keys(body).some(key => !['action', 'sessionId', 'harnessId', 'presetId'].includes(key)) ||
        !validText(body.harnessId) || (body.presetId !== undefined && !validText(body.presetId))) invalid()
  } else if (body.action === 'model') {
    if (Object.keys(body).some(key => !['action', 'sessionId', 'provider', 'model', 'reasoningEffort', 'serviceTier'].includes(key)) ||
        !validText(body.provider) || !validText(body.model) ||
        (body.reasoningEffort !== undefined && !validText(body.reasoningEffort)) ||
        (body.serviceTier !== undefined && body.serviceTier !== null && !validText(body.serviceTier))) invalid()
  } else invalid()
  return body
}

export function createWorkbenchHandler(ctx) {
  return async request => {
    try {
      const rejection = ctx.connection.requestRejection(request)
      if (rejection !== undefined) return json({ error: { code: 'unavailable' } }, rejection)
      const admission = ctx.connection.admit(request)
      if ('rejection' in admission) return json({ error: { code: 'unavailable' } }, admission.rejection)
      if (admission.peer.principal.kind !== 'owner') return json({ error: { code: 'forbidden' } }, 403)
      const params = new URL(request.url).searchParams
      const service = ctx.localHarnessWorkbench
      if (request.method === 'GET') {
        if ([...params.keys()].some(key => !['sessionId', 'view', 'turn', 'fileId'].includes(key)) ||
            ['sessionId', 'view', 'turn', 'fileId'].some(key => params.getAll(key).length > 1)) invalid()
        const sessionId = params.get('sessionId') ?? undefined
        if (sessionId !== undefined && !validText(sessionId)) invalid()
        const view = params.get('view')
        if (view !== null && !['identity', 'usage', 'file-changes', 'file-change'].includes(view)) invalid()
        if (view === 'file-change') {
          const turn = params.get('turn')
          const fileId = params.get('fileId')
          if (sessionId === undefined || !/^[1-9]\d{0,8}$/.test(turn ?? '') ||
              !/^[a-f0-9]{64}$/.test(fileId ?? '')) invalid()
          return json(await service.fileChange(sessionId, { turn: Number(turn), fileId }))
        }
        if (params.has('turn') || params.has('fileId')) invalid()
        if (view === 'identity') {
          if (sessionId === undefined) invalid()
          return json(await service.identity(sessionId))
        }
        if (view === 'usage') {
          if (sessionId === undefined) invalid()
          return json(await service.usage(sessionId))
        }
        if (view === 'file-changes') {
          if (sessionId === undefined) invalid()
          return json(await service.fileChanges(sessionId))
        }
        return json(await service.describe(sessionId))
      }
      if (request.method !== 'POST') return json({ error: { code: 'invalid' } }, 405)
      if (params.size) invalid()
      const { action, ...input } = validateAction(await readBody(request))
      if (action === 'switch') await service.switch(input)
      else await service.selectModel(input)
      return json(await service.describe(input.sessionId))
    } catch (error) {
      if (error.workbenchHttp === 'invalid') return json({ error: { code: 'invalid' } }, 400)
      // Never expose native exception messages or adapter data through this API.
      const code = typeof error.code === 'string' && /^(?:WORKBENCH_[A-Z_]+|local-harness\/[a-z-]+)$/.test(error.code)
        ? error.code : 'unavailable'
      return json({ error: { code } }, code === 'unavailable' ? 503 : 409)
    }
  }
}

export function apply(ctx) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/local-harness/workbench', methods: ['GET', 'POST'], requestBody: 'buffered',
    fetch: createWorkbenchHandler(ctx),
  }))
}

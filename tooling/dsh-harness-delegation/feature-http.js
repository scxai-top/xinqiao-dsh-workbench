/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export const json = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
export function authorize(ctx, request) {
  const rejection = ctx.connection.requestRejection(request)
  if (rejection !== undefined) return json({ error: { code: 'unavailable' } }, rejection)
  const admission = ctx.connection.admit(request)
  if ('rejection' in admission) return json({ error: { code: 'unavailable' } }, admission.rejection)
  if (admission.peer.principal.kind !== 'owner') return json({ error: { code: 'unavailable' } }, 403)
}
export async function readBody(request) {
  const cap = 65536
  const length = request.headers.get('content-length')
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > cap)) throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' })
  if (!request.body?.getReader) throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' })
  const reader = request.body.getReader(), chunks = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > cap) { await reader.cancel(); throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' }) }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  if (!size) throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' })
  const bytes = new Uint8Array(size); let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { throw Object.assign(new Error('invalid'), { remoteConnectionCode: 'invalid' }) }
}

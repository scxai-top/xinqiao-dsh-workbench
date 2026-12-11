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

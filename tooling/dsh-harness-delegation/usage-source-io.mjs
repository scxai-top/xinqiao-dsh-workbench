/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createReadStream } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { StringDecoder } from 'node:string_decoder'
import { pipeline } from 'node:stream/promises'
import { setImmediate as yieldToEventLoop } from 'node:timers/promises'
import { constants, createZstdDecompress } from 'node:zlib'

const MAX_DECODED_BYTES = 1024 * 1024 * 1024
const MAX_LINE_CHARS = 64 * 1024 * 1024

export function sourceChanged() {
  return Object.assign(new Error('Source changed during read'), { code: 'SOURCE_CHANGED' })
}

export async function sourceStamp(file) {
  const info = await lstat(file, { bigint: true })
  if (!info.isFile()) throw new Error('Source is not a regular file')
  return `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`
}

// Locate compressed frame ranges without retaining their bodies. Node's decoder stops at
// the first frame, while Codex archives can concatenate frames and skippable metadata.
async function* compressedRanges(file, signal) {
  const handle = await open(file, 'r')
  try {
    const size = (await handle.stat()).size
    let offset = 0
    const header = async length => {
      if (offset + length > size) throw new Error('Truncated Zstandard frame')
      const bytes = Buffer.alloc(length)
      const result = await handle.read(bytes, 0, length, offset)
      if (result.bytesRead !== length) throw sourceChanged()
      offset += length
      return bytes
    }
    while (offset < size) {
      signal?.throwIfAborted()
      const start = offset
      const magic = (await header(4)).readUInt32LE()
      if ((magic & 0xfffffff0) === 0x184d2a50) {
        const skipped = (await header(4)).readUInt32LE()
        offset += skipped
      } else {
        if (magic !== 0xfd2fb528) throw new Error('Invalid Zstandard frame')
        const descriptor = (await header(1))[0]
        if (descriptor & 8) throw new Error('Reserved Zstandard frame header')
        const single = (descriptor >> 5) & 1
        offset += (single ? 0 : 1) + [0, 1, 2, 4][descriptor & 3] + [single, 2, 4, 8][descriptor >> 6]
        for (;;) {
          const block = (await header(3)).readUIntLE(0, 3)
          const type = (block >> 1) & 3
          const length = block >>> 3
          if (type === 3 || length > 128 * 1024) throw new Error('Invalid Zstandard block')
          offset += type === 1 ? 1 : length
          if (block & 1) break
        }
        if (descriptor & 4) offset += 4
        if (offset > size) throw new Error('Truncated Zstandard frame')
        yield { start, end: offset - 1 }
      }
      if (offset > size) throw new Error('Truncated Zstandard frame')
    }
  } finally {
    await handle.close()
  }
}

async function* decodedBytes(file, signal) {
  if (!file.endsWith('.zst')) {
    yield* createReadStream(file, { signal })
    return
  }
  for await (const range of compressedRanges(file, signal)) {
    const input = createReadStream(file, { ...range, signal })
    const decoder = createZstdDecompress({
      chunkSize: 64 * 1024,
      params: { [constants.ZSTD_d_windowLogMax]: 27 },
    })
    const finished = pipeline(input, decoder).then(() => null, error => error)
    try {
      yield* decoder
      const error = await finished
      if (error) throw error
    } finally {
      input.destroy()
      decoder.destroy()
      await finished
    }
  }
}

export async function* jsonRecords(file, expectedStamp, { signal, onMalformed } = {}) {
  signal?.throwIfAborted()
  const before = await sourceStamp(file)
  if (expectedStamp !== undefined && before !== expectedStamp) throw sourceChanged()
  const decoder = new StringDecoder('utf8')
  let pending = ''
  let decoded = 0
  let rows = 0
  const parse = line => {
    if (line.length > MAX_LINE_CHARS) throw new Error('Source line exceeds the safety limit')
    try {
      const value = JSON.parse(line)
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null
    } catch { if (line.trim()) onMalformed?.(); return null }
  }
  for await (const bytes of decodedBytes(file, signal)) {
    signal?.throwIfAborted()
    decoded += bytes.length
    if (file.endsWith('.zst') && decoded > MAX_DECODED_BYTES) throw new Error('Decoded source exceeds the safety limit')
    pending += decoder.write(bytes)
    let start = 0
    let end
    while ((end = pending.indexOf('\n', start)) !== -1) {
      const value = parse(pending.slice(start, end))
      start = end + 1
      if (value) yield value
      if (++rows % 128 === 0) { await yieldToEventLoop(); signal?.throwIfAborted() }
    }
    pending = pending.slice(start)
    if (pending.length > MAX_LINE_CHARS) throw new Error('Source line exceeds the safety limit')
  }
  pending += decoder.end()
  if (pending.trim()) {
    const value = parse(pending)
    if (value) yield value
  }
  signal?.throwIfAborted()
  if (await sourceStamp(file) !== before) throw sourceChanged()
}

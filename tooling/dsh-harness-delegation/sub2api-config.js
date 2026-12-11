/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const DEFAULT_SUB2API_RESOURCE = 'http://127.0.0.1:18528/api/v1/mcp'
const tails = new Map()
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const fail = code => { throw Object.assign(new Error(code), { managementCode: code, sub2apiCode: code }) }
const owned = info => !info.isSymbolicLink() && (info.mode & 0o077) === 0 &&
  (typeof process.getuid !== 'function' || info.uid === process.getuid())

export function normalizeSub2apiResource(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f\u007f]/u.test(value)) fail('invalid-resource')
  let url
  try { url = new URL(value) } catch { fail('invalid-resource') }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (!['https:', 'http:'].includes(url.protocol) || url.protocol === 'http:' && !loopback ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/api/v1/mcp') fail('invalid-resource')
  return url.href
}

export function normalizeSub2apiConfig(value, fallbackResource = DEFAULT_SUB2API_RESOURCE) {
  const input = object(value) ? value : {}
  const resourceUrl = normalizeSub2apiResource(input.resourceUrl ?? fallbackResource)
  const clientName = input.clientName === undefined ? 'DSH Sub2API account' : input.clientName
  if (typeof clientName !== 'string' || clientName.length < 1 || clientName.length > 128 || /[\u0000-\u001f\u007f]/u.test(clientName)) fail('invalid-client-name')
  return { resourceUrl, clientName }
}

function revision(data) { return createHash('sha256').update(JSON.stringify(data)).digest('hex') }

export function createSub2apiConfigStore(directory, { fallbackResource = DEFAULT_SUB2API_RESOURCE } = {}) {
  const file = join(directory, 'preferences', 'sub2api.json')
  async function read() {
    let data = { format: 1, settings: normalizeSub2apiConfig({ resourceUrl: fallbackResource }) }
    try {
      const stat = await lstat(file), parent = await lstat(dirname(file))
      if (!stat.isFile() || !owned(stat) || !parent.isDirectory() || !owned(parent) || stat.size > 65536) fail('store-invalid')
      data = JSON.parse(await readFile(file, 'utf8'))
      if (data.format !== 1 || !object(data.settings)) fail('store-invalid')
      data = { format: 1, settings: normalizeSub2apiConfig(data.settings, fallbackResource) }
    } catch (error) { if (error.code !== 'ENOENT') throw error.managementCode ? error : fail('store-invalid') }
    return { data, settings: data.settings, revision: revision(data) }
  }
  async function change(expectedRevision, changes) {
    const task = (tails.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const current = await read()
      if (current.revision !== expectedRevision) fail('conflict')
      if (!object(changes) || !Object.keys(changes).length || Object.keys(changes).some(key => !['resourceUrl', 'clientName'].includes(key))) fail('invalid')
      const settings = normalizeSub2apiConfig({ ...current.settings, ...changes }, fallbackResource)
      const data = { format: 1, settings }
      const serialized = JSON.stringify(data)
      await mkdir(dirname(file), { recursive: true, mode: 0o700 })
      const parent = await lstat(dirname(file))
      if (!parent.isDirectory() || !owned(parent)) fail('store-invalid')
      const temporary = join(dirname(file), `.sub2api-${randomUUID()}`)
      let committed = false
      try {
        await writeFile(temporary, serialized, { flag: 'wx', mode: 0o600 })
        if ((await read()).revision !== expectedRevision) fail('conflict')
        await rename(temporary, file)
        committed = true
        return await read()
      } catch (error) { if (committed) fail('unknown'); throw error }
      finally { await rm(temporary, { force: true }) }
    })
    tails.set(file, task)
    try { return await task } finally { if (tails.get(file) === task) tails.delete(file) }
  }
  return { read, change }
}

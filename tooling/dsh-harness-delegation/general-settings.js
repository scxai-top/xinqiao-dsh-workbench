/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { DEFAULT_IDLE_RELEASE, idleReleaseSettings } from './workbench-host/idle-release.js'

const tails = new Map()
const fail = code => { throw Object.assign(new Error(code), { managementCode: code }) }
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const owned = stat => !stat.isSymbolicLink() && (stat.mode & 0o077) === 0 &&
  (typeof process.getuid !== 'function' || stat.uid === process.getuid())
const canonical = value => Array.isArray(value) ? value.map(canonical) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value

export function createGeneralSettingsStore(directory) {
  const file = join(directory, 'preferences', 'general.json')
  async function read() {
    let data = { format: 1, settings: { idleRelease: { ...DEFAULT_IDLE_RELEASE } } }
    try {
      const stat = await lstat(file), parent = await lstat(dirname(file))
      if (!stat.isFile() || !owned(stat) || !parent.isDirectory() || !owned(parent) || stat.size > 65536) fail('store-invalid')
      data = JSON.parse(await readFile(file, 'utf8'))
      if (data.format !== 1 || !object(data.settings)) fail('store-invalid')
      idleReleaseSettings(data.settings.idleRelease)
    } catch (error) { if (error.code !== 'ENOENT') fail('store-invalid') }
    return { data, revision: createHash('sha256').update(JSON.stringify(canonical(data))).digest('hex'),
      settings: { idleRelease: idleReleaseSettings(data.settings.idleRelease) } }
  }
  function validate(changes, current) {
    if (!object(changes) || Object.keys(changes).length !== 1 || !object(changes.idleRelease) ||
        !Object.keys(changes.idleRelease).length ||
        Object.keys(changes.idleRelease).some(key => !['enabled', 'timeoutMinutes'].includes(key))) fail('invalid')
    try { return idleReleaseSettings({ ...current.idleRelease, ...changes.idleRelease }) }
    catch { fail('invalid') }
  }
  async function change(expected, changes) {
    const task = (tails.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const current = await read()
      if (current.revision !== expected) fail('conflict')
      const idleRelease = validate(changes, current.settings)
      const data = { ...current.data, settings: { ...current.data.settings,
        idleRelease: { ...current.data.settings.idleRelease, ...idleRelease } } }
      const bytes = JSON.stringify(data)
      if (Buffer.byteLength(bytes) > 65536) fail('invalid')
      await mkdir(dirname(file), { recursive: true, mode: 0o700 })
      const parent = await lstat(dirname(file))
      if (!parent.isDirectory() || !owned(parent)) fail('store-invalid')
      const temporary = join(dirname(file), `.general-${randomUUID()}`)
      let committed = false
      try {
        await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 })
        if ((await read()).revision !== expected) fail('conflict')
        await rename(temporary, file)
        committed = true
        return await read()
      } catch (error) { if (committed) fail('unknown'); throw error }
      finally { await rm(temporary, { force: true }) }
    })
    tails.set(file, task)
    try { return await task }
    finally { if (tails.get(file) === task) tails.delete(file) }
  }
  return { read, change }
}

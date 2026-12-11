/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash } from 'node:crypto'
import path from 'node:path'

export function fileChangePathKey(filePath, cwd) {
  const windows = /^[a-z]:[/\\]/i.test(cwd) || /^[a-z]:[/\\]/i.test(filePath) || /^\\\\/.test(filePath)
  const paths = windows ? path.win32 : path.posix
  const resolved = paths.resolve(cwd, filePath).replaceAll('\\', '/')
  return windows ? resolved.toLowerCase() : resolved
}

export function fileChangeId(pathKey) {
  return createHash('sha256').update(pathKey).digest('hex')
}

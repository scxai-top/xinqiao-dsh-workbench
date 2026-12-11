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

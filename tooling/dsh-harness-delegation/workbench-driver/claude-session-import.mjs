/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createReadStream } from 'node:fs'
import { opendir, realpath, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const internalUserText = /^<(?:local-command-|command-)/u
const maxTranscriptBytes = 64 * 1024 * 1024
const maxHistoryMessages = 10000
const maxHistoryChars = 2_000_000

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const sameFingerprint = (left, right) => left.size === right.size &&
  left.mtimeMs === right.mtimeMs && left.ino === right.ino

function cleanText(value, limit = 120) {
  if (typeof value !== 'string') return null
  const text = value.replace(/\s+/gu, ' ').trim()
  if (!text) return null
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text
}

function messageText(message, role) {
  if (!isRecord(message) || message.role !== role) return null
  const content = typeof message.content === 'string'
    ? message.content
    : Array.isArray(message.content)
      ? contentText(message.content)
      : ''
  const text = content.trim()
  return text && !(role === 'user' && internalUserText.test(text)) ? text : null
}

function contentText(blocks) {
  return blocks.filter(block => isRecord(block) && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text).join('')
}

function appendHistory(history, entry, role) {
  const text = messageText(entry.message, role)
  if (!text) return
  const id = typeof entry.uuid === 'string' && entry.uuid ? entry.uuid : `${role}:${history.length}`
  const previous = history.at(-1)
  if (role === 'assistant' && previous?.role === 'assistant') {
    previous.text += `\n${text}`
    previous.nativeIds.push(id)
  } else {
    history.push({ role, text, nativeIds: [id] })
  }
}

async function sessionFiles(directory, signal) {
  signal?.throwIfAborted()
  const projects = await opendir(directory).catch(error => {
    if (error?.code === 'ENOENT') return null
    throw error
  })
  if (!projects) return []
  const files = []
  for await (const project of projects) {
    signal?.throwIfAborted()
    if (!project.isDirectory()) continue
    const entries = await opendir(path.join(directory, project.name)).catch(error => {
      if (error?.code === 'ENOENT') return null
      throw error
    })
    if (!entries) continue
    for await (const entry of entries) {
      signal?.throwIfAborted()
      if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        files.push(path.join(directory, project.name, entry.name))
      }
    }
  }
  return files
}

async function readCandidate(file, signal, includeHistory) {
  const nativeSessionId = path.basename(file, '.jsonl')
  if (!uuid.test(nativeSessionId)) return null
  const before = await stat(file)
  if (!before.isFile() || before.size === 0 || before.size > maxTranscriptBytes) return null
  const stream = createReadStream(file, { encoding: 'utf8', signal, end: before.size - 1 })
  const lines = createInterface({ input: stream, crlfDelay: Infinity })
  let cwd
  let customTitle
  let generatedTitle
  let firstPrompt
  let hasConversation = false
  let history = []
  let historyChars = 0
  try {
    for await (const line of lines) {
      signal?.throwIfAborted()
      if (!line.trim()) continue
      let entry
      try { entry = JSON.parse(line) } catch { continue }
      if (!isRecord(entry)) continue
      if (typeof entry.sessionId === 'string' && entry.sessionId !== nativeSessionId) return null
      if (entry.isSidechain === true) continue
      if (typeof entry.cwd === 'string' && path.isAbsolute(entry.cwd)) cwd = entry.cwd
      if (entry.type === 'custom-title') customTitle = cleanText(entry.customTitle)
      else if (entry.type === 'ai-title') generatedTitle = cleanText(entry.aiTitle)
      else if (entry.type === 'summary') generatedTitle = cleanText(entry.summary) ?? generatedTitle
      else if (entry.type === 'user' || entry.type === 'assistant') {
        hasConversation = true
        if (!firstPrompt && entry.type === 'user') firstPrompt = cleanText(messageText(entry.message, 'user'))
        if (includeHistory) {
          const beforeLength = history.length
          appendHistory(history, entry, entry.type)
          if (history.length !== beforeLength) historyChars += history.at(-1).text.length
          if (history.length > maxHistoryMessages || historyChars > maxHistoryChars) return null
        }
      }
    }
  } finally {
    lines.close()
    stream.destroy()
  }
  if (!hasConversation || !cwd) return null
  const after = await stat(file)
  if (!sameFingerprint(before, after)) {
    throw Object.assign(new Error('Claude Code Session changed during discovery; refresh and retry'), { code: 'SESSION_CHANGED' })
  }
  const resolvedCwd = await realpath(cwd)
  if (!(await stat(resolvedCwd)).isDirectory()) return null
  const title = customTitle ?? generatedTitle ?? firstPrompt
  const candidate = {
    nativeSessionId,
    cwd: resolvedCwd,
    title: title ?? null,
    updatedAt: before.mtimeMs,
    running: null,
  }
  return {
    candidate,
    nativeRef: { harnessId: 'claude', nativeSessionId, formatVersion: 1 },
    ...(includeHistory ? { history } : {}),
  }
}

export function claudeProjectsDirectory(environment = process.env) {
  const home = environment.HOME || environment.USERPROFILE || os.homedir()
  return path.join(path.resolve(environment.CLAUDE_CONFIG_DIR ?? path.join(home, '.claude')), 'projects')
}

export class ClaudeSessionImportIndex {
  constructor(environment = process.env) {
    this.directory = claudeProjectsDirectory(environment)
    this.cache = new Map()
    this.listing = undefined
  }

  list(signal) {
    this.listing ??= this.scan(signal).finally(() => { this.listing = undefined })
    return this.listing
  }

  async scan(signal) {
    const next = new Map()
    const identities = new Set()
    const sources = []
    for (const file of await sessionFiles(this.directory, signal)) {
      signal?.throwIfAborted()
      try {
        const fingerprint = await stat(file)
        const cached = this.cache.get(file)
        const source = cached && sameFingerprint(cached.fingerprint, fingerprint)
          ? cached.source
          : await readCandidate(file, signal, false)
        if (!source || !(await stat(source.candidate.cwd)).isDirectory()) continue
        if (identities.has(source.candidate.nativeSessionId)) throw new Error('Claude Code Session identity is ambiguous across files')
        identities.add(source.candidate.nativeSessionId)
        next.set(file, { fingerprint, source })
        sources.push(source)
      } catch (error) {
        if (error?.code !== 'ENOENT' && error?.code !== 'SESSION_CHANGED') throw error
      }
    }
    this.cache = next
    return structuredClone(sources.sort((left, right) => right.candidate.updatedAt - left.candidate.updatedAt))
  }

  async resolve(nativeSessionId, signal) {
    if (typeof nativeSessionId !== 'string' || !uuid.test(nativeSessionId)) return null
    let selected
    for (const file of await sessionFiles(this.directory, signal)) {
      signal?.throwIfAborted()
      if (path.basename(file, '.jsonl') !== nativeSessionId) continue
      if (selected) throw new Error('Claude Code Session identity is ambiguous across files')
      selected = file
    }
    if (!selected) return null
    try {
      const source = await readCandidate(selected, signal, true)
      return source?.candidate.nativeSessionId === nativeSessionId ? source : null
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw error
    }
  }
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { setImmediate as yieldToEventLoop } from 'node:timers/promises'
import { jsonRecords, sourceChanged, sourceStamp } from './usage-source-io.mjs'
import { addCost, costTotals, parseUsageCost, publicCost } from './usage-costs.mjs'
import { abortable } from './usage-lifetime.mjs'

const CACHE_VERSION = 2
const PERSIST_INTERVAL_MS = 60_000
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const CODEX_ROLLOUT = new RegExp(`^rollout-.*?(${UUID})(?:[_-][0-9a-f-]+)?\\.jsonl(?:\\.zst)?$`, 'i')
const RANGES = new Set(['today', '7d', '30d', '90d', 'all'])
const tokenFields = ['inputTokens', 'outputTokens', 'cachedInputTokens', 'cacheWriteInputTokens', 'reasoningOutputTokens', 'cacheWrite1hInputTokens']
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' ? value.trim() : ''
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null

function shortTitle(value, max = 200) {
  const result = text(value).replace(/\s+/gu, ' ')
  if (!result || result.startsWith('<') || result.startsWith('# AGENTS.md') || result.startsWith('<!--')) return null
  return result.length > max ? `${result.slice(0, max - 1).trimEnd()}…` : result
}

function messageText(value) {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return ''
  return value.filter(part => isRecord(part) && ['text', 'input_text'].includes(part.type) && typeof part.text === 'string')
    .map(part => part.text).join(' ')
}

function parseUsage(entry) {
  if (!isRecord(entry)) return null
  const inputTokens = count(entry.inputTokens)
  const outputTokens = count(entry.outputTokens)
  if (inputTokens === null || outputTokens === null) return null
  const result = { inputTokens, outputTokens }
  for (const field of tokenFields.slice(2)) {
    if (entry[field] === undefined) continue
    const value = count(entry[field])
    if (value === null) return null
    result[field] = value
  }
  if ((result.cachedInputTokens ?? 0) + (result.cacheWriteInputTokens ?? 0) > inputTokens ||
      (result.reasoningOutputTokens ?? 0) > outputTokens ||
      (result.cacheWrite1hInputTokens ?? 0) > (result.cacheWriteInputTokens ?? 0) ||
      !Number.isSafeInteger(inputTokens + outputTokens)) return null
  return result
}

function usageFromCodex(value) {
  if (!isRecord(value)) return null
  const row = { inputTokens: value.input_tokens, outputTokens: value.output_tokens }
  if (value.cached_input_tokens !== undefined) row.cachedInputTokens = value.cached_input_tokens
  if (value.cache_write_input_tokens !== undefined) row.cacheWriteInputTokens = value.cache_write_input_tokens
  if (value.reasoning_output_tokens !== undefined) row.reasoningOutputTokens = value.reasoning_output_tokens
  return parseUsage(row)
}

function usageFromClaude(value) {
  if (!isRecord(value)) return null
  const input = count(value.input_tokens)
  const cached = value.cache_read_input_tokens === undefined ? 0 : count(value.cache_read_input_tokens)
  const written = value.cache_creation_input_tokens === undefined ? 0 : count(value.cache_creation_input_tokens)
  const output = count(value.output_tokens)
  if ([input, cached, written, output].some(item => item === null)) return null
  return parseUsage({
    inputTokens: input + cached + written,
    outputTokens: output,
    ...(value.cache_read_input_tokens === undefined ? {} : { cachedInputTokens: cached }),
    ...(value.cache_creation_input_tokens === undefined ? {} : { cacheWriteInputTokens: written }),
    ...(value.cache_creation?.ephemeral_1h_input_tokens === undefined ? {} :
      { cacheWrite1hInputTokens: value.cache_creation.ephemeral_1h_input_tokens }),
  })
}

function usageFromDsh(data) {
  const stream = Array.isArray(data?.stream) ? data.stream : []
  let usage = data?.usage
  // The durable final request snapshot wins over earlier stream observations.
  for (const frame of usage === undefined ? stream : []) {
    const chunk = isRecord(frame?.chunk) ? frame.chunk : isRecord(frame) ? frame : null
    if (chunk?.type === 'usage') usage = chunk.usage
  }
  if (!isRecord(usage)) return null
  const input = count(usage.inputTokens)
  const output = count(usage.outputTokens)
  const cached = usage.cacheReadTokens === undefined ? 0 : count(usage.cacheReadTokens)
  const written = usage.cacheWriteTokens === undefined ? 0 : count(usage.cacheWriteTokens)
  const reasoning = usage.reasoningTokens === undefined ? undefined : count(usage.reasoningTokens)
  if ([input, output, cached, written].some(item => item === null) ||
      (reasoning !== undefined && reasoning === null)) return null
  return parseUsage({
    inputTokens: input + cached + written,
    outputTokens: output,
    ...(usage.cacheReadTokens === undefined ? {} : { cachedInputTokens: cached }),
    ...(usage.cacheWriteTokens === undefined ? {} : { cacheWriteInputTokens: written }),
    ...(reasoning === undefined ? {} : { reasoningOutputTokens: reasoning }),
  })
}

function entry({ harness, id, occurredAtMs, model, provider, sessionId, cwd, title, usage, tokensUnknown, updatedAtMs, inputIncomplete, turnId }) {
  const parsed = parseUsage(usage)
  if ((!parsed && tokensUnknown !== true) || typeof id !== 'string' || !id || !Number.isSafeInteger(occurredAtMs) || occurredAtMs < 0) return null
  return {
    harness,
    id,
    occurredAtMs,
    ...(text(model) ? { model: text(model) } : {}),
    ...(text(provider) ? { provider: text(provider) } : {}),
    ...(text(turnId) ? { turnId: text(turnId) } : {}),
    ...(Number.isSafeInteger(updatedAtMs) ? { updatedAtMs } : {}),
    ...(inputIncomplete ? { inputIncomplete: true } : {}),
    ...(text(sessionId) ? { sessionId: text(sessionId) } : {}),
    ...(text(cwd) ? { cwd: text(cwd) } : {}),
    ...(shortTitle(title) ? { title: shortTitle(title) } : {}),
    ...(parsed ?? { tokensUnknown: true }),
  }
}

function timestamp(value) {
  const result = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isSafeInteger(result) && result >= 0 ? result : null
}

function rowUsageSignature(value) {
  if (!value) return ''
  return JSON.stringify(tokenFields.map(field => value[field] ?? null))
}

function validCheckpoint(value) {
  return usageFromCodex(value)
}

function isZeroUsage(value) {
  return value && tokenFields.every(field => (value[field] ?? 0) === 0)
}

function sameUsage(left, right) {
  return left.inputTokens === right.inputTokens && left.outputTokens === right.outputTokens &&
    ['cachedInputTokens', 'cacheWriteInputTokens', 'reasoningOutputTokens'].every(field =>
      left[field] === undefined || right[field] === undefined || left[field] === right[field])
}

async function walkFiles(root, { maxDepth = 4, accept, signal }) {
  const output = []
  async function visit(directory, depth) {
    signal?.throwIfAborted()
    let entries
    try { entries = await readdir(directory, { withFileTypes: true }) }
    catch (error) {
      if (error?.code === 'ENOENT') return
      throw error
    }
    entries.sort((left, right) => left.name.localeCompare(right.name))
    for (const item of entries) {
      signal?.throwIfAborted()
      if (item.isDirectory() && depth < maxDepth) await visit(path.join(directory, item.name), depth + 1)
      else if (item.isFile() && accept(item.name)) output.push(path.join(directory, item.name))
    }
  }
  await visit(root, 0)
  return output
}

function codexTitle(value) {
  if (typeof value !== 'string') return null
  return shortTitle(value)
}

async function readCodexFile(file, stamp, options) {
  let sessionId = ''
  let cwd = ''
  let title = null
  let model = ''
  let turnId = ''
  let firstPrompt = null
  let hasResponseRecords = false
  let previousCheckpoint = ''
  let previousTotal = null
  let previousAt = -1
  let epoch = 0
  let forkAt = null
  const responses = []
  const legacy = []
  for await (const row of jsonRecords(file, stamp, options)) {
    const payload = isRecord(row.payload) ? row.payload : null
    const at = timestamp(row.timestamp)
    if (!payload) continue
    if (row.type === 'session_meta' && !sessionId) {
      sessionId = text(payload.id)
      cwd = text(payload.cwd)
      if (payload.forked_from_id || payload.parent_thread_id || payload.subagent_history_start_ordinal || payload.history_base) {
        forkAt = timestamp(payload.timestamp) ?? at
        options.onIncomplete()
      }
      options.provider = text(payload.model_provider) || options.provider
      if (payload.history_mode === 'paginated') options.onIncomplete()
    } else if (row.type === 'turn_context') {
      turnId = text(payload.turn_id) || turnId
      model = text(payload.model) || model
    } else if (row.type === 'response_item' && payload.type === 'message' && payload.role === 'user' && !firstPrompt) {
      firstPrompt = codexTitle(messageText(payload.content))
    } else if (row.type === 'event_msg' && payload.type === 'user_message' && !firstPrompt) {
      firstPrompt = codexTitle(payload.message)
    } else if (row.type === 'event_msg' && payload.type === 'thread_settings_applied') {
      model = text(payload.thread_settings?.model) || model
    } else if (row.type === 'compacted') {
      // The legacy and response counters have different compaction domains.
      // This reader cannot prove their offset; never advertise a complete view.
      options.onIncomplete()
    } else if (row.type === 'token_usage_record') {
      hasResponseRecords = true
      const requestId = text(payload.response_id)
      const usage = usageFromCodex(payload.usage)
      const requestSession = text(payload.session_id) || text(payload.thread_id) || sessionId
      if (at === null || !requestId || !requestSession || !usage) options.onIncomplete()
      if (at !== null && requestId && requestSession &&
          (!text(payload.thread_id) || payload.thread_id === sessionId) && (forkAt === null || at >= forkAt)) {
        responses.push(entry({
          harness: 'codex',
          id: `${requestSession}:${requestId}`,
          occurredAtMs: at,
          model,
          provider: options.provider,
          updatedAtMs: at,
          turnId: text(payload.turn_id) || turnId,
          sessionId: requestSession,
          cwd,
          title: firstPrompt,
          usage,
          tokensUnknown: !usage,
        }))
      }
    } else if (row.type === 'event_msg' && payload.type === 'token_count') {
      const info = isRecord(payload.info) ? payload.info : null
      const total = validCheckpoint(info?.total_token_usage)
      const last = validCheckpoint(info?.last_token_usage)
      if (at === null || !sessionId || !total) { options.onIncomplete(); continue }
      if (!last) options.onIncomplete()
      if (at < previousAt) { options.onIncomplete(); continue }
      const signature = rowUsageSignature(total)
      if (signature === previousCheckpoint) continue
      previousCheckpoint = signature
      const reset = previousTotal && (total.inputTokens < previousTotal.inputTokens || total.outputTokens < previousTotal.outputTokens ||
        last && sameUsage(total, last) && !sameUsage(total, previousTotal))
      if (reset) { epoch++; previousTotal = null }
      let amount = last ?? total
      if (!previousTotal && last && !sameUsage(total, last)) options.onIncomplete()
      if (previousTotal) {
        amount = { inputTokens: total.inputTokens - previousTotal.inputTokens,
          outputTokens: total.outputTokens - previousTotal.outputTokens }
        for (const field of tokenFields.slice(2)) {
          if (total[field] !== undefined && previousTotal[field] !== undefined) amount[field] = total[field] - previousTotal[field]
          else if (last?.[field] !== undefined) amount[field] = last[field]
        }
      }
      previousTotal = total
      previousAt = at
      if (!parseUsage(amount)) { options.onIncomplete(); continue }
      if (last && !sameUsage(amount, last)) options.onIncomplete()
      if (isZeroUsage(amount) || forkAt !== null && at < forkAt) continue
      legacy.push(entry({
        harness: 'codex',
        id: `${sessionId}:legacy:${epoch}:${turnId}:${signature}`,
        occurredAtMs: at,
        model,
        provider: options.provider,
        turnId,
        sessionId,
        cwd,
        title: firstPrompt,
        usage: amount,
      }))
    }
  }
  if (!sessionId) return []
  const uniqueResponses = new Map()
  for (const record of responses.filter(Boolean)) {
    const previous = uniqueResponses.get(record.id)
    if (!previous || record.updatedAtMs >= previous.updatedAtMs) {
      uniqueResponses.set(record.id, { ...record, occurredAtMs: Math.min(record.occurredAtMs, previous?.occurredAtMs ?? Infinity) })
    } else {
      uniqueResponses.set(record.id, { ...previous, occurredAtMs: Math.min(record.occurredAtMs, previous.occurredAtMs) })
    }
  }
  const parsedResponses = [...uniqueResponses.values()]
  const parsedLegacy = legacy.filter(Boolean)
  const responseBuckets = new Map()
  const usageKey = record => JSON.stringify([record.model ?? null, record.inputTokens, record.outputTokens])
  for (const record of parsedResponses) {
    if (record.tokensUnknown) continue
    const key = usageKey(record)
    const bucket = responseBuckets.get(key) ?? []
    bucket.push(record)
    responseBuckets.set(key, bucket)
  }
  for (const bucket of responseBuckets.values()) bucket.sort((a, b) => a.occurredAtMs - b.occurredAtMs)
  const paired = new Set()
  const unmatched = parsedLegacy.filter(candidate => {
    const bucket = responseBuckets.get(usageKey(candidate)) ?? []
    let low = 0, high = bucket.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (bucket[middle].occurredAtMs < candidate.occurredAtMs - 60_000) low = middle + 1
      else high = middle
    }
    for (let index = low; index < bucket.length && bucket[index].occurredAtMs <= candidate.occurredAtMs + 60_000; index++) {
      const record = bucket[index]
      if (!paired.has(record.id) && record.model === candidate.model &&
          (!record.turnId || !candidate.turnId || record.turnId === candidate.turnId) && sameUsage(record, candidate)) {
        paired.add(record.id)
        return false
      }
    }
    return true
  })
  const selected = parsedResponses.length ? [...parsedResponses, ...unmatched] : parsedLegacy
  if (!selected.length && !hasResponseRecords && legacy.length === 0) return []
  const unique = new Map()
  for (const item of selected) {
    const previous = unique.get(item.id)
    unique.set(item.id, previous ? { ...item, occurredAtMs: previous.occurredAtMs } : item)
  }
  return [...unique.values()]
}

async function readClaudeFile(file, stamp, options) {
  const messages = new Map()
  let sessionId = ''
  let cwd = ''
  let customTitle = null
  let generatedTitle = null
  let firstPrompt = null
  for await (const row of jsonRecords(file, stamp, options)) {
    if (row.type === 'custom-title') customTitle = shortTitle(row.customTitle) ?? customTitle
    else if (row.type === 'ai-title') generatedTitle = shortTitle(row.aiTitle) ?? generatedTitle
    else if (row.type === 'summary') generatedTitle = shortTitle(row.summary) ?? generatedTitle
    else if (row.type === 'user' && !firstPrompt) {
      firstPrompt = shortTitle(messageText(row.message?.content))
    }
    if (row.type !== 'assistant' || !isRecord(row.message)) continue
    const messageId = text(row.message.id)
    const model = text(row.message.model)
    const usage = usageFromClaude(row.message.usage)
    const at = timestamp(row.timestamp)
    sessionId ||= text(row.sessionId)
    cwd ||= text(row.cwd)
    if (!messageId || !model || model === '<synthetic>' || at === null) continue
    const previous = messages.get(messageId)
    messages.set(messageId, {
      model, usage, tokensUnknown: !usage,
      inputIncomplete: usage && (usage.cachedInputTokens === undefined || usage.cacheWriteInputTokens === undefined),
      occurredAtMs: previous?.occurredAtMs ?? at, updatedAtMs: at,
      sessionId: text(previous?.sessionId) || text(row.sessionId) || path.basename(file, '.jsonl'),
      cwd: text(previous?.cwd) || text(row.cwd),
    })
  }
  return [...messages].map(([id, value]) => entry({
    harness: 'claude',
    id,
    ...value,
    title: customTitle ?? generatedTitle ?? firstPrompt,
  })).filter(Boolean)
}

function userDirectory(environment) {
  return environment.HOME || environment.USERPROFILE || os.homedir()
}

function codexHome(environment) {
  return path.resolve(environment.CODEX_HOME || path.join(userDirectory(environment), '.codex'))
}

function claudeProjects(environment) {
  return path.join(path.resolve(environment.CLAUDE_CONFIG_DIR || path.join(userDirectory(environment), '.claude')), 'projects')
}

async function readNativeCliUsage(environment, cache, signal) {
  const entries = []
  const failures = []
  const sources = []
  let read = 0, changed = false, parsed = 0, reused = 0
  const present = new Set()
  const readSource = async (file, harness, reader) => {
    signal.throwIfAborted()
    present.add(file)
    for (let attempt = 0; ; attempt++) {
      try {
        const fingerprint = await sourceStamp(file)
        const previous = cache.get(file)
        if (previous?.fingerprint === fingerprint && previous.harness === harness) {
          entries.push(...previous.entries)
          failures.push(...(previous.failures ?? []))
          reused += 1
        } else {
          let incomplete = false
          const result = await reader(file, fingerprint, { signal,
            onMalformed: () => { incomplete = true }, onIncomplete: () => { incomplete = true } })
          signal.throwIfAborted()
          const issues = incomplete ? [{ harness, message: `Some ${harness} history records are incomplete or malformed.` }] : []
          failures.push(...issues)
          cache.set(file, { harness, fingerprint, entries: result, failures: issues })
          entries.push(...result)
          parsed += 1
          changed = true
        }
        read += 1
        break
      } catch (error) {
        signal.throwIfAborted()
        if (error?.code === 'SOURCE_CHANGED' && attempt < 2) {
          await yieldToEventLoop()
          continue
        }
        changed = cache.delete(file) || changed
        failures.push({ harness, message: `Some ${harness === 'codex' ? 'Codex' : 'Claude Code'} local usage history could not be read.` })
        break
      }
    }
    await yieldToEventLoop()
  }
  for (const root of [path.join(codexHome(environment), 'sessions'), path.join(codexHome(environment), 'archived_sessions')]) {
    try {
      sources.push(...await walkFiles(root, { accept: name => CODEX_ROLLOUT.test(name), signal }))
    } catch {
      signal.throwIfAborted()
      failures.push({ harness: 'codex', message: 'Codex local usage history could not be listed.' })
    }
  }
  for (const file of sources) {
    await readSource(file, 'codex', readCodexFile)
  }
  const threads = new Set()
  for (const file of sources) {
    const thread = CODEX_ROLLOUT.exec(path.basename(file))?.[1]
    if (threads.has(thread)) failures.push({ harness: 'codex', message: 'Multi-segment Codex counter reconciliation is incomplete.' })
    threads.add(thread)
  }
  let claudeSources = []
  try {
    claudeSources = await walkFiles(claudeProjects(environment), {
      maxDepth: 5,
      accept: name => name.endsWith('.jsonl'),
      signal,
    })
  } catch {
    signal.throwIfAborted()
    failures.push({ harness: 'claude', message: 'Claude Code local usage history could not be listed.' })
  }
  for (const file of claudeSources) {
    await readSource(file, 'claude', readClaudeFile)
  }
  for (const file of cache.keys()) {
    if (!present.has(file)) { cache.delete(file); changed = true }
  }
  return { entries, failures, sources: sources.length + claudeSources.length, read, parsed, reused, changed }
}

async function readDeepSeekUsage(sessionPersistence, cache, signal) {
  const entries = []
  const failures = []
  const snapshots = await abortable(sessionPersistence.list(), signal)
  let read = 0, changed = false, parsed = 0, reused = 0
  const present = new Set()
  for (const snapshot of snapshots) {
    signal.throwIfAborted()
    const sessionId = text(snapshot?.header?.id)
    if (!sessionId) {
      failures.push({ harness: 'deepseek', message: 'A DeepSeek session has invalid stored identity.' })
      continue
    }
    let handle
    present.add(sessionId)
    try {
      const previous = cache.get(sessionId)
      if (snapshot.revision !== undefined && previous?.revision === snapshot.revision) {
        entries.push(...previous.entries)
        read += 1
        reused++
        continue
      }
      handle = await abortable(sessionPersistence.open(sessionId, 'read', { signal }), signal, value => value.close())
      const result = await abortable(handle.read(), signal)
      const requests = []
      parsed++
      changed = true
      const header = handle.header ?? snapshot.header
      let title = shortTitle(header?.title ?? header?.name)
      const cwd = text(header?.cwd)
      // Driver projections mirror native requests, often as one aggregate turn.
      // Only native CLI storage is counted for these Sessions.
      const delegated = text(header?.agentPreset).startsWith('local-harness/')
      for (const event of result?.events ?? []) {
        signal.throwIfAborted()
        if (event?.type === 'user/message' && !title) {
          const data = event.data
          title = shortTitle(messageText(data?.content ?? data?.message?.content))
          continue
        }
        if (event?.type !== 'assistant/message' || event.surfaceOp !== 'append') continue
        const data = event.data
        const message = data?.message
        const source = message?.source
        if (!isRecord(message) || source?.kind !== 'model' || delegated ||
            ['codex', 'claude', 'qwen-code', 'kimi-code'].includes(source.provider)) continue
        const usage = usageFromDsh(data)
        const occurredAtMs = timestamp(event.time)
        const request = occurredAtMs !== null && entry({
          harness: 'deepseek',
          id: text(message.id),
          occurredAtMs,
          model: source.model,
          provider: source.provider,
          sessionId,
          cwd,
          title,
          usage,
          tokensUnknown: !usage,
          inputIncomplete: usage && (usage.cachedInputTokens === undefined || usage.cacheWriteInputTokens === undefined),
        })
        if (request) requests.push(request)
      }
      // Revisions are comparable only within this persistence instance, never across restarts.
      // A changed/missing observation must not pin an old read under a new revision.
      changed = cache.delete(sessionId) || changed
      if (snapshot.revision !== undefined && typeof sessionPersistence.stat === 'function') {
        const after = await abortable(sessionPersistence.stat(sessionId), signal)
        if (after?.revision !== snapshot.revision) throw sourceChanged()
        cache.set(sessionId, { revision: snapshot.revision, entries: requests })
      }
      entries.push(...requests)
      read += 1
    } catch {
      signal.throwIfAborted()
      changed = cache.delete(sessionId) || changed
      failures.push({ harness: 'deepseek', message: 'Some DeepSeek session usage could not be read.' })
    } finally {
      if (handle) {
        try { await abortable(Promise.resolve().then(() => handle.close()), signal) }
        catch {
          signal.throwIfAborted()
          changed = cache.delete(sessionId) || changed
          failures.push({ harness: 'deepseek', message: 'A DeepSeek usage read handle could not be closed.' })
        }
      }
    }
  }
  for (const id of cache.keys()) if (!present.has(id)) { cache.delete(id); changed = true }
  return { entries, failures, sources: snapshots.length, read, changed, parsed, reused }
}

function localParts(ms, timeZone, formatter) {
  const parts = formatter.formatToParts(ms)
  const value = type => Number(parts.find(part => part.type === type)?.value)
  const year = value('year')
  const month = value('month')
  const day = value('day')
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    hour: value('hour'),
  }
}

function shiftDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`
}

function totals() {
  return {
    requests: 0,
    unmeteredRequests: 0,
    partialInputRequests: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteInputTokens: 0,
    cacheKnownRequests: 0,
    reasoningOutputTokens: 0,
    cost: costTotals(),
  }
}

function add(target, item) {
  target.requests += 1
  addCost(target.cost, item.cost)
  if (item.tokensUnknown) { target.unmeteredRequests++; return }
  if (item.inputIncomplete) target.partialInputRequests++
  const sum = (left, right) => left !== null && Number.isSafeInteger(left + right) ? left + right : null
  target.inputTokens = sum(target.inputTokens, item.inputTokens)
  target.outputTokens = sum(target.outputTokens, item.outputTokens)
  target.reasoningOutputTokens = sum(target.reasoningOutputTokens, item.reasoningOutputTokens ?? 0)
  target.cachedInputTokens = sum(target.cachedInputTokens, item.cachedInputTokens ?? 0)
  target.cacheWriteInputTokens = sum(target.cacheWriteInputTokens, item.cacheWriteInputTokens ?? 0)
  if (item.cachedInputTokens !== undefined && item.cacheWriteInputTokens !== undefined) {
    target.cacheKnownRequests += 1
  }
}

function publicTotals(value, sourceComplete = true) {
  const total = value.inputTokens !== null && value.outputTokens !== null ? value.inputTokens + value.outputTokens : NaN
  const totalTokens = Number.isSafeInteger(total) ? total : null
  const uncached = totalTokens !== null && value.cachedInputTokens !== null && value.cacheWriteInputTokens !== null
    ? totalTokens - value.cachedInputTokens - value.cacheWriteInputTokens : null
  return {
    ...value,
    tokenCountsComplete: value.unmeteredRequests === 0 && value.partialInputRequests === 0 && totalTokens !== null,
    cacheCountsComplete: value.cacheKnownRequests === value.requests,
    cost: publicCost(value.cost, { sourceComplete }),
    totalTokens,
    uncachedTokens: uncached,
  }
}

function validateQuery(query) {
  if (!isRecord(query) || !RANGES.has(query.range ?? '30d')) throw new TypeError('Invalid usage range')
  const timeZone = query.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 128) throw new TypeError('Invalid usage timezone')
  try { new Intl.DateTimeFormat('en', { timeZone }) } catch { throw new TypeError('Invalid usage timezone') }
  if (query.harness !== undefined && !['deepseek', 'codex', 'claude'].includes(query.harness)) throw new TypeError('Invalid usage Harness')
  for (const field of ['model', 'project']) {
    if (query[field] !== undefined && (typeof query[field] !== 'string' || !query[field] || query[field].length > 4096)) {
      throw new TypeError(`Invalid usage ${field}`)
    }
  }
  if (query.date !== undefined && (typeof query.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(query.date) ||
      !Number.isFinite(Date.parse(`${query.date}T00:00:00Z`)) ||
      new Date(`${query.date}T00:00:00Z`).toISOString().slice(0, 10) !== query.date)) {
    throw new TypeError('Invalid usage date')
  }
  return { ...query, range: query.range ?? '30d', timeZone }
}

function calendar(timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
  })
}

function indexEntries(entries, timeZone, format) {
  const unique = new Map()
  for (const item of entries) {
    const key = `${item.harness}:${item.id}`
    const previous = unique.get(key)
    if (!previous) unique.set(key, item)
    else if ((item.updatedAtMs ?? item.occurredAtMs) > (previous.updatedAtMs ?? previous.occurredAtMs)) {
      unique.set(key, { ...item, occurredAtMs: Math.min(previous.occurredAtMs, item.occurredAtMs) })
    } else if ((item.updatedAtMs ?? item.occurredAtMs) === (previous.updatedAtMs ?? previous.occurredAtMs) &&
        rowUsageSignature(previous) !== rowUsageSignature(item)) {
      const { inputTokens, outputTokens, ...identity } = previous
      unique.set(key, { ...identity, tokensUnknown: true, dedupConflict: true })
    } else {
      unique.set(key, { ...previous, occurredAtMs: Math.min(previous.occurredAtMs, item.occurredAtMs) })
    }
  }
  return [...unique.values()].map(item => ({ ...item, ...localParts(item.occurredAtMs, timeZone, format) }))
}

function aggregate(entries, query, now, failures, readState, index, resolveCost) {
  const format = calendar(query.timeZone)
  const today = localParts(now, query.timeZone, format).date
  const rangeDays = { today: 1, '7d': 7, '30d': 30, '90d': 90, all: null }[query.range]
  const from = rangeDays === null ? null : shiftDate(today, 1 - rangeDays)
  const indexed = (index ?? indexEntries(entries, query.timeZone, format))
    .filter(item => item.date <= today && (from === null || item.date >= from))
  const conflicts = [...new Set(indexed.filter(item => item.dedupConflict).map(item => item.harness))]
    .map(harness => ({ harness, message: 'Conflicting usage copies have no trustworthy correction order.' }))
  failures = [...failures, ...conflicts]
  const exposeTotals = value => publicTotals(value, failures.length === 0)
  const options = {
    harnesses: [...new Set(indexed.map(item => item.harness))].sort().slice(0, 64),
    models: [...new Set(indexed.map(item => item.model ?? null))]
      .sort((a, b) => String(a).localeCompare(String(b))).slice(0, 512),
    projects: [...new Set(indexed.map(item => item.cwd ?? null))]
      .sort((a, b) => String(a).localeCompare(String(b))).slice(0, 512),
  }
  let costFailures = 0
  let rangeEntries = indexed.filter(item =>
    (query.harness === undefined || item.harness === query.harness) &&
    (query.model === undefined || (query.model === 'unknown' ? item.model === undefined : item.model === query.model)) &&
    (query.project === undefined || (query.project === 'unknown' ? item.cwd === undefined : item.cwd === query.project)))
  if (resolveCost) {
    rangeEntries = rangeEntries.map(item => {
      let fact = null
      try { fact = parseUsageCost(resolveCost(Object.freeze({ ...item }))) } catch { costFailures++ }
      return { ...item, cost: fact }
    })
  }
  const selectedDate = query.date !== undefined &&
    (from === null || query.date >= from) && query.date <= today
    ? query.date
    : null
  const selected = rangeEntries.filter(item => selectedDate === null || item.date === selectedDate)
  const overall = totals()
  for (const item of selected) add(overall, item)
  const byHarness = new Map()
  const byModel = new Map()
  const byProject = new Map()
  const daily = new Map()
  const hourly = new Map()
  const sessions = new Map()
  for (const item of rangeEntries) {
    const dailyKey = `${item.date}:${item.harness}`
    const day = daily.get(dailyKey) ?? { date: item.date, harness: item.harness, ...totals() }
    add(day, item); daily.set(dailyKey, day)
    if (selectedDate !== null && item.date !== selectedDate) continue
    const harness = byHarness.get(item.harness) ?? totals()
    add(harness, item); byHarness.set(item.harness, harness)
    const modelKey = item.model ?? null
    const model = byModel.get(modelKey) ?? totals()
    add(model, item); byModel.set(modelKey, model)
    const projectKey = item.cwd ?? null
    const project = byProject.get(projectKey) ?? totals()
    add(project, item); byProject.set(projectKey, project)
    const hourKey = `${item.weekday}:${item.hour}`
    const hour = hourly.get(hourKey) ?? { weekday: item.weekday, hour: item.hour, ...totals() }
    add(hour, item); hourly.set(hourKey, hour)
    if (!item.sessionId) continue
    const sessionKey = `${item.harness}:${item.sessionId}`
    const session = sessions.get(sessionKey) ?? {
      harness: item.harness, sessionId: item.sessionId, project: item.cwd ?? null,
      title: item.title, models: new Set(), firstAtMs: item.occurredAtMs, lastAtMs: item.occurredAtMs, ...totals(),
    }
    if (item.title) session.title = item.title
    if (item.model) session.models.add(item.model)
    session.firstAtMs = Math.min(session.firstAtMs, item.occurredAtMs)
    session.lastAtMs = Math.max(session.lastAtMs, item.occurredAtMs)
    add(session, item); sessions.set(sessionKey, session)
  }
  const sessionRows = [...sessions.values()].map(session => ({
    ...exposeTotals(session), models: [...session.models].slice(0, 16),
  })).sort((a, b) => b.uncachedTokens - a.uncachedTokens || b.lastAtMs - a.lastAtMs).slice(0, 50)
  return {
    range: query.range,
    from,
    to: today,
    filters: {
      harness: query.harness ?? null,
      model: query.model ?? null,
      project: query.project ?? null,
      date: selectedDate,
    },
    timeZone: query.timeZone,
    updatedAtMs: now,
    pricing: { configured: typeof resolveCost === 'function', failures: costFailures, automaticExternalSource: false },
    reading: { ...readState, complete: failures.length === 0 },
    failures: [...new Map(failures.map(failure => [failure.harness, failure])).values()],
    options,
    totals: exposeTotals(overall),
    byHarness: [...byHarness].map(([harness, value]) => ({ harness, ...exposeTotals(value) }))
      .sort((a, b) => b.uncachedTokens - a.uncachedTokens),
    byModel: [...byModel].map(([model, value]) => ({ model, ...exposeTotals(value) }))
      .sort((a, b) => b.uncachedTokens - a.uncachedTokens).slice(0, 100),
    byProject: [...byProject].map(([project, value]) => ({ project, ...exposeTotals(value) }))
      .sort((a, b) => b.uncachedTokens - a.uncachedTokens).slice(0, 100),
    daily: [...daily.values()].map(exposeTotals).sort((a, b) => a.date.localeCompare(b.date) || a.harness.localeCompare(b.harness)).slice(-3660),
    hourly: [...hourly.values()].map(exposeTotals).sort((a, b) => a.weekday - b.weekday || a.hour - b.hour),
    sessions: sessionRows,
  }
}

export class UsageStatistics {
  constructor({ sessionPersistence, environment = process.env, now = () => Date.now(), cacheMs = 15_000, directory,
    resolveCost, readTimeoutMs = 60_000 }) {
    if (!sessionPersistence || typeof sessionPersistence.list !== 'function' || typeof sessionPersistence.open !== 'function') {
      throw new TypeError('Session persistence is required for usage statistics')
    }
    if (resolveCost !== undefined && typeof resolveCost !== 'function' ||
        !Number.isSafeInteger(readTimeoutMs) || readTimeoutMs < 1 || readTimeoutMs > 300_000) throw new TypeError('Invalid usage collection options')
    this.sessionPersistence = sessionPersistence
    this.environment = environment
    this.now = now
    this.cacheMs = cacheMs
    this.cached = null
    this.reading = null
    this.nativeSources = new Map()
    this.dshSources = new Map()
    this.sourceGeneration = 0
    this.indexes = new WeakMap()
    this.cacheFile = directory ? path.join(directory, `native-v${CACHE_VERSION}.json`) : null
    this.loaded = null
    this.dirty = false
    this.persistedAt = null
    this.resolveCost = resolveCost
    this.readTimeoutMs = readTimeoutMs
    this.lifetime = new AbortController()
    this.closed = false
  }

  async loadCache() {
    if (!this.cacheFile) return
    try {
      const info = await lstat(this.cacheFile)
      if (!info.isFile() || info.size > 64 * 1024 * 1024) return
      const value = JSON.parse(await readFile(this.cacheFile, 'utf8'))
      if (value?.version !== CACHE_VERSION || !Array.isArray(value.sources)) return
      for (const [file, source] of value.sources) {
        if (typeof file !== 'string' || !['codex', 'claude'].includes(source?.harness) ||
            typeof source.fingerprint !== 'string' || !Array.isArray(source.entries)) throw new Error('Invalid derived cache')
        const entries = source.entries.map(value => entry({ ...value, usage: value }))
        if (entries.some(value => !value)) throw new Error('Invalid derived entry')
        this.nativeSources.set(file, { ...source, entries, failures: Array.isArray(source.failures) ?
          source.failures.filter(value => value?.harness === source.harness && typeof value.message === 'string')
            .map(value => ({ harness: source.harness, message: value.message.slice(0, 256) })) : [] })
      }
    } catch { this.nativeSources.clear() }
  }

  async persistCache() {
    if (!this.cacheFile || !this.dirty ||
        (this.persistedAt !== null && this.now() - this.persistedAt < PERSIST_INTERVAL_MS)) return
    const temporary = `${this.cacheFile}.${randomUUID()}.tmp`
    try {
      await mkdir(path.dirname(this.cacheFile), { recursive: true })
      await writeFile(temporary, JSON.stringify({ version: CACHE_VERSION, sources: [...this.nativeSources] }), { mode: 0o600 })
      await rename(temporary, this.cacheFile)
      this.dirty = false
      this.persistedAt = this.now()
    } catch {
      // Derived cache failures must never prevent reading authoritative native history.
    } finally {
      await rm(temporary, { force: true }).catch(() => {})
    }
  }

  async read({ refresh = false, signal } = {}) {
    if (this.closed) throw Object.assign(new Error('Usage statistics is closed'), { code: 'USAGE_CLOSED' })
    signal?.throwIfAborted()
    if (!refresh && this.cached && this.now() - this.cached.at < this.cacheMs) return this.cached.value
    if (!this.reading) {
      const collectionSignal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(this.readTimeoutMs)])
      this.reading = this.collect(collectionSignal).then(value => {
        collectionSignal.throwIfAborted()
        if (this.cached?.value.entries === value.entries) {
          const indexes = this.indexes.get(this.cached.value)
          if (indexes) this.indexes.set(value, indexes)
        }
        // Publication belongs to the shared collection, even with no remaining waiters.
        this.cached = { at: this.now(), value }
        return value
      }).finally(() => { this.reading = null })
    }
    return abortable(this.reading, signal)
  }

  async collect(signal) {
    this.loaded ??= this.loadCache()
    await abortable(this.loaded, signal)
    signal.throwIfAborted()
    // A timed-out collection cannot publish half-refreshed caches after a retry.
    const nativeSources = new Map(this.nativeSources)
    const dshSources = new Map(this.dshSources)
    const [native, deepseek] = await abortable(Promise.allSettled([
      readNativeCliUsage(this.environment, nativeSources, signal),
      readDeepSeekUsage(this.sessionPersistence, dshSources, signal),
    ]), signal)
    signal.throwIfAborted()
    const entries = []
    const failures = []
    let sources = 0
    let read = 0
    if (native.status === 'fulfilled') {
      this.dirty ||= native.value.changed
      entries.push(...native.value.entries)
      failures.push(...native.value.failures)
      sources += native.value.sources
      read += native.value.read
    } else {
      failures.push({ harness: 'codex', message: 'Codex and Claude local usage history could not be read.' })
      failures.push({ harness: 'claude', message: 'Codex and Claude local usage history could not be read.' })
    }
    if (deepseek.status === 'fulfilled') {
      entries.push(...deepseek.value.entries)
      failures.push(...deepseek.value.failures)
      sources += deepseek.value.sources
      read += deepseek.value.read
    } else {
      failures.push({ harness: 'deepseek', message: 'DeepSeek session usage could not be listed.' })
    }
    if (native.status === 'fulfilled') this.nativeSources = nativeSources
    if (deepseek.status === 'fulfilled') this.dshSources = dshSources
    if (native.status === 'fulfilled' && native.value.changed ||
        deepseek.status === 'fulfilled' && deepseek.value.changed) this.sourceGeneration++
    await abortable(this.persistCache(), signal)
    signal.throwIfAborted()
    const unchanged = native.status === 'fulfilled' && !native.value.changed &&
      deepseek.status === 'fulfilled' && !deepseek.value.changed && !failures.length &&
      this.cached?.value.generation === this.sourceGeneration && !this.cached.value.failures.length &&
      this.cached?.value.sources === sources
    return {
      entries: unchanged ? this.cached.value.entries : entries, generation: this.sourceGeneration, failures, sources, read,
      work: native.status === 'fulfilled' ? { parsed: native.value.parsed, reused: native.value.reused } : null,
      dshWork: deepseek.status === 'fulfilled' ? { parsed: deepseek.value.parsed, reused: deepseek.value.reused } : null,
    }
  }

  async get(rawQuery = {}, { refresh = false, signal } = {}) {
    const query = validateQuery(rawQuery)
    const snapshot = await this.read({ refresh, signal })
    let indexes = this.indexes.get(snapshot)
    if (!indexes) { indexes = new Map(); this.indexes.set(snapshot, indexes) }
    if (!indexes.has(query.timeZone)) {
      if (indexes.size >= 2) indexes.delete(indexes.keys().next().value)
      indexes.set(query.timeZone, indexEntries(snapshot.entries, query.timeZone, calendar(query.timeZone)))
    }
    return aggregate(snapshot.entries, query, this.now(), snapshot.failures, {
      sources: snapshot.sources,
      read: snapshot.read,
    }, indexes.get(query.timeZone), this.resolveCost)
  }

  async close() {
    this.closed = true
    this.lifetime.abort(Object.assign(new Error('Usage collection closed'), { code: 'USAGE_CLOSED' }))
    await this.reading?.catch(() => {})
  }
}

export function usageStatisticsCsv(result) {
  const quote = value => {
    const textValue = String(value ?? '')
    return /[",\r\n]/u.test(textValue) ? `"${textValue.replaceAll('"', '""')}"` : textValue
  }
  const rows = [
    ['Date', 'Harness', 'Requests', 'Input tokens', 'Output tokens', 'Cached input tokens', 'Cache write tokens'],
    ...result.daily.filter(row => !result.filters?.date || row.date === result.filters.date).map(row => [
      row.date, row.harness, row.requests,
      row.unmeteredRequests || row.partialInputRequests ? null : row.inputTokens,
      row.unmeteredRequests ? null : row.outputTokens,
      row.cacheCountsComplete === false ? null : row.cachedInputTokens,
      row.cacheCountsComplete === false ? null : row.cacheWriteInputTokens,
    ]),
  ]
  return `${rows.map(row => row.map(quote).join(',')).join('\r\n')}\r\n`
}

export { validateQuery as validateUsageStatisticsQuery }

/** Opt-in extended export keeps the legacy seven-column CSV consumer unchanged. */
export function usageStatisticsCostCsv(result) {
  const rows = result.daily.filter(row => !result.filters?.date || row.date === result.filters.date)
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`
  return [
    ['Date', 'Harness', 'Requests', 'Known input tokens', 'Known output tokens', 'Unmetered requests',
      'Partial input requests', 'Token counts complete', 'Cache counts complete',
      'Cost status', 'Complete amount', 'Currency', 'Known requests', 'Unknown requests', 'Reported requests',
      'Estimated requests', 'Known subtotals by currency', 'Cost sources'],
    ...rows.map(row => [row.date, row.harness, row.requests, row.inputTokens, row.outputTokens, row.unmeteredRequests,
      row.partialInputRequests, row.tokenCountsComplete, row.cacheCountsComplete,
      row.cost.status, row.cost.amount, row.cost.currency, row.cost.knownRequests, row.cost.unknownRequests,
      row.cost.reportedRequests, row.cost.estimatedRequests, JSON.stringify(row.cost.byCurrency), JSON.stringify(row.cost.sources)]),
  ].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n'
}

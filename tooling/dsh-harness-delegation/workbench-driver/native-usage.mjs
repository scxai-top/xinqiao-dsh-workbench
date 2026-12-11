/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const integer = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0

/** DSH inputTokens excludes cache traffic; incomplete native telemetry stays in the sidecar. */
export function nativeSessionUsage(snapshot) {
  if (!isRecord(snapshot) || !integer(snapshot.inputTokens) || !integer(snapshot.outputTokens)) return undefined
  for (const field of ['cachedInputTokens', 'cacheWriteInputTokens', 'totalTokens', 'reasoningOutputTokens']) {
    if (snapshot[field] !== undefined && !integer(snapshot[field])) return undefined
  }
  const cacheRead = snapshot.cachedInputTokens ?? 0
  const cacheWrite = snapshot.cacheWriteInputTokens ?? 0
  if (!integer(cacheRead + cacheWrite) || cacheRead + cacheWrite > snapshot.inputTokens) return undefined
  const total = snapshot.inputTokens + snapshot.outputTokens
  if (!integer(total) || snapshot.totalTokens !== undefined && snapshot.totalTokens !== total ||
      snapshot.reasoningOutputTokens !== undefined && snapshot.reasoningOutputTokens > snapshot.outputTokens) return undefined
  return {
    inputTokens: snapshot.inputTokens - cacheRead - cacheWrite,
    outputTokens: snapshot.outputTokens,
    totalTokens: total,
    ...(snapshot.cachedInputTokens === undefined ? {} : { cacheReadTokens: cacheRead }),
    ...(snapshot.cacheWriteInputTokens === undefined ? {} : { cacheWriteTokens: cacheWrite }),
    ...(snapshot.reasoningOutputTokens === undefined ? {} : { reasoningTokens: snapshot.reasoningOutputTokens }),
  }
}

function addKnown(rows, field) {
  if (!rows.length || rows.some(row => !integer(row[field]))) return undefined
  let total = 0
  for (const row of rows) {
    total += row[field]
    if (!Number.isSafeInteger(total)) return undefined
  }
  return total
}

function addOptional(rows, field) {
  if (!rows.length || rows.some(row => !integer(row[field]))) return undefined
  let total = 0
  for (const row of rows) {
    total += row[field]
    if (!Number.isSafeInteger(total)) return undefined
  }
  return total
}

function addTotal(inputTokens, outputTokens) {
  if (inputTokens === undefined || outputTokens === undefined) return undefined
  const total = inputTokens + outputTokens
  return Number.isSafeInteger(total) ? total : undefined
}

function codexRequest(usage) {
  if (!isRecord(usage) || !integer(usage.inputTokens) || !integer(usage.outputTokens)) return null
  const row = { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens }
  for (const field of ['cachedInputTokens', 'cacheWriteInputTokens']) {
    if (usage[field] !== undefined) {
      if (!integer(usage[field])) return null
      row[field] = usage[field]
    }
  }
  if ((row.cachedInputTokens ?? 0) + (row.cacheWriteInputTokens ?? 0) > row.inputTokens) return null
  if (usage.reasoningOutputTokens !== undefined) {
    if (!integer(usage.reasoningOutputTokens) || usage.reasoningOutputTokens > row.outputTokens) return null
    row.reasoningOutputTokens = usage.reasoningOutputTokens
  }
  return row
}

function codexContext(value) {
  if (!isRecord(value) || !isRecord(value.last)) return null
  const used = value.last.totalTokens
  const window = value.modelContextWindow
  if (!integer(used) || !integer(window) || window < 1) return null
  return { contextUsedTokens: used, contextWindowTokens: window }
}

/** Per-turn Codex facts from the native App Server stream; ambiguous usage is omitted. */
export class CodexUsageCapture {
  constructor() {
    this.requests = []
    this.requestIds = new Set()
    this.requestsComplete = true
    this.context = null
    this.turnId = null
    this.turnStartedAtMs = null
    this.firstOutputAtMs = null
    this.pendingOutputAtMs = null
    this.outputDurationMs = 0
    this.outputTokensForTiming = 0
    this.timingComplete = true
  }

  observe(event, observedAtMs = Date.now()) {
    if (!isRecord(event) || !isRecord(event.data) || !integer(observedAtMs)) return
    const method = event.type
    const params = event.data
    const turn = isRecord(params.turn) ? params.turn : null
    if (method === 'turn/started') {
      if (typeof turn?.id !== 'string' || !turn.id) return
      if (this.turnId !== turn.id) {
        this.turnId = turn.id
        this.turnStartedAtMs = observedAtMs
        this.firstOutputAtMs = null
        this.pendingOutputAtMs = null
        this.outputDurationMs = 0
        this.outputTokensForTiming = 0
        this.timingComplete = true
      }
      return
    }
    if (method === 'thread/tokenUsage/updated') {
      const snapshot = codexContext(params.tokenUsage)
      if (snapshot) this.context = snapshot
      return
    }
    const reportedTurnId = typeof params.turnId === 'string' ? params.turnId : turn?.id
    if (this.turnId && reportedTurnId && reportedTurnId !== this.turnId) return

    if (method === 'item/started') {
      const item = isRecord(params.item) ? params.item : null
      if (['agentMessage', 'reasoning', 'plan'].includes(item?.type)) this.#outputStarted(observedAtMs)
      return
    }
    if ([
      'item/agentMessage/delta',
      'item/reasoning/textDelta',
      'item/reasoning/summaryTextDelta',
      'item/plan/delta',
    ].includes(method) && typeof params.delta === 'string' && params.delta.length > 0) {
      this.#outputStarted(observedAtMs)
      return
    }
    if (method === 'error') {
      this.timingComplete = false
      return
    }
    if (method === 'rawResponse/completed') {
      const responseId = params.responseId
      if (typeof responseId !== 'string' || !responseId) {
        this.requestsComplete = false
        this.timingComplete = false
        return
      }
      if (this.requestIds.has(responseId)) return
      this.requestIds.add(responseId)
      const row = codexRequest(params.usage)
      if (!row) this.requestsComplete = false
      else this.requests.push(row)
      if (this.pendingOutputAtMs === null || observedAtMs <= this.pendingOutputAtMs || !row) {
        this.timingComplete = false
      } else {
        this.outputDurationMs += observedAtMs - this.pendingOutputAtMs
        this.outputTokensForTiming += row.outputTokens
      }
      this.pendingOutputAtMs = null
      return
    }
    if (method === 'turn/completed' && turn?.id === this.turnId && this.pendingOutputAtMs !== null) {
      this.timingComplete = false
      this.pendingOutputAtMs = null
    }
  }

  #outputStarted(at) {
    this.firstOutputAtMs ??= at
    this.pendingOutputAtMs ??= at
  }

  snapshot() {
    const result = {}
    if (this.requestsComplete && this.requests.length) {
      const inputTokens = addKnown(this.requests, 'inputTokens')
      const outputTokens = addKnown(this.requests, 'outputTokens')
      if (inputTokens !== undefined) result.inputTokens = inputTokens
      if (outputTokens !== undefined) result.outputTokens = outputTokens
      const cachedInputTokens = addOptional(this.requests, 'cachedInputTokens')
      if (cachedInputTokens !== undefined) result.cachedInputTokens = cachedInputTokens
      const cacheWriteInputTokens = addOptional(this.requests, 'cacheWriteInputTokens')
      if (cacheWriteInputTokens !== undefined) result.cacheWriteInputTokens = cacheWriteInputTokens
      const totalTokens = addTotal(inputTokens, outputTokens)
      if (totalTokens !== undefined) result.totalTokens = totalTokens
    }
    Object.assign(result, this.context ?? {})
    if (this.turnStartedAtMs !== null && this.firstOutputAtMs !== null && this.firstOutputAtMs > this.turnStartedAtMs) {
      result.timeToFirstOutputMs = this.firstOutputAtMs - this.turnStartedAtMs
    }
    if (this.timingComplete && this.requests.length && this.outputDurationMs > 0) {
      const rate = this.outputTokensForTiming / (this.outputDurationMs / 1000)
      if (Number.isFinite(rate)) result.outputTokensPerSecond = rate
    }
    return result
  }
}

function claudeRows(modelUsage) {
  if (!isRecord(modelUsage)) return null
  const rows = []
  for (const [model, entry] of Object.entries(modelUsage)) {
    if (!model || !isRecord(entry) || !integer(entry.inputTokens) || !integer(entry.outputTokens)) return null
    const row = { inputTokens: entry.inputTokens, outputTokens: entry.outputTokens }
    if (entry.cacheReadInputTokens !== undefined) {
      if (!integer(entry.cacheReadInputTokens)) return null
      row.cachedInputTokens = entry.cacheReadInputTokens
    }
    if (entry.cacheCreationInputTokens !== undefined) {
      if (!integer(entry.cacheCreationInputTokens)) return null
      row.cacheWriteInputTokens = entry.cacheCreationInputTokens
    }
    if ((row.cachedInputTokens ?? 0) + (row.cacheWriteInputTokens ?? 0) > Number.MAX_SAFE_INTEGER - row.inputTokens) return null
    row.inputTokens += (row.cachedInputTokens ?? 0) + (row.cacheWriteInputTokens ?? 0)
    if (integer(entry.contextWindow) && entry.contextWindow > 0 &&
        integer(entry.inputTokens) &&
        integer(entry.cacheReadInputTokens) &&
        integer(entry.cacheCreationInputTokens)) {
      row.contextUsedTokens = entry.inputTokens + entry.cacheReadInputTokens + entry.cacheCreationInputTokens
      row.contextWindowTokens = entry.contextWindow
    }
    rows.push(row)
  }
  return rows
}

/** Captures Claude's root stream requests and authoritative final result fields. */
export class ClaudeUsageCapture {
  constructor(startedAtMs = Date.now()) {
    this.startedAtMs = integer(startedAtMs) ? startedAtMs : null
    this.firstOutputAtMs = null
    this.active = null
    this.requests = []
    this.requestIds = new Set()
    this.timingComplete = true
    this.outputDurationMs = 0
    this.outputTokensForTiming = 0
  }

  observe(line, observedAtMs = Date.now()) {
    if (!isRecord(line) || line.type !== 'stream_event' || line.parent_tool_use_id != null ||
        !isRecord(line.event) || !integer(observedAtMs)) return
    const event = line.event
    if (event.type === 'message_start' && isRecord(event.message)) {
      const { id, model } = event.message
      if (typeof id === 'string' && id && typeof model === 'string' && model) {
        this.active = { id, model, firstOutputAtMs: null }
      }
      return
    }
    if (!this.active) return
    if (event.type === 'content_block_delta' && isRecord(event.delta) &&
        ['text_delta', 'thinking_delta'].includes(event.delta.type) &&
        typeof event.delta.text === 'string' && event.delta.text.length > 0) {
      this.active.firstOutputAtMs ??= observedAtMs
      this.firstOutputAtMs ??= observedAtMs
      return
    }
    if (event.type === 'content_block_start') {
      this.active.firstOutputAtMs ??= observedAtMs
      this.firstOutputAtMs ??= observedAtMs
      return
    }
    if (event.type !== 'message_delta') return
    const usage = isRecord(event.usage) ? event.usage : null
    const id = this.active.id
    if (this.requestIds.has(id)) return
    this.requestIds.add(id)
    const outputTokens = usage?.output_tokens
    const input = usage?.input_tokens
    const cacheRead = usage?.cache_read_input_tokens
    const cacheWrite = usage?.cache_creation_input_tokens
    if (integer(outputTokens)) {
      this.requests.push({
        outputTokens,
        ...(integer(input) && integer(cacheRead) && integer(cacheWrite)
          ? {
              inputTokens: input + cacheRead + cacheWrite,
              cachedInputTokens: cacheRead,
              cacheWriteInputTokens: cacheWrite,
            }
          : {}),
      })
      if (this.active.firstOutputAtMs === null || observedAtMs <= this.active.firstOutputAtMs) {
        this.timingComplete = false
      } else {
        this.outputDurationMs += observedAtMs - this.active.firstOutputAtMs
        this.outputTokensForTiming += outputTokens
      }
    } else {
      this.timingComplete = false
    }
    this.active = null
  }

  snapshot(resultMessage) {
    const result = {}
    const rows = claudeRows(resultMessage?.modelUsage)
    if (rows?.length) {
      const inputTokens = addKnown(rows, 'inputTokens')
      const outputTokens = addKnown(rows, 'outputTokens')
      if (inputTokens !== undefined) result.inputTokens = inputTokens
      if (outputTokens !== undefined) result.outputTokens = outputTokens
      const cachedInputTokens = addOptional(rows, 'cachedInputTokens')
      if (cachedInputTokens !== undefined) result.cachedInputTokens = cachedInputTokens
      const cacheWriteInputTokens = addOptional(rows, 'cacheWriteInputTokens')
      if (cacheWriteInputTokens !== undefined) result.cacheWriteInputTokens = cacheWriteInputTokens
      if (inputTokens !== undefined && outputTokens !== undefined) result.totalTokens = inputTokens + outputTokens
      const context = rows.findLast(row => integer(row.contextUsedTokens) && integer(row.contextWindowTokens))
      if (context) {
        result.contextUsedTokens = context.contextUsedTokens
        result.contextWindowTokens = context.contextWindowTokens
      }
    } else if (this.requests.length && !this.active) {
      const inputTokens = addKnown(this.requests, 'inputTokens')
      const outputTokens = addKnown(this.requests, 'outputTokens')
      if (inputTokens !== undefined) result.inputTokens = inputTokens
      if (outputTokens !== undefined) result.outputTokens = outputTokens
      const cachedInputTokens = addOptional(this.requests, 'cachedInputTokens')
      if (cachedInputTokens !== undefined) result.cachedInputTokens = cachedInputTokens
      const cacheWriteInputTokens = addOptional(this.requests, 'cacheWriteInputTokens')
      if (cacheWriteInputTokens !== undefined) result.cacheWriteInputTokens = cacheWriteInputTokens
      const totalTokens = addTotal(inputTokens, outputTokens)
      if (totalTokens !== undefined) result.totalTokens = totalTokens
    }
    if (finite(resultMessage?.total_cost_usd)) {
      result.totalCostUsd = resultMessage.total_cost_usd
      result.costSource = 'native'
    }
    if (this.startedAtMs !== null && this.firstOutputAtMs !== null && this.firstOutputAtMs > this.startedAtMs) {
      result.timeToFirstOutputMs = this.firstOutputAtMs - this.startedAtMs
    }
    if (this.timingComplete && !this.active && this.requests.length && this.outputDurationMs > 0) {
      const rate = this.outputTokensForTiming / (this.outputDurationMs / 1000)
      if (Number.isFinite(rate)) result.outputTokensPerSecond = rate
    }
    return result
  }
}

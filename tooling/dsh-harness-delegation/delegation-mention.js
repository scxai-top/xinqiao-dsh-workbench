/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto'
import { CLI_CATALOG } from './cli-catalog.js'

const HARNESS_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/u
const MENTION_LINK_PATTERN =
  /\[@([^\]\n]+)\]\(<?dsh-harness:\/\/delegate\.([a-z0-9][a-z0-9-]*)>?\)/gu

export const DELEGATION_MENTION_PATH_PREFIX = 'dsh-harness://delegate.'

export function delegationMentionPath(harnessId) {
  if (!HARNESS_ID_PATTERN.test(harnessId)) throw new Error(`Invalid Harness id: ${harnessId}`)
  return `${DELEGATION_MENTION_PATH_PREFIX}${harnessId}`
}

function sanitizeLabel(label) {
  const cleaned = String(label ?? '').replace(/[[\]()\n\r]+/gu, ' ').replace(/\s+/gu, ' ').trim()
  return cleaned || 'Harness'
}

export function formatDelegationMentionLink({ harnessId, label }) {
  return `[@${sanitizeLabel(label)}](${delegationMentionPath(harnessId)})`
}

export function stripDelegationMentions(text) {
  const mentions = []
  const seen = new Set()
  const rewritten = String(text ?? '').replace(
    MENTION_LINK_PATTERN,
    (_match, label, harnessId) => {
      const cleanLabel = sanitizeLabel(label)
      if (!seen.has(harnessId)) {
        seen.add(harnessId)
        mentions.push({ harnessId, label: cleanLabel })
      }
      return `@${cleanLabel}`
    },
  )
  return { text: rewritten, mentions }
}

export function delegationMentionInstruction(mentions, contextId) {
  const targets = mentions.map(({ harnessId, label }) => `@${label} (Harness "${harnessId}")`).join(', ')
  const lines = [
    '[dsh delegation] The user explicitly selected',
    targets + '.',
    'Stay in this DeepSeek Harness conversation as coordinator.',
    'First refine the user request into a concise, self-contained execution brief.',
    'Then use the harness-delegation skill and harness_session with action "delegate" once for each exact selected Harness.',
    'Create one visible child Session, send the refined brief, read the real child result, and report only the confirmed outcome.',
    'Do not execute the task yourself, change this parent Session, substitute another Harness, or report success from an acceptance receipt alone.',
  ]
  if (contextId) {
    lines.push(`Delegation context_id: "${contextId}". Pass this exact value only as the context_id field on each matching delegate call so the child receives the ordinary files attached to this user message; do not include the token in the execution brief.`)
  }
  return lines.join(' ')
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isUserMessage(message) {
  return isRecord(message) && message.source?.kind === 'user'
}

// Keep carrier parsing and rewriting in one text pass. Attachment capture is a
// separate pass over already-selected message indexes so non-native Sessions
// never read or clone attachment metadata before the identity boundary.
function inspectDelegationMessages(messages, { captureAttachments = false, rewrite = true } = {}) {
  if (!Array.isArray(messages)) return { hasCarrier: false, rewritten: null, contexts: [] }
  let changed = false
  const contexts = []
  const rewritten = messages.map((message, messageIndex) => {
    if (!isUserMessage(message) || !Array.isArray(message.content)) return message
    const mentions = []
    const seen = new Set()
    const content = message.content.map(block => {
      if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') return block
      const result = stripDelegationMentions(block.text)
      for (const mention of result.mentions) {
        if (seen.has(mention.harnessId)) continue
        seen.add(mention.harnessId)
        mentions.push(mention)
      }
      return !rewrite || result.mentions.length === 0 ? block : { ...block, text: result.text }
    })
    if (mentions.length === 0) return message
    const attachments = []
    let unsupported = false
    if (captureAttachments) {
      // Only selected messages need attachment metadata. Avoid even reading
      // attachment properties on ordinary user messages without a carrier.
      for (const block of message.content) {
        if (block?.type === 'text') continue
        if (block?.type === 'file' && isRecord(block.attachment)) attachments.push(structuredClone(block.attachment))
        else unsupported = true
      }
    }
    changed = true
    contexts.push({
      messageIndex,
      harnessIds: mentions.map(({ harnessId }) => harnessId),
      mentions,
      attachments,
      unsupported,
    })
    return { ...message, content }
  })
  return { hasCarrier: changed, rewritten: changed && rewrite ? rewritten : null, contexts }
}

function captureDelegationAttachments(messages, contexts) {
  return contexts.map(context => {
    const message = messages?.[context.messageIndex]
    const attachments = []
    let unsupported = false
    for (const block of message?.content ?? []) {
      if (block?.type === 'text') continue
      if (block?.type === 'file' && isRecord(block.attachment)) attachments.push(structuredClone(block.attachment))
      else unsupported = true
    }
    return { ...context, attachments, unsupported }
  })
}

export function hasDelegationCarrier(messages) {
  return inspectDelegationMessages(messages, { rewrite: false }).hasCarrier
}

export function rewriteDelegationMessages(messages, allowedHarnesses = CLI_CATALOG.filter(row=>row.implemented).map(row=>row.id)) {
  const inspection = inspectDelegationMessages(messages)
  if (!inspection.rewritten) return null
  const allowed = new Set(allowedHarnesses)
  for (const context of inspection.contexts) {
    const unavailable = context.harnessIds.find(harnessId => !allowed.has(harnessId))
    if (unavailable) {
      throw new Error(`Harness unavailable: ${unavailable}`)
    }
  }
  return inspection.rewritten
}

export function delegationPromptFromMessages(messages, contextIds = new Map()) {
  const inspection = inspectDelegationMessages(messages, { rewrite: false })
  return inspection.contexts.map(context => delegationMentionInstruction(
    context.mentions,
    contextIds.get(context.messageIndex),
  )).join('\n\n')
}

function delegationPromptFromInspection(inspection, contextIds = new Map()) {
  return inspection.contexts.map(context => delegationMentionInstruction(
    context.mentions,
    contextIds.get(context.messageIndex),
  )).join('\n\n')
}

// DSH refreshes registered runtime contexts after the final pre-step decision.
// Keep routing facts out of human messages and scoped to this live Agent/turn.
export function createDelegationPromptContext() {
  let entries = new WeakMap()
  return {
    write(agent, text, { turn, signal } = {}) {
      if (!agent?.session) return
      if (!text) entries.delete(agent.session)
      else entries.set(agent.session, { agent, text, turn, signal })
    },
    text({ agent } = {}) {
      const entry = agent?.session ? entries.get(agent.session) : undefined
      return entry?.agent === agent && !entry?.signal?.aborted ? entry.text : ''
    },
    end(session, turn) {
      if (entries.get(session)?.turn === turn) entries.delete(session)
    },
    clear() {
      entries = new WeakMap()
    },
  }
}

export function delegationContextsFromMessages(messages) {
  return inspectDelegationMessages(messages, { captureAttachments: true, rewrite: false }).contexts.map(({ messageIndex, harnessIds, attachments, unsupported }) => ({
    messageIndex, harnessIds, attachments, unsupported,
  }))
}

export function createDelegationContextStore({ idFactory = randomUUID, now = Date.now, ttlMs = 10 * 60_000, maxEntries = 128, maxRequiredMarkers = 1024 } = {}) {
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1 || !Number.isSafeInteger(maxEntries) || maxEntries < 1 || !Number.isSafeInteger(maxRequiredMarkers) || maxRequiredMarkers < 1) {
    throw new TypeError('Delegation context limits must be positive integers')
  }
  const contexts = new Map()
  // Markers are retained when attachment data is pruned so the parent/Harness
  // remains fail-closed. They have their own recovery bound because attachment
  // data eviction must never silently remove an active requirement.
  const requiredMarkers = new Map()
  const markerKey = (parentId, harnessId) => `${parentId}\u0000${harnessId}`
  const prune = () => {
    const currentTime = now()
    for (const [id, context] of contexts) {
      if (context.expiresAt <= currentTime) contexts.delete(id)
    }
    while (contexts.size > maxEntries) contexts.delete(contexts.keys().next().value)
  }
  const markRequired = (parentId, harnessIds) => {
    for (const harnessId of harnessIds) {
      const key = markerKey(parentId, harnessId)
      requiredMarkers.delete(key)
      requiredMarkers.set(key, { parentId, harnessId })
    }
  }
  return {
    register({ parentId, harnessIds, attachments, unsupported }) {
      prune()
      if (typeof parentId !== 'string' || !parentId || !Array.isArray(harnessIds) || harnessIds.length === 0) {
        throw new TypeError('A parent Session and selected Harness are required')
      }
      const requiresMarker = Boolean(unsupported || attachments?.length > 0)
      const markerKeys = requiresMarker
        ? [...new Set(harnessIds)].map(harnessId => markerKey(parentId, harnessId))
        : []
      const newMarkerCount = markerKeys.filter(key => !requiredMarkers.has(key)).length
      if (requiredMarkers.size + newMarkerCount > maxRequiredMarkers) {
        throw new Error('delegation-required-marker-capacity')
      }
      if (contexts.size >= maxEntries) contexts.delete(contexts.keys().next().value)
      const contextId = idFactory()
      contexts.set(contextId, {
        parentId,
        harnessIds: new Set(harnessIds),
        attachments: (attachments ?? []).map(item => structuredClone(item)),
        unsupported: Boolean(unsupported),
        expiresAt: now() + ttlMs,
      })
      if (requiresMarker) markRequired(parentId, harnessIds)
      return contextId
    },
    resolve({ parentId, harnessId, contextId }) {
      prune()
      const context = contexts.get(contextId)
      if (!context || context.parentId !== parentId) throw new Error('delegation-context-unavailable')
      if (!context.harnessIds.has(harnessId)) throw new Error('delegation-context-target-mismatch')
      if (context.unsupported) throw new Error('delegation-attachment-unsupported')
      return { attachments: context.attachments.map(item => structuredClone(item)) }
    },
    resolveForDelegation({ parentId, harnessId, contextId }) {
      prune()
      if (contextId !== undefined) return this.resolve({ parentId, harnessId, contextId })
      if (requiredMarkers.has(markerKey(parentId, harnessId))) throw new Error('delegation-context-required')
      return { attachments: [] }
    },
    end(parentId) {
      for (const [id, context] of contexts) {
        if (context.parentId === parentId) contexts.delete(id)
      }
      for (const [key, marker] of requiredMarkers) {
        if (marker.parentId === parentId) requiredMarkers.delete(key)
      }
    },
    clear() {
      contexts.clear()
      requiredMarkers.clear()
    },
  }
}

export function createDelegationPreStep({ readIdentity, allowedHarnesses, registerContext, readNotificationPrompt, writePrompt = () => {} }) {
  if (typeof readIdentity !== 'function') throw new TypeError('readIdentity must be a function')
  if (typeof writePrompt !== 'function') throw new TypeError('writePrompt must be a function')
  return async (payload, next) => {
    const decision = await next()
    if (decision?.kind !== 'enter' || payload.signal?.aborted) {
      writePrompt(payload.agent, '')
      return decision
    }
    const inspection = inspectDelegationMessages(decision.messages, { captureAttachments: false })
    const hasCarrier = inspection.hasCarrier
    if (!hasCarrier && !readNotificationPrompt) {
      if (decision.messages?.some(isUserMessage)) writePrompt(payload.agent, '')
      return decision
    }
    const sessionId = payload.agent?.session?.id
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('Delegation mention requires a live DSH Session')
    const identity = await readIdentity(sessionId)
    if (payload.signal?.aborted || identity?.harnessId !== 'native') {
      writePrompt(payload.agent, '')
      return decision
    }
    const notification = readNotificationPrompt ? await readNotificationPrompt(sessionId, decision.messages) : ''
    if (!hasCarrier) {
      if (notification || decision.messages?.some(isUserMessage)) {
        writePrompt(payload.agent, notification, { turn: payload.turn, signal: payload.signal })
      }
      return decision
    }
    const allowed = new Set(allowedHarnesses)
    for (const context of inspection.contexts) {
      const unavailable = context.harnessIds.find(harnessId => !allowed.has(harnessId))
      if (unavailable) throw new Error(`Harness unavailable: ${unavailable}`)
    }
    const rewritten = inspection.rewritten
    if (!rewritten) return decision
    const contexts = captureDelegationAttachments(decision.messages, inspection.contexts)
    const contextIds = new Map()
    for (const context of contexts) {
      if (context.attachments.length === 0 && !context.unsupported) continue
      if (typeof registerContext !== 'function') throw new Error('Delegation attachment context is unavailable')
      const { messageIndex, mentions: _mentions, ...registration } = context
      const contextId = await registerContext({ parentId: sessionId, ...registration })
      if (typeof contextId !== 'string' || !contextId) throw new Error('Delegation attachment context could not be created')
      contextIds.set(messageIndex, contextId)
    }
    payload.signal?.throwIfAborted()
    writePrompt(payload.agent, [delegationPromptFromInspection(inspection, contextIds), notification].filter(Boolean).join('\n\n'), {
      turn: payload.turn, signal: payload.signal,
    })
    return { ...decision, messages: rewritten }
  }
}

export function findDelegationTrigger(textBeforeCaret) {
  const match = /(?:^|\s)#([^\s#]*)$/u.exec(String(textBeforeCaret ?? ''))
  if (!match || /^\d/u.test(match[1] ?? '') || (match[1] ?? '').length > 32) return null
  return { query: match[1] ?? '', start: String(textBeforeCaret).length - (match[1] ?? '').length - 1 }
}

export function filterDelegationTargets(targets, query) {
  const needle = String(query ?? '').trim().toLowerCase()
  if (!needle) return [...targets]
  return targets
    .map((target, index) => {
      const label = String(target.label ?? '').toLowerCase()
      const id = String(target.harnessId ?? '').toLowerCase()
      const score = label.startsWith(needle) || id.startsWith(needle)
        ? 2
        : label.includes(needle) || id.includes(needle) ? 1 : 0
      return score ? { target, score, index } : null
    })
    .filter(Boolean)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(item => item.target)
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createDelegationPreStep,
  createDelegationContextStore,
  createDelegationPromptContext,
  delegationPromptFromMessages,
  delegationContextsFromMessages,
  findDelegationTrigger,
  formatDelegationMentionLink,
  hasDelegationCarrier,
  rewriteDelegationMessages,
  stripDelegationMentions,
} from './delegation-mention.js'

const userMessage = (content, id = 'user-1') => ({
  id,
  source: { kind: 'user' },
  content,
})
const text = value => ({ type: 'text', text: value })
const codex = formatDelegationMentionLink({ harnessId: 'codex', label: 'Codex' })
const claude = formatDelegationMentionLink({ harnessId: 'claude', label: 'Claude Code' })

test('carrier formatting validates ids, sanitizes labels, and only parses explicit links', () => {
  assert.equal(codex, '[@Codex](dsh-harness://delegate.codex)')
  assert.equal(
    formatDelegationMentionLink({ harnessId: 'claude', label: 'Claude (Code)' }),
    '[@Claude Code](dsh-harness://delegate.claude)',
  )
  assert.throws(() => formatDelegationMentionLink({ harnessId: '../codex', label: 'Codex' }), /Invalid Harness id/)
  assert.deepEqual(stripDelegationMentions('#claude and @Codex'), {
    text: '#claude and @Codex',
    mentions: [],
  })
})

test('rewrites only direct user text, keeps non-text blocks, and deduplicates targets', () => {
  const image = { type: 'image', path: '/tmp/file.png' }
  const source = [
    userMessage([text(`${claude} please inspect ${codex} and ${claude}`), image]),
    { id: 'internal', source: { kind: 'user-question-reply' }, content: [text(codex)] },
  ]
  const rewritten = rewriteDelegationMessages(source, ['codex', 'claude'])
  assert.ok(rewritten)
  assert.deepEqual(rewritten[1], source[1])
  assert.deepEqual(rewritten[0].content[1], image)
  assert.equal(rewritten[0].content[0].text.includes('dsh-harness://'), false)
  assert.match(rewritten[0].content[0].text, /@Claude Code please inspect @Codex and @Claude Code/u)
  assert.doesNotMatch(rewritten[0].content[0].text, /\[dsh delegation\]/u)
  assert.match(delegationPromptFromMessages(source), /@Claude Code \(Harness "claude"\).*@Codex \(Harness "codex"\)/u)
  assert.deepEqual(rewritten[0].source, source[0].source)
  assert.deepEqual(rewritten[0].id, source[0].id)
})

test('no carrier returns null; unsupported target fails before a prompt is admitted', () => {
  assert.equal(rewriteDelegationMessages([userMessage([text('ordinary #claude text')])]), null)
  assert.throws(
    () => rewriteDelegationMessages([userMessage([text(claude)])], ['codex']),
    /Harness unavailable: claude/,
  )
})

test('a plain user message with an attachment is returned untouched without reading or cloning it', async () => {
  let attachmentReads = 0
  let identityReads = 0
  const attachment = { attachmentId: 'sha256:ordinary', name: 'ordinary.txt' }
  const file = {
    type: 'file',
    get attachment() {
      attachmentReads++
      return attachment
    },
  }
  const decision = { kind: 'enter', messages: [userMessage([file, text('ordinary message')])] }
  const handler = createDelegationPreStep({
    readIdentity: async () => { identityReads++; return { harnessId: 'native' } },
    allowedHarnesses: ['codex'],
  })
  const result = await handler({ agent: { session: { id: 'parent' } } }, async () => decision)
  assert.equal(result, decision)
  assert.equal(attachmentReads, 0)
  assert.equal(identityReads, 0)
  assert.equal(result.messages[0].content[0], file)
})

test('a child or non-native message with a mention is rejected before reading or cloning attachments', async () => {
  let attachmentReads = 0
  let identityReads = 0
  const file = {
    type: 'file',
    get attachment() {
      attachmentReads++
      return { attachmentId: 'sha256:child', name: 'child.txt' }
    },
  }
  const decision = { kind: 'enter', messages: [userMessage([file, text(`ordinary ${codex}`)])] }
  const handler = createDelegationPreStep({
    readIdentity: async () => { identityReads++; return { harnessId: 'claude' } },
    allowedHarnesses: ['codex'],
  })
  const result = await handler({ agent: { session: { id: 'child' } } }, async () => decision)
  assert.equal(result, decision)
  assert.equal(identityReads, 1)
  assert.equal(attachmentReads, 0)
  assert.equal(result.messages[0].content[0], file)
})

test('carrier detection ignores internal messages and malformed plain text', () => {
  assert.equal(hasDelegationCarrier([userMessage([text(claude)])]), true)
  assert.equal(hasDelegationCarrier([{ source: { kind: 'user-question-reply' }, content: [text(claude)] }]), false)
  assert.equal(hasDelegationCarrier([userMessage([text('#claude')])]), false)
})

test('delegation context captures only files attached to a selected user message', () => {
  const first = { attachmentId: 'sha256:first', name: 'one.txt', bytes: 10 }
  const second = { attachmentId: 'sha256:second', name: 'two.txt', bytes: 20 }
  const result = delegationContextsFromMessages([
    userMessage([{ type: 'file', attachment: first }, text(`Read this ${claude}`), { type: 'file', attachment: second }]),
    userMessage([{ type: 'file', attachment: { attachmentId: 'ignored' } }, text('no mention')], 'other'),
    { source: { kind: 'user-question-reply' }, content: [text(claude), { type: 'file', attachment: { attachmentId: 'internal' } }] },
  ])
  assert.deepEqual(result, [{ messageIndex: 0, harnessIds: ['claude'], attachments: [first, second], unsupported: false }])
})

test('attachment contexts stay isolated across delegated user messages in one step', async () => {
  const codexFile = { attachmentId: 'sha256:codex', name: 'codex.txt', bytes: 12 }
  const claudeFile = { attachmentId: 'sha256:claude', name: 'claude.txt', bytes: 34 }
  const messages = [
    userMessage([{ type: 'file', attachment: codexFile }, text(`Review ${codex}`)], 'codex-message'),
    userMessage([{ type: 'file', attachment: claudeFile }, text(`Review ${claude}`)], 'claude-message'),
  ]
  const registered = []
  let prompt
  const handler = createDelegationPreStep({
    readIdentity: async () => ({ harnessId: 'native' }),
    allowedHarnesses: ['codex', 'claude'],
    registerContext: context => {
      registered.push(context)
      return `ctx-${registered.length}`
    },
    writePrompt: (_agent, value) => { prompt = value },
  })
  const result = await handler({ agent: { session: { id: 'parent' } } }, async () => ({ kind: 'enter', messages }))

  assert.deepEqual(registered, [
    { parentId: 'parent', harnessIds: ['codex'], attachments: [codexFile], unsupported: false },
    { parentId: 'parent', harnessIds: ['claude'], attachments: [claudeFile], unsupported: false },
  ])
  assert.equal(result.messages[0].content.at(-1).text, 'Review @Codex')
  assert.equal(result.messages[1].content.at(-1).text, 'Review @Claude Code')
  assert.match(prompt, /Harness "codex"[\s\S]*context_id: "ctx-1"/u)
  assert.match(prompt, /Harness "claude"[\s\S]*context_id: "ctx-2"/u)
})

test('pre-step rewrites the final downstream decision and preserves other listeners changes', async () => {
  const original = userMessage([text(claude)], 'original')
  const injected = userMessage([text('downstream context')], 'injected')
  let readSession
  let prompt
  const handler = createDelegationPreStep({
    readIdentity: async sessionId => { readSession = sessionId; return { harnessId: 'native' } },
    allowedHarnesses: ['codex', 'claude'],
    writePrompt: (_agent, value) => { prompt = value },
  })
  const result = await handler({
    agent: { session: { id: 'parent' } },
    messages: [original],
    signal: new AbortController().signal,
  }, async () => ({
    kind: 'enter',
    messages: [injected, { ...original, content: [text(`Please review ${claude}`)] }],
    startsRequestSeries: true,
  }))
  assert.equal(readSession, 'parent')
  assert.equal(result.kind, 'enter')
  assert.equal(result.startsRequestSeries, true)
  assert.equal(result.messages.length, 2)
  assert.equal(result.messages[0], injected)
  assert.match(result.messages[1].content[0].text, /Please review @Claude Code/u)
  assert.doesNotMatch(result.messages[1].content[0].text, /\[dsh delegation\]/u)
  assert.match(prompt, /Harness "claude"/u)
})

test('pre-step binds supported files to an opaque context and exposes only its handle', async () => {
  const file = { attachmentId: 'sha256:source', name: 'requirements.txt', bytes: 99 }
  let registered
  let prompt
  const handler = createDelegationPreStep({
    readIdentity: async () => ({ harnessId: 'native' }),
    allowedHarnesses: ['codex', 'claude'],
    registerContext: context => { registered = context; return 'ctx-random' },
    writePrompt: (_agent, value) => { prompt = value },
  })
  const message = userMessage([{ type: 'file', attachment: file }, text(`Please implement this: ${codex}`)])
  const result = await handler({ agent: { session: { id: 'parent' } } }, async () => ({ kind: 'enter', messages: [message] }))
  assert.deepEqual(registered, { parentId: 'parent', harnessIds: ['codex'], attachments: [file], unsupported: false })
  assert.equal(result.messages[0].content.at(-1).text, 'Please implement this: @Codex')
  assert.match(prompt, /context_id: "ctx-random"/u)
  assert.deepEqual(result.messages[0].content[0], { type: 'file', attachment: file })
})

test('delegation context store binds files to parent and target, expires, and refuses images', () => {
  assert.throws(() => createDelegationContextStore({ maxEntries: 0 }), /limits must be positive integers/)
  let now = 10
  let sequence = 0
  const store = createDelegationContextStore({ idFactory: () => `ctx-${++sequence}`, now: () => now, ttlMs: 100 })
  const file = { attachmentId: 'sha256:file', name: 'brief.txt', bytes: 5 }
  const id = store.register({ parentId: 'parent', harnessIds: ['codex'], attachments: [file], unsupported: false })
  assert.deepEqual(store.resolve({ parentId: 'parent', harnessId: 'codex', contextId: id }), { attachments: [file] })
  assert.throws(() => store.resolveForDelegation({ parentId: 'parent', harnessId: 'codex' }), /delegation-context-required/)
  assert.deepEqual(store.resolveForDelegation({ parentId: 'parent', harnessId: 'claude' }), { attachments: [] })
  assert.throws(() => store.resolve({ parentId: 'other', harnessId: 'codex', contextId: id }), /delegation-context-unavailable/)
  assert.throws(() => store.resolve({ parentId: 'parent', harnessId: 'claude', contextId: id }), /delegation-context-target-mismatch/)
  const unsupported = store.register({ parentId: 'parent', harnessIds: ['claude'], attachments: [], unsupported: true })
  assert.throws(() => store.resolve({ parentId: 'parent', harnessId: 'claude', contextId: unsupported }), /delegation-attachment-unsupported/)
  assert.throws(() => store.resolveForDelegation({ parentId: 'parent', harnessId: 'claude' }), /delegation-context-required/)
  now = 110
  assert.throws(() => store.resolve({ parentId: 'parent', harnessId: 'codex', contextId: id }), /delegation-context-unavailable/)
  store.clear()
})

test('delegation context end clears one parent and fail-closed markers survive pruning', () => {
  let now = 10
  let sequence = 0
  const store = createDelegationContextStore({
    idFactory: () => `ctx-${++sequence}`,
    now: () => now,
    ttlMs: 100,
    maxEntries: 2,
  })
  const file = { attachmentId: 'sha256:file', name: 'brief.txt', bytes: 5 }
  const parentContext = store.register({ parentId: 'parent', harnessIds: ['codex'], attachments: [file], unsupported: false })
  const otherParentContext = store.register({ parentId: 'other', harnessIds: ['codex'], attachments: [file], unsupported: false })
  assert.deepEqual(store.resolve({ parentId: 'parent', harnessId: 'codex', contextId: parentContext }), { attachments: [file] })
  assert.deepEqual(store.resolve({ parentId: 'other', harnessId: 'codex', contextId: otherParentContext }), { attachments: [file] })
  store.register({ parentId: 'evicted', harnessIds: ['codex'], attachments: [file], unsupported: false })
  assert.throws(() => store.resolve({ parentId: 'parent', harnessId: 'codex', contextId: parentContext }), /delegation-context-unavailable/)
  assert.throws(() => store.resolveForDelegation({ parentId: 'parent', harnessId: 'codex' }), /delegation-context-required/)
  store.end('parent')
  assert.deepEqual(store.resolveForDelegation({ parentId: 'parent', harnessId: 'codex' }), { attachments: [] })
  assert.throws(() => store.resolve({ parentId: 'parent', harnessId: 'codex', contextId: parentContext }), /delegation-context-unavailable/)
  assert.throws(() => store.resolveForDelegation({ parentId: 'other', harnessId: 'codex' }), /delegation-context-required/)
  now = 110
  assert.throws(() => store.resolveForDelegation({ parentId: 'other', harnessId: 'codex' }), /delegation-context-required/)
  assert.throws(() => store.resolve({ parentId: 'other', harnessId: 'codex', contextId: otherParentContext }), /delegation-context-unavailable/)
  store.end('other')
  assert.deepEqual(store.resolveForDelegation({ parentId: 'other', harnessId: 'codex' }), { attachments: [] })
})


test('required marker capacity rejects registration without evicting existing markers', () => {
  let sequence = 0
  const store = createDelegationContextStore({
    idFactory: () => `ctx-${++sequence}`,
    maxEntries: 1,
    maxRequiredMarkers: 1,
  })
  const file = { attachmentId: 'sha256:marker', name: 'brief.txt', bytes: 1 }
  const first = store.register({ parentId: 'parent', harnessIds: ['codex'], attachments: [file], unsupported: false })
  assert.throws(() => store.register({ parentId: 'other', harnessIds: ['claude'], attachments: [file], unsupported: false }), /delegation-required-marker-capacity/)
  assert.throws(() => store.resolveForDelegation({ parentId: 'parent', harnessId: 'codex' }), /delegation-context-required/)
  assert.deepEqual(store.resolve({ parentId: 'parent', harnessId: 'codex', contextId: first }), { attachments: [file] })
  store.end('parent')
  const second = store.register({ parentId: 'other', harnessIds: ['claude'], attachments: [file], unsupported: false })
  assert.deepEqual(store.resolve({ parentId: 'other', harnessId: 'claude', contextId: second }), { attachments: [file] })
})

test('pre-step leaves reject decisions and non-native sessions untouched', async () => {
  let reads = 0
  const handler = createDelegationPreStep({
    readIdentity: async () => { reads++; return { harnessId: 'claude' } },
    allowedHarnesses: ['codex', 'claude'],
  })
  const message = userMessage([text(claude)])
  const rejected = { kind: 'reject' }
  assert.equal(await handler({ agent: { session: { id: 'parent' } } }, async () => rejected), rejected)
  const decision = { kind: 'enter', messages: [message] }
  assert.equal(await handler({ agent: { session: { id: 'child' } } }, async () => decision), decision)
  assert.equal(reads, 1)
})

test('pre-step bypasses identity lookup without a carrier and respects cancellation', async () => {
  let reads = 0
  const handler = createDelegationPreStep({
    readIdentity: async () => { reads++; return { harnessId: 'native' } },
    allowedHarnesses: ['codex', 'claude'],
  })
  const plain = { kind: 'enter', messages: [userMessage([text('plain')])] }
  assert.equal(await handler({ agent: { session: { id: 'parent' } } }, async () => plain), plain)
  const controller = new AbortController()
  controller.abort()
  const carrier = { kind: 'enter', messages: [userMessage([text(claude)])] }
  assert.equal(await handler({ agent: { session: { id: 'parent' } }, signal: controller.signal }, async () => carrier), carrier)
  assert.equal(reads, 0)
})

test('mention trigger remains word-bounded and ignores issue numbers', () => {
  assert.deepEqual(findDelegationTrigger('please #cla'), { query: 'cla', start: 7 })
  assert.equal(findDelegationTrigger('fix #123'), null)
  assert.equal(findDelegationTrigger('text#cla'), null)
})

test('model routing context survives tool steps, clears on the next human input, and stays Agent scoped', async () => {
  const context = createDelegationPromptContext()
  const agent = { session: { id: 'parent' } }
  const signal = new AbortController()
  const handler = createDelegationPreStep({
    readIdentity: async () => ({ harnessId: 'native' }),
    allowedHarnesses: ['codex', 'claude'],
    writePrompt: (subject, value, position) => context.write(subject, value, position),
  })
  const first = await handler({ agent, turn: 1, signal: signal.signal }, async () => ({
    kind: 'enter', messages: [userMessage([text(`${claude} reply OK`)])],
  }))
  assert.equal(first.messages[0].content[0].text, '@Claude Code reply OK')
  assert.match(context.text({ agent }), /Harness "claude"/u)
  await handler({ agent, turn: 1, signal: signal.signal }, async () => ({ kind: 'enter', messages: [] }))
  assert.match(context.text({ agent }), /Harness "claude"/u)
  assert.equal(context.text({ agent: { session: { id: 'parent' } } }), '')
  assert.equal(context.text({ agent: { session: agent.session } }), '')
  signal.abort()
  assert.equal(context.text({ agent }), '')
  context.write(agent, 'next selection', { turn: 2 })
  context.end(agent.session, 1)
  assert.equal(context.text({ agent }), 'next selection')
  context.end(agent.session, 2)
  assert.equal(context.text({ agent }), '')
  context.write(agent, 'selection')
  await handler({ agent }, async () => ({ kind: 'enter', messages: [userMessage([text('ordinary followup')])] }))
  assert.equal(context.text({ agent }), '')
  context.write(agent, 'selection')
  context.clear()
  assert.equal(context.text({ agent }), '')
})

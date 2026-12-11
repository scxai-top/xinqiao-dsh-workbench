/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('./client.js', import.meta.url), 'utf8')
const plain = value => JSON.parse(JSON.stringify(value))
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const tick = () => new Promise(resolve => setImmediate(resolve))
const selected = { provider: 'native-test', model: 'first' }
const nativeCatalog = {
  groups: [{ id: 'native-test', name: 'Native test catalog', models: [
    { id: 'first', name: 'First' },
    { id: 'second', name: 'Second', reasoning: { defaultEffort: 'high', efforts: [{ id: 'high', name: 'High' }, { id: 'low', name: 'Low' }] } },
    { id: 'unavailable', available: false },
  ] }], default: selected, failures: [],
}
const externalCatalog = { groups: [{ id: 'fixture', models: [{ id: 'echo' }, { id: 'uppercase' }] }] }
function snapshot(harnessId = 'native', overrides = {}) {
  return {
    session: { id: 'one', harnessId, presetId: harnessId === 'native' ? 'default' : 'local-harness/fixture', blank: true, canSwitch: true },
    harnesses: [
      { id: 'native', name: 'DeepSeek Harness', available: true, presets: [{ id: 'default' }, { id: 'coding' }] },
      { id: 'fixture', name: 'Fixture', testOnly: true, available: true, presets: [{ id: 'local-harness/fixture' }] },
      { id: 'missing', available: false, reason: 'Driver unavailable', presets: [] },
    ],
    selected: harnessId === 'native' ? selected : { provider: 'fixture', model: 'echo' },
    ...(harnessId === 'native' ? {} : { models: externalCatalog }), ...overrides,
  }
}
function observable(value) {
  const listeners = new Set()
  return { getSnapshot: () => value, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    set(next) { value = next; for (const listener of listeners) listener() }, get size() { return listeners.size } }
}
function binding({ cwd = '/workspace' } = {}) {
  const projection = observable({ next: selected })
  const session = observable({ blank: true })
  session.header = { cwd }
  session.projections = { faceOf(name) { assert.equal(name, 'modelSelection'); return projection } }
  return { session, projection }
}
function fixture(fetcher = async () => ({ ok: true, status: 200, json: async () => snapshot() }), runEffect = () => {}, stateOverrides = [], environment = {}) {
  let module
  const windowEvents = new Map()
  const dispatchedEvents = []
  const stateWrites = []
  let stateIndex = 0
  const element = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat().filter(child => child !== null) })
  const react = { createElement: element, useSyncExternalStore: (_, get) => get(), useEffect: runEffect, useRef: value => ({ current: value }),
    useState: value => [stateOverrides[stateIndex++] ?? value, next => stateWrites.push(next)] }
  Object.assign(react, environment.react)
  const primitives = Object.fromEntries(['IconAgentPresetOutlineRegular', 'IconCodeOutlineRegular', 'IconSparkleRegular', 'IconDataOutlineRegular', 'IconRefreshOutlineRegular', 'IconCloseOutlineRegular'].map(name => [name, name]))
  const imports = { react, 'react-dom': { createPortal: (child, container) => ({ type: 'portal', props: { container }, children: [child] }) }, '@deepseek-ai/dsh-client-ui-primitives': primitives }
  const view = {
    __ModuleLoader__: { load(entry) { assert.equal(entry.id, '@local/dsh-harness-workbench-client'); module = entry.factory(name => { assert.ok(name in imports, name); return imports[name] }) } },
    CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail } },
    dispatchEvent(event) { dispatchedEvents.push(event); return true },
    addEventListener(name, listener) { windowEvents.set(name, listener) }, removeEventListener(name) { windowEvents.delete(name) },
    ...environment.window,
  }
  const document = environment.document ?? { body: {}, addEventListener() {}, removeEventListener() {} }
  if (environment.document) document.defaultView = view
  vm.runInNewContext(source, { AbortController, Date: environment.Date ?? Date, clearInterval: () => {}, clearTimeout, fetch: fetcher,
    setInterval: () => 1, setTimeout, window: view, document })
  return { module, windowEvents, dispatchedEvents, stateWrites, window: view }
}
function directoryFixture({ host = snapshot(), request: handler, remote: remoteOverride, catalog = nativeCatalog, addressed = false, workspace = null } = {}) {
  const { module } = fixture()
  const bound = binding()
  let currentHost = host
  const calls = [], remoteCalls = []
  const remote = {
    async create(input) { remoteCalls.push(input); return remoteOverride ? remoteOverride(input) : { ok: true, value: { sessionId: 'created-session' } } },
    async selectModel(input) { remoteCalls.push(input); if (remoteOverride) return remoteOverride(input); currentHost = { ...currentHost, selected: input }; return { ok: true } },
  }
  const request = async (input, signal) => {
    calls.push({ input, signal })
    if (handler) return handler(input, signal)
    if (input.action === 'switch') currentHost = snapshot(input.harnessId)
    if (input.action === 'model') currentHost = { ...currentHost, selected: input }
    return currentHost
  }
  let catalogCalls = 0
  const directory = new module.WorkbenchDirectory({ sessionId: 'one', binding: bound, remote, request,
    loadCatalog: async () => { catalogCalls++; return catalog }, addressed, workspace })
  return { module, directory, bound, calls, remoteCalls, get catalogCalls() { return catalogCalls } }
}
function context() {
  const bound = binding(), cleanup = [], sessionCleanup = [], registrations = new Map(), commands = new Map(), events = new Map()
  const viewRegistrations = new Map(), targetBindings = new Map()
  const scope = { effect(fn) { sessionCleanup.push(fn()) } }
  let locale
  const ctx = {
    effect(fn) { cleanup.push(fn()) }, on(name, fn) { events.set(name, fn) },
    locale: { register(_, dictionaries) { locale = dictionaries; return () => { locale = null } }, bind() { return key => locale.en[key] }, resolveText(value) { return value.text ?? value.key } },
    sessions: { binding: id => id === 'one' ? bound : undefined, scope: id => id === 'one' ? scope : undefined, subagentAddress: id => id === 'child' ? { child: true } : undefined },
    remote: { session: { modelCatalog: async () => ({ ok: true, value: nativeCatalog }), selectModel: async () => ({ ok: true }) }, $on(name, fn) { events.set(name, fn) } },
    slots: { inject(_, fn) { cleanup.push(fn()) }, register(options, component) { registrations.set(options.name, { options, component }); return () => registrations.delete(options.name) } },
    commandUi: { register(value) { commands.set(value.name, value); return () => commands.delete(value.name) }, dismiss(name) { assert.equal(name, 'model') } },
    uiConversation: {
      views: { register(value) { viewRegistrations.set(value.target, value); return () => viewRegistrations.delete(value.target) } },
      binding(sessionId) {
        return { target(targetId) {
          const key = `${sessionId}:${targetId}`
          if (!targetBindings.has(key)) targetBindings.set(key, observable({ fileChanges: [] }))
          return targetBindings.get(key)
        } }
      },
    },
  }
  return { ctx, bound, registrations, commands, events, viewRegistrations, targetBindings, get locale() { return locale }, closeSession() { sessionCleanup.splice(0).reverse().forEach(fn => fn?.()) }, cleanup() { cleanup.splice(0).reverse().forEach(fn => fn?.()) } }
}
function find(tree, predicate) {
  if (tree && typeof tree === 'object') {
    if (predicate(tree)) return tree
    for (const child of tree.children ?? []) { const found = find(child, predicate); if (found) return found }
  }
}

test('brand marks follow Harness identity, inherit theme color, and never label an unknown Harness as DeepSeek', () => {
  const { module } = fixture()
  const codex = module.HarnessMark({ harnessId: 'codex', size: 20, model: 'claude' })
  const claude = module.HarnessMark({ harnessId: 'claude', size: 16, model: 'gpt' })
  for (const [mark, label, size] of [[codex, 'Codex', 20], [claude, 'Claude Code', 16]]) {
    assert.equal(mark.props['aria-label'], label)
    assert.equal(mark.props.style.width, size)
    assert.equal(mark.props.style.flex, 'none')
    const svg = find(mark, node => node.type === 'svg')
    assert.equal(svg.props.width, size)
    assert.equal(svg.props.fill, 'currentColor')
    assert.equal(svg.props['aria-hidden'], true)
    assert.ok(find(svg, node => node.type === 'path').props.d.length > 1000)
    assert.equal(find(mark, node => /IconSparkle|IconCode/.test(String(node.type))), undefined)
  }
  assert.notEqual(codex.children[0].children[0].props.d, claude.children[0].children[0].props.d)
  assert.equal(codex.props.style.color, 'var(--dsw-alias-label-primary)')
  assert.equal(claude.props.style.color, '#D97757')
  const native = module.HarnessMark({ harnessId: 'native' })
  assert.equal(native.props['aria-label'], 'DeepSeek Harness')
  assert.equal(native.children[0].type, 'IconAgentPresetOutlineRegular')
  const unknown = module.HarnessMark({ harnessId: 'other-cli' })
  assert.equal(unknown.props['aria-label'], 'other-cli')
  assert.equal(unknown.children[0].children[0], 'O')
})

function mentionFixture({ draft = '#', harnessId = 'native', accepted = true } = {}) {
  const hooks = [], pendingEffects = [], edits = []
  let hookIndex = 0, dirty = false, mounted = true, tree, caret, now = 100, scrolled = 0
  const surface = () => {
    const listeners = new Map()
    return {
      listeners,
      addEventListener(name, listener, capture = false) {
        const entries = listeners.get(name) ?? []
        entries.push({ listener, capture })
        listeners.set(name, entries)
      },
      removeEventListener(name, listener, capture = false) {
        const entries = (listeners.get(name) ?? []).filter(entry => entry.listener !== listener || entry.capture !== capture)
        if (entries.length) listeners.set(name, entries)
        else listeners.delete(name)
      },
      fire(name, event) {
        for (const { listener } of [...(listeners.get(name) ?? [])]) {
          listener(event)
          if (event.immediatePropagationStopped) break
        }
      },
    }
  }
  const element = parent => ({
    parent,
    contains(node) { for (; node; node = node.parent) if (node === this) return true; return false },
  })
  const card = element(null), editor = element(card), otherEditor = element(null), panel = element(card)
  const menuChild = element(panel), editorChild = element(editor)
  const attributes = new Set()
  editor.hasAttribute = name => attributes.has(name)
  card.querySelector = () => editor
  panel.closest = () => card
  panel.querySelector = () => ({ scrollIntoView() { scrolled++ } })
  const document = { ...surface(), activeElement: editor }
  panel.ownerDocument = document
  const window = surface()
  const changed = (left, right) => !left || !right || left.length !== right.length || left.some((value, index) => !Object.is(value, right[index]))
  const react = {
    useRef(value) {
      const index = hookIndex++
      return (hooks[index] ??= { current: value })
    },
    useState(initial) {
      const index = hookIndex++
      const slot = hooks[index] ??= { value: typeof initial === 'function' ? initial() : initial }
      return [slot.value, update => {
        const next = typeof update === 'function' ? update(slot.value) : update
        if (!Object.is(slot.value, next)) { slot.value = next; dirty = true }
      }]
    },
    useEffect(effect, deps) {
      const index = hookIndex++
      const slot = hooks[index] ??= {}
      if (changed(slot.deps, deps)) pendingEffects.push(() => {
        slot.cleanup?.()
        slot.deps = deps
        slot.cleanup = effect()
      })
    },
  }
  const { module } = fixture(undefined, undefined, [], {
    react, document, window,
    Date: class extends Date { static now() { return now } },
  })
  const host = {
    session: { id: 'one', harnessId },
    harnesses: [
      { id: 'codex', name: 'Codex', available: true, presets: [{ id: 'local-harness/codex', name: 'Codex' }] },
      { id: 'claude', name: 'Claude Code', available: true, presets: [{ id: 'local-harness/claude', name: 'Claude Code' }] },
      { id: 'missing', name: 'Missing', available: false, presets: [{ id: 'local-harness/missing', name: 'Missing' }] },
    ],
  }
  const state = { status: 'ready', host }
  const directory = { getSnapshot: () => state, subscribe: () => () => {}, load: async () => state }
  const input = { draft, draftRev: 4, phase: 'plain', occurrences: [] }
  const props = {
    directory, useInput: selector => selector(input),
    inputActions: {
      captureInsertion: () => caret ?? { start: input.draft.length, end: input.draft.length, draftRev: input.draftRev },
      insertText(value, span) { edits.push({ value, span }); return accepted },
    },
    t: key => key, resolveText: value => value.text ?? value.key,
  }
  const render = () => {
    if (!mounted) return null
    let rounds = 0
    do {
      assert.ok(rounds++ < 20, 'menu rendering converges')
      dirty = false
      hookIndex = 0
      if (tree?.props.ref) tree.props.ref.current = null
      tree = module.DelegationMentionOverlay(props)
      if (tree?.props.ref) tree.props.ref.current = panel
      pendingEffects.splice(0).forEach(effect => effect())
    } while (dirty)
    return tree
  }
  const fire = (target, name, fields = {}) => {
    const event = {
      target, defaultPrevented: false, immediatePropagationStopped: false,
      preventDefault() { this.defaultPrevented = true },
      stopImmediatePropagation() { this.immediatePropagationStopped = true },
      ...fields,
    }
    ;(name === 'keydown' || name === 'blur' ? window : document).fire(name, event)
    render()
    return event
  }
  render()
  return {
    module, host, input, edits, editor, otherEditor, editorChild, menuChild, attributes, props, document,
    windowListeners: window.listeners, documentListeners: document.listeners,
    get tree() { return tree }, get scrolled() { return scrolled },
    rows: () => tree?.children.filter(child => child.type === 'button') ?? [],
    render, fire,
    key: (key, fields) => fire(editor, 'keydown', { key, ...fields }),
    setInput(patch) { Object.assign(input, patch); return render() },
    setCaret(value) { caret = value },
    advance(ms) { now += ms },
    focus(target) { document.activeElement = target; return fire(target, 'focusin') },
    unmount() { mounted = false; for (const hook of hooks) hook?.cleanup?.(); if (tree?.props.ref) tree.props.ref.current = null; tree = null },
  }
}

test('transport uses the owner-authenticated workbench path and preserves refusal versus unknown outcomes', async () => {
  const { module } = fixture()
  const calls = []
  const request = module.createTransport(async (url, options) => { calls.push({ url, options }); return { ok: true, status: 200, json: async () => snapshot() } })
  await request({ sessionId: 'session /1' })
  await request({ sessionId: 'session /1', view: 'identity' })
  await request({ action: 'switch', sessionId: 'one', harnessId: 'fixture' })
  assert.equal(calls[0].url, '/api/local-harness/workbench?sessionId=session%20%2F1')
  assert.equal(calls[1].url, '/api/local-harness/workbench?sessionId=session%20%2F1&view=identity')
  assert.equal(calls[2].url, '/api/local-harness/workbench')
  assert.equal(calls[2].options.credentials, 'same-origin')
  assert.equal(calls[2].options.method, 'POST')
  for (const [status, code, refused] of [[409, 'local-harness/history-locked', true], [503, 'unavailable', false], [409, 'local-harness/rollback-failed', false]]) {
    await assert.rejects(module.createTransport(async () => ({ ok: false, status, json: async () => ({ error: { code } }) }))({ action: 'switch' }), error => error.refused === refused)
  }
})

test('sidebar Harness identity refreshes after a same-Session switch and ignores stale reads', async () => {
  const firstIdentity = deferred()
  let currentHarness = 'native'
  const identityReads = []
  const { module, stateWrites } = fixture(async url => {
    assert.match(url, /view=identity/)
    identityReads.push(url)
    if (identityReads.length === 1) return firstIdentity.promise
    return { ok: true, status: 200, json: async () => ({ sessionId: 'one', harnessId: currentHarness }) }
  }, effect => effect())
  const f = context()
  module.apply(f.ctx)
  f.registrations.get('sidebar.session.row.trailing').component({ sessionId: 'one' })

  const directory = new module.WorkbenchDirectory({
    sessionId: 'one',
    binding: binding(),
    remote: {},
    request: async input => {
      if (input.action === 'switch') currentHarness = input.harnessId
      return snapshot(currentHarness)
    },
    loadCatalog: async () => nativeCatalog,
  })
  await directory.load()
  await directory.selectHarness('fixture', 'local-harness/fixture')
  await tick()
  firstIdentity.resolve({ ok: true, status: 200, json: async () => ({ sessionId: 'one', harnessId: 'native' }) })
  await tick()
  await tick()

  assert.equal(identityReads.length, 2)
  assert.deepEqual(plain(stateWrites.at(-1)), { status: 'ready', harnessId: 'fixture' })
  directory.dispose()
  f.cleanup()
})

test('usage transport requests a no-store owner view for the exact Session', async () => {
  const calls = []
  const { module } = fixture()
  const request = module.createTransport(async (url, options) => {
    calls.push({ url, options })
    return { ok: true, status: 200, json: async () => null }
  })
  assert.equal(await request({ sessionId: 'child /1', view: 'usage' }), null)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/api/local-harness/workbench?sessionId=child%20%2F1&view=usage')
  assert.equal(calls[0].options.credentials, 'same-origin')
  assert.equal(calls[0].options.cache, 'no-store')
  assert.equal(calls[0].options.method, undefined)
})

test('directory usage accepts native snapshots and leaves absent measurements unknown', async () => {
  const expected = {
    harnessId: 'fixture', turnsObserved: 2, truncated: false,
    session: { inputTokens: 120, outputTokens: 30, totalTokens: 150 },
    latest: { turn: 2, recordedAtMs: 1234, inputTokens: 60, outputTokens: 10, totalTokens: 70 },
  }
  const requests = []
  const f = directoryFixture({
    host: snapshot('fixture'),
    request: async input => { requests.push(input); return expected },
  })
  const result = await f.directory.loadUsage()
  assert.deepEqual(plain(result), expected)
  assert.deepEqual(plain(requests), [{ sessionId: 'one', view: 'usage' }])
  assert.equal(f.directory.getSnapshot().usageStatus, 'ready')
  assert.equal(Object.hasOwn(result.latest, 'outputTokensPerSecond'), false)
})

test('directory usage rejects malformed snapshots and exposes read failures without changing the Harness', async () => {
  const f = directoryFixture({
    host: snapshot('fixture'),
    request: async input => input.view === 'usage' ? ({
      harnessId: 'fixture', turnsObserved: 1, session: {},
      latest: { turn: 1, recordedAtMs: 1, inputTokens: 10, outputTokens: 2, totalTokens: 99 },
    }) : snapshot('fixture'),
  })
  await f.directory.load()
  await assert.rejects(f.directory.loadUsage(), /Invalid native usage response/)
  assert.equal(f.directory.getSnapshot().usageStatus, 'error')
  assert.equal(f.directory.getSnapshot().host.session.harnessId, 'fixture')
})

test('usage popover shows retained session and latest-turn facts but never fills unknowns with zero', async () => {
  const { module } = fixture(undefined, undefined, [true])
  const f = directoryFixture({ host: snapshot('fixture') })
  await f.directory.load()
  f.directory.state.set({
    usageStatus: 'ready',
    usage: {
      harnessId: 'fixture', turnsObserved: 3, truncated: true,
      session: {
        inputTokens: 900, outputTokens: 120, cachedInputTokens: 700, cacheWriteInputTokens: 30,
        totalTokens: 1020, totalCostUsd: 0.012, costSource: 'native',
      },
      latest: {
        turn: 3, recordedAtMs: 10, inputTokens: 100, outputTokens: 25,
        cachedInputTokens: 75, cacheWriteInputTokens: 10, totalTokens: 125,
        contextUsedTokens: 185, contextWindowTokens: 1000,
        outputTokensPerSecond: 2.5, timeToFirstOutputMs: 1250,
        totalCostUsd: 0.003, costSource: 'native',
      },
    },
  })
  const tree = module.UsageControl({ directory: f.directory, t: key => ({
    usage: 'Usage', usageSession: 'Session totals', usageLatestTurn: 'Latest turn',
    usageObservedTurns: 'Retained turns', usageTokens: 'Input / output',
    usageCacheRead: 'Cache read', usageCacheWrite: 'Cache write', usageTotal: 'Total tokens',
    usageContext: 'Context', usageOutputSpeed: 'Output speed', usageFirstOutput: 'First output',
    usageNativeCost: 'Native cost', usageTurnNativeCost: 'Turn native cost',
    usageHistoryLimited: 'Retained turns only', usageUnknown: 'Usage unknown',
    usageLoading: 'Loading', usageReadFailed: 'Read failed', usageEmpty: 'No usage', refresh: 'Refresh',
  }[key] ?? key) })
  const dialog = find(tree, node => node.props.role === 'dialog')
  const text = node => typeof node === 'string' ? node : (node?.children ?? []).map(text).join('')
  assert.ok(dialog)
  const content = text(dialog)
  for (const expected of ['Session totals', 'Latest turn', '900 / 120', '100 / 25',
    '185 / 1,000 (18.5%)', '2.5 tok/s', '1.3 s', '$0.012', '$0.003', 'Retained turns only']) {
    assert.ok(content.includes(expected), `Missing usage detail: ${expected}`)
  }
  assert.equal(content.includes('0 / 0'), false)
})

test('usage control performs an exact refresh when opened', async () => {
  const { module } = fixture()
  const state = observable({ status: 'ready', host: { session: { harnessId: 'fixture' } },
    usageStatus: 'idle', usage: null, usageError: null })
  const calls = []
  const directory = {
    id: 'one', getSnapshot: state.getSnapshot, subscribe: state.subscribe,
    load: async () => state.getSnapshot(),
    loadUsage: async force => { calls.push(force); return null },
  }
  const tree = module.UsageControl({ directory, t: key => key })
  const button = find(tree, node => node.type === 'button')
  assert.ok(button)
  button.props.onClick()
  await tick()
  assert.deepEqual(calls, [true])
})

test('native selection uses the official session method and accepts server selection over a stale projection', async () => {
  const f = directoryFixture()
  await f.directory.load()
  await f.directory.selectModel({ provider: 'native-test', model: 'second', reasoningEffort: 'low' })
  assert.deepEqual(plain(f.remoteCalls), [{ sessionId: 'one', provider: 'native-test', model: 'second', reasoningEffort: 'low' }])
  assert.equal(f.calls.some(call => call.input.action), false)
  assert.equal(f.directory.getSnapshot().current.model, 'second')
  assert.equal(f.directory.getSnapshot().current.reasoningEffort, 'low')
})

test('Codex Fast toggle appears only for an advertised priority model and preserves Thinking', async () => {
  const fastSelection = { provider: 'codex', model: 'priority-model', serviceTier: null, reasoningEffort: 'high' }
  const fastCatalog = {
    groups: [{ id: 'codex', name: 'Codex', models: [
      { id: 'priority-model', name: 'Priority model', fastServiceTier: 'priority',
        reasoning: { defaultEffort: 'high', efforts: [{ id: 'high' }, { id: 'low' }] } },
      { id: 'standard-model', name: 'Standard model' },
    ] }], default: fastSelection, failures: [],
  }
  const codexHost = snapshot('codex', {
    selected: fastSelection, models: fastCatalog,
    harnesses: [{ id: 'codex', name: 'Codex', available: true, presets: [{ id: 'local-harness/codex' }] }],
  })
  const f = directoryFixture({ host: codexHost })
  await f.directory.load()
  const control = f.module.FastControl({ directory: f.directory, owner: null, t: key => key })
  const button = find(control, node => node.type === 'button')
  assert.ok(button)
  assert.equal(button.props['aria-pressed'], false)
  await button.props.onClick()
  const selection = f.calls.find(call => call.input.action === 'model').input
  assert.equal(selection.serviceTier, 'priority')
  assert.equal(selection.reasoningEffort, 'high')

  const state = { current: { ...fastSelection, serviceTier: 'priority' }, groups: fastCatalog.groups }
  assert.deepEqual(plain(f.module.modelSelection(state, JSON.stringify(['codex', 'priority-model']))), {
    provider: 'codex', model: 'priority-model', reasoningEffort: 'high', serviceTier: 'priority',
  })
  assert.deepEqual(plain(f.module.modelSelection(state, JSON.stringify(['codex', 'standard-model']))), {
    provider: 'codex', model: 'standard-model', serviceTier: null,
  })
})

test('Fast toggle stays hidden when Codex does not advertise the priority tier', async () => {
  const host = snapshot('codex', { selected: { provider: 'codex', model: 'standard-model' }, models: {
    groups: [{ id: 'codex', models: [{ id: 'standard-model', name: 'Standard model' }] }],
    default: { provider: 'codex', model: 'standard-model' }, failures: [],
  }, harnesses: [{ id: 'codex', name: 'Codex', available: true, presets: [{ id: 'local-harness/codex' }] }] })
  const f = directoryFixture({ host })
  await f.directory.load()
  assert.equal(f.module.FastControl({ directory: f.directory, owner: null, t: key => key }), null)
})

test('external catalogs and model changes never use the native catalog or selector', async () => {
  const f = directoryFixture({ host: snapshot('fixture') })
  await f.directory.load()
  await f.directory.selectModel({ provider: 'fixture', model: 'uppercase' })
  assert.equal(f.catalogCalls, 0)
  assert.equal(f.remoteCalls.length, 0)
  assert.equal(f.calls.find(call => call.input.action)?.input.action, 'model')
  assert.equal(f.directory.getSnapshot().current.model, 'uppercase')
})

test('Harness changes use the workbench transaction and refresh their own model catalog', async () => {
  const f = directoryFixture()
  await f.directory.load()
  await f.directory.selectHarness('fixture', 'local-harness/fixture')
  assert.deepEqual(plain(f.calls.find(call => call.input.action).input), { action: 'switch', sessionId: 'one', harnessId: 'fixture', presetId: 'local-harness/fixture' })
  assert.equal(f.directory.getSnapshot().host.session.harnessId, 'fixture')
  assert.equal(f.directory.getSnapshot().groups[0].id, 'fixture')
  assert.equal(f.remoteCalls.length, 0)
})

test('composer CLI selection mints and opens a new preset-bound Session instead of reusing a blank', async () => {
  const starts = [], opens = []
  const f = directoryFixture({ workspace: { startSession() { starts.push('reused blank') }, openSession(id) { opens.push(id) } } })
  const created = await f.directory.startHarness('claude', 'local-harness/claude')
  assert.deepEqual(plain(f.remoteCalls), [{ cwd: '/workspace', agentPreset: 'local-harness/claude' }])
  assert.deepEqual(starts, [])
  assert.deepEqual(opens, ['created-session'])
  assert.equal(created.sessionId, 'created-session')
  assert.equal(f.calls.some(call => call.input.action === 'switch'), false)
})

test('composer CLI creation retains the Host-resolved Workspace instead of opening an unbound cwd draft', async () => {
  const host = snapshot()
  host.session.workspaceId = 'current-workspace'
  const opens = []
  const f = directoryFixture({ host, workspace: { openSession(id) { opens.push(id) } } })
  await f.directory.load()
  await f.directory.startHarness('claude', 'local-harness/claude')
  assert.deepEqual(plain(f.remoteCalls), [{ workspaceId: 'current-workspace', agentPreset: 'local-harness/claude' }])
  assert.deepEqual(opens, ['created-session'])
  assert.deepEqual(plain(f.directory.getSnapshot().current), selected)
})

test('composer CLI selection fails closed when new Session creation is unavailable', async () => {
  const f = directoryFixture()
  await assert.rejects(f.directory.startHarness('codex', 'local-harness/codex'), /current Session was not changed/)
  assert.equal(f.calls.some(call => call.input.action === 'switch'), false)
})

test('composer CLI selection does not open a Session when creation is refused or returns no identity', async () => {
  for (const remote of [
    async () => ({ ok: false, error: { code: 'session/preset-unavailable', message: 'Preset unavailable' } }),
    async () => ({ ok: true, value: {} }),
  ]) {
    const opens = []
    const f = directoryFixture({
      remote,
      workspace: { openSession(id) { opens.push(id) } },
    })
    await assert.rejects(f.directory.startHarness('claude', 'local-harness/claude'))
    assert.deepEqual(opens, [])
  }
})

const connectionRevision = 'a'.repeat(64)
function connectionSnapshot(codex, claude = { id: 'claude', status: 'missing', canInstall: true }) {
  const items = [codex, claude]
  return { revision: connectionRevision, generation: 'generation-1', operation: null, items,
    display: { entries: [], items: items.map(({ id, status }) => ({ id, section: status === 'missing' ? 'more' : 'main' })) } }
}
function connectionResponse(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}
function preferenceSnapshot(data) {
  return { revision: data.revision, generation: data.generation, operation: data.operation,
    reloadImpact: 'closes-idle-handles', display: { entries: [] },
    launchSettings: data.items.map(({ id }) => ({ id, argv: [id], launcherExecutable: id, cliEntry: id, entryIndex: 0, mode: 'automatic' })) }
}

test('picker accepts zero, two and four Host catalog items and selects a registered additional target',async()=>{
 for(const ids of [[],['codex','claude'],['codex','claude','qwen-code','kimi-code']]){
  const data={revision:connectionRevision,generation:'one',operation:null,display:{entries:[],items:ids.map(id=>({id,section:'more'}))},
   items:ids.map(id=>({id,status:'missing',canInstall:false}))}
  const {module}=fixture(async()=>connectionResponse(data))
  assert.deepEqual(plain(await module.createConnectionActions().load()),data)
 }
 const {module}=fixture()
 const targets=module.mentionTargets([
  {id:'native',available:true,presets:[{id:'standard'}]},
  {id:'qwen-code',name:'Qwen Code',available:true,presets:[{id:'local-harness/qwen-code',name:'Qwen Code'}]},
  {id:'kimi-code',available:false,presets:[]},
 ],'',value=>value)
 assert.deepEqual(plain(targets).map(row=>row.harnessId),['qwen-code'])
})

test('picker connection actions map detected, missing, broken, and uncertain states safely', () => {
  const { module } = fixture()
  const harness = { id: 'codex', available: false }
  assert.equal(module.connectionActionView(harness, { status: 'idle' }), null)
  assert.deepEqual(plain(module.connectionActionView(harness, { status: 'loading' })), { mode: 'busy' })
  assert.deepEqual(plain(module.connectionActionView(harness, { status: 'unknown' })), { mode: 'diagnostics' })
  assert.deepEqual(plain(module.connectionActionView(harness, { status: 'error' })), { mode: 'diagnostics' })
  assert.deepEqual(plain(module.connectionActionView(harness, { status: 'ready', data: connectionSnapshot({ id: 'codex', status: 'found', canInstall: false }) })), { mode: 'configure' })
  assert.deepEqual(plain(module.connectionActionView(harness, { status: 'ready', data: connectionSnapshot({ id: 'codex', status: 'missing', canInstall: true }) })), { mode: 'install' })
  for (const item of [
    { id: 'codex', status: 'missing', canInstall: false },
    { id: 'codex', status: 'broken', canInstall: true },
    { id: 'codex', status: 'configured', canInstall: true },
  ]) assert.deepEqual(plain(module.connectionActionView(harness, { status: 'ready', data: connectionSnapshot(item) })), { mode: 'diagnostics' })
  assert.equal(module.connectionActionView({ ...harness, available: true }, { status: 'ready', data: connectionSnapshot({ id: 'codex', status: 'missing', canInstall: true }) }), null)
})

test('picker installs a missing CLI and configures a detected CLI using the inspected revision', async () => {
  for (const [item, expectedAction] of [
    [{ id: 'codex', status: 'missing', canInstall: true }, 'install'],
    [{ id: 'codex', status: 'found', canInstall: false }, 'configure'],
  ]) {
    const calls = []
    let confirmed = connectionSnapshot(item)
    const { module } = fixture(async (_url, options = {}) => {
      calls.push(options)
      if (_url === '/api/local-harness-preferences') return connectionResponse(preferenceSnapshot(confirmed))
      if (options.method === 'POST') {
        const body = JSON.parse(options.body)
        assert.equal(body.action, expectedAction)
        assert.equal(body.harness, 'codex')
        assert.equal(body.expectedRevision, connectionRevision)
        const configured = { id: 'codex', status: 'configured', canInstall: false, version: '1.0.0', executable: '/cli' }
        confirmed = { ...confirmed, revision: 'b'.repeat(64), generation: 'generation-2', items: [configured, confirmed.items[1]] }
        return connectionResponse({ status: 'applied', revision: confirmed.revision, generation: confirmed.generation, item: configured })
      }
      return connectionResponse(confirmed)
    })
    const connections = module.createConnectionActions()
    const result = await connections.configure('codex')
    assert.equal(result.kind, 'configured')
    assert.equal(calls.filter(options => options.method === 'POST').length, 1)
  }
})

test('Picker keeps install and configure actions separate from creating a CLI Session', async () => {
  const { module } = fixture(undefined, undefined, [true])
  const connectionState = observable({ status: 'ready', data: connectionSnapshot(
    { id: 'codex', status: 'missing', canInstall: true },
    { id: 'claude', status: 'found', canInstall: false },
  ) })
  const configures = []
  const host = {
    session: { id: 'one', harnessId: 'native', presetId: 'default', blank: true },
    harnesses: [
      { id: 'native', name: 'DeepSeek Harness', available: true, presets: [{ id: 'default' }] },
      { id: 'codex', name: 'Codex', available: false, presets: [{ id: 'local-harness/codex', name: 'Codex CLI' }] },
      { id: 'claude', name: 'Claude Code', available: false, presets: [{ id: 'local-harness/claude', name: 'Claude CLI' }] },
    ],
  }
  const state = observable({ status: 'ready', host, groups: [], failures: [], current: null, pending: null, error: null })
  const directory = {
    id: 'one', addressed: false, getSnapshot: state.getSnapshot, subscribe: state.subscribe,
    connections: { getSnapshot: connectionState.getSnapshot, subscribe: connectionState.subscribe },
    loadConnections: async () => connectionState.getSnapshot().data,
    configureHarness: async id => { configures.push(id); return { kind: 'configured' } },
    startHarness: async () => { throw new Error('Must not start a Session from a connection action') },
    setRestoreError() {},
  }
  const tree = module.HarnessControl({
    directory, binding: {}, compact: true,
    t: key => ({ installHarness: 'Install CLI', configureHarness: 'Use detected CLI' }[key] ?? key),
    resolveText: value => typeof value === 'string' ? value : value?.name ?? value?.text ?? value?.id,
  })
  const text = node => typeof node === 'string' ? node : (node?.children ?? []).map(text).join('')
  const install = find(tree, node => node.type === 'button' && node.props['aria-label'] === 'Install CLI: Codex')
  const configure = find(tree, node => node.type === 'button' && node.props['aria-label'] === 'Use detected CLI: Claude Code')
  const selectCodex = find(tree, node => node.type === 'button' && node.props.role === 'menuitemradio' && text(node).includes('Codex CLI'))
  assert.ok(install)
  assert.ok(configure)
  assert.equal(install.props.disabled, false)
  assert.equal(configure.props.disabled, false)
  assert.equal(selectCodex.props.disabled, true)
  install.props.onClick({ stopPropagation() {} })
  configure.props.onClick({ stopPropagation() {} })
  assert.deepEqual(configures, ['codex', 'claude'])
})

function harnessControlFixture({ open = true, runEffect = () => {}, environment = {} } = {}) {
  const { module, stateWrites } = fixture(undefined, runEffect, [open], environment)
  const host = {
    session: { id: 'one', harnessId: 'codex', presetId: 'local-harness/codex', blank: true },
    harnesses: [
      { id: 'native', name: 'DeepSeek Harness', available: true, presets: [{ id: 'default', name: 'DeepSeek Harness' }] },
      { id: 'codex', name: 'Codex', available: true, presets: [{ id: 'local-harness/codex', name: 'Codex CLI' }] },
      { id: 'claude', name: 'Claude Code', available: true, presets: [{ id: 'local-harness/claude', name: 'Claude CLI' }] },
    ],
  }
  const state = observable({ status: 'ready', host, groups: [], failures: [], current: null, pending: null, error: null })
  const connectionLoads = []
  const directory = {
    id: 'one', getSnapshot: state.getSnapshot, subscribe: state.subscribe,
    connections: { getSnapshot: () => ({ status: 'idle' }), subscribe() { return () => {} } },
    loadConnections: force => { connectionLoads.push(force); return Promise.resolve(null) },
    startHarness() {},
  }
  const tree = module.HarnessControl({ directory, binding: {}, compact: true, t: key => key, resolveText: value => value })
  return { tree, find, connectionLoads, stateWrites }
}

function focusableMenuItem(id, checked = false, disabled = false) {
  const focusCalls = []
  const item = {
    id, disabled,
    getAttribute(name) { return name === 'aria-checked' ? String(checked) : null },
    closest() { return null },
    focus() { focusCalls.push(id) },
    focusCalls,
  }
  return item
}

test('Harness Picker marks the active Harness as the checked radio menu item', () => {
  const { tree } = harnessControlFixture()
  const menu = find(tree, node => node.props.role === 'menu')
  const selected = find(menu, node => node.props.role === 'menuitemradio' && node.props['aria-checked'] === true)
  assert.ok(menu)
  assert.equal(menu.props.tabIndex, -1)
  assert.ok(selected)
  const text = node => typeof node === 'string' ? node : (node?.children ?? []).map(text).join('')
  assert.ok(text(selected).includes('Codex CLI'))
})

test('Harness Picker menu navigation wraps, skips disabled items, and supports Home and End', () => {
  const { tree } = harnessControlFixture()
  const menu = find(tree, node => node.props.role === 'menu')
  const active = focusableMenuItem('active', true)
  const next = focusableMenuItem('next')
  const disabled = focusableMenuItem('disabled', false, true)
  const action = focusableMenuItem('action')
  const items = [active, next, disabled, action]
  menu.props.ref.current = { querySelectorAll: () => items, focus() {} }
  const send = (key, target = active) => {
    let prevented = false
    menu.props.onKeyDown({ key, target: { closest: () => target }, preventDefault() { prevented = true } })
    return prevented
  }
  assert.equal(send('ArrowDown'), true)
  assert.deepEqual(next.focusCalls, ['next'])
  assert.equal(send('ArrowDown', next), true)
  assert.deepEqual(action.focusCalls, ['action'])
  assert.equal(send('ArrowDown', action), true)
  assert.deepEqual(active.focusCalls, ['active'])
  assert.equal(send('Home', action), true)
  assert.deepEqual(active.focusCalls, ['active', 'active'])
  assert.equal(send('End', active), true)
  assert.deepEqual(action.focusCalls, ['action', 'action'])
})

test('Harness Picker Escape restores trigger focus while Tab closes without stealing focus', () => {
  const { tree } = harnessControlFixture()
  const menu = find(tree, node => node.props.role === 'menu')
  const trigger = find(tree, node => node.type === 'button' && node.props['aria-haspopup'] === 'menu')
  let focusCalls = 0
  trigger.props.ref.current = { focus() { focusCalls++ } }
  const items = [focusableMenuItem('active', true)]
  menu.props.ref.current = { querySelectorAll: () => items, focus() {} }
  let escapePrevented = false
  menu.props.onKeyDown({ key: 'Escape', target: items[0], preventDefault() { escapePrevented = true } })
  assert.equal(escapePrevented, true)
  assert.equal(focusCalls, 1)
  menu.props.onKeyDown({ key: 'Tab', target: items[0], preventDefault() { assert.fail('Tab must retain native focus movement') } })
  assert.equal(focusCalls, 1)
})

test('opening the Harness Picker focuses the current Harness option', () => {
  const effects = []
  const { tree } = harnessControlFixture({ open: true, runEffect: effect => effects.push(effect) })
  const menu = find(tree, node => node.props.role === 'menu')
  const trigger = find(tree, node => node.type === 'button' && node.props['aria-haspopup'] === 'menu')
  const selected = focusableMenuItem('selected', true)
  let focused
  trigger.props.ref.current = { getBoundingClientRect: () => ({ right: 100, bottom: 40, top: 10 }), focus() {} }
  menu.props.ref.current = { querySelectorAll: () => [selected], focus() {} }
  selected.focus = () => { focused = selected }
  effects.at(-1)()
  assert.equal(focused, selected)
})

test('keyboard-opening the Harness Picker refreshes connection actions', () => {
  const { tree, connectionLoads } = harnessControlFixture({ open: false })
  const trigger = find(tree, node => node.type === 'button' && node.props['aria-haspopup'] === 'menu')
  let prevented = false
  trigger.props.onKeyDown({ key: 'ArrowDown', preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  assert.deepEqual(connectionLoads, [true])
})

test('composer Picker is placed above the whole editor card instead of covering the input',()=>{
 const effects=[]
 const {tree,stateWrites}=harnessControlFixture({runEffect:effect=>effects.push(effect),environment:{window:{innerWidth:430,innerHeight:900}}})
 const trigger=find(tree,node=>node.props['aria-haspopup']==='menu'),menu=find(tree,node=>node.props.role==='menu')
 trigger.props.ref.current={getBoundingClientRect:()=>({top:850,bottom:884,right:410}),
  closest:()=>({getBoundingClientRect:()=>({top:650})})}
 menu.props.ref.current={querySelectorAll:()=>[],focus(){}}
 effects.at(-1)()
 const position=stateWrites.at(-1)
 assert.equal(position.bottom,256);assert.equal(position.width,300);assert.equal(position.left,110)
 assert.equal(position.maxHeight,360)
})

test('unknown installation results require a fresh inspection before retry', async () => {
  let posts = 0
  let reads = 0
  const { module } = fixture(async (_url, options = {}) => {
    if (_url === '/api/local-harness-preferences') return connectionResponse(preferenceSnapshot(connectionSnapshot({ id: 'codex', status: 'missing', canInstall: true })))
    if (options.method === 'POST') {
      posts++
      return connectionResponse({ error: { code: 'unknown' } }, 503)
    }
    reads++
    return connectionResponse(connectionSnapshot({ id: 'codex', status: 'missing', canInstall: true }))
  })
  const connections = module.createConnectionActions()
  await assert.rejects(connections.configure('codex'), /outcome is unknown/)
  assert.equal(connections.getSnapshot().status, 'unknown')
  assert.deepEqual(plain(module.connectionActionView({ id: 'codex', available: false }, connections.getSnapshot())), { mode: 'diagnostics' })
  await assert.rejects(connections.configure('codex'), /Refresh CLI connections/)
  assert.equal(posts, 1)
  await connections.load(true)
  assert.equal(reads, 2)
  assert.equal(connections.getSnapshot().status, 'ready')
})

test('connection diagnostics request opens the management Connections tab', () => {
  const { module, dispatchedEvents } = fixture()
  module.openConnectionDiagnostics()
  assert.equal(dispatchedEvents.length, 1)
  assert.equal(dispatchedEvents[0].type, 'local-native-harness-management:open')
  assert.deepEqual(plain(dispatchedEvents[0].detail), { tab: 'connections' })
})

test('shared transaction claims detection before await and suppresses writes and reads from another mounted surface',async()=>{
 const detection=deferred(),post=deferred(),calls=[]
 const data=connectionSnapshot({id:'codex',status:'found',canInstall:false})
 const {module}=fixture(async(url,options={})=>{
  calls.push({url,options})
  if(options.method==='POST')return post.promise
  if(url==='/api/local-harness-preferences')return connectionResponse(preferenceSnapshot(data))
  return detection.promise
 })
 const actions=module.createConnectionActions(),first=actions.configure('codex')
 await assert.rejects(actions.configure('codex'),/already running/)
 assert.equal(calls.length,1)
 detection.resolve(connectionResponse(data));await tick()
 assert.equal(calls.filter(row=>row.options.method==='POST').length,1)
 await actions.load(true,undefined,true)
 assert.equal(calls.length,2);assert.equal(actions.getSnapshot().status,'working')
 post.reject(Error('private argv'))
 await assert.rejects(first,/outcome is unknown/);assert.equal(actions.getSnapshot().status,'unknown')
 assert.equal(actions.getSnapshot().error,'unknown')
 await actions.load(true)
 assert.equal(actions.getSnapshot().status,'ready')
 assert.equal(calls.filter(row=>row.options.method==='POST').length,1)
 assert.equal(calls.at(-1).url,'/api/local-harness-preferences')
})

test('unknown reconciliation stays blocked on owner failure or mismatched revisions, then accepts matching fresh views',async()=>{
 const data=connectionSnapshot({id:'codex',status:'missing',canInstall:true})
 let owner='fail',posts=0
 const {module}=fixture(async(url,options={})=>{
  if(options.method==='POST'){posts++;throw Error('lost')}
  if(url==='/api/local-harness-preferences'){
   if(owner==='fail')throw Error('private owner transport')
   return connectionResponse({...preferenceSnapshot(data),revision:owner==='mismatch'?'b'.repeat(64):data.revision})
  }
  return connectionResponse(data)
 })
 const actions=module.createConnectionActions()
 await assert.rejects(actions.configure('codex'),/unknown/)
 for(const mode of ['fail','mismatch']){
  owner=mode;await assert.rejects(actions.load(true))
  assert.equal(actions.getSnapshot().status,'unknown')
  await assert.rejects(actions.configure('codex'),/Refresh/);assert.equal(posts,1)
 }
 owner='matching';await actions.load(true);assert.equal(actions.getSnapshot().status,'ready')
})

test('reset-order null operation is valid and blocks every mutation without synthesizing a Harness',async()=>{
 const data={...connectionSnapshot({id:'codex',status:'configured',canInstall:false}),operation:{action:'reset-order',harness:null}}
 const {module}=fixture(async()=>connectionResponse(data))
 assert.equal(module.validConnections(data),true);assert.equal(module.validPreferences(preferenceSnapshot(data)),true)
 const actions=module.createConnectionActions();await actions.load()
 assert.equal(actions.getSnapshot().status,'busy');assert.equal(actions.getSnapshot().harnessId,null)
 await assert.rejects(actions.mutate({action:'reset-order',confirmReload:true},true),/already running/)
})

test('preference writes refuse a revision changed during detection, preserve confirmed data and never send the stale path',async()=>{
 let current=connectionSnapshot({id:'codex',status:'configured',canInstall:false}),posts=0
 const {module}=fixture(async(url,options={})=>{
  if(options.method==='POST'){posts++;throw Error('unexpected')}
  return connectionResponse(url==='/api/local-harness-preferences'?preferenceSnapshot(current):current)
 })
 const actions=module.createConnectionActions();await actions.load(true,undefined,true)
 current={...current,revision:'b'.repeat(64),generation:'new'}
 await assert.rejects(actions.mutate({action:'set-launch',harness:'codex',changes:{cliEntry:'/stale'},confirmReload:true},true),/conflict/)
 assert.equal(posts,0);assert.equal(actions.getSnapshot().error,'conflict')
 await assert.rejects(actions.mutate({action:'reset-order',confirmReload:true},true),/Refresh/)
 await actions.load(true,undefined,true);assert.equal(actions.getSnapshot().error,null)
})

test('a known update failure preserves the last confirmed installation and never claims applied',async()=>{
 const data=connectionSnapshot({id:'codex',status:'configured',canInstall:false,canUpdate:true,version:'1.0.0'})
 const {module}=fixture(async(_url,options={})=>connectionResponse(options.method==='POST'?{error:{code:'command-failed'}}:data,options.method==='POST'?503:200))
 const actions=module.createConnectionActions();await assert.rejects(actions.mutate({action:'update',harness:'codex'}),/command-failed/)
 assert.equal(actions.getSnapshot().status,'error');assert.equal(actions.getSnapshot().data.items[0].version,'1.0.0')
})

test('installation progress coalesces plain reads and allows a separately confirmed display write without changing generation',async()=>{
 const post=deferred(),progress=deferred(),calls=[]
 let data=connectionSnapshot({id:'codex',status:'missing',canInstall:true}),held=false
 const {module}=fixture(async(url,options={})=>{
  calls.push({url,options})
  if(options.method==='POST'){
   const body=JSON.parse(options.body)
   if(url==='/api/local-harness-connections'){
    held=true;data={...data,operation:{harness:'codex',action:'install',phase:'downloading',startedAt:1}}
    return post.promise
   }
   assert.equal(body.action,'move');assert.equal(body.confirmReload,undefined)
   data={...data,revision:'b'.repeat(64),display:{items:[{id:'claude',section:'main'},{id:'codex',section:'more'}]}}
   return connectionResponse({...preferenceSnapshot(data),status:'applied'})
  }
  if(url==='/api/local-harness-preferences')return connectionResponse(preferenceSnapshot(data))
  if(held){held=false;return progress.promise}
  return connectionResponse(data)
 })
 const actions=module.createConnectionActions(),install=actions.configure('codex');await tick()
 const first=actions.inspectOperation(),second=actions.inspectOperation()
 assert.equal(calls.filter(row=>row.url==='/api/local-harness-connections'&&!row.options.method).length,1)
 progress.resolve(connectionResponse(data));await Promise.all([first,second])
 assert.equal(actions.getSnapshot().operation.phase,'downloading')
 await actions.mutate({action:'move',harness:'codex',section:'more',beforeHarness:null},true)
 assert.equal(actions.getSnapshot().status,'working')
 assert.equal(actions.getSnapshot().data.generation,'generation-1')
 assert.equal(actions.getSnapshot().data.display.items[1].section,'more')
 assert.equal(actions.getSnapshot().operation.phase,'downloading')
 await assert.rejects(actions.configure('codex'),/already running/)
 const item={...data.items[0],status:'configured',canInstall:false,version:'1.0.0'}
 data={...data,operation:null,revision:'c'.repeat(64),generation:'generation-2',items:[item,data.items[1]],
  lastOperation:{harness:'codex',action:'install',phase:'configuring',status:'succeeded'}}
 post.resolve(connectionResponse({status:'applied',revision:data.revision,generation:data.generation,item}))
 assert.equal((await install).kind,'configured')
 assert.equal(actions.getSnapshot().status,'ready')
 assert.equal(actions.getSnapshot().lastOperation.status,'succeeded')
 assert.equal(actions.getSnapshot().data.display.items[1].section,'more')
 assert.equal(calls.filter(row=>row.options.method==='POST').length,2)
})

test('check-updates accepts a missing CLI, uses no native refresh and never configures or installs it',async()=>{
 const calls=[]
 let data=connectionSnapshot({id:'codex',status:'missing',canInstall:true,
  actions:{'check-updates':{available:true}},versionState:'unchecked',latestVersion:null})
 const {module}=fixture(async(url,options={})=>{
  calls.push({url,options})
  if(options.method==='POST'){
   assert.equal(JSON.parse(options.body).action,'check-updates')
   data={...data,items:[{...data.items[0],versionState:'checked',latestVersion:'2.0.0',updateAvailable:false},data.items[1]]}
   return connectionResponse({status:'applied',revision:data.revision,generation:data.generation,item:data.items[0]})
  }
  return connectionResponse(url==='/api/local-harness-preferences'?preferenceSnapshot(data):data)
 })
 const actions=module.createConnectionActions()
 assert.equal((await actions.mutate({action:'check-updates',harness:'codex'})).kind,'checked')
 assert.equal(actions.getSnapshot().data.items[0].status,'missing')
 assert.equal(actions.getSnapshot().data.items[0].versionState,'checked')
 assert.equal(calls.some(row=>row.url.includes('refresh=')),false)
 assert.equal(calls.filter(row=>row.options.method==='POST').length,1)
})

test('action capabilities override legacy booleans in both Picker and owner writes, and existing CLIs never install',async()=>{
 for(const item of [
  {id:'codex',status:'missing',canInstall:true,actions:{install:{available:false}}},
  {id:'codex',status:'found',canInstall:true,actions:{install:{available:true},configure:{available:false}}},
  {id:'codex',status:'configured',canInstall:true,actions:{install:{available:true}}},
 ]){
  const data=connectionSnapshot(item),calls=[]
  const {module}=fixture(async(url,options={})=>{calls.push(options);return connectionResponse(data)})
  const actions=module.createConnectionActions()
  assert.equal((await actions.mutate({action:'install',harness:'codex'})).kind,'diagnostics')
  assert.equal(calls.some(row=>row.method==='POST'),false)
  assert.equal(module.connectionActionView({id:'codex',available:false},{status:'ready',data}).mode,'diagnostics')
 }
})

test('a late progress read cannot replace a completed installation or its confirmed order',async()=>{
 const post=deferred(),late=deferred()
 let data=connectionSnapshot({id:'codex',status:'missing',canInstall:true}),hold=false
 const {module}=fixture(async(url,options={})=>{
  if(options.method==='POST'){hold=true;return post.promise}
  if(url==='/api/local-harness-preferences')return connectionResponse(preferenceSnapshot(data))
  if(hold){hold=false;return late.promise}
  return connectionResponse(data)
 })
 const actions=module.createConnectionActions(),install=actions.configure('codex');await tick()
 const old={...data,operation:{harness:'codex',action:'install',phase:'downloading'}}
 const pending=actions.inspectOperation()
 const item={...data.items[0],status:'configured',canInstall:false}
 data={...data,revision:'b'.repeat(64),generation:'new',items:[item,data.items[1]]}
 post.resolve(connectionResponse({status:'applied',revision:data.revision,generation:data.generation,item}))
 await install
 late.resolve(connectionResponse(old));await pending
 assert.equal(actions.getSnapshot().status,'ready')
 assert.equal(actions.getSnapshot().operation,null)
 assert.equal(actions.getSnapshot().data.generation,'new')
})

test('a known install failure clears the operation cached by concurrent sorting so retry is possible',async()=>{
 const post=deferred()
 let data=connectionSnapshot({id:'codex',status:'missing',canInstall:true})
 const {module}=fixture(async(url,options={})=>{
  if(options.method==='POST'){
   if(url==='/api/local-harness-connections')return post.promise
   return connectionResponse({...preferenceSnapshot(data),status:'applied'})
  }
  return connectionResponse(url==='/api/local-harness-preferences'?preferenceSnapshot(data):data)
 })
 const actions=module.createConnectionActions(),install=actions.configure('codex');await tick()
 data={...data,operation:{harness:'codex',action:'install',phase:'verifying'}}
 await actions.mutate({action:'move',harness:'codex',section:'more',beforeHarness:null},true)
 assert.equal(actions.getSnapshot().data.operation.action,'install')
 post.resolve(connectionResponse({error:{code:'checksum-mismatch'}},503))
 await assert.rejects(install,/checksum-mismatch/)
 assert.equal(actions.getSnapshot().status,'error')
 assert.equal(actions.getSnapshot().data.operation,null)
 assert.equal(actions.getSnapshot().preferences.operation,null)
 assert.equal(actions.getSnapshot().operation,null)
})

test('display verification arriving after an install failure reads the new owner state instead of restoring a busy snapshot',async()=>{
 const installPost=deferred(),lateOwner=deferred()
 let data=connectionSnapshot({id:'codex',status:'missing',canInstall:true}),displayPosted=false,ownerHeld=false
 const {module}=fixture(async(url,options={})=>{
  if(options.method==='POST'){
   if(url==='/api/local-harness-connections')return installPost.promise
   displayPosted=true;return connectionResponse({...preferenceSnapshot(data),status:'applied'})
  }
  if(url==='/api/local-harness-preferences'&&displayPosted&&!ownerHeld){ownerHeld=true;return lateOwner.promise}
  return connectionResponse(url==='/api/local-harness-preferences'?preferenceSnapshot(data):data)
 })
 const actions=module.createConnectionActions(),install=actions.configure('codex');await tick()
 data={...data,operation:{harness:'codex',action:'install',phase:'verifying'}}
 const display=actions.mutate({action:'move',harness:'codex',section:'more',beforeHarness:null},true);await tick()
 assert.equal(ownerHeld,true)
 data={...data,operation:null,lastOperation:{harness:'codex',action:'install',status:'failed',error:{code:'checksum-mismatch'}}}
 installPost.resolve(connectionResponse({error:{code:'checksum-mismatch'}},503));await assert.rejects(install,/checksum-mismatch/)
 lateOwner.resolve(connectionResponse(preferenceSnapshot(data)));await display
 assert.equal(actions.getSnapshot().data.operation,null)
 assert.equal(actions.getSnapshot().status,'ready')
 assert.equal(actions.getSnapshot().lastOperation.error.code,'checksum-mismatch')
})

test('General writes never inherit install identity or permit display writes and polling while the configuration is pending',async()=>{
 const data=connectionSnapshot({id:'codex',status:'configured',canInstall:false}),calls=[]
 const {module}=fixture(async(url)=>{calls.push(url);return connectionResponse(data)})
 const actions=module.createConnectionActions();await actions.load()
 const finish=actions.claimOwnerWrite()
 assert.equal(actions.getSnapshot().action,null)
 await assert.rejects(actions.mutate({action:'reset-order'},true),/already running/)
 await actions.inspectOperation()
 assert.deepEqual(calls,['/api/local-harness-connections'])
 finish('known')
})

test('display preflight failure is visible, sends no write and does not mark an unsubmitted operation unknown',async()=>{
 const data=connectionSnapshot({id:'codex',status:'configured',canInstall:false}),calls=[]
 const {module}=fixture(async(url,options={})=>{
  calls.push({url,options})
  if(url==='/api/local-harness-preferences')throw Error('private owner failure')
  return connectionResponse(data)
 })
 const actions=module.createConnectionActions();await actions.load()
 await assert.rejects(actions.mutate({action:'reset-order'},true),/private owner failure/)
 assert.equal(actions.getSnapshot().error,'inspection-failed')
 assert.equal(actions.getSnapshot().status,'ready')
 assert.equal(calls.some(row=>row.options.method==='POST'),false)
 assert.doesNotMatch(actions.getSnapshot().error,/private/)
})

test('General owner writes share the connection transaction and leave unknown blocked until both views reconcile',async()=>{
 const data=connectionSnapshot({id:'codex',status:'found',canInstall:false}),calls=[]
 const {module}=fixture(async(url,options={})=>{
  calls.push({url,options});return connectionResponse(url==='/api/local-harness-preferences'?preferenceSnapshot(data):data)
 })
 const actions=module.createConnectionActions(),finish=actions.claimOwnerWrite()
 assert.equal(typeof finish,'function');assert.equal(actions.claimOwnerWrite(),null)
 await assert.rejects(actions.configure('codex'),/already running/)
 await actions.load(true);assert.equal(calls.length,0)
 finish();finish('known');assert.equal(actions.getSnapshot().status,'unknown')
 await assert.rejects(actions.configure('codex'),/Refresh/)
 await actions.load(true);assert.deepEqual(calls.map(row=>row.url),['/api/local-harness-connections?refresh=1','/api/local-harness-preferences'])
 assert.equal(actions.getSnapshot().status,'ready')
 const complete=actions.claimOwnerWrite();complete('known');assert.equal(actions.getSnapshot().status,'idle')
})

test('a late GET begun before an owner write cannot overwrite or unblock the new state',async()=>{
 const pending=deferred(),data=connectionSnapshot({id:'codex',status:'configured',canInstall:false})
 let first=true
 const {module}=fixture(async()=>{if(first){first=false;return pending.promise}return connectionResponse(data)})
 const actions=module.createConnectionActions(),read=actions.load(true),finish=actions.claimOwnerWrite()
 finish();pending.resolve(connectionResponse(data));await read
 assert.equal(actions.getSnapshot().status,'unknown');assert.equal(actions.getSnapshot().data,null)
 await assert.rejects(actions.configure('codex'),/Refresh/)
})

test('Picker shares confirmed Main/More order while keeping native selectable and unknown availability disabled',()=>{
 const {module}=fixture(undefined,undefined,[true,true])
 const ids=['claude','qwen-code','codex','kimi-code']
 const data={...connectionSnapshot({id:'codex',status:'configured',canInstall:false}),
  display:{items:ids.map(id=>({id,section:id==='kimi-code'?'more':'main'}))}}
 const host={session:{id:'parent',harnessId:'native',presetId:'default'},harnesses:[
  {id:'native',name:'DeepSeek Harness',available:true,presets:[{id:'default',name:'DeepSeek Harness'}]},
  ...['codex','claude','qwen-code','kimi-code'].map(id=>({id,name:id,available:id==='qwen-code'?undefined:id!=='kimi-code',
   presets:[{id:`local-harness/${id}`,name:id}]})),
 ]}
 const state=observable({status:'ready',host}),directory={getSnapshot:state.getSnapshot,subscribe:state.subscribe,
  connections:{getSnapshot:()=>({status:'ready',data}),subscribe:()=>()=>{}},load:async()=>{},startHarness(){}}
 const tree=module.HarnessControl({directory,binding:{},compact:true,t:key=>key,resolveText:value=>value})
 const rows=[]
 const walk=node=>{if(node?.props?.role==='menuitemradio')rows.push(node);for(const child of node?.children||[])if(typeof child==='object')walk(child)}
 walk(tree)
 assert.deepEqual(rows.map(row=>row.children[1].children[0].children[0]),['DeepSeek Harness',...ids])
 assert.equal(rows[0].props.disabled,false);assert.equal(rows[2].props.disabled,true);assert.equal(rows[4].props.disabled,true)
 assert.ok(find(tree,node=>node.props['aria-expanded']===true&&node.props.role==='menuitem'))
})

test('display parsing fails closed without Host items and rejects duplicate IDs or invalid owner entry indices',()=>{
 const {module}=fixture(),data=connectionSnapshot({id:'codex',status:'configured',canInstall:false})
 assert.equal(module.validConnections({...data,display:undefined}),false)
 assert.equal(module.validConnections({...data,display:{items:[{id:'codex',section:'main'},{id:'codex',section:'main'}]}}),false)
 const prefs=preferenceSnapshot(data);prefs.launchSettings[0].entryIndex=3
 assert.equal(module.validPreferences(prefs),false)
 assert.deepEqual(plain(module.connectionDisplayItems(null)),[])
 const targets=module.mentionTargets([{id:'qwen-code',presets:[{id:'local-harness/qwen-code'}]}],'',value=>value)
 assert.deepEqual(plain(targets),[])
})

test('same-ID Harness switches rebind staged draft attachments through the version-sensitive adapter', async () => {
  const created = []
  const resolved = []
  const open = []
  const attached = []
  const files = [{ name: 'one.txt' }, { name: 'two.png' }]
  const binding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const ctx = {
    conversation: {
      resolveDraftAttachments(ids) { resolved.push(ids); return ids.map((_, index) => ({ file: files[index] })) },
      createDrafts(sessionId, received, uploadImages) { created.push({ sessionId, files: received, uploadImages }); return [{ id: 'new-1' }, { id: 'new-2' }] },
      releaseDraftAttachments(items) { attached.push(['release', items]) },
    },
    uiWorkspace: { async openSession(sessionId) { open.push(sessionId); await tick(); } },
    sessions: { binding: () => binding },
  }
  const { module } = fixture()
  const adapter = module.createDraftRebinder(ctx)
  assert.equal(adapter.supported, true)
  const receipt = await adapter.capture('one', { attachmentIds: ['file-1', '', 'file-2', 42] })
  const restoring = adapter.restore(receipt)
  await tick()
  await adapter.complete('one', binding, { attachmentIds: [] }, { addAttachments(ids) { attached.push(ids); return true } })
  await restoring
  assert.deepEqual(plain(receipt), { sessionId: 'one', files: [{ name: 'one.txt' }, { name: 'two.png' }] })
  assert.deepEqual(open, ['one'])
  assert.deepEqual(resolved, [['file-1', 'file-2'], []])
  assert.deepEqual(created, [{ sessionId: 'one', files, uploadImages: true }])
  assert.deepEqual(attached, [['new-1', 'new-2']])
})

test('attachment restoration signals the mounted input after Session reopening completes', async () => {
  const gate = deferred()
  const added = []
  const binding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const { module } = fixture()
  const adapter = module.createDraftRebinder({
    conversation: {
      resolveDraftAttachments: () => [], createDrafts: () => [{ id: 'restored' }], releaseDraftAttachments() {},
    },
    uiWorkspace: { openSession: () => gate.promise },
    sessions: { binding: () => binding },
  })
  let completion
  const unsubscribe = adapter.subscribeRestore(() => {
    completion = adapter.complete('one', binding, { attachmentIds: [] }, {
      addAttachments(ids) { added.push(ids); return true },
    })
  })
  const restoring = adapter.restore({ sessionId: 'one', files: [{ name: 'one.txt' }] })
  assert.equal(adapter.getRestoreVersion(), 0)
  assert.equal(adapter.complete('one', binding, { attachmentIds: [] }, {}), false)
  gate.resolve()
  await tick()
  await completion
  await restoring
  unsubscribe()
  assert.equal(adapter.getRestoreVersion(), 1)
  assert.deepEqual(added, [['restored']])
})

test('attachment restoration does not duplicate files already held by the reopened input', async () => {
  const file = { name: 'one.txt' }
  const binding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const { module } = fixture()
  let creates = 0
  let adds = 0
  const adapter = module.createDraftRebinder({
    conversation: {
      resolveDraftAttachments: ids => ids.map(() => ({ file })),
      createDrafts() { creates++; return [{ id: 'duplicate' }] },
      releaseDraftAttachments() {},
    },
    uiWorkspace: { openSession() {} },
    sessions: { binding: () => binding },
  })
  const restoring = adapter.restore({ sessionId: 'one', files: [file] })
  await tick()
  await adapter.complete('one', binding, { attachmentIds: ['existing'] }, {
    addAttachments() { adds++; return true },
  })
  await restoring
  assert.equal(creates, 0)
  assert.equal(adds, 0)
})

test('same-ID switches reopen an empty draft Session without waiting for an attachment scope', async () => {
  const opened = []
  const { module } = fixture()
  const binding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const adapter = module.createDraftRebinder({
    conversation: {
      resolveDraftAttachments: () => [], createDrafts: () => assert.fail('should not create drafts'), releaseDraftAttachments() {},
    },
    uiWorkspace: { async openSession(id) { opened.push(id) } },
    sessions: { binding: () => binding },
  })
  const restoring = adapter.restore(await adapter.capture('one', { attachmentIds: [] }))
  await restoring
  assert.deepEqual(opened, ['one'])
})

test('asynchronous Session open failures reject draft restoration immediately', async () => {
  const { module } = fixture()
  const adapter = module.createDraftRebinder({
    conversation: { resolveDraftAttachments: () => [], createDrafts: () => [], releaseDraftAttachments() {} },
    uiWorkspace: { async openSession() { throw new Error('Session open failed') } },
  })
  await assert.rejects(adapter.restore({ sessionId: 'one', files: [] }), /Session open failed/)
})

test('attachment insertion errors release recreated drafts and reject restoration', async () => {
  const released = []
  const binding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const created = [{ id: 'new-1' }]
  const { module } = fixture()
  const adapter = module.createDraftRebinder({
    conversation: {
      resolveDraftAttachments: () => [], createDrafts: () => created,
      releaseDraftAttachments(items) { released.push(items) },
    },
    uiWorkspace: { openSession() {} },
    sessions: { binding: () => binding },
  })
  const restoring = adapter.restore({ sessionId: 'one', files: [{ name: 'one.txt' }] })
  await tick()
  await assert.rejects(adapter.complete('one', binding, { attachmentIds: [] }, {
    addAttachments() { throw new Error('Attachment insertion failed') },
  }), /Attachment insertion failed/)
  await assert.rejects(restoring, /Attachment insertion failed/)
  assert.deepEqual(released, [created])
})

test('stale input bindings cannot complete a pending draft restoration', async () => {
  const { module } = fixture()
  const binding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const otherBinding = { session: { getSnapshot: () => ({ subagent: null }) } }
  const adapter = module.createDraftRebinder({
    conversation: { resolveDraftAttachments: () => [], createDrafts: () => [{ id: 'new-1' }], releaseDraftAttachments() {} },
    uiWorkspace: { openSession() {} },
    sessions: { binding: () => binding },
  })
  const restoring = adapter.restore({ sessionId: 'one', files: [{ name: 'one.txt' }] })
  await tick()
  assert.equal(adapter.complete('one', otherBinding, { attachmentIds: [] }, {}), false)
  await adapter.complete('one', binding, { attachmentIds: [] }, { addAttachments: () => true })
  await restoring
})

test('switch capture failures leave the directory ready instead of stuck selecting', async () => {
  const { module } = fixture()
  const bound = binding()
  const directory = new module.WorkbenchDirectory({
    sessionId: 'one', binding: bound, remote: { selectModel: async () => ({ ok: true }) },
    request: async input => input.action ? snapshot('fixture') : snapshot(),
    loadCatalog: async () => nativeCatalog,
    draftRebinder: { capture: async () => { throw new Error('draft inspection unavailable') } },
  })
  await directory.load()
  await assert.rejects(directory.selectHarness('fixture', 'local-harness/fixture'), /draft inspection unavailable/)
  assert.equal(directory.getSnapshot().status, 'error')
  assert.equal(directory.getSnapshot().pending, null)
})

test('same-ID switch reopens the Session for an empty draft', async () => {
  const { module } = fixture()
  const bound = binding()
  const restores = []
  const directory = new module.WorkbenchDirectory({
    sessionId: 'one', binding: bound, remote: { selectModel: async () => ({ ok: true }) },
    request: async input => input.action ? snapshot('fixture') : snapshot(),
    loadCatalog: async () => externalCatalog,
    draftRebinder: {
      async capture(sessionId) { return { sessionId, attachmentIds: [] } },
      async restore(receipt) { restores.push(receipt) },
    },
  })
  await directory.load()
  await directory.selectHarness('fixture', 'local-harness/fixture')
  assert.deepEqual(restores, [{ sessionId: 'one', attachmentIds: [] }])
})

test('attachment rebind fails closed when the internal DSH method is missing', async () => {
  const { module } = fixture()
  const adapter = module.createDraftRebinder({
    conversation: {}, uiWorkspace: { openSession: async () => {} },
  })
  assert.equal(adapter.supported, false)
  await assert.rejects(adapter.capture('one', { attachmentIds: ['file-1'] }), /draft rebinding is unavailable/)
  await assert.rejects(adapter.restore({ sessionId: 'one', attachmentIds: ['file-1'] }), /attachment rebind is unavailable/)
})

test('draft rebinding refuses to switch when the current DSH input hook is unavailable', async () => {
  const { module } = fixture()
  const adapter = module.createDraftRebinder({
    conversation: { resolveDraftAttachments: () => [], createDrafts: () => [], releaseDraftAttachments() {} },
    uiWorkspace: { openSession: async () => {} },
    sessions: { binding: () => ({ session: { getSnapshot: () => ({ subagent: null }) } }) },
  })
  assert.equal(adapter.supported, true)
  await assert.rejects(adapter.capture('one'), /input state is unavailable/)
})

test('unavailable models, drivers, and unsupported efforts reject without mutation', async () => {
  const f = directoryFixture()
  await f.directory.load()
  await assert.rejects(f.directory.selectHarness('missing'), /Driver unavailable/)
  await assert.rejects(f.directory.selectModel({ provider: 'native-test', model: 'unavailable' }), /unavailable/)
  await assert.rejects(f.directory.selectModel({ provider: 'native-test', model: 'first', reasoningEffort: 'high' }), /Thinking effort/)
  await assert.rejects(f.directory.selectModel({ provider: 'native-test', model: 'second', reasoningEffort: 'invented' }), /Thinking effort/)
  assert.equal(f.remoteCalls.length, 0)
  const empty = directoryFixture({ host: snapshot('fixture', { models: { groups: [] } }) })
  await empty.directory.load()
  await assert.rejects(empty.directory.selectModel({ provider: 'fixture', model: 'echo' }), /capabilities/)
})

test('a turn starting in the bound session immediately disables Harness switching', async () => {
  const f = directoryFixture()
  await f.directory.load()
  f.bound.session.set({ blank: false })
  assert.equal(f.directory.getSnapshot().host.session.canSwitch, false)
  await assert.rejects(f.directory.selectHarness('fixture', 'local-harness/fixture'), /first message/)
})

test('stale reads cannot replace a newer Harness response', async () => {
  const old = deferred()
  let reads = 0
  const f = directoryFixture({ request: () => ++reads === 1 ? old.promise : snapshot('fixture') })
  const first = f.directory.load()
  await f.directory.load(true)
  old.resolve(snapshot())
  await first
  assert.equal(f.directory.getSnapshot().host.session.harnessId, 'fixture')
  assert.equal(f.calls[0].signal.aborted, true)
})

test('pending mutation rejects a second selection and reconnect verifies the committed state', async () => {
  const write = deferred()
  let host = snapshot()
  const f = directoryFixture({ request: async input => {
    if (input.action) { await write.promise; host = snapshot('fixture') }
    return host
  } })
  await f.directory.load()
  const selection = f.directory.selectHarness('fixture', 'local-harness/fixture')
  await tick()
  await assert.rejects(f.directory.selectHarness('native', 'default'), /Refresh/)
  f.directory.reset()
  const reconnect = f.directory.load(true)
  write.resolve()
  await selection
  await reconnect
  assert.equal(f.directory.getSnapshot().status, 'ready')
  assert.equal(f.directory.getSnapshot().host.session.harnessId, 'fixture')
})

test('a definitive refusal preserves selection and an unknown outcome requires a refresh', async () => {
  const refused = directoryFixture({ remote: async () => ({ ok: false, error: { code: 'session/writer-held', message: 'Busy' } }) })
  await refused.directory.load()
  await assert.rejects(refused.directory.selectModel({ provider: 'native-test', model: 'second' }), /writer-held/)
  assert.equal(refused.directory.getSnapshot().current.model, 'first')
  assert.equal(refused.directory.getSnapshot().status, 'ready')
  const unknown = directoryFixture({ request: input => { if (input.action) throw new Error('Connection lost'); return snapshot() } })
  await unknown.directory.load()
  await assert.rejects(unknown.directory.selectHarness('fixture', 'local-harness/fixture'), /Connection lost/)
  assert.equal(unknown.directory.getSnapshot().unknown, true)
  await assert.rejects(unknown.directory.selectHarness('fixture', 'local-harness/fixture'), /Refresh/)
  await unknown.directory.load(true)
  assert.equal(unknown.directory.getSnapshot().unknown, false)
})

test('dispose detaches projection subscriptions and drops late read results', async () => {
  const pending = deferred()
  const f = directoryFixture({ request: () => pending.promise })
  const load = f.directory.load()
  assert.equal(f.bound.projection.size, 1)
  f.directory.dispose()
  const before = f.directory.getSnapshot()
  pending.resolve(snapshot())
  await load
  f.bound.projection.set({ next: { provider: 'native-test', model: 'second' } })
  assert.equal(f.directory.getSnapshot(), before)
  assert.equal(f.bound.projection.size, 0)
  assert.equal(f.bound.session.size, 0)
  await assert.rejects(f.directory.load(), /Session closed/)
})

test('catalog refresh cannot publish the previous Host generation', async () => {
  const { module } = fixture()
  const f = context()
  const first = deferred()
  let calls = 0
  const freshCatalog = { ...nativeCatalog, groups: [{ id: 'fresh-test', models: [{ id: 'fresh' }] }] }
  f.ctx.remote.session.modelCatalog = () => ++calls === 1 ? first.promise : Promise.resolve({ ok: true, value: freshCatalog })
  const resolver = module.createDirectories(f.ctx, async () => snapshot())
  const directory = resolver.forSession('one')
  const oldLoad = directory.load()
  await tick()
  resolver.refresh(true)
  await tick()
  first.resolve({ ok: true, value: nativeCatalog })
  await oldLoad
  assert.equal(directory.getSnapshot().groups[0].id, 'fresh-test')
  assert.equal(resolver.forSession('one'), directory)
  f.closeSession()
  assert.equal(directory.disposed, true)
})

test('module registers native seats and /model over one directory and disposes them', async () => {
  const f = context()
  const { module, windowEvents } = fixture()
  assert.deepEqual([...module.inject].sort(), ['commandUi', 'conversation', 'locale', 'remote', 'remote.session', 'sessions', 'slots', 'uiConversation', 'uiWorkspace'].sort())
  module.apply(f.ctx)
  assert.deepEqual([...f.registrations.keys()].sort(), ['conversation.hero.agentPreset', 'conversation.input.model', 'conversation.input.overlay', 'conversation.session.header.actions', 'conversation.view', 'sidebar.session.row.trailing'])
  assert.equal(f.locale.zh.model, '模型')
  assert.equal(f.locale.en.delegateTo, 'Delegate to Harness')
  const seat = f.registrations.get('conversation.input.model')
  const overlay = f.registrations.get('conversation.input.overlay')
  const hero = f.registrations.get('conversation.hero.agentPreset')
  const sidebar = f.registrations.get('sidebar.session.row.trailing')
  const props = seat.options.inject('one')
  assert.equal(hero.options.inject('one').directory, props.directory)
  assert.equal(seat.options.inject('missing').directory, null)
  assert.equal(overlay.options.id, 'harness-delegation-mention')
  assert.equal(typeof sidebar.component, 'function')
  const command = f.commands.get('model')
  assert.equal(command.available({ sessionId: 'child' }), false)
  const options = await command.ui.options({ sessionId: 'one' })
  assert.equal(options.length, 2)
  assert.equal(props.directory.getSnapshot().status, 'ready')
  const rendered = seat.component({ ...props, owner: undefined })
  const modelControl = rendered.children[0].type(rendered.children[0].props)
  const harnessControl = rendered.children[2].type(rendered.children[2].props)
  assert.ok(find(modelControl, node => node.type === 'button' && node.props['aria-label'] === 'Model: First'))
  assert.ok(find(harnessControl, node => node.type === 'button' && node.props['aria-label'] === 'New CLI conversation'))
  assert.ok(windowEvents.has('focus'))
  f.closeSession()
  f.cleanup()
  assert.equal(f.registrations.size, 0)
  assert.equal(f.commands.size, 0)
  assert.equal(f.locale, null)
  assert.equal(windowEvents.size, 0)
})

test('File Changes view binds a Session target and loads diffs only on demand', async () => {
  const fileId = 'a'.repeat(64)
  const summary = {
    sessionId: 'one', harnessId: 'codex', truncated: false,
    turns: [{ turn: 2, updatedAtMs: 123, status: 'completed', files: [
      { fileId, path: 'src/app.js', kind: 'update', status: 'completed', itemCount: 1 },
    ] }],
  }
  const detail = {
    sessionId: 'one', harnessId: 'codex', turn: 2, fileId,
    items: [{ itemId: 'file-change-1', status: 'completed', files: [
      { path: 'src/app.js', kind: 'update', diff: '--- a/src/app.js\n+++ b/src/app.js\n-old\n+new' },
    ] }],
  }
  const calls = []
  const { module } = fixture(async (url, options) => {
    calls.push({ url, options })
    const view = new URL(url, 'http://localhost').searchParams.get('view')
    return { ok: true, status: 200, json: async () => view === 'file-changes' ? summary : detail }
  })
  const f = context()
  module.apply(f.ctx)
  const targetId = 'local-harness-file-changes'
  assert.deepEqual([...f.viewRegistrations.keys()], [targetId])
  assert.deepEqual(plain(f.viewRegistrations.get(targetId).create().empty), { fileChanges: [] })
  const view = f.registrations.get('conversation.view')
  assert.ok(view)
  assert.equal(view.options.id, targetId)
  assert.equal(view.options.order, 45)

  const injected = view.options.inject('one')
  const target = f.targetBindings.get(`one:${targetId}`)
  assert.deepEqual(plain(injected.hooks.fileChanges.getSnapshot()), { fileChanges: [] })
  assert.equal(target.size, 0)
  injected.directory.start()
  await tick()
  assert.equal(calls[0].url, '/api/local-harness/workbench?sessionId=one&view=file-changes')
  assert.equal(calls[0].options.credentials, 'same-origin')
  assert.deepEqual(plain(injected.directory.getSnapshot().data), summary)
  assert.equal(calls.length, 1)

  const loaded = await injected.directory.loadFile(2, fileId)
  assert.deepEqual(plain(loaded), detail)
  assert.equal(calls[1].url, `/api/local-harness/workbench?sessionId=one&view=file-change&turn=2&fileId=${fileId}`)
  assert.equal(calls[1].options.credentials, 'same-origin')
  injected.directory.stop()
  f.cleanup()
  assert.equal(f.viewRegistrations.size, 0)
})

test('composer mention menu filters live targets, shows Harness identity, and inserts a stable carrier', () => {
  const f = mentionFixture({ draft: 'Please review #cl' })
  const row = f.rows()[0]
  assert.ok(row)
  assert.equal(f.tree.props.hidden, false)
  assert.equal(row.props['aria-label'], 'delegateTo: Claude Code')
  assert.equal(row.children[0].props.harnessId, 'claude')
  let mouseDownPrevented = false
  row.props.onMouseDown({ button: 0, preventDefault() { mouseDownPrevented = true } })
  assert.equal(mouseDownPrevented, true)
  assert.equal(f.document.activeElement, f.editor)
  row.props.onClick()
  f.render()
  assert.equal(f.edits.length, 1)
  assert.equal(f.edits[0].value, '[@Claude Code](dsh-harness://delegate.claude) ')
  assert.deepEqual(plain(f.edits[0].span), { start: 14, end: 17, draftRev: 4 })
  assert.equal(f.tree.props.hidden, true)
  assert.deepEqual(f.module.mentionTargets(f.host.harnesses, '', value => value.text ?? value.key).map(item => item.harnessId), ['codex', 'claude'])
  f.unmount()
})

test('mention keyboard wraps choices and captures Enter before the composer can submit', () => {
  const f = mentionFixture()
  assert.equal(f.rows()[0].props['aria-selected'], true)
  assert.equal(f.windowListeners.get('keydown')[0].capture, true)
  const up = f.key('ArrowUp')
  assert.equal(up.defaultPrevented, true)
  assert.equal(up.immediatePropagationStopped, true)
  assert.equal(f.rows()[1].props['aria-selected'], true)
  f.key('ArrowDown')
  assert.equal(f.rows()[0].props['aria-selected'], true)
  f.key('ArrowDown')
  const enter = f.key('Enter')
  assert.equal(enter.defaultPrevented, true)
  assert.equal(enter.immediatePropagationStopped, true)
  assert.equal(f.edits.length, 1)
  assert.equal(f.edits[0].value, '[@Claude Code](dsh-harness://delegate.claude) ')
  assert.equal(f.document.activeElement, f.editor)
  assert.equal(f.tree.props.hidden, true)
  assert.equal(f.key('Enter').defaultPrevented, false)
  assert.ok(f.scrolled >= 3)
  f.unmount()
})

test('mention Escape closes an unchanged token and query edits reopen at the first match', () => {
  const f = mentionFixture()
  f.key('ArrowDown')
  const escape = f.key('Escape')
  assert.equal(escape.defaultPrevented, true)
  assert.equal(f.tree.props.hidden, true)
  assert.equal(f.input.draft, '#')
  assert.equal(f.edits.length, 0)
  f.render()
  assert.equal(f.tree.props.hidden, true)
  assert.equal(f.key('Enter').defaultPrevented, false)
  f.setInput({ draft: '#c', draftRev: 5 })
  assert.equal(f.tree.props.hidden, false)
  assert.equal(f.rows()[0].props['aria-selected'], true)
  const tab = f.key('Tab')
  assert.equal(tab.defaultPrevented, true)
  assert.equal(f.edits[0].value, '[@Codex](dsh-harness://delegate.codex) ')
  f.unmount()
})

test('mention IME candidate keys pass through, including Safari composition endings', () => {
  const f = mentionFixture({ draft: '#cl' })
  for (const fields of [{ isComposing: true }, { keyCode: 229 }]) {
    assert.equal(f.key('Enter', fields).defaultPrevented, false)
    assert.equal(f.key('Escape', fields).defaultPrevented, false)
  }
  f.fire(f.editorChild, 'compositionstart')
  assert.equal(f.tree.props.hidden, true)
  assert.equal(f.key('Enter').defaultPrevented, false)
  f.setInput({ draft: '#中文', draftRev: 5 })
  assert.equal(f.tree.props.hidden, true)
  f.setInput({ draft: '#cl', draftRev: 6 })
  f.fire(f.editor, 'compositionend')
  assert.equal(f.tree.props.hidden, false)
  assert.equal(f.key('Enter').defaultPrevented, false)
  f.advance(11)
  f.attributes.add('data-composer-composing')
  assert.equal(f.key('Enter').defaultPrevented, false)
  f.attributes.delete('data-composer-composing')
  assert.equal(f.key('Enter').defaultPrevented, true)
  assert.equal(f.edits.length, 1)
  f.unmount()
})

test('mention handling stays in its focused parent editor and ignores modified shortcuts', () => {
  const f = mentionFixture()
  for (const fields of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
    assert.equal(f.key('Enter', fields).defaultPrevented, false)
  }
  assert.equal(f.fire(f.otherEditor, 'keydown', { key: 'Enter' }).defaultPrevented, false)
  f.focus(f.otherEditor)
  assert.equal(f.tree.props.hidden, true)
  assert.equal(f.key('Enter').defaultPrevented, false)
  f.focus(f.editor)
  assert.equal(f.tree.props.hidden, true)
  f.setInput({ draft: '#c', draftRev: 5 })
  assert.equal(f.tree.props.hidden, false)
  f.rows()[1].props.onPointerMove()
  f.render()
  assert.equal(f.rows()[1].props['aria-selected'], true)
  f.fire(f.menuChild, 'pointerdown')
  assert.equal(f.tree.props.hidden, false)
  f.fire(f.otherEditor, 'pointerdown')
  assert.equal(f.tree.props.hidden, true)
  assert.equal(f.edits.length, 0)
  f.unmount()
})

test('mention selection refuses stale spans, insertion failure, and identities changed before rerender', () => {
  const stale = mentionFixture({ draft: '#cl' })
  stale.setCaret({ start: 3, end: 3, draftRev: 3 })
  stale.rows()[0].props.onClick()
  stale.render()
  assert.equal(stale.edits.length, 0)
  assert.ok(find(stale.tree, node => node.props.role === 'status'))
  assert.equal(stale.key('Enter').defaultPrevented, false)
  assert.equal(stale.tree.props.hidden, true)
  stale.unmount()

  const caret = mentionFixture()
  caret.setCaret({ start: 0, end: 0, draftRev: 4 })
  caret.fire(caret.editor, 'selectionchange')
  assert.equal(caret.tree.props.hidden, true)
  assert.equal(caret.key('ArrowDown').defaultPrevented, false)
  caret.unmount()

  const failure = mentionFixture({ draft: '#cl', accepted: false })
  assert.equal(failure.key('Enter').defaultPrevented, true)
  assert.ok(find(failure.tree, node => node.props.role === 'status'))
  assert.equal(failure.tree.props.hidden, false)
  failure.unmount()

  const changed = mentionFixture()
  const oldRow = changed.rows()[0]
  changed.host.session.harnessId = 'claude'
  oldRow.props.onClick()
  assert.equal(changed.key('Enter').defaultPrevented, false)
  assert.equal(changed.edits.length, 0)
  assert.equal(changed.tree, null)
  changed.unmount()
})

test('mention overlay excludes CLI child Sessions, missing identities, command phases, and native occurrences', () => {
  for (const harnessId of ['codex', 'claude', undefined]) {
    const f = mentionFixture({ harnessId })
    if (harnessId === undefined) {
      delete f.host.session.harnessId
      f.render()
    }
    assert.equal(f.tree, null)
    assert.equal(f.windowListeners.size, 0)
    assert.equal(f.documentListeners.size, 0)
    assert.equal(f.key('Enter').defaultPrevented, false)
    f.unmount()
  }
  const f = mentionFixture()
  f.setInput({ phase: 'command' })
  assert.equal(f.tree, null)
  f.setInput({ phase: 'plain', occurrences: [{ id: 'native-mention' }] })
  assert.equal(f.tree, null)
  assert.equal(f.windowListeners.size, 0)
  assert.equal(f.documentListeners.size, 0)
  f.setInput({ occurrences: [] })
  f.fire(f.editor, 'compositionstart')
  assert.equal(f.tree.props.hidden, true)
  f.setInput({ phase: 'command' })
  f.setInput({ phase: 'plain', draft: '#cl', draftRev: 5 })
  assert.equal(f.tree.props.hidden, false)
  assert.equal(f.key('Enter').defaultPrevented, true)
  assert.equal(f.edits.length, 1)
  f.unmount()
})

test('mention lifecycle removes every listener and does not retain stale focus or handlers', () => {
  const f = mentionFixture()
  assert.ok(f.windowListeners.size > 0)
  assert.ok(f.documentListeners.size > 0)
  f.fire(f.editor, 'blur')
  assert.equal(f.tree.props.hidden, true)
  f.focus(f.editor)
  f.setInput({ draft: '#c', draftRev: 5 })
  assert.equal(f.tree.props.hidden, false)
  f.unmount()
  assert.equal(f.windowListeners.size, 0)
  assert.equal(f.documentListeners.size, 0)
  assert.equal(f.fire(f.editor, 'keydown', { key: 'Enter' }).defaultPrevented, false)
  assert.equal(f.edits.length, 0)
  f.unmount()
})

test('Harness control mounts when there is no pending draft restoration', () => {
  const { module } = fixture(undefined, effect => effect())
  const f = context()
  module.apply(f.ctx)
  const hero = f.registrations.get('conversation.hero.agentPreset')
  const props = hero.options.inject('one')
  assert.doesNotThrow(() => hero.component({ ...props, useInput: () => ({ attachmentIds: [] }), inputActions: {} }))
  f.closeSession()
  f.cleanup()
})

test('addressed sessions cannot request or change their own model catalog', async () => {
  const f = directoryFixture({ addressed: true })
  await assert.rejects(f.directory.load(), /subagent/)
  assert.equal(f.calls.length, 0)
})

async function cliDownloadFixture({failAt=null,gate=null,foundAt=null}={}) {
 const ids=['grok','gemini-cli'];let data=connectionSnapshot(...ids.map(id=>({id,status:'missing',canInstall:true,actions:{install:{available:true}}}))),serial=0
 const posts=[],reads=[]
 const {module}=fixture(async(url,options={})=>{
  if(options.method==='POST'){
   const body=JSON.parse(options.body);posts.push(body)
   assert.equal(body.expectedRevision,data.revision)
   assert.equal(body.action,'install')
   if(gate&&posts.length===1)await gate.promise
   if(failAt===body.harness)return connectionResponse({error:{code:'command-failed'}},503)
   if(failAt==='unknown')throw Error('lost private transport')
   data={...data,revision:(++serial===1?'b':'c').repeat(64),generation:'generation-'+(serial+1),
    items:data.items.map(row=>row.id===body.harness?{...row,status:'configured',canInstall:false,actions:{install:{available:false}}}:row)}
   return connectionResponse({status:'applied',revision:data.revision,generation:data.generation,item:data.items.find(row=>row.id===body.harness)})
  }
  reads.push(url)
  if(url==='/api/local-harness-preferences')return connectionResponse(preferenceSnapshot(data))
  if(foundAt&&posts.length===1)data={...data,items:data.items.map(row=>row.id===foundAt?{...row,status:'found',canInstall:false}:row)}
  return connectionResponse(data)
 })
 const actions=module.createConnectionActions();await actions.load()
 return {actions,posts,reads}
}
test('CLI download queue installs sequentially with fresh revisions and blocks other owner writes',async()=>{
 const gate=deferred(),f=await cliDownloadFixture({gate})
 const operation=f.actions.downloadMissing(['grok','gemini-cli']);await tick()
 assert.equal(f.posts.length,1)
 assert.equal(f.actions.getSnapshot().batch.status,'running')
 await assert.rejects(f.actions.downloadMissing(['grok']),/Refresh/)
 await assert.rejects(f.actions.mutate({action:'install',harness:'gemini-cli'}),/queue/)
 assert.equal(f.actions.claimOwnerWrite(),null)
 gate.resolve();const batch=await operation
 assert.deepEqual(plain(batch),{status:'completed',items:[{id:'grok',status:'installed'},{id:'gemini-cli',status:'installed'}]})
 assert.deepEqual(f.posts.map(row=>row.expectedRevision),['a'.repeat(64),'b'.repeat(64)])
 assert.equal(f.actions.getSnapshot().status,'ready')
})
test('CLI download queue stops after the current confirmed installation without replaying it',async()=>{
 const gate=deferred(),f=await cliDownloadFixture({gate})
 const operation=f.actions.downloadMissing(['grok','gemini-cli']);await tick()
 f.actions.stopDownloads();assert.equal(f.actions.getSnapshot().batch.status,'stopping')
 gate.resolve();const batch=await operation
 assert.equal(batch.status,'stopped');assert.equal(f.posts.length,1)
 assert.deepEqual(plain(batch.items),[{id:'grok',status:'installed'},{id:'gemini-cli',status:'queued'}])
})
test('CLI queue preserves known and unknown failure, does not install the next CLI or auto retry',async()=>{
 for(const failAt of ['grok','unknown']){
  const f=await cliDownloadFixture({failAt});const batch=await f.actions.downloadMissing(['grok','gemini-cli'])
  assert.equal(batch.status,'failed');assert.equal(f.posts.length,1)
  assert.deepEqual(plain(batch.items),[{id:'grok',status:failAt==='unknown'?'unknown':'failed'},{id:'gemini-cli',status:'queued'}])
  if(failAt==='unknown'){
   assert.equal(f.actions.getSnapshot().status,'unknown')
   await assert.rejects(f.actions.downloadMissing(['grok']),/Refresh/)
  }
 }
})
test('CLI queue rejects manual, configured, broken and duplicate selections; skips an externally detected CLI',async()=>{
 const f=await cliDownloadFixture({foundAt:'gemini-cli'})
 for(const ids of [[],['not-a-cli'],['grok','grok']])await assert.rejects(f.actions.downloadMissing(ids),/Select/)
 assert.equal(f.posts.length,0)
 const batch=await f.actions.downloadMissing(['grok','gemini-cli'])
 assert.equal(f.posts.length,1)
 assert.deepEqual(plain(batch.items),[{id:'grok',status:'installed'},{id:'gemini-cli',status:'skipped'}])
 await assert.rejects(f.actions.downloadMissing(['grok']),/Select/)
})

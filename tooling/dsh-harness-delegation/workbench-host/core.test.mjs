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
import { WorkbenchCore } from './core.js'
import { SessionGate } from './gate.js'

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const externalPreset = 'local-harness/deterministic-fixture'
const fail = code => error => error.code === `local-harness/${code}`

async function fixture({ workspace = true, onCreated, onDisposed } = {}) {
  const live = new Map(), logs = new Map(), calls = [], controllerRequests = []
  const listeners = []
  const native = 'native-standard', presets = new Set([native, 'native-review', externalPreset])
  const root = { id: 'workspace', path: '/workspace', sessionIds: ['draft'] }
  const ctx = {
    on(name, callback, options) {
      const entry = { name, callback }
      if (options?.prepend) listeners.unshift(entry)
      else listeners.push(entry)
      return () => { const index = listeners.indexOf(entry); if (index >= 0) listeners.splice(index, 1) }
    },
    agents: { get: id => live.get(id), list: () => [...live.values()], isOwnedBy: () => false,
      turnBoundaryOf: session => ({ lastTurn: session.turns ?? 0, openTurnStartSeq: null }) },
    sessions: {
      prepare: (id, options) => ({ id, header: options.meta, events: options.seed, preset: options.seed.filter(event => event.type === 'agent-preset/selected').at(-1)?.data.agentPreset ?? options.meta.agentPreset }),
      async flush(session) { logs.set(session.id, structuredClone(session)); calls.push(['flush', session.id]); return true },
    },
    workspaceRegistry: { archivedSessionIds: [], list: () => workspace ? [root] : [], get: id => id === root.id ? root : undefined },
    sessionPersistence: { async open(id) {
      const stored = logs.get(id)
      if (!stored) throw Object.assign(new Error('not found'), { name: 'SessionPersistenceNotFoundError' })
      return { header: stored.header, inheritedEventCount: 0, read: async () => ({ events: stored.events, eventState: undefined }), close: async () => {} }
    } },
    agentPresets: {
      defaultId: native,
      presetForSession: session => session.preset,
      resolve: async id => { id ??= native; if (!presets.has(id)) throw new Error('Unknown preset'); return { id } },
      list: async () => [...presets].map(id => ({ id })),
      mount: async (_ctx, id) => ({ id }),
    },
  }
  const savedModels = new Map(), importedSessions = new Map(), usageRecords = new Map(), fileChangeRecords = new Map()
  const core = new WorkbenchCore(ctx, { createScope: () => ({ ctx: {}, dispose: async () => {} }), scopeOf: context => context.agent,
    selectionStore: { get: id => savedModels.get(id), put: async (id, row) => { savedModels.set(id, structuredClone(row)) } },
    importStore: { get: id => importedSessions.get(id), entries: () => importedSessions.entries(),
      put: async (id, row) => { importedSessions.set(id, structuredClone(row)) } },
    usageStore: { get: id => usageRecords.get(id), put: async (id, row) => { usageRecords.set(id, structuredClone(row)) } },
    fileChangeStore: { get: id => fileChangeRecords.get(id), put: async (id, row) => { fileChangeRecords.set(id, structuredClone(row)) } },
  })
  let failExternal = false, failNative = false
  const makeFactory = harnessId => {
    const make = async (_owner, options) => {
      calls.push(['factory', harnessId])
      if (options.workbenchImport) calls.push(['workbench-import', harnessId, structuredClone(options.workbenchImport)])
      if (harnessId === 'deterministic-fixture' && failExternal || harnessId === 'native' && failNative) throw new Error('injected initialization failure')
      const id = options.resumeSessionId ?? options.sessionId
      const previous = logs.get(id)
      const session = previous ? structuredClone(previous) : { id, header: { cwd: '/workspace', agentPreset: options.meta.agentPreset }, events: [], preset: options.meta.agentPreset }
      const requested = options.requestedPreset ?? session.preset
      if (session.preset !== requested) {
        session.events.push({ type: 'agent-preset/selected', data: { agentPreset: requested } })
        session.preset = requested
      }
      const model = {
        selected: options.workbenchSelection ? { ...options.workbenchSelection } :
          session.events.filter(event => event.type === 'model/selection').at(-1)?.data ??
            { provider: harnessId === 'native' ? 'native-test' : 'fixture', model: 'echo' },
        current: () => model.selected,
        select: selected => { model.selected = { ...selected }; session.events.push({ type: 'model/selection', data: { ...selected } }) },
      }
      const agent = { id, session, status: 'idle', inbox: { nextTurn: [], nextStep: [] }, model }
      agent.ctx = { agent }
      live.set(id, agent)
      const dispose = async () => {
        calls.push(['dispose', harnessId])
        if (live.get(id) === agent) live.delete(id)
        await onDisposed?.({ session, harnessId, core })
      }
      try {
        for (const entry of [...listeners]) if (entry.name === 'session/created') entry.callback(session)
        await onCreated?.({ session, harnessId, core })
        await options.setup?.(agent.ctx, agent)
        return { agent, dispose }
      } catch (error) { await dispose(); throw error }
    }
    return { createAgent: make, resume: make }
  }
  const nativeFactory = makeFactory('native'), externalFactory = makeFactory('deterministic-fixture')
  const unregister = core.register({ id: 'deterministic-fixture', name: 'Deterministic Fixture', presetId: externalPreset, ready: true, testOnly: true, factory: externalFactory,
    defaultSelection: { provider: 'fixture', model: 'echo' },
    models: { groups: [{ id: 'fixture', name: 'Fixture', models: [{ id: 'echo', name: 'Echo' }, { id: 'uppercase', name: 'Uppercase' }] }] } })
  const create = async request => {
    controllerRequests.push(structuredClone(request))
    if (live.has(request.sessionId)) {
      const agent = live.get(request.sessionId)
      await ctx.agentPresets.select(agent, request.agentPreset)
      return { sessionId: agent.id, agentPreset: agent.session.preset }
    }
    const stored = logs.has(request.sessionId)
    const cwd = request.cwd ?? ctx.workspaceRegistry.get(request.workspaceId)?.path
    const options = stored
      ? { resumeSessionId: request.sessionId, requestedPreset: request.agentPreset }
      : { sessionId: request.sessionId, meta: { cwd, agentPreset: request.agentPreset } }
    await core.invokeFactory(nativeFactory, stored ? 'resume' : 'createAgent', ctx, options)
    return { sessionId: request.sessionId, agentPreset: request.agentPreset }
  }
  core.bindController({ create, selectModel: request => { live.get(request.sessionId).model.select({ provider: request.provider, model: request.model }); return { selected: live.get(request.sessionId).model.current() } },
    modelCatalog: async () => ({ default: { provider: 'native-test', model: 'echo' }, groups: [{ id: 'native-test', models: [{ id: 'echo' }, { id: 'alternate' }] }] }),
  })
  ctx.agentPresets.select = (agent, presetId) => core.selectPreset(agent, presetId, async current => {
    current.session.preset = presetId
    current.session.events.push({ type: 'agent-preset/selected', data: { agentPreset: presetId } })
    return presetId
  })
  await core.invokeFactory(nativeFactory, 'createAgent', ctx, { sessionId: 'draft', meta: { agentPreset: native, cwd: '/workspace' } })
  return { core, ctx, live, logs, calls, controllerRequests, root, native, unregister, nativeFactory, savedModels, setFailExternal: value => { failExternal = value }, setFailNative: value => { failNative = value } }
}

test('gate serializes the same Session while permitting nested Host admission and unrelated Sessions', async () => {
  const gate = new SessionGate(), hold = deferred(), trace = []
  const first = gate.run('one', async () => { trace.push('first'); await gate.run('one', () => trace.push('nested')); await hold.promise })
  const second = gate.run('one', () => trace.push('second'))
  await gate.run('two', () => trace.push('other'))
  assert.ok(trace.includes('other')); assert.ok(!trace.includes('second'))
  hold.resolve(); await first; await second
  assert.ok(trace.indexOf('nested') < trace.indexOf('second'))
})

test('same-ID switch retains Workspace and durable native selection on roundtrip', async () => {
  const f = await fixture()
  const original = f.live.get('draft')
  const out = await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  assert.equal(out.session.harnessId, 'deterministic-fixture')
  assert.notEqual(f.live.get('draft'), original)
  assert.deepEqual(f.root.sessionIds, ['draft'])
  const back = await f.core.switch({ sessionId: 'draft', harnessId: 'native' })
  assert.equal(back.session.presetId, f.native)
  assert.deepEqual(f.logs.get('draft').events.filter(event => event.type === 'agent-preset/selected').map(event => event.data.agentPreset), [externalPreset, f.native])
  assert.ok(f.calls.findIndex(([action]) => action === 'flush') < f.calls.findIndex(([action]) => action === 'dispose'))
})

test('cold external history discovers its model catalog and saved selection without activating an Agent', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await f.core.selectModel({ sessionId: 'draft', provider: 'fixture', model: 'uppercase' })
  await f.core.handles.get('draft').dispose()
  const adapter = f.core.adapters.get('deterministic-fixture')
  const groups = structuredClone(adapter.models.groups)
  adapter.models.groups = []
  const inspections = []
  adapter.preflight = async context => {
    inspections.push(context)
    adapter.models.groups = groups
  }
  const factoriesBefore = f.calls.filter(([action]) => action === 'factory').length
  const description = await f.core.describe('draft')
  assert.equal(inspections.length, 1)
  assert.equal(inspections[0].sessionId, 'draft')
  assert.equal(inspections[0].cwd, '/workspace')
  assert.equal(inspections[0].session.id, 'draft')
  assert.ok(inspections[0].signal instanceof AbortSignal)
  assert.deepEqual(description.models.groups, groups)
  assert.deepEqual(description.selected, { provider: 'fixture', model: 'uppercase' })
  assert.equal(f.live.has('draft'), false)
  assert.equal(f.calls.filter(([action]) => action === 'factory').length, factoriesBefore)
  assert.equal(description.session.canSwitch, false)
})

test('external catalog read failures remain retryable and leave the native parent selection intact', async () => {
  const f = await fixture()
  await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx,
    { sessionId: 'child', meta: { cwd: '/workspace', agentPreset: externalPreset } })
  const adapter = f.core.adapters.get('deterministic-fixture')
  const original = f.live.get('draft').model.current()
  adapter.preflight = async () => { throw new Error('catalog unavailable') }
  await assert.rejects(f.core.describe('child'), /catalog unavailable/)
  assert.deepEqual((await f.core.describe('draft')).selected, original)
  adapter.preflight = async () => {}
  assert.ok((await f.core.describe('child')).models.groups.length)
  assert.deepEqual(f.live.get('draft').model.current(), original)
})

test('optional factory Session catalogs isolate describe, selection and saved cold validation from global publications', async () => {
  const f = await fixture(), snapshots = new WeakMap(), validations = []
  const adapter = f.core.adapters.get('deterministic-fixture')
  const state = session => {
    const model = session.id === 'a' ? 'relay' : 'second', thinking = session.id === 'a' ? 'high' : 'off'
    return { models: { groups: [{ id: 'fixture', models: [{ id: model, reasoning: { efforts: [{ id: thinking }] },
      ...(model === 'relay' ? { fastServiceTier: 'priority' } : {}) }] }] },
    defaultSelection: { provider: 'fixture', model, reasoningEffort: thinking,
      ...(model === 'relay' ? { serviceTier: 'priority' } : {}) } }
  }
  adapter.factory.preflight = async ({ session }) => {
    adapter.models.groups = []
    if (session.id === 'c') throw new Error('C failed')
    snapshots.set(session, state(session))
  }
  adapter.factory.modelState = ({ session }) => {
    assert.ok(snapshots.has(session))
    return { ...snapshots.get(session), validateSelection(selection) {
      validations.push(session.id)
      assert.deepEqual(selection, state(session).defaultSelection)
    } }
  }
  for (const id of ['a', 'b', 'c']) {
    await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx, {
      sessionId: id, meta: { cwd: '/workspace', agentPreset: externalPreset } })
    const agent = f.live.get(id)
    if (id !== 'c') agent.model.select(state(agent.session).defaultSelection)
    await f.ctx.sessions.flush(agent.session)
  }
  await assert.rejects(f.core.describe('c'), /C failed/)
  for (const id of ['a', 'b', 'a']) {
    const agent = f.live.get(id), expected = state(agent.session)
    assert.deepEqual((await f.core.describe(id)).models, expected.models)
    await f.core.selectModel({ sessionId: id, ...expected.defaultSelection, session: f.live.get('c').session })
    await assert.rejects(f.core.selectModel({ sessionId: id, ...state(f.live.get(id === 'a' ? 'b' : 'a').session).defaultSelection }),
      fail('model-unavailable'))
  }
  await f.core.handles.get('a').dispose()
  assert.equal((await f.core.describe('a')).selected.serviceTier, 'priority')
  const good = f.savedModels.get('a')
  f.savedModels.set('a', { selections: { 'deterministic-fixture': { provider: 'fixture', model: 'relay', reasoningEffort: 'off' } } })
  await assert.rejects(f.core.describe('a'), fail('model-unavailable'))
  f.savedModels.set('a', good)
  assert.equal((await f.core.describe('a')).selected.reasoningEffort, 'high')
  assert.deepEqual(f.live.get('draft').model.current(), { provider: 'native-test', model: 'echo' })
  assert.ok(validations.includes('a') && validations.includes('b'))
  await f.core.dispose()
})

test('shared preflight defers new/cross-Harness identities and ignores request-supplied private facts', async () => {
  const f = await fixture(), seen = []
  const adapter = f.core.adapters.get('deterministic-fixture')
  adapter.factory.preflight = async input => { seen.push(input) }
  adapter.preflight = async () => { throw new Error('shared factory must own preflight') }
  const parent = f.live.get('draft')
  await f.core.target(externalPreset, { sessionId: 'draft', cwd: '/workspace' })
  await f.core.create({ workspaceId: 'workspace', agentPreset: externalPreset, session: { id: 'forged' },
    reference: 'forged', storedPermission: 'workspace-write' }, async () => ({ sessionId: 'minted' }))
  assert.equal(seen.length, 0)
  assert.equal(f.live.get('draft'), parent)
  assert.equal(parent.session.preset, f.native)
  await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx,
    { sessionId: 'child', meta: { cwd: '/workspace', agentPreset: externalPreset } })
  assert.equal(seen.length, 0) // Driver prepares the real Session before its own check.
  const out = await f.core.describe('child')
  assert.equal(seen[0].session, f.live.get('child').session)
  assert.equal(seen[0].phase, 'describe')
  assert.ok(seen[0].signal instanceof AbortSignal)
  assert.doesNotMatch(JSON.stringify(out), /snapshotEvents|storedPermission|reference|argv|signal/)
  f.core.blocked.set('child', new Error('failed recovery'))
  await assert.rejects(f.core.describe('child'), fail('recovery-required'))
  assert.equal(seen.length, 1)
  const signal = seen[0].signal
  await f.core.dispose()
  assert.equal(signal.aborted, true)
})

test('new CLI placement resolves an existing Workspace by membership or unique cwd without moving the source', async () => {
  const f = await fixture()
  assert.equal((await f.core.describe('draft')).session.workspaceId, f.root.id)
  await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx,
    { sessionId: 'ungrouped', meta: { cwd: '/workspace', agentPreset: externalPreset } })
  assert.equal((await f.core.describe('ungrouped')).session.workspaceId, f.root.id)
  assert.deepEqual(f.root.sessionIds, ['draft'])
  f.ctx.workspaceRegistry.list = () => [f.root, { id: 'other', path: '/workspace', sessionIds: [] }]
  assert.equal((await f.core.describe('ungrouped')).session.workspaceId, undefined)
  assert.equal((await f.core.describe('draft')).session.workspaceId, f.root.id)
  f.ctx.workspaceRegistry.list = () => []
  assert.equal((await f.core.describe('ungrouped')).session.workspaceId, undefined)
})

test('native usage is owner-session scoped, persisted by turn, and incomplete totals stay unknown', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await assert.rejects(f.core.recordUsage({
    sessionId: 'draft', harnessId: 'native', turn: 1, usage: { inputTokens: 10, outputTokens: 1 },
  }), fail('usage-identity-mismatch'))
  const record = {
    sessionId: 'draft',
    harnessId: 'deterministic-fixture',
    turn: 1,
    usage: {
      inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, cacheWriteInputTokens: 10,
      contextUsedTokens: 120, contextWindowTokens: 1000, outputTokensPerSecond: 12.5,
      timeToFirstOutputMs: 350, totalCostUsd: 0.125, costSource: 'native',
    },
  }
  await f.core.recordUsage(record)
  await f.core.recordUsage(record)
  const complete = await f.core.usage('draft')
  assert.equal(complete.harnessId, 'deterministic-fixture')
  assert.equal(complete.turnsObserved, 1)
  assert.equal(complete.truncated, false)
  assert.deepEqual(complete.session, {
    inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, cacheWriteInputTokens: 10,
    totalTokens: 120, totalCostUsd: 0.125, costSource: 'native',
  })
  assert.equal(typeof complete.latest.recordedAtMs, 'number')
  assert.deepEqual(Object.fromEntries(Object.entries(complete.latest).filter(([key]) => key !== 'recordedAtMs')), {
    turn: 1, inputTokens: 100, outputTokens: 20, cachedInputTokens: 60, cacheWriteInputTokens: 10,
    totalTokens: 120, contextUsedTokens: 120, contextWindowTokens: 1000,
    outputTokensPerSecond: 12.5, timeToFirstOutputMs: 350, totalCostUsd: 0.125, costSource: 'native',
  })
  await f.core.recordUsage({ sessionId: 'draft', harnessId: 'deterministic-fixture', turn: 2, usage: {} })
  const incomplete = await f.core.usage('draft')
  assert.equal(incomplete.turnsObserved, 2)
  assert.equal(Object.hasOwn(incomplete.session, 'inputTokens'), false)
  assert.equal(Object.hasOwn(incomplete.session, 'totalCostUsd'), false)
  assert.deepEqual(incomplete.latest, { turn: 2, recordedAtMs: incomplete.latest.recordedAtMs })
  await f.core.recordUsage({
    sessionId: 'draft', harnessId: 'deterministic-fixture', turn: 3,
    usage: { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 1 },
  })
  const overflow = await f.core.usage('draft')
  assert.equal(overflow.latest.inputTokens, Number.MAX_SAFE_INTEGER)
  assert.equal(overflow.latest.outputTokens, 1)
  assert.equal(Object.hasOwn(overflow.latest, 'totalTokens'), false)
  await f.core.switch({ sessionId: 'draft', harnessId: 'native' })
  assert.equal(await f.core.usage('draft'), null)
})

test('file changes persist by Session and turn, keep live patches, and omit failed items', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  assert.deepEqual(await f.core.fileChanges('draft'), {
    sessionId: 'draft', harnessId: 'deterministic-fixture', truncated: false, turns: [],
  })
  const change = (text, kind = 'update') => ({
    path: 'src/app.ts',
    kind: { type: kind, move_path: null },
    diff: `--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1 +1 @@\n-old\n+${text}\n`,
  })
  const record = (itemId, status, text) => f.core.recordFileChange({
    sessionId: 'draft', harnessId: 'deterministic-fixture', turn: 1, itemId, status,
    changes: [change(text)],
  })
  await assert.rejects(f.core.recordFileChange({
    sessionId: 'draft', harnessId: 'other', turn: 1, itemId: 'file-1',
    status: 'completed', changes: [change('wrong')],
  }), fail('file-change-identity-mismatch'))
  await f.core.recordFileChange({
    sessionId: 'draft', harnessId: 'deterministic-fixture', turn: 1,
    itemId: 'file-1', status: 'inProgress', changes: [change('working')],
  })
  await record('file-1', 'completed', 'done')
  await record('file-failed', 'failed', 'not-applied')
  await f.core.recordFileChangeTurn({
    sessionId: 'draft', harnessId: 'deterministic-fixture', turn: 1, status: 'completed',
  })

  const summary = await f.core.fileChanges('draft')
  assert.equal(summary.harnessId, 'deterministic-fixture')
  assert.equal(summary.turns[0].status, 'completed')
  assert.deepEqual(summary.turns[0].files.map(({ path, status, itemCount }) => ({ path, status, itemCount })), [
    { path: 'src/app.ts', status: 'completed', itemCount: 1 },
  ])
  const file = summary.turns[0].files[0]
  const detail = await f.core.fileChange('draft', { turn: 1, fileId: file.fileId })
  assert.equal(detail.items.length, 1)
  assert.equal(detail.items[0].itemId, 'file-1')
  assert.match(detail.items[0].files[0].diff, /\+done/)
  await assert.rejects(f.core.recordFileChange({
    sessionId: 'draft', harnessId: 'deterministic-fixture', turn: 1,
    itemId: 'late', status: 'inProgress', changes: [change('late')],
  }), fail('file-change-turn-closed'))
  assert.equal(await f.core.fileChange('draft', { turn: 1, fileId: '0'.repeat(64) }), null)

  await f.core.switch({ sessionId: 'draft', harnessId: 'native' })
  assert.deepEqual(await f.core.fileChanges('draft'), {
    sessionId: 'draft', harnessId: 'native', truncated: false, turns: [],
  })
  assert.equal(await f.core.fileChanges('missing'), null)
})

test('Claude-style Session import revalidates, coalesces requests, persists identity, and hides imported candidates', async () => {
  const f = await fixture()
  const nativeSessionId = '11111111-1111-4111-8111-111111111111'
  const source = {
    candidate: { nativeSessionId, title: 'Imported task', cwd: '/workspace', updatedAt: 123, running: null },
    nativeRef: { harnessId: 'deterministic-fixture', nativeSessionId, formatVersion: 1 },
    history: [{ role: 'user', text: 'Inspect this project' }, { role: 'assistant', text: 'I found the entry point.' }],
  }
  let resolves = 0
  const adapter = f.core.adapters.get('deterministic-fixture')
  adapter.sessionImport = {
    async listCandidates() { return { ok: true, value: [source.candidate] } },
    async resolveCandidate(id) { resolves += 1; assert.equal(id, nativeSessionId); return { ok: true, value: structuredClone(source) } },
  }
  assert.deepEqual(await f.core.listSessionImports({ harnessId: 'deterministic-fixture', query: 'Imported' }), {
    candidates: [source.candidate], total: 1,
  })

  const [first, duplicate] = await Promise.all([
    f.core.importSession({ harnessId: 'deterministic-fixture', nativeSessionId }),
    f.core.importSession({ harnessId: 'deterministic-fixture', nativeSessionId }),
  ])
  assert.deepEqual(first, duplicate)
  assert.equal(first.imported, false)
  assert.equal(resolves, 1)
  assert.equal(f.core.liveRoute(first.sessionId).harnessId, 'deterministic-fixture')
  assert.deepEqual(f.calls.find(call => call[0] === 'workbench-import'), [
    'workbench-import',
    'deterministic-fixture',
    { harnessId: 'deterministic-fixture', nativeRef: source.nativeRef, history: source.history },
  ])
  assert.deepEqual(await f.core.listSessionImports({ harnessId: 'deterministic-fixture' }), { candidates: [], total: 0 })
  assert.deepEqual(await f.core.importSession({ harnessId: 'deterministic-fixture', nativeSessionId }), {
    sessionId: first.sessionId, harnessId: 'deterministic-fixture', title: 'Imported task', cwd: '/workspace', imported: true,
  })
})

test('Session import rejects stale, malformed, busy, and uncertain sources without duplicate creation', async () => {
  const f = await fixture()
  const adapter = f.core.adapters.get('deterministic-fixture')
  const nativeSessionId = '22222222-2222-4222-8222-222222222222'
  const source = {
    candidate: { nativeSessionId, title: null, cwd: '/workspace', updatedAt: 123, running: null },
    nativeRef: { harnessId: adapter.id, nativeSessionId, formatVersion: 1 },
    history: [{ role: 'user', text: 'Prompt' }],
  }
  adapter.sessionImport = { resolveCandidate: async () => ({ ok: false, error: { code: 'sessionNotFound' } }) }
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId }), fail('session-import-stale'))
  adapter.sessionImport.resolveCandidate = async () => ({ ok: true, value: { ...source, nativeRef: { ...source.nativeRef, nativeSessionId: '33333333-3333-4333-8333-333333333333' } } })
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId }), fail('session-import-invalid'))
  adapter.sessionImport.resolveCandidate = async () => ({ ok: true, value: { ...source, candidate: { ...source.candidate, running: true } } })
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId }), fail('session-import-busy'))

  const uncertainId = JSON.stringify([adapter.id, nativeSessionId])
  f.core.importStore.put(uncertainId, {
    harnessId: adapter.id, nativeSessionId, sessionId: 'dsh-import-uncertain',
    title: null, cwd: '/workspace', state: 'unknown',
  })
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId }), fail('session-import-uncertain'))
})

test('ordinary factory options cannot forge the private native import intent', async () => {
  const f = await fixture()
  await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx, {
    sessionId: 'forged-import',
    meta: { agentPreset: f.native, cwd: '/workspace' },
    workbenchImport: { harnessId: 'deterministic-fixture', nativeRef: { nativeSessionId: 'forged' }, history: [] },
  })
  assert.equal(f.calls.some(call => call[0] === 'workbench-import'), false)
})

test('bound import catalog and paged exclusion use Host mappings before total and paging', async () => {
  const f = await fixture(), adapter = f.core.adapters.get('deterministic-fixture')
  f.core.adapters.delete(adapter.id)
  adapter.id = 'codex'
  f.core.adapters.set(adapter.id, adapter)
  f.core.knownExternal.set(adapter.presetId, adapter.id)
  const candidates = ['a', 'b', 'c', 'd'].map((nativeSessionId, index) => ({
    nativeSessionId, title: 'Task', cwd: '/workspace', updatedAt: 10 - index, running: null,
  }))
  assert.deepEqual(f.core.sessionImportSources(), { harnesses: [] })
  adapter.sessionImport = {
    paged: true, resolveCandidate() {},
    async listCandidates({ excludeNativeIds, query, offset, limit, signal }) {
      assert.ok(signal instanceof AbortSignal)
      assert.deepEqual(excludeNativeIds.sort(), ['a', 'b', 'c'])
      assert.equal(query, 'Task')
      const rows = candidates.filter(row => !excludeNativeIds.includes(row.nativeSessionId))
      return { ok: true, value: { candidates: rows.slice(offset, offset + limit), total: rows.length } }
    },
  }
  for (const [index, state] of ['ready', 'reserved', 'unknown'].entries()) {
    const nativeSessionId = candidates[index].nativeSessionId
    await f.core.importStore.put(f.core.importKey('codex', nativeSessionId), { harnessId: 'codex', nativeSessionId, state })
  }
  await f.core.importStore.put(f.core.importKey('claude', 'd'), { harnessId: 'claude', nativeSessionId: 'd', state: 'ready' })
  assert.deepEqual(f.core.sessionImportSources(), { harnesses: [{ harnessId: 'codex', name: adapter.name }] })
  assert.deepEqual(await f.core.listSessionImports({ harnessId: 'codex', query: 'Task', limit: 1 }),
    { candidates: [candidates[3]], total: 1 })
  adapter.sessionImport.resolveCandidate = async () => ({ ok: true, value: {
    candidate: candidates[3], nativeRef: { harnessId: 'codex', nativeSessionId: 'd', formatVersion: 1 },
    history: [{ role: 'user', text: 'No observed model' }],
  } })
  await assert.rejects(f.core.importSession({ harnessId: 'codex', nativeSessionId: 'd' }),
    fail('session-import-configuration-unavailable'))
  assert.equal(f.core.importStore.get(f.core.importKey('codex', 'd')), undefined)
  adapter.sessionImport.available = false
  assert.deepEqual(f.core.sessionImportSources(), { harnesses: [] })
  await assert.rejects(f.core.listSessionImports({ harnessId: 'codex' }), fail('session-import-unavailable'))
})

test('source revalidation, model intent and cancellation reuse existing reservation and unknown state', async () => {
  const f = await fixture(), adapter = f.core.adapters.get('deterministic-fixture')
  const nativeSessionId = '11111111-1111-4111-8111-111111111111'
  const source = {
    candidate: { nativeSessionId, title: null, cwd: '/workspace', updatedAt: 1, running: null },
    nativeRef: { harnessId: adapter.id, nativeSessionId, formatVersion: 1 },
    selection: { provider: 'fixture', model: 'uppercase' },
    history: [{ role: 'user', text: 'Original, never sent' }], revision: 'private-revision',
  }
  let checks = 0
  adapter.sessionImport = {
    resolveCandidate: async () => ({ ok: true, value: source }),
    async prepareImport(value, { signal }) {
      assert.equal(value, source)
      assert.ok(signal instanceof AbortSignal)
      checks++
      throw Object.assign(new Error('private detail'), { code: 'SESSION_IMPORT_CHANGED' })
    },
  }
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId }), fail('session-import-changed'))
  assert.deepEqual([...f.core.importStore.entries()], [])
  const abort = new AbortController()
  abort.abort()
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId, signal: abort.signal }), fail('session-import-cancelled'))
  assert.equal(checks, 1)
  adapter.sessionImport.prepareImport = async value => value
  const imported = await f.core.importSession({ harnessId: adapter.id, nativeSessionId })
  assert.deepEqual(f.live.get(imported.sessionId).model.current(), source.selection)
  assert.deepEqual(f.savedModels.get(imported.sessionId).selections[adapter.id], source.selection)
  assert.deepEqual(f.live.get('draft').model.current(), { provider: 'native-test', model: 'echo' })

  const secondId = '22222222-2222-4222-8222-222222222222', cancel = new AbortController()
  adapter.sessionImport.resolveCandidate = async () => ({ ok: true, value: {
    ...source, candidate: { ...source.candidate, nativeSessionId: secondId },
    nativeRef: { ...source.nativeRef, nativeSessionId: secondId },
  } })
  const put = f.core.importStore.put
  f.core.importStore.put = async (key, row) => {
    await put(key, row)
    if (row.state === 'reserved') cancel.abort()
  }
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId: secondId, signal: cancel.signal }),
    fail('session-import-uncertain'))
  assert.equal(f.core.importStore.get(f.core.importKey(adapter.id, secondId)).state, 'unknown')
  await assert.rejects(f.core.importSession({ harnessId: adapter.id, nativeSessionId: secondId }), fail('session-import-uncertain'))
  const unknown = f.core.importStore.get(f.core.importKey(adapter.id, secondId))
  const factories = f.calls.filter(call => call[0] === 'factory').length
  await assert.rejects(f.core.describe(unknown.sessionId), fail('session-import-uncertain'))
  await assert.rejects(f.core.invokeFactory(f.nativeFactory, 'resume', f.ctx, { resumeSessionId: unknown.sessionId }),
    fail('session-import-uncertain'))
  await assert.rejects(f.core.admit(unknown.sessionId, () => { throw Error('must not send'); }), fail('session-import-uncertain'))
  assert.equal(f.calls.filter(call => call[0] === 'factory').length, factories)
})

test('ordinary factory options cannot forge a restored Harness model selection', async () => {
  const f = await fixture()
  await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx, {
    sessionId: 'forged-selection',
    meta: { agentPreset: externalPreset, cwd: '/workspace' },
    workbenchSelection: { provider: 'fixture', model: 'uppercase', serviceTier: 'priority' },
  })
  assert.deepEqual(f.live.get('forged-selection').model.current(), {
    provider: 'fixture', model: 'echo',
  })
})

test('new CLI Sessions resolve preflight cwd from the selected Workspace without rewriting the DSH request', async () => {
  for (const sessionId of [undefined, 'named-blank']) {
    const f = await fixture()
    let preflightCwd
    f.core.adapters.get('deterministic-fixture').preflight = async ({ cwd }) => { preflightCwd = cwd }
    const request = { ...(sessionId === undefined ? {} : { sessionId }), workspaceId: f.root.id, agentPreset: externalPreset }
    const result = await f.core.create(request, async () => ({ sessionId: sessionId ?? 'created-session' }))
    assert.equal(preflightCwd, f.root.path)
    assert.equal(Object.hasOwn(request, 'cwd'), false)
    assert.equal(result.sessionId, sessionId ?? 'created-session')
  }
})

test('same-ID Harness switches preserve Workspace or cwd placement and cold-restore identity', async () => {
  for (const workspace of [true, false]) {
    const f = await fixture({ workspace })
    await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
    assert.deepEqual(f.controllerRequests.at(-1), workspace
      ? { sessionId: 'draft', workspaceId: f.root.id, agentPreset: externalPreset }
      : { sessionId: 'draft', cwd: '/workspace', agentPreset: externalPreset })
    assert.equal(f.live.get('draft').session.header.cwd, '/workspace')
    assert.deepEqual(await f.core.identity('draft'), {
      sessionId: 'draft', presetId: externalPreset, harnessId: 'deterministic-fixture',
    })

    await f.core.handles.get('draft').dispose()
    assert.deepEqual(await f.core.identity('draft'), {
      sessionId: 'draft', presetId: externalPreset, harnessId: 'deterministic-fixture',
    })
    let restoredCwd
    f.core.adapters.get('deterministic-fixture').preflight = async ({ cwd }) => { restoredCwd = cwd }
    await f.core.invokeFactory(f.nativeFactory, 'resume', f.ctx, { resumeSessionId: 'draft' })
    assert.equal(restoredCwd, '/workspace')
    assert.deepEqual(await f.core.identity('draft'), {
      sessionId: 'draft', presetId: externalPreset, harnessId: 'deterministic-fixture',
    })
  }
})

test('unnamed UI create keeps the identity minted by the native create command', async () => {
  const f = await fixture()
  const result = await f.core.create({ agentPreset: f.native }, async () => {
    const sessionId = 'host-minted-session'
    await f.core.invokeFactory(f.nativeFactory, 'createAgent', f.ctx, { sessionId, meta: { agentPreset: f.native, cwd: '/workspace' } })
    return { sessionId }
  })
  assert.equal(result.sessionId, 'host-minted-session')
  assert.equal(f.core.liveRoute(result.sessionId).agent, f.live.get(result.sessionId))
  assert.equal(f.core.handles.has(undefined), false)
})

test('new chat mints a fresh identity when DSH nominates a cold Session owned by another Harness', async () => {
  for (const workspace of [true, false]) {
    const f = await fixture({ workspace })
    await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
    await f.core.handles.get('draft').dispose()
    const before = structuredClone(f.logs.get('draft'))
    const request = { sessionId: 'draft', ...(workspace ? { workspaceId: f.root.id } : { cwd: '/workspace' }) }
    let received
    const result = await f.core.create(request, async fresh => {
      received = fresh
      return { sessionId: 'fresh-native-session', agentPreset: f.native }
    })
    assert.deepEqual(received, workspace ? { workspaceId: f.root.id } : { cwd: '/workspace' })
    assert.equal(result.sessionId, 'fresh-native-session')
    assert.equal(request.sessionId, 'draft')
    assert.deepEqual(f.logs.get('draft'), before)
    assert.equal((await f.core.identity('draft')).harnessId, 'deterministic-fixture')
  }
})

test('unowned live Agents are never disposed to switch Harness', async () => {
  const f = await fixture(), original = f.live.get('draft')
  f.core.handles.delete('draft')
  await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' }), fail('driver-mismatch'))
  assert.equal(f.live.get('draft'), original)
  assert.equal(f.calls.some(([action]) => action === 'dispose'), false)
})

test('legacy preset selection uses the same driver switch', async () => {
  const f = await fixture()
  const result = await f.ctx.agentPresets.select(f.live.get('draft'), externalPreset)
  assert.equal(result, externalPreset)
  assert.equal(f.core.liveRoute('draft').harnessId, 'deterministic-fixture')
})

test('direct live preset mounting cannot recompose a different driver', async () => {
  const f = await fixture()
  let mounted = false
  await assert.rejects(f.core.guardMount(f.live.get('draft').ctx, externalPreset, () => { mounted = true }), fail('selection-entry-required'))
  assert.equal(mounted, false)
  f.ctx.agentPresets.defaultId = externalPreset
  f.ctx.agentPresets.resolve = async id => ({ id: id ?? externalPreset })
  await assert.rejects(f.core.guardMount(f.live.get('draft').ctx, undefined, () => { mounted = true }), fail('selection-entry-required'))
  assert.equal(mounted, false)
})

test('missing target rejects before releasing the current owner', async () => {
  const f = await fixture(), original = f.live.get('draft')
  f.unregister()
  await assert.rejects(f.ctx.agentPresets.select(original, externalPreset), fail('adapter-unavailable'))
  assert.equal(f.live.get('draft'), original)
  assert.equal(f.calls.some(([action]) => action === 'dispose'), false)
})

test('historical, pending, archived, and moved Sessions reject before disposal', async () => {
  for (const mutate of [
    f => { f.live.get('draft').session.turns = 1 },
    f => { f.live.get('draft').inbox.nextTurn.push({}) },
    f => { f.ctx.workspaceRegistry.archivedSessionIds.push('draft') },
    f => { f.root.path = '/elsewhere' },
  ]) {
    const f = await fixture(), original = f.live.get('draft')
    mutate(f)
    await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' }))
    assert.equal(f.live.get('draft'), original)
    assert.equal(f.calls.some(([action]) => action === 'dispose'), false)
  }
})

test('selection then send admits input only to the replacement driver', async () => {
  const f = await fixture(), preflight = deferred(), entered = deferred()
  f.core.adapters.get('deterministic-fixture').preflight = async () => { entered.resolve(); await preflight.promise }
  const switching = f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await entered.promise
  let receiver
  const sending = f.core.admit('draft', () => { receiver = f.core.liveRoute('draft').harnessId; f.live.get('draft').session.turns = 1 })
  assert.equal(receiver, undefined)
  preflight.resolve(); await switching; await sending
  assert.equal(receiver, 'deterministic-fixture')
  await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'native' }), fail('history-locked'))
})

test('send admission ahead of selection prevents replacing the receiver', async () => {
  const f = await fixture(), original = f.live.get('draft')
  const sending = f.core.admit('draft', () => { original.inbox.nextTurn.push({ text: 'queued' }) })
  const switching = f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await sending; await assert.rejects(switching, fail('busy'))
  assert.equal(f.live.get('draft'), original)
})

test('post-release target failure restores the original Harness and preset', async () => {
  const f = await fixture()
  f.setFailExternal(true)
  await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' }), fail('switch-failed-restored'))
  assert.equal(f.core.liveRoute('draft').harnessId, 'native')
  assert.equal(f.logs.get('draft').preset, f.native)
  await f.core.admit('draft', () => assert.ok(true))
})

test('failed rollback blocks further input instead of silently choosing native', async () => {
  const f = await fixture()
  f.setFailExternal(true); f.setFailNative(true)
  await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' }), fail('rollback-failed'))
  await assert.rejects(f.core.admit('draft', () => assert.fail('must not send')), fail('recovery-required'))
})

test('native model API rejects external Sessions while external models are validated locally', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await assert.rejects(f.core.nativeModel('draft', () => assert.fail('must not select native model')), fail('external-model-entry-required'))
  await assert.rejects(f.core.selectModel({ sessionId: 'draft', provider: 'codex', model: 'invented' }), fail('model-unavailable'))
  assert.deepEqual(await f.core.selectModel({ sessionId: 'draft', provider: 'fixture', model: 'echo' }), { selected: { provider: 'fixture', model: 'echo' } })
})

test('external model settings accept only advertised service tiers and persist Fast selection', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  const adapter = f.core.adapters.get('deterministic-fixture')
  adapter.models.groups[0].models[0].fastServiceTier = 'priority'

  await assert.rejects(f.core.selectModel({ sessionId: 'draft', provider: 'fixture', model: 'echo', serviceTier: 'flex' }), fail('model-unavailable'))
  const selected = await f.core.selectModel({
    sessionId: 'draft', provider: 'fixture', model: 'echo', serviceTier: 'priority',
  })
  assert.deepEqual(selected, { selected: { provider: 'fixture', model: 'echo', serviceTier: 'priority' } })
  assert.deepEqual(f.savedModels.get('draft').selections['deterministic-fixture'], {
    provider: 'fixture', model: 'echo', serviceTier: 'priority',
  })
})

test('cold external resume restores Fast from the validated sidecar when DSH selection events omit it', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  const adapter = f.core.adapters.get('deterministic-fixture')
  adapter.models.groups[0].models[0].fastServiceTier = 'priority'
  await f.core.selectModel({
    sessionId: 'draft', provider: 'fixture', model: 'echo', serviceTier: 'priority',
  })
  await f.core.handles.get('draft').dispose()

  const stored = f.logs.get('draft')
  const selectionEvent = stored.events.filter(event => event.type === 'model/selection').at(-1)
  assert.ok(selectionEvent)
  selectionEvent.data = { provider: 'fixture', model: 'echo' }
  f.logs.set('draft', stored)

  await f.core.invokeFactory(f.nativeFactory, 'resume', f.ctx, { resumeSessionId: 'draft' })
  assert.deepEqual(f.live.get('draft').model.current(), {
    provider: 'fixture', model: 'echo', serviceTier: 'priority',
  })
})

test('cold external records fail closed after adapter unload', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await f.core.handles.get('draft').dispose()
  f.unregister()
  await assert.rejects(f.core.invokeFactory(f.nativeFactory, 'resume', f.ctx, { resumeSessionId: 'draft' }), fail('adapter-unavailable'))
  assert.equal(f.live.has('draft'), false)
})

test('repeated same-ID switches restore each Harness model without leaking the shared projection', async () => {
  const f = await fixture()
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  await f.core.selectModel({ sessionId: 'draft', provider: 'fixture', model: 'uppercase' })
  let snapshot = await f.core.switch({ sessionId: 'draft', harnessId: 'native' })
  assert.deepEqual(snapshot.selected, { provider: 'native-test', model: 'echo' })
  await f.core.selectModel({ sessionId: 'draft', provider: 'native-test', model: 'alternate' })
  snapshot = await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  assert.deepEqual(snapshot.selected, { provider: 'fixture', model: 'uppercase' })
  snapshot = await f.core.switch({ sessionId: 'draft', harnessId: 'native' })
  assert.deepEqual(snapshot.selected, { provider: 'native-test', model: 'alternate' })
  assert.deepEqual(f.savedModels.get('draft').selections, {
    native: { provider: 'native-test', model: 'alternate' },
    'deterministic-fixture': { provider: 'fixture', model: 'uppercase' },
  })
})

test('target failure restores both original Harness and its model', async () => {
  const f = await fixture()
  await f.core.selectModel({ sessionId: 'draft', provider: 'native-test', model: 'alternate' })
  f.setFailExternal(true)
  await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' }), fail('switch-failed-restored'))
  assert.deepEqual(f.live.get('draft').model.current(), { provider: 'native-test', model: 'alternate' })
})

test('replacement suppression is exact to the disposed object and ends after a successful switch', async () => {
  const disposed = []
  const f = await fixture({ onDisposed({ session, core }) {
    disposed.push({ session, suppressed: core.isReplacingSession(session) })
    assert.equal(core.isReplacingSession({ id: session.id }), false)
  } })
  const original = f.live.get('draft').session
  await f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' })
  assert.deepEqual(disposed.map(item => item.suppressed), [true])
  assert.equal(f.core.isReplacingSession(original), false)
  const replacement = f.live.get('draft').session
  assert.equal(f.core.isReplacingSession(replacement), false)
  await f.core.handles.get('draft').dispose()
  assert.deepEqual(disposed.map(item => item.suppressed), [true, false])
})

test('factory publication failure suppresses only its exact target cleanup and then restores normal removal', async () => {
  const disposed = []
  let failedTarget
  const f = await fixture({ onCreated({ session, harnessId }) {
    if (harnessId === 'deterministic-fixture') { failedTarget = session; throw new Error('publication failed before setup') }
  }, onDisposed({ session, core }) { disposed.push({ session, suppressed: core.isReplacingSession(session) }) } })
  await assert.rejects(f.core.switch({ sessionId: 'draft', harnessId: 'deterministic-fixture' }), fail('switch-failed-restored'))
  assert.deepEqual(disposed.map(item => item.suppressed), [true, true])
  assert.equal(disposed[1].session, failedTarget)
  assert.equal(f.core.isReplacingSession(failedTarget), false)
  assert.equal(f.core.liveRoute('draft').harnessId, 'native')
  await f.core.handles.get('draft').dispose()
  assert.deepEqual(disposed.map(item => item.suppressed), [true, true, false])
})

test('replacement markers are reference counted and never suppress shutdown', async () => {
  const f = await fixture(), session = f.live.get('draft').session
  const release = f.core.retainReplacement(session)
  const releaseAgain = f.core.retainReplacement(session)
  release(); release()
  assert.equal(f.core.isReplacingSession(session), true)
  f.core.stopping = true
  assert.equal(f.core.isReplacingSession(session), false)
  f.core.stopping = false
  releaseAgain()
  assert.equal(f.core.isReplacingSession(session), false)
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createWorkbenchAgentFactory } from './index.mjs';
import { WorkbenchCore } from './workbench-host/core.js';
import { createTrustedCliExecution } from './trusted-execution.mjs';

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

export async function probeSessionModels(ctx, rootId, mode) {
  const kind = 'catalog-consumer', presetId = `local-harness/${kind}`;
  const ids = ['A', 'B', 'C'].map(suffix => `${rootId}-catalog-${suffix}`);
  const sidecar = join(process.env.WORKBENCH_TEST_ROOT, 'catalog-selections.json');
  const saved = new Map(mode === 'restore' ? JSON.parse(await readFile(sidecar, 'utf8')) : []);
  const core = new WorkbenchCore({
    agents: ctx.agents, sessions: ctx.sessions, sessionPersistence: ctx.sessionPersistence,
    agentPresets: { presetForSession: session => session.header.agentPreset,
      resolve: async id => ({ id }), list: async () => [{ id: presetId }] },
    workspaceRegistry: { archivedSessionIds: [], list: () => [], get: () => undefined },
  }, { createScope: () => { throw new Error('Metadata read must not mount'); }, scopeOf: () => undefined,
    selectionStore: { get: id => saved.get(id), put: async (id, value) => {
      saved.set(id, structuredClone(value));
      await writeFile(sidecar, JSON.stringify([...saved]));
    } } });
  const snapshots = new WeakMap(), active = new Map(), opens = [], validations = [], inspections = [];
  const started = new Map(ids.slice(0, 2).map(id => [id, deferred()]));
  const barrier = deferred();
  let arrivals = 0, runs = 0, cancels = 0;
  const expected = id => ({ provider: kind, model: id === ids[0] ? 'relay' : 'second',
    reasoningEffort: id === ids[0] ? 'high' : 'off', ...(id === ids[0] ? { serviceTier: 'priority' } : {}) });
  const makeState = id => {
    const selected = expected(id);
    return { models: { groups: [{ id: kind, models: ['relay', 'second'].map(model => ({ id: model,
      ...(model === selected.model ? { reasoning: { efforts: [{ id: selected.reasoningEffort }] } } : {}),
      ...(model === 'relay' ? { fastServiceTier: 'priority' } : {}) })) }], failures: [] },
    defaultSelection: selected };
  };
  const execution = createTrustedCliExecution({ sandboxPolicy: ctx.sandboxPolicy,
    sandbox: { confine: async (argv, policy, signal) => {
      signal.throwIfAborted(); assert.equal(policy.mode, 'read-only');
      return { argv, enforcement: 'full' };
    } } });
  const backend = {
    id: kind, models: { groups: [] }, defaultSelection: {},
    modelState(context) {
      const snapshot = snapshots.get(context.session);
      assert.ok(snapshot, 'Only an exact inspected Session has model facts');
      assert.equal(context.sessionId, context.session.id);
      assert.equal(context.cwd, context.session.header.cwd);
      if (context.reference) assert.equal(context.reference, `native:${context.sessionId}`);
      return snapshot;
    },
    validateSelection(value, context) {
      assert.equal(context.session.id, context.sessionId);
      assert.deepEqual(value, expected(context.sessionId));
      validations.push({ id: context.sessionId, model: value.model, thinking: value.reasoningEffort });
    },
    async preflight(input) {
      inspections.push({ id: input.sessionId, phase: input.phase });
      assert.equal(ctx.sessions.get(input.sessionId), undefined);
      const prepared = await execution.prepare({ ...input, argv: ['/offline/catalog-fixture'] });
      await prepared.close();
      backend.models.groups = [];
      backend.defaultSelection = { provider: kind, model: 'poison-global-default' };
      if (input.sessionId === ids[2]) throw new Error('C catalog failed');
      snapshots.set(input.session, makeState(input.sessionId));
      if (mode === 'create' && input.phase === 'create') {
        if (++arrivals === 2) barrier.resolve();
        await barrier.promise;
      }
    },
    async open(input) {
      assert.deepEqual(input.selection, expected(input.sessionId), 'Concurrent creation must use its own default');
      if (mode === 'restore' || input.reference) assert.equal(input.reference, `native:${input.sessionId}`);
      else assert.equal(input.reference, undefined);
      opens.push(input.sessionId);
      // A real native config confirmation updates only its exact Session.
      snapshots.set(input.session, makeState(input.sessionId));
      return { reference: `native:${input.sessionId}`, permission: 'read-only',
        async run({ selection, onText }) {
          assert.deepEqual(selection, expected(input.sessionId));
          const held = { started: deferred(), release: deferred() };
          active.set(input.sessionId, held); runs++;
          await onText('Offline Session catalog fixture');
          held.started.resolve(); started.get(input.sessionId).resolve();
          return held.release.promise;
        },
        async cancel() { cancels++; active.get(input.sessionId)?.release.resolve({ status: 'cancelled' }); },
        async close() {} };
    },
  };
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  core.register({ ...backend, presetId, ready: true, factory });
  const describe = async id => {
    const result = await core.describe(id);
    assert.deepEqual(result.selected, expected(id));
    assert.ok(result.models.groups[0].models.find(row => row.id === expected(id).model).reasoning.efforts
      .some(row => row.id === expected(id).reasoningEffort));
    assert.doesNotMatch(JSON.stringify(result), /native:|snapshotEvents|storedPermission|validateSelection|argv/);
    return result;
  };
  const failC = async () => {
    // Official prepare, not a caller-invented Session.
    const c = ctx.sessions.prepare(ids[2], { meta: { cwd: process.cwd(), agentPreset: presetId } });
    await assert.rejects(factory.preflight({ session: c }), /C catalog failed/);
    assert.throws(() => factory.modelState({ session: c }), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
  };
  try {
    if (mode === 'create') {
      await Promise.all(ids.slice(0, 2).map(id => core.invokeFactory({}, 'createAgent', ctx, {
        sessionId: id, meta: { cwd: process.cwd(), agentPreset: presetId },
        // These untrusted request-shaped fields must never choose a catalog/default.
        session: {}, policy: {}, defaultSelection: expected(ids[2]),
      })));
    } else {
      await Promise.all(ids.slice(0, 2).map(describe));
      assert.equal(opens.length, 0);
      await Promise.all(ids.slice(0, 2).map(id => core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id })));
    }
    await failC();
    const before = { opens: opens.length, inspections: inspections.length };
    for (const id of ids.slice(0, 2)) {
      const agent = ctx.agents.get(id);
      assert.deepEqual(agent.model.current(), expected(id));
      assert.deepEqual((await core.modelCatalog(kind, agent.session)).groups, makeState(id).models.groups);
      assert.throws(() => factory.modelState({ session: { id, header: agent.session.header } }),
        { code: 'WORKBENCH_REFERENCE_MISMATCH' });
      await core.selectModel({ sessionId: id, ...expected(id), session: ctx.agents.get(ids[1]).session });
      const invalid = { ...expected(id), reasoningEffort: id === ids[0] ? 'off' : 'high' };
      await assert.rejects(core.selectModel({ sessionId: id, ...invalid }), { code: 'local-harness/model-unavailable' });
      assert.throws(() => agent.model.select(invalid), { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
      agent.followup({ content: [{ type: 'text', text: 'Offline held catalog check' }], source: { kind: 'user' } });
      await Promise.race([started.get(id).promise,
        agent.whenIdle().then(() => { throw new Error('Driver ended without admitting its held fixture run'); })]);
      assert.equal(agent.records.get(id).state, 'running');
      for (const target of [ids[0], ids[1], ids[0]]) await describe(target);
      assert.equal(agent.records.get(id).state, 'running');
      active.get(id).release.resolve({ status: 'completed' });
      await agent.whenIdle();
      assert.deepEqual(agent.model.current(), expected(id));
      assert.equal(agent.record.reference, `native:${id}`);
    }
    assert.equal(opens.length, before.opens);
    assert.equal(inspections.length, before.inspections);
    assert.equal(cancels, 0);
    // Cold reads must revalidate exact persisted facts, without opening writers.
    const records = ctx.agents.get(ids[0]).records;
    for (const id of ids.slice(0, 2)) {
      await core.handles.get(id).dispose();
      await core.rememberModel(id, kind, expected(id)); // No live object: must not guess.
    }
    const coldOpens = opens.length;
    for (const id of [ids[0], ids[1], ids[0]]) await describe(id);
    await failC();
    for (const id of [ids[1], ids[0]]) await describe(id);
    assert.equal(opens.length, coldOpens);
    const cold = (await core.stored(ids[0])).session;
    await factory.preflight({ session: cold });
    const savedReference = records.get(ids[0]);
    await records.put(ids[0], { ...savedReference, reference: 'foreign-after-inspect' });
    assert.throws(() => factory.modelState({ session: cold }), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
    await records.put(ids[0], savedReference); // Restore only the deliberate fixture mutation.
    // A saved unsupported thinking/Fast never silently becomes another default.
    const good = saved.get(ids[0]);
    for (const change of [{ reasoningEffort: 'off' }, { serviceTier: 'unsupported' }]) {
      saved.set(ids[0], { selections: { [kind]: { ...expected(ids[0]), ...change } } });
      await assert.rejects(core.describe(ids[0]), { code: 'local-harness/model-unavailable' });
    }
    saved.set(ids[0], good);
    await writeFile(sidecar, JSON.stringify([...saved]));
    for (const id of ids.slice(0, 2)) {
      await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id });
      assert.deepEqual(ctx.agents.get(id).model.current(), expected(id));
    }
    const a = ctx.agents.get(ids[0]), b = ctx.agents.get(ids[1]);
    const originalState = snapshots.get(a.session);
    snapshots.delete(a.session);
    await assert.rejects(core.describe(ids[0]), /exact inspected Session/);
    await describe(ids[1]);
    snapshots.set(a.session, { ...originalState, models: { groups: [] } });
    const eventsBeforeRejectedRun = a.session.snapshotEvents();
    a.followup({ content: [{ type: 'text', text: 'Must fail before native admission' }], source: { kind: 'user' } });
    await a.whenIdle();
    assert.equal(a.blocked.code, 'WORKBENCH_MODEL_UNAVAILABLE');
    assert.equal(a.session.snapshotEvents().filter(event => event.type === 'turn/start').length,
      eventsBeforeRejectedRun.filter(event => event.type === 'turn/start').length);
    await assert.rejects(core.describe(ids[0]), { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
    assert.deepEqual(b.model.current(), expected(ids[1]));
    // Remove this deliberately rejected fixture input before the next process;
    // production describe/validation never repair records or replay the input.
    const rejection = a.blocked;
    try { a.blocked = undefined; a.inbox.clear(); }
    finally { a.blocked = rejection; }
    await ctx.sessions.flush(a.session);
    assert.equal(runs, 2);
    return { passed: true, concurrentDistinctDefaults: mode === 'create', sessionModels: ['relay/high', 'second/off'],
      cFailureIsolated: true, heldAndIdleDescribe: true, coldDescribeAndFast: true,
      invalidSavedRejected: true, staleColdReferenceRejected: true, missingSnapshotRejected: true, invalidRunRejectedBeforeAdmission: true,
      scopedModelSelectAndRunValidation: true, liveExtraOpens: 0,
      liveExtraPreflights: 0, coldExtraOpens: 0, cancelCalls: cancels, offlineHeldRuns: runs,
      modelCalls: 0, validations: validations.length };
  } finally {
    for (const held of active.values()) held.release.resolve({ status: 'completed' });
    await core.dispose();
    await factory.dispose();
  }
}

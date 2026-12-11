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
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { WorkbenchCore } from './workbench-host/core.js';
import { createTrustedCliExecution } from './trusted-execution.mjs';
import { probeSessionModels } from './session-models-probe.mjs';

export const inject = ['appReady', 'appExit', 'sandboxPolicy', ...DRIVER_SERVICES];
export function apply(ctx) {
  let task;
  ctx.effect(() => async () => { await task; });
  ctx.appReady.onReady(() => {
    task = probe(ctx);
    void task.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1); });
  });
}

async function probe(ctx) {
  const sessionId = process.env.WORKBENCH_TEST_ID, mode = process.env.WORKBENCH_TEST_MODE;
  const reports = [];
  for (const kind of ['session-consumer', 'reference-consumer']) {
    const id = `${sessionId}-${kind}`, presetId = `local-harness/${kind}`;
    const parentSelection = { provider: 'deepseek', model: 'parent-unchanged' };
    const parentSession = ctx.sessions.prepare(`${id}-parent`, { meta: { cwd: process.cwd(), agentPreset: 'native' } });
    const parent = { id: parentSession.id, session: parentSession, model: { current: () => ({ ...parentSelection }) } };
    const workspace = { id: 'workspace', path: process.cwd(), sessionIds: [parent.id] };
    const hostCtx = {
      agents: { get: id => id === parent.id ? parent : ctx.agents.get(id), list: () => [...ctx.agents.list(), parent],
        turnBoundaryOf: session => ctx.agents.turnBoundaryOf(session), isOwnedBy: () => false },
      sessions: ctx.sessions, sessionPersistence: ctx.sessionPersistence,
      agentPresets: { presetForSession: session => session.header.agentPreset,
        resolve: async id => ({ id }), list: async () => [{ id: 'native' }, { id: presetId }] },
      workspaceRegistry: { archivedSessionIds: [], list: () => [workspace], get: id => id === workspace.id ? workspace : undefined },
    };
    const sidecarFile = join(process.env.WORKBENCH_TEST_ROOT, `${kind}-selection.json`);
    let savedSelections = mode === 'restore' ? JSON.parse(await readFile(sidecarFile, 'utf8')) : undefined;
    const core = new WorkbenchCore(hostCtx, { createScope: () => { throw new Error('Describe must not mount'); }, scopeOf: () => undefined,
      selectionStore: { get: () => savedSelections, put: async (_id, record) => {
        savedSelections = record;
        await writeFile(sidecarFile, JSON.stringify(record));
      } } });
    const inspections = [], opens = [];
    let runCalls = 0, confineCalls = 0, cancelCalls = 0;
    let releaseHeld, markRunning;
    const heldRunning = new Promise(resolve => { markRunning = resolve; });
    let holdInspection, inspectionStarted;
    const heldStarted = new Promise(resolve => { inspectionStarted = resolve; });
    const execution = createTrustedCliExecution({ sandboxPolicy: ctx.sandboxPolicy,
      sandbox: { confine: async (argv, policy, signal) => {
        signal.throwIfAborted(); assert.equal(policy.mode, 'read-only'); confineCalls++;
        return { argv, enforcement: 'full' };
      } } });
    const models = { groups: [] };
    const backend = {
      id: kind, models, defaultSelection: { provider: kind, model: 'one' },
      async preflight(input) {
        if (holdInspection) {
          inspectionStarted();
          await new Promise((_resolve, reject) => {
            input.signal.addEventListener('abort', () => reject(input.signal.reason), { once: true });
            input.signal.throwIfAborted();
          });
        }
        assert.equal(input.session.id, id);
        assert.equal(input.cwd, process.cwd());
        assert.equal(typeof input.session.snapshotEvents, 'function');
        assert.equal(input.sessionId, id);
        assert.ok(input.signal instanceof AbortSignal);
        if (input.phase === 'create') {
          assert.equal(ctx.sessions.get(id), undefined);
          assert.equal(input.reference, undefined);
        } else {
          assert.equal(input.reference, `native:${id}`);
          assert.equal(input.storedPermission, 'read-only');
        }
        // Exercise both the Session-only and full resume-context consumers.
        const prepared = kind === 'session-consumer'
          ? await execution.prepare({ session: input.session, cwd: input.cwd, storedPermission: input.storedPermission,
            signal: input.signal, argv: ['/fixture/never-spawned'] })
          : await execution.prepare({ ...input, argv: ['/fixture/never-spawned'] });
        await prepared.close();
        inspections.push({ phase: input.phase, reference: input.reference ?? null, permission: input.storedPermission ?? null,
          published: ctx.sessions.get(id) === input.session, session: input.session });
        models.groups = [{ id: kind, models: [{ id: 'one' }, { id: 'two', fastServiceTier: 'priority' }] }];
      },
      async open(input) {
        assert.equal(ctx.agents.get(id), undefined);
        assert.equal(ctx.sessions.get(id), undefined);
        assert.equal(inspections.at(-1).session, input.session);
        assert.equal(input.reference, inspections.at(-1).phase === 'create' ? undefined : `native:${id}`);
        opens.push(input.reference ?? null);
        return { reference: `native:${id}`, permission: 'read-only',
          run: async ({ onText }) => {
            runCalls++;
            await onText('Offline held fixture');
            markRunning();
            return new Promise(resolve => { releaseHeld = resolve; });
          },
          cancel: async () => { cancelCalls++; releaseHeld?.({ status: 'cancelled' }); }, close: async () => {} };
      },
    };
    const factory = await createWorkbenchAgentFactory(ctx, { backend });
    core.register({ ...backend, presetId, ready: true, factory,
      preflight: () => { throw new Error('Host must use the shared factory'); } });
    try {
      if (mode === 'create') {
        const request = { agentPreset: presetId, workspaceId: workspace.id, session: {}, reference: 'forged', storedPermission: 'workspace-write' };
        const result = await core.create(request, async () => {
          assert.equal(inspections.length, 0);
          await core.invokeFactory({}, 'createAgent', ctx, { sessionId: id,
            meta: { cwd: workspace.path, agentPreset: presetId }, session: {}, reference: 'forged' });
          return { sessionId: id };
        });
        assert.equal(result.sessionId, id);
        assert.equal(inspections[0].phase, 'create');
        await core.selectModel({ sessionId: id, provider: kind, model: 'two', serviceTier: 'priority' });
      } else {
        for (let attempt = 0; attempt < 2; attempt++) {
          models.groups = [];
          const description = await core.describe(id);
          assert.equal(description.selected.model, 'two');
          assert.equal(description.selected.serviceTier, 'priority');
          assert.equal(description.models.groups.length, 1);
          assert.equal(ctx.sessions.get(id), undefined);
          assert.equal(ctx.agents.get(id), undefined);
          assert.equal(opens.length, 0);
          assert.equal(inspections.at(-1).phase, 'describe');
          assert.equal(inspections.at(-1).published, false);
          assert.doesNotMatch(JSON.stringify(description), /native:|storedPermission|argv|signal|snapshotEvents/);
        }
        models.groups = [];
        await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id, reference: 'forged', storedPermission: 'workspace-write' });
        assert.equal(inspections.at(-1).phase, 'resume');
        assert.equal(ctx.agents.get(id).model.current().model, 'two');
        assert.equal(ctx.agents.get(id).model.current().serviceTier, 'priority');
      }
      let live = ctx.agents.get(id);
      const idleInspections = inspections.length, idleOpens = opens.length;
      await core.describe(id);
      assert.equal(inspections.at(-1).session, live.session);
      assert.equal(inspections.length, idleInspections);
      assert.equal(opens.length, idleOpens);
      const selected = live.model.current(), reference = live.record.reference;
      live.followup({ content: [{ type: 'text', text: 'Offline held run for live describe' }], source: { kind: 'user' } });
      await heldRunning;
      assert.equal(live.status, 'running');
      assert.equal(live.records.get(id).state, 'running');
      const heldEvents = live.session.snapshotEvents(), heldOpens = opens.length, heldInspections = inspections.length;
      for (let read = 0; read < 2; read++) {
        const description = await core.describe(id);
        assert.equal(description.session.id, id);
        assert.deepEqual(description.selected, selected);
        assert.equal(description.models.groups.length, 1);
        assert.equal(live.records.get(id).state, 'running');
      }
      live.blocked = new Error('fixture blocked');
      await assert.rejects(core.describe(id), /fixture blocked/);
      live.blocked = undefined;
      core.blocked.set(id, new Error('Host recovery blocked'));
      await assert.rejects(core.describe(id), { code: 'local-harness/recovery-required' });
      core.blocked.delete(id);
      const fakeSession = { id, header: live.session.header, snapshotEvents: () => heldEvents };
      await assert.rejects(factory.preflight({ session: fakeSession, phase: 'describe', live: true, ready: true }),
        { code: 'WORKBENCH_REFERENCE_MISMATCH' });
      await assert.rejects(factory.preflight({ session: live.session, phase: 'resume', live: true, ready: true }),
        { code: 'WORKBENCH_REFERENCE_MISMATCH' });
      const foreignFactory = await createWorkbenchAgentFactory(ctx, { backend: { ...backend, id: `${kind}-foreign` } });
      try {
        await assert.rejects(foreignFactory.preflight({ session: live.session, live: true, ready: true }),
          { code: 'WORKBENCH_REFERENCE_MISMATCH' });
      } finally { await foreignFactory.dispose(); }
      assert.equal(opens.length, heldOpens);
      assert.equal(inspections.length, heldInspections);
      assert.equal(runCalls, 1);
      assert.equal(cancelCalls, 0);
      assert.deepEqual(live.session.snapshotEvents(), heldEvents);
      assert.equal(live.record.reference, reference);
      releaseHeld({ status: 'completed' });
      await live.whenIdle();
      assert.equal(live.record.state, 'ready');
      assert.deepEqual((await core.describe(id)).selected, selected);
      for (const state of ['running', 'unknown']) {
        const before = inspections.length;
        await live.records.put(id, { ...live.record, state });
        await assert.rejects(core.describe(id), { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
        assert.equal(inspections.length, before);
        await core.handles.get(id).dispose();
        const openCount = opens.length;
        await assert.rejects(core.describe(id), { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
        await assert.rejects(core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id }),
          { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
        const cold = (await core.stored(id)).session;
        await assert.rejects(factory.preflight({ session: cold, live: true, ready: true }),
          { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
        assert.equal(opens.length, openCount);
        assert.equal(inspections.length, before);
        await live.records.put(id, live.record);
        await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id });
        live = ctx.agents.get(id);
      }
      const beforeWidening = inspections.length;
      live.session.append('sandbox/mode', { mode: 'workspace-write' });
      await core.describe(id); // Metadata reads do not execute under the changed policy.
      await assert.rejects(execution.prepare({ session: live.session, cwd: process.cwd(),
        storedPermission: live.record.permission, argv: ['/fixture/never-spawned'] }),
      { code: 'WORKBENCH_PERMISSION_WIDENING' });
      assert.equal(inspections.length, beforeWidening);
      live.session.append('sandbox/mode', { mode: 'read-only' });
      await ctx.sessions.flush(live.session);
      assert.equal(runCalls, 1);
      assert.equal(cancelCalls, 0);
      assert.deepEqual(parent.model.current(), parentSelection);
      assert.equal(parent.session.header.agentPreset, 'native');
      assert.deepEqual(workspace.sessionIds, [parent.id]);
      await core.dispose();
      const cold = (await core.stored(id)).session;
      holdInspection = true;
      const pending = factory.preflight({ session: cold });
      const cancelled = assert.rejects(pending, error => error?.kind === 'disposed');
      await heldStarted;
      await factory.dispose();
      await cancelled;
      reports.push({ kind, inspections: inspections.map(({ session, ...item }) => item),
        opens, confineCalls, runCalls, cancelCalls, modelCalls: 0, healthyLiveReadable: true,
        heldDescribeOpens: 0, heldDescribeExtraTurns: 0, coldRunningAndUnknownRejected: true,
        parentUnchanged: true, workspaceUnchanged: true, disposalCancelledInspection: true });
    } finally { await core.dispose(); await factory.dispose(); }
  }
  const sessionModels = await probeSessionModels(ctx, sessionId, mode);
  const report = { passed: true, sessionId, mode, consumers: reports, sessionModels };
  await writeFile(join(process.env.WORKBENCH_TEST_ROOT, `${mode}.json`), JSON.stringify(report, null, 2));
  process.stdout.write(`WORKBENCH_DRIVER_RESULT ${JSON.stringify(report)}\n`);
}

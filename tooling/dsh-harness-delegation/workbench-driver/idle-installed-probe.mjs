/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { WorkbenchCore } from './workbench-host/core.js';

export const inject = ['appReady', 'appExit', ...DRIVER_SERVICES];
export function apply(ctx) {
  let task;
  ctx.effect(() => async () => { await task; });
  ctx.appReady.onReady(() => {
    task = probe(ctx);
    void task.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1); });
  });
}
async function probe(ctx) {
  const id = process.env.WORKBENCH_TEST_ID, mode = process.env.WORKBENCH_TEST_MODE;
  const presetId = 'local-harness/idle-fixture';
  const calls = { open: 0, preflight: 0, run: 0, cancel: 0, close: 0, model: 0 };
  let background = false;
  const parentSession = ctx.sessions.prepare(`${id}-parent`, { meta: { cwd: process.cwd(), agentPreset: 'native' } });
  const detachParent = ctx.sessions.enter(parentSession);
  ctx.sessions.announce(parentSession);
  parentSession.append('model/selection', { provider: 'deepseek', model: 'parent-unchanged' });
  const parentEvents = parentSession.snapshotEvents();
  let answerApproval, observedApproval;
  const approvalObserved = new Promise(resolve => { observedApproval = resolve; });
  ctx.on('approval/request', (request, next) => {
    if (request.agent?.id !== id) return next();
    observedApproval();
    return new Promise(resolve => { answerApproval = resolve; });
  });
  const backend = { id: 'idle-fixture', defaultSelection: { provider: 'idle-fixture', model: 'offline' },
    models: { groups: [{ id: 'idle-fixture', models: [{ id: 'offline' }] }] },
    preflight: async () => { calls.preflight++; },
    open: async input => {
      calls.open++;
      if (mode === 'restore' || calls.open > 1) {
        assert.equal(input.reference, `native:${id}`);
        assert.equal(input.storedPermission, 'read-only');
      }
      return { reference: `native:${id}`, permission: 'read-only',
        hasBackgroundWork: () => background,
        async run({ onInteraction }) {
          calls.run++;
          await onInteraction({ kind: 'approval', requestId: 'offline-approval', toolName: 'offline.fixture' });
          return { status: 'completed' };
        },
        cancel: async () => { calls.cancel++; },
        close: async () => {
          calls.close++;
          const current = ctx.agents.get(id);
          if (current?.closing) {
            assert.throws(() => current.followup({ content: [{ type: 'text', text: 'must not enter inbox' }] }),
              { code: 'WORKBENCH_DISPOSED' });
            assert.throws(() => current.model.select(current.model.current()), { code: 'WORKBENCH_DISPOSED' });
          }
        },
      };
    } };
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  const core = new WorkbenchCore({
    agents: ctx.agents, sessions: ctx.sessions, sessionPersistence: ctx.sessionPersistence,
    agentPresets: { presetForSession: session => session.header.agentPreset, resolve: async id => ({ id }),
      list: async () => [{ id: 'native' }, { id: presetId }] },
    workspaceRegistry: { archivedSessionIds: [], list: () => [] },
  }, { createScope: () => { throw Error('must not mount'); }, scopeOf: () => undefined });
  core.register({ ...backend, presetId, factory, ready: true });
  try {
    let drainEvents = 0;
    const setup = async (agentCtx, agent) => {
      agentCtx.effect(() => () => {
        drainEvents++;
        agent.session.append('model/selection', { provider: 'idle-fixture', model: 'offline' });
      });
    };
    await core.invokeFactory({}, mode === 'create' ? 'createAgent' : 'resume', ctx,
      mode === 'create' ? { sessionId: id, meta: { cwd: process.cwd(), agentPreset: presetId }, setup } : { resumeSessionId: id, setup });
    const agent = ctx.agents.get(id);
    const clock = Date.now();
    core.idleRelease.now = () => clock + 6 * 60000;
    core.configureIdleRelease({ enabled: true, timeoutMinutes: 5 });
    const opening = { ...calls }, originalEvents = agent.session.snapshotEvents();
    assert.equal(core.loadedSessions()[0].state, 'idle');
    core.loadedSessions();
    assert.deepEqual(calls, opening);
    assert.deepEqual(agent.session.snapshotEvents(), originalEvents);
    assert.equal(agent.record.reference, `native:${id}`);
    const selected = agent.model.current();
    if (mode === 'create') {
      agent.followup({ content: [{ type: 'text', text: 'Offline held approval fixture' }], source: { kind: 'user' } });
      await approvalObserved;
      assert.equal(core.loadedSessions()[0].state, 'running');
      const before = { ...calls };
      await core.idleRelease.check();
      assert.equal(ctx.agents.get(id), agent);
      assert.deepEqual(calls, before);
      await core.describe(id);
      assert.deepEqual(calls, before);
      answerApproval('allowed-once');
      await agent.whenIdle();
      assert.equal(agent.record.state, 'ready');
    }
    const beforeRelease = { ...calls };
    const beforeDrainEventCount = agent.session.snapshotEvents().length;
    await core.idleRelease.check();
    assert.equal(ctx.agents.get(id), undefined);
    assert.equal(ctx.sessions.get(id), undefined);
    assert.deepEqual(core.loadedSessions(), []);
    assert.equal(calls.open, beforeRelease.open);
    assert.equal(calls.cancel, 0);
    assert.equal(calls.close, beforeRelease.close + 1);
    assert.equal(drainEvents, 1);
    assert.equal((await core.stored(id)).events.length, beforeDrainEventCount + 1);
    await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id });
    const revived = ctx.agents.get(id);
    assert.notEqual(revived, agent);
    assert.equal(revived.record.reference, `native:${id}`);
    assert.equal(revived.record.permission, 'read-only');
    assert.deepEqual(revived.model.current(), selected);
    assert.equal(calls.run, beforeRelease.run);
    assert.equal(parentSession.header.agentPreset, 'native');
    assert.deepEqual(parentSession.snapshotEvents(), parentEvents);
    let failedCloseRetained = false;
    if (mode === 'create') {
      background = true;
      const failureId = `${id}-failed`, failurePreset = 'local-harness/idle-failure';
      let failClose = true, failureOpens = 0;
      const failureBackend = { ...backend, id: 'idle-failure',
        defaultSelection: { provider: 'idle-failure', model: 'offline' },
        models: { groups: [{ id: 'idle-failure', models: [{ id: 'offline' }] }] },
        open: async () => {
          failureOpens++;
          return { reference: `native:${failureId}`, permission: 'read-only',
            run: () => { throw Error('must not run'); }, cancel: () => { throw Error('must not cancel'); },
            close: async () => { if (failClose) throw Error('controlled native close failure'); } };
        } };
      const failureFactory = await createWorkbenchAgentFactory(ctx, { backend: failureBackend });
      core.register({ ...failureBackend, presetId: failurePreset, factory: failureFactory, ready: true });
      try {
        await core.invokeFactory({}, 'createAgent', ctx, { sessionId: failureId,
          meta: { cwd: process.cwd(), agentPreset: failurePreset } });
        const failed = ctx.agents.get(failureId);
        core.idleRelease.now = () => Date.now() + 6 * 60000;
        await core.idleRelease.check();
        assert.equal(ctx.agents.get(failureId), failed);
        assert.equal(ctx.sessions.get(failureId), failed.session);
        assert.equal(core.loadedSessions().find(row => row.sessionId === failureId).reason, 'close-failed');
        assert.equal(core.loadedSessions().find(row => row.sessionId === id).reason, 'background');
        await assert.rejects(core.invokeFactory({}, 'resume', ctx, { resumeSessionId: failureId }),
          { code: 'local-harness/recovery-required' });
        assert.equal(failureOpens, 1);
        failedCloseRetained = true;
      } finally {
        failClose = false; // Permit ordinary final fixture teardown, without a retry or new writer.
        await core.handles.get(failureId)?.dispose();
        await failureFactory.dispose();
        background = false;
      }
    }
    const report = { passed: true, sessionId: id, mode, calls, listDidNotActivate: true,
      heldApprovalProtected: mode === 'create', exactIdleResume: true, permissionUnchanged: true,
      publishedNativeParentEventsUnchanged: true, directSendAndSelectionFenced: true,
      teardownEventPersisted: true, failedCloseRetained };
    await writeFile(join(process.env.WORKBENCH_TEST_ROOT, `${mode}.json`), JSON.stringify(report, null, 2));
    process.stdout.write(`WORKBENCH_DRIVER_RESULT ${JSON.stringify(report)}\n`);
  } finally { await core.dispose(); await factory.dispose(); detachParent(); }
}

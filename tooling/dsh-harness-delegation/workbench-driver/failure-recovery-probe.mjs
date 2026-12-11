/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createWorkbenchAgentFactory } from './index.mjs';
import { createClaudeWorkbenchBackend } from './claude-backend.mjs';
import { createVisibleHarnessController } from './visible-controller.js';

// Exercise the real DSH Driver and transcript while keeping native execution offline.
export async function probeFailureRecovery(ctx, root, prefix) {
  const nativeRef = '22222222-2222-4222-8222-222222222222';
  const calls = [];
  let finishHeld;
  let heldStarted;
  const holding = new Promise(resolve => { heldStarted = resolve; });
  const native = {
    nativeRef,
    async execute(input, emit) {
      calls.push({ kind: 'execute', text: input.text, nativeRef });
      await emit({ type: 'claude/init', data: { sessionId: nativeRef } });
      if (input.text === 'Known failure') return { status: 'failed', text: 'Native request rejected' };
      if (input.text === 'Steer original') {
        heldStarted();
        return new Promise(resolve => { finishHeld = resolve; });
      }
      return { status: 'completed', text: `Native reply: ${input.text}` };
    },
    async cancel() {
      calls.push({ kind: 'cancel' });
      finishHeld?.({ status: 'failed', text: 'Native stop failed' });
    },
    async close() { calls.push({ kind: 'close' }); },
  };
  const definition = createClaudeWorkbenchBackend({
    permissionFor: () => 'workspace-write',
    backend: {
      id: 'claude',
      inspect: async () => ({ available: true }),
      async create(input) { calls.push({ kind: 'create', input }); return native; },
      async resume(input) { calls.push({ kind: 'resume', input }); return native; },
    },
  });
  const factory = await createWorkbenchAgentFactory(ctx, { backend: definition });
  const handles = new Map();
  const sessionController = {
    async create({ sessionId, cwd, agentPreset }) {
      const handle = await factory.createAgent(ctx, { sessionId, meta: { cwd, agentPreset } });
      handles.set(sessionId, handle);
      return { sessionId, agentPreset };
    },
    async prompt({ sessionId, requestId, content }) {
      let handle = handles.get(sessionId);
      if (!handle) {
        handle = await factory.resume(ctx, { resumeSessionId: sessionId });
        handles.set(sessionId, handle);
      }
      handle.agent.followup({ content, source: { kind: 'user', rpcId: requestId } });
      return { accepted: true };
    },
    async cancel({ sessionId }) { handles.get(sessionId)?.agent.cancel({ kind: 'user' }); },
  };
  const makeVisible = () => createVisibleHarnessController({
    sessionController, sessionPersistence: ctx.sessionPersistence, agents: ctx.agents,
    harnesses: ['claude'], storageFile: join(root, `${prefix}-failure-visible.json`),
  });
  const parent = { sessionId: `${prefix}-deepseek-parent`, permission: 'workspace-write' };
  let visible = makeVisible();
  const settle = async (id, requestId) => {
    await handles.get(id).agent.whenIdle();
    return visible.read(parent, id, { requestId });
  };
  try {
    const child = await visible.create(parent, { harness: 'claude', requestId: 'create-failed', cwd: process.cwd() });
    const id = child.hostId;
    await visible.send(parent, id, { requestId: 'failed-turn', text: 'Known failure' });
    const failed = await settle(id, 'failed-turn');
    assert.equal(failed.operation.outcome.status, 'failed');
    assert.equal(failed.terminalConfirmed, true);
    assert.equal(handles.get(id).agent.record.state, 'ready');
    assert.equal(handles.get(id).agent.blocked, undefined);
    assert.equal(handles.get(id).agent.status, 'idle');
    const reference = handles.get(id).agent.record.reference;
    assert.equal(reference, `claude-cli:ready:${nativeRef}`);

    const duplicate = await visible.send(parent, id, { requestId: 'failed-turn', text: 'Known failure' });
    assert.equal(duplicate.duplicate, true);
    assert.equal(calls.filter(call => call.kind === 'execute').length, 1);
    await visible.send(parent, id, { requestId: 'followup-turn', text: 'Continue in the same child' });
    assert.equal((await settle(id, 'followup-turn')).operation.outcome.status, 'completed');
    assert.equal(handles.get(id).agent.record.reference, reference);
    assert.equal(calls.filter(call => call.kind === 'create').length, 1);

    await handles.get(id).dispose();
    handles.delete(id);
    assert.equal(ctx.agents.get(id), undefined);
    assert.equal(ctx.sessions.get(id), undefined);
    visible = makeVisible();
    await visible.send(parent, id, { requestId: 'cold-followup', text: 'Continue after cold restore' });
    assert.equal((await settle(id, 'cold-followup')).operation.outcome.status, 'completed');
    assert.equal(calls.filter(call => call.kind === 'create').length, 1);
    assert.equal(calls.filter(call => call.kind === 'resume').length, 1);
    assert.equal(calls.find(call => call.kind === 'resume').input.nativeRef, nativeRef);
    assert.equal(calls.find(call => call.kind === 'resume').input.initialized, true);
    assert.equal(handles.get(id).agent.record.reference, reference);
    assert.equal((await visible.read(parent, id, { requestId: 'failed-turn' })).operation.outcome.status, 'failed');
    const events = handles.get(id).agent.session.snapshotEvents();
    assert.equal(events.filter(event => event.type === 'turn/start').length, 3);
    assert.deepEqual(events.filter(event => event.type === 'turn/end').map(event => event.data.reason.kind), [
      'error', 'completed', 'completed',
    ]);
    assert.equal(events.find(event => event.type === 'turn/end').data.reason.error.code, 'WORKBENCH_CLAUDE_FAILED');
    await handles.get(id).dispose();
    handles.delete(id);
    const writer = await ctx.sessionPersistence.open(id, 'write');
    await writer.close();

    const steerId = `${prefix}-failed-steer`;
    const steer = await factory.createAgent(ctx, { sessionId: steerId, meta: { cwd: process.cwd() } });
    handles.set(steerId, steer);
    steer.agent.followup({ content: [{ type: 'text', text: 'Steer original' }], source: { kind: 'user' } });
    await holding;
    steer.agent.steer({ content: [{ type: 'text', text: 'Never execute replacement after failed stop' }], source: { kind: 'user' } });
    await steer.agent.whenIdle();
    assert.equal(steer.agent.record.state, 'ready');
    assert.equal(steer.agent.inbox.nextTurn.length, 1);
    assert.equal(steer.agent.inbox.nextTurn[0].content[0].text, 'Never execute replacement after failed stop');
    assert.equal(calls.some(call => call.text === 'Never execute replacement after failed stop'), false);
    assert.equal(steer.agent.session.snapshotEvents().filter(event => event.type === 'turn/start').length, 1);
    assert.equal(steer.agent.session.snapshotEvents().find(event => event.type === 'turn/end').data.reason.kind, 'error');
    steer.agent.inbox.remove(steer.agent.inbox.nextTurn[0].id);
    steer.agent.followup({ content: [{ type: 'text', text: 'Explicit request after failed stop' }], source: { kind: 'user' } });
    await steer.agent.whenIdle();
    assert.equal(steer.agent.record.state, 'ready');
    assert.equal(steer.agent.blocked, undefined);
    return { failedThenFollowup: true, coldSameNativeRef: true, noAutomaticFailedReplay: true, failedSteerNotReplaced: true };
  } finally {
    for (const handle of handles.values()) await handle.dispose();
    await factory.dispose();
  }
}

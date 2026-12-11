/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createClaudeWorkbenchBackend } from './claude-backend.mjs';
import { effectiveDshPermission, effectiveDshPolicy } from './permissions.mjs';

const nativeRef = '69f02ab4-2c88-4caa-a4f2-0f538581a71d';

function fixture({ permission = 'workspace-write', available = true, init = true, stream = true, usage, events = [], interaction = false, outcome } = {}) {
  const calls = [];
  let requestController;
  const native = {
    nativeRef,
    async execute(input, emit) {
      calls.push({ type: 'execute', input });
      if (interaction) {
        requestController = new AbortController();
        await input.onInteraction({
          kind: 'approval', requestId: 'native-request', toolName: 'Edit', callId: 'tool-call',
        }, requestController.signal);
      }
      if (init) await emit({ type: 'claude/init', data: { sessionId: nativeRef } });
      if (stream) await emit({ type: 'claude/delta', data: { delta: 'hello' } });
      for (const event of events) await emit(event);
      return outcome?.(calls.filter(call => call.type === 'execute').length)
        ?? { status: 'completed', text: 'hello', ...(usage ? { usage } : {}) };
    },
    async cancel() { calls.push({ type: 'cancel' }); requestController?.abort(); },
    async close() { calls.push({ type: 'close' }); },
  };
  const backend = {
    id: 'claude',
    inspect: async () => ({ available }),
    create: async input => { calls.push({ type: 'create', input }); return native; },
    resume: async record => { calls.push({ type: 'resume', record }); return native; },
  };
  const adapter = createClaudeWorkbenchBackend({ backend, permissionFor: () => permission });
  return { adapter, calls, cancelRequest: () => requestController?.abort(), get requestSignal() { return requestController?.signal; } };
}

test('Claude Workbench forwards native interactions and links request cancellation with turn cancellation', async () => {
  const f = fixture({ interaction: true });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  const turn = new AbortController();
  let request;
  let interactionSignal;
  await remote.run({
    text: 'inspect', selection: f.adapter.defaultSelection, signal: turn.signal,
    onText: () => {},
    onInteraction: async (value, signal) => {
      request = value;
      interactionSignal = signal;
      return { decision: 'allow' };
    },
  });
  assert.equal(request.requestId, 'native-request');
  assert.equal(request.kind, 'approval');
  assert.equal(interactionSignal.aborted, false);
  await remote.close();

  for (const source of ['request', 'turn']) {
    const pending = fixture({ interaction: true });
    const session = await pending.adapter.open({ cwd: '/workspace', session: { id: `dsh-${source}` }, selection: pending.adapter.defaultSelection });
    const controller = new AbortController();
    let exposedSignal;
    const run = session.run({
      text: 'inspect', selection: pending.adapter.defaultSelection, signal: controller.signal,
      onText: () => {},
      onInteraction: async (_value, signal) => {
        exposedSignal = signal;
        return new Promise(() => {});
      },
    });
    while (!exposedSignal) await new Promise(resolve => setTimeout(resolve, 0));
    if (source === 'request') pending.cancelRequest();
    else controller.abort();
    await assert.rejects(run, /interaction cancelled/);
    assert.equal(exposedSignal.aborted, true);
    assert.equal(pending.calls.some(call => call.type === 'cancel'), source === 'turn');
    await session.close();
  }
});

test('Claude Workbench inherits DSH permissions and does not duplicate streamed output', async () => {
  const f = fixture();
  await f.adapter.preflight({ cwd: '/workspace' });
  const session = { id: 'dsh-1' };
  const remote = await f.adapter.open({ cwd: '/workspace', session, selection: f.adapter.defaultSelection });
  assert.equal(remote.permission, 'workspace-write');
  assert.match(remote.reference, /^claude-cli:fresh:/);
  const deltas = [];
  assert.deepEqual(await remote.run({ text: 'inspect', selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: delta => deltas.push(delta) }), { status: 'completed' });
  assert.deepEqual(deltas, ['hello']);
  assert.match(remote.reference, /^claude-cli:ready:/);
  assert.equal(f.calls[0].input.permission, 'workspace-write');
  assert.equal(f.calls[1].input.model, undefined);
  await remote.close();
});

test('Claude Workbench uses the final result when the CLI emits no partial text', async () => {
  const f = fixture({ stream: false });
  const session = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  const deltas = [];
  await session.run({ text: 'inspect', selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: delta => deltas.push(delta) });
  assert.deepEqual(deltas, ['hello']);
  await session.close();
});

test('Claude Workbench forwards only native usage fields from the CLI result', async () => {
  const usage = {
    inputTokens: 120,
    outputTokens: 30,
    cachedInputTokens: 80,
    totalTokens: 150,
    totalCostUsd: 0.002,
    costSource: 'native',
  };
  const f = fixture({ usage });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  const result = await remote.run({ text: 'inspect', selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: () => {} });
  assert.deepEqual(result, { status: 'completed', usage });
  await remote.close();
});

test('Claude Workbench projects reasoning and native tool lifecycle events', async () => {
  const f = fixture({ events: [
    { type: 'claude/reasoning', data: { delta: 'Inspecting the files.' } },
    { type: 'claude/tool-start', data: { callId: 'tool-1', name: 'Read', arguments: { file_path: 'README.md' } } },
    { type: 'claude/tool-result', data: { callId: 'tool-1', toolName: 'Read', output: 'Project readme', isError: false } },
  ] });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  const reasoning = [];
  const tools = [];
  const results = [];
  await remote.run({
    text: 'inspect', selection: f.adapter.defaultSelection, signal: new AbortController().signal,
    onText: () => {},
    onReasoning: value => reasoning.push(value),
    onToolStart: value => tools.push(value),
    onToolResult: value => results.push(value),
  });
  assert.deepEqual(reasoning, ['Inspecting the files.']);
  assert.deepEqual(tools, [{ callId: 'tool-1', name: 'Read', arguments: { file_path: 'README.md' } }]);
  assert.deepEqual(results, [{ callId: 'tool-1', output: 'Project readme', isError: false, meta: undefined }]);
  await remote.close();
});

test('Claude Edit result maps a validated native patch to DSH fragment diffs', async () => {
  const nativeResult = {
    filePath: '/workspace/src/sample.txt',
    structuredPatch: [{
      oldStart: 1, oldLines: 2, newStart: 1, newLines: 2,
      lines: [' alpha', '-old', '+new'],
    }],
  };
  const f = fixture({ events: [
    { type: 'claude/tool-start', data: { callId: 'edit-1', name: 'Edit', arguments: { file_path: 'src/sample.txt' } } },
    { type: 'claude/tool-result', data: {
      callId: 'edit-1', toolName: 'Edit', output: 'Updated file', isError: false, nativeResult,
    } },
  ] });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  const results = [];
  await remote.run({
    text: 'edit', selection: f.adapter.defaultSelection, signal: new AbortController().signal,
    onText: () => {}, onReasoning: () => {}, onToolStart: () => {},
    onToolResult: value => results.push(value),
  });
  assert.deepEqual(results[0].meta, {
    diffs: [{ path: 'src/sample.txt', oldText: 'alpha\nold', newText: 'alpha\nnew' }],
  });
  await remote.close();
});

test('Claude Workbench restores the same initialized CLI thread with the current DSH mode', async () => {
  const f = fixture({ permission: 'read-only' });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  await remote.run({ text: 'read', selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: () => {} });
  const reference = remote.reference;
  await remote.close();

  const restored = await f.adapter.open({ cwd: '/workspace', reference, storedPermission: 'read-only',
    session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection });
  assert.equal(restored.reference, reference);
  assert.equal(restored.permission, 'read-only');
  const resume = f.calls.find(call => call.type === 'resume');
  assert.equal(resume.record.nativeRef, nativeRef);
  assert.equal(resume.record.initialized, true);
  assert.equal(resume.record.permission, 'read-only');
  await restored.close();
});

test('an explicitly failed Claude turn remains terminal and releases the same native session for follow-up', async () => {
  const f = fixture({ outcome: turn => turn === 1 ? { status: 'failed', text: 'Native request rejected' } : undefined });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-failed' }, selection: f.adapter.defaultSelection });
  const run = text => remote.run({ text, selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: () => {} });
  assert.deepEqual(await run('First request'), {
    status: 'failed',
    error: { code: 'WORKBENCH_CLAUDE_FAILED', message: 'Native request rejected' },
  });
  assert.equal(remote.reference, `claude-cli:ready:${nativeRef}`);
  assert.deepEqual(await run('Follow-up request'), { status: 'completed' });
  assert.equal(f.calls.filter(call => call.type === 'create').length, 1);
  assert.equal(f.calls.filter(call => call.type === 'execute').length, 2);
  const reference = remote.reference;
  await remote.close();
  const restored = await f.adapter.open({ cwd: '/workspace', reference,
    session: { id: 'dsh-failed' }, selection: f.adapter.defaultSelection });
  assert.equal(restored.reference, reference);
  assert.equal(f.calls.find(call => call.type === 'resume').record.nativeRef, nativeRef);
  assert.equal(f.calls.find(call => call.type === 'resume').record.initialized, true);
  await restored.close();
});

test('a failed Claude result without init preserves a resumable native identity on cold reopen', async () => {
  const f = fixture({
    init: false,
    stream: false,
    events: [{ type: 'claude/result', data: { sessionId: nativeRef, status: 'failed' } }],
    outcome: () => ({ status: 'failed', text: 'Result-only native failure' }),
  });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-result-only' }, selection: f.adapter.defaultSelection });
  assert.equal(remote.reference, `claude-cli:fresh:${nativeRef}`);
  assert.deepEqual(await remote.run({ text: 'First request', selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: () => {} }), {
    status: 'failed',
    error: { code: 'WORKBENCH_CLAUDE_FAILED', message: 'Result-only native failure' },
  });
  const reference = remote.reference;
  assert.equal(reference, `claude-cli:ready:${nativeRef}`);
  await remote.close();
  const restored = await f.adapter.open({ cwd: '/workspace', reference,
    session: { id: 'dsh-result-only' }, selection: f.adapter.defaultSelection });
  assert.equal(restored.reference, reference);
  assert.equal(f.calls.filter(call => call.type === 'create').length, 1);
  assert.equal(f.calls.filter(call => call.type === 'resume').length, 1);
  assert.equal(f.calls.find(call => call.type === 'resume').record.nativeRef, nativeRef);
  assert.equal(f.calls.find(call => call.type === 'resume').record.initialized, true);
  await restored.close();
});

test('Claude protocol failures still reject instead of claiming a confirmed terminal failure', async () => {
  const f = fixture({ events: [{ type: 'claude/delta', data: { delta: 42 } }] });
  const remote = await f.adapter.open({ cwd: '/workspace', session: { id: 'dsh-invalid' }, selection: f.adapter.defaultSelection });
  await assert.rejects(remote.run({ text: 'Request', selection: f.adapter.defaultSelection,
    signal: new AbortController().signal, onText: () => {} }), { code: 'WORKBENCH_CLAUDE_FAILED' });
  await remote.close();
});

test('Claude Workbench adopts an imported native UUID without creating a new CLI session', async () => {
  const f = fixture({ permission: 'read-only' });
  const imported = await f.adapter.open({
    cwd: '/workspace',
    importReference: { harnessId: 'claude', nativeSessionId: nativeRef, formatVersion: 1 },
    session: { id: 'dsh-imported' },
    selection: f.adapter.defaultSelection,
  });
  assert.equal(imported.permission, 'read-only');
  assert.equal(imported.reference, `claude-cli:ready:${nativeRef}`);
  assert.deepEqual(f.calls.map(call => call.type), ['resume']);
  assert.deepEqual(f.calls[0].record, {
    cwd: '/workspace',
    permission: 'read-only',
    model: 'configured',
    nativeRef,
    initialized: true,
  });
  await imported.close();
});

test('Claude refuses to widen a restored DSH read-only session', async () => {
  const f = fixture({ permission: 'workspace-write' });
  await assert.rejects(f.adapter.open({ cwd: '/workspace', reference: `claude-cli:ready:${nativeRef}`,
    storedPermission: 'read-only', session: { id: 'dsh-1' }, selection: f.adapter.defaultSelection }),
  error => error.code === 'WORKBENCH_PERMISSION_WIDENING');
  assert.equal(f.calls.some(call => call.type === 'resume'), false);
});

test('Claude requires its configured CLI and rejects unsupported model selections', async () => {
  const f = fixture({ available: false });
  await assert.rejects(f.adapter.preflight({ cwd: '/workspace' }), error => error.code === 'WORKBENCH_CLAUDE_UNAVAILABLE');
  assert.throws(() => f.adapter.validateSelection({ provider: 'claude', model: 'opus' }), error => error.code === 'WORKBENCH_MODEL_UNAVAILABLE');
});

test('the DSH policy is the shared external Harness permission source', () => {
  const session = {};
  const policy = { resolve: () => ({ mode: 'read-only' }) };
  assert.equal(effectiveDshPermission(session, policy), 'read-only');
  policy.resolve = () => ({ mode: 'workspace-write' });
  assert.equal(effectiveDshPermission(session, policy), 'workspace-write');
  policy.resolve = () => ({ mode: 'danger-full-access' });
  assert.equal(effectiveDshPermission(session, policy), 'workspace-write');
  policy.resolve = () => ({ mode: 'unknown' });
  assert.throws(() => effectiveDshPermission(session, policy), error => error.code === 'WORKBENCH_PERMISSION_UNAVAILABLE');
});

test('the trusted full policy resolves once at each boundary and preserves authorized roots', () => {
  const session = {id:'trusted'};
  let calls=0;
  const raw={mode:'danger-full-access',workspaceRoot:'/workspace',additionalWritableRoots:['/extra'],sessionId:'trusted'};
  const resolver={resolve({session:live}){assert.equal(live,session);calls++;return raw;}};
  const policy=effectiveDshPolicy(session,resolver);
  assert.equal(calls,1);
  assert.deepEqual(policy,{...raw,mode:'workspace-write'});
  policy.additionalWritableRoots.push('/untrusted');
  assert.deepEqual(raw.additionalWritableRoots,['/extra']);
  raw.mode='read-only';
  assert.equal(effectiveDshPolicy(session,resolver).mode,'read-only');
});

test('Claude Driver carries a live policy resolver through native open without serializing grants', async () => {
  const f=fixture();
  const nativeBackend={id:'claude',inspect:async()=>({available:true}),
    create:async input=>{f.calls.push({type:'policy-open',input});return {nativeRef,close:async()=>{}};},
    resume:async()=>{throw Error('not expected');}};
  let mode='workspace-write';
  const session={id:'live'};
  const adapter=createClaudeWorkbenchBackend({backend:nativeBackend,permissionFor:()=>mode,
    policyFor:live=>{assert.equal(live,session);return {mode,workspaceRoot:'/workspace',sessionId:live.id};}});
  const opened=await adapter.open({cwd:'/workspace',session,selection:adapter.defaultSelection});
  const resolver=f.calls[0].input.policyFor;
  assert.equal(resolver().mode,'workspace-write');
  mode='read-only';
  assert.equal(resolver().mode,'read-only');
  await opened.close();
});

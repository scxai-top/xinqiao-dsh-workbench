/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { PassThrough, Writable } from 'node:stream';
import test from 'node:test';
import { createCodexBackend, managedCodexPort } from '../runtime.mjs';
import { createCodexWorkbenchBackend } from './codex-backend.mjs';

function server({
  holdTurns = false, failStart = false, includeUsage = false, includeActivity = false,
  includeFileChanges = false, includeFast = true, failSettings = false,
  includeApprovalRequest = false, includeQuestionRequest = false,
  completeBeforeInteractionAnswer = false, holdAfterInteractionResponse = false,
  requestThreadId, requestTurnId, failFirstTurn = false,
  readThread = {}, resumeThread = {}, resumeSettings = {},
} = {}) {
  const requests = [];
  const responses = [];
  const handles = [];
  const spawn = async () => {
    const stdout = new PassThrough();
    let resolveDone;
    const done = new Promise(resolve => { resolveDone = resolve; });
    let terminated = false;
    let settings = { model: 'gpt-test', serviceTier: null, effort: 'medium' };
    const handle = {
      stdout,
      done,
      get terminated() { return terminated; },
      async waitForExit() { return true; },
      terminate() {
        if (terminated) return;
        terminated = true;
        stdout.end();
        resolveDone({ exitCode: 0 });
      },
    };
    const answer = value => terminated ? false : stdout.write(`${JSON.stringify(value)}\n`);
    let turnNumber = 0;
    let threadId = 'thread-1';
    let pendingResponseCount = 0;
    let completeTurn;
    const stdin = new Writable({
      write(chunk, _encoding, callback) {
        try {
          for (const line of chunk.toString().split('\n').filter(Boolean)) {
            const request = JSON.parse(line);
            requests.push(request);
            if (Object.hasOwn(request, 'result') || Object.hasOwn(request, 'error')) {
              responses.push(request);
              if (pendingResponseCount > 0 && --pendingResponseCount === 0 && !holdAfterInteractionResponse) completeTurn?.();
              continue;
            }
            if (!Object.hasOwn(request, 'id')) continue;
            if (request.method === 'initialize') answer({ id: request.id, result: {} });
            else if (request.method === 'model/list') answer({ id: request.id, result: { data: [
              { model: 'gpt-test', displayName: 'Test Codex', isDefault: true, defaultReasoningEffort: 'medium',
                supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'medium' }],
                ...(includeFast ? { serviceTiers: [{ id: 'priority' }] } : {}) },
            ], nextCursor: null } });
            else if (request.method === 'thread/start') {
              if (failStart) answer({ id: request.id, error: { code: -1, message: 'start failed' } });
              else {
                settings = { ...settings, model: request.params.model ?? settings.model,
                  ...(Object.hasOwn(request.params, 'serviceTier') ? { serviceTier: request.params.serviceTier } : {}) };
                answer({ id: request.id, result: { thread: { id: threadId }, ...settings } });
              }
            } else if (request.method === 'thread/read') {
              answer({ id: request.id, result: { thread: { id: request.params.threadId,
                cwd: '/workspace', status: { type: 'idle' }, turns: [], ...readThread } } });
            } else if (request.method === 'thread/resume') {
              threadId = request.params.threadId;
              settings = { ...settings, model: request.params.model ?? settings.model,
                ...(Object.hasOwn(request.params, 'serviceTier') ? { serviceTier: request.params.serviceTier } : {}) };
              answer({ id: request.id, result: { thread: { id: threadId,
                cwd: request.params.cwd, status: { type: 'idle' }, turns: [], ...resumeThread }, ...settings, ...resumeSettings } });
            } else if (request.method === 'thread/settings/update') {
              if (failSettings) answer({ id: request.id, error: { code: -1, message: 'settings rejected' } });
              else {
                const previous = { ...settings };
                answer({ id: request.id, result: {} });
                setImmediate(() => {
                  answer({ method: 'thread/settings/updated', params: { threadId, threadSettings: previous } });
                  settings = { ...settings, ...request.params };
                  delete settings.threadId;
                  answer({ method: 'thread/settings/updated', params: { threadId, threadSettings: settings } });
                });
              }
            } else if (request.method === 'turn/start') {
              if (Object.hasOwn(request.params, 'model')) settings.model = request.params.model;
              if (Object.hasOwn(request.params, 'serviceTier')) settings.serviceTier = request.params.serviceTier;
              if (Object.hasOwn(request.params, 'effort')) settings.effort = request.params.effort;
              const turnId = `turn-${++turnNumber}`;
              let completed = false;
              completeTurn = () => {
                if (completed) return;
                completed = true;
                answer({ method: 'turn/completed', params: { threadId, turn: { id: turnId,
                  status: failFirstTurn && turnNumber === 1 ? 'failed' : 'completed' } } });
              };
              answer({ id: request.id, result: { turn: { id: turnId } } });
              if (!holdTurns) setImmediate(() => {
                pendingResponseCount = Number(includeApprovalRequest) + Number(includeQuestionRequest);
                if (includeApprovalRequest) answer({
                  id: 'approval-request-1',
                  method: 'item/commandExecution/requestApproval',
                  params: { threadId: requestThreadId ?? threadId, turnId: requestTurnId ?? turnId,
                    itemId: 'approval-item-1', command: 'git status', cwd: '/workspace' },
                });
                if (includeQuestionRequest) answer({
                  id: 'question-request-1',
                  method: 'item/tool/requestUserInput',
                  params: {
                    threadId: requestThreadId ?? threadId, turnId: requestTurnId ?? turnId,
                    itemId: 'question-item-1', title: 'Choose a plan',
                    questions: [
                      { id: 'mode', header: 'Mode', question: 'Which mode?', isOther: false, isSecret: false,
                        options: [{ label: 'Read', description: 'Inspect only' }, { label: 'Write', description: 'Edit files' }] },
                      { id: 'notes', header: 'Notes', question: 'Additional context?', isOther: true, isSecret: false, options: null },
                    ],
                  },
                });
                if (includeActivity) {
                  answer({ method: 'item/reasoning/summaryTextDelta', params: { threadId, turnId, delta: 'Checking the request.' } });
                  answer({ method: 'item/started', params: { threadId, turnId,
                    item: { type: 'commandExecution', id: 'command-1', command: 'pwd', cwd: '/workspace' } } });
                  answer({ method: 'item/commandExecution/outputDelta', params: { threadId, turnId, itemId: 'command-1', delta: '/workspace\n' } });
                  answer({ method: 'item/completed', params: { threadId, turnId,
                    item: { type: 'commandExecution', id: 'command-1', status: 'completed', exitCode: 0, aggregatedOutput: '/workspace\n' } } });
                }
                if (includeFileChanges) {
                  const initial = [{ path: 'src/app.ts', kind: { type: 'update', move_path: null }, diff: '-old\n+working\n' }];
                  const latest = [{ path: 'src/app.ts', kind: { type: 'update', move_path: null }, diff: '-old\n+done\n' }];
                  answer({ method: 'item/started', params: { threadId, turnId,
                    item: { type: 'fileChange', id: 'file-1', changes: initial } } });
                  answer({ method: 'item/fileChange/patchUpdated', params: { threadId, turnId, itemId: 'file-1', changes: latest } });
                  answer({ method: 'item/completed', params: { threadId, turnId,
                    item: { type: 'fileChange', id: 'file-1', status: 'completed', changes: latest } } });
                  answer({ method: 'item/started', params: { threadId, turnId,
                    item: { type: 'fileChange', id: 'file-failed', changes: initial } } });
                  answer({ method: 'item/completed', params: { threadId, turnId,
                    item: { type: 'fileChange', id: 'file-failed', status: 'failed', changes: initial } } });
                }
                if (includeUsage) {
                  answer({ method: 'turn/started', params: { threadId, turn: { id: turnId } } });
                  answer({ method: 'thread/tokenUsage/updated', params: { threadId,
                    tokenUsage: { last: { totalTokens: 130 }, modelContextWindow: 200000 } } });
                  answer({ method: 'item/started', params: { threadId, turnId, item: { type: 'agentMessage' } } });
                }
                answer({ method: 'item/agentMessage/delta', params: { threadId, turnId, delta: 'hello' } });
                if (includeUsage) answer({ method: 'rawResponse/completed', params: { threadId, turnId,
                  responseId: 'response-1', usage: {
                    inputTokens: 100, outputTokens: 20, cachedInputTokens: 50, cacheWriteInputTokens: 10,
                  } } });
                if (pendingResponseCount === 0 || completeBeforeInteractionAnswer) completeTurn();
              });
            } else if (request.method === 'turn/interrupt') {
              answer({ id: request.id, result: {} });
              setImmediate(() => answer({ method: 'turn/completed', params: {
                threadId, turn: { id: request.params.turnId, status: 'interrupted' },
              } }));
            } else answer({ id: request.id, error: { code: -32601, message: 'unexpected request' } });
          }
          callback();
        } catch (error) { callback(error); }
      },
    });
    handle.stdin = stdin;
    handles.push(handle);
    return managedCodexPort(handle);
  };
  return { requests, responses, handles, spawn };
}

function codexBackend(fake) {
  return createCodexBackend({
    rpcTimeoutMs: 1000,
    inspect: async () => ({ available: true }),
    spawn: fake.spawn,
  });
}

test('Codex Workbench discovers models, creates a session, streams output and forwards selection', async () => {
  const fake = server();
  const nativeBackend = codexBackend(fake);
  const backend = createCodexWorkbenchBackend({ backend: nativeBackend, permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  assert.deepEqual(backend.defaultSelection, { provider: 'codex', model: 'gpt-test', serviceTier: null, reasoningEffort: 'medium' });
  assert.equal(backend.models.groups[0].models[0].name, 'Test Codex');
  assert.equal(backend.models.groups[0].models[0].fastServiceTier, 'priority');

  const remote = await backend.open({ cwd: '/workspace', sessionId: session.id, session, selection: backend.defaultSelection });
  assert.equal(remote.permission, 'workspace-write');
  const createdThread = fake.requests.find(request => request.method === 'thread/start');
  assert.equal(createdThread.params.approvalPolicy, 'on-request');
  const deltas = [];
  const outcome = await remote.run({
    text: 'inspect this project', turn: 1, selection: { provider: 'codex', model: 'gpt-test', reasoningEffort: 'low' },
    signal: new AbortController().signal, onText: delta => deltas.push(delta),
  });
  assert.deepEqual(outcome, { status: 'completed', usage: {} });
  assert.deepEqual(deltas, ['hello']);
  const turn = fake.requests.find(request => request.method === 'turn/start');
  assert.equal(turn.params.model, 'gpt-test');
  assert.equal(turn.params.serviceTier, null);
  assert.equal(turn.params.effort, 'low');
  await remote.close();
});

test('an explicitly failed Codex turn releases the same native thread for follow-up', async () => {
  const fake = server({ failFirstTurn: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-failed', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  const reference = remote.reference;
  const run = turn => remote.run({
    text: `Request ${turn}`, turn, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
  });
  assert.deepEqual(await run(1), {
    status: 'failed',
    error: { code: 'WORKBENCH_CODEX_FAILED', message: 'Codex reported a failed turn' },
  });
  assert.deepEqual(await run(2), { status: 'completed', usage: {} });
  assert.equal(remote.reference, reference);
  assert.equal(fake.requests.filter(request => request.method === 'thread/start').length, 1);
  const turns = fake.requests.filter(request => request.method === 'turn/start');
  assert.equal(turns.length, 2);
  assert.equal(turns[0].params.threadId, turns[1].params.threadId);
  await remote.close();
});

test('Codex approval request is answered through the same native RPC using DSH allow/deny', async () => {
  const fake = server({ includeApprovalRequest: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  const requests = [];
  await remote.run({
    text: 'run a command', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
    onInteraction: async request => {
      requests.push(request);
      return { decision: 'allow' };
    },
  });
  assert.deepEqual(requests, [{
    kind: 'approval',
    requestId: 'approval-request-1',
    title: 'Approve command execution',
    detail: 'git status',
    toolName: 'commandExecution',
    callId: 'approval-item-1',
  }]);
  assert.deepEqual(fake.responses, [{ id: 'approval-request-1', result: { decision: 'accept' } }]);
  await remote.close();
});

test('Codex rejects server requests owned by a different thread or turn', async t => {
  for (const scenario of [
    { name: 'thread', requestThreadId: 'thread-other', expected: 'another Codex thread' },
    { name: 'turn', requestTurnId: 'turn-stale', expected: 'another Codex turn' },
  ]) {
    await t.test(scenario.name, async () => {
      const fake = server({ includeApprovalRequest: true, ...scenario });
      const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
      const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
      await backend.preflight({ cwd: '/workspace', session });
      const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
      const interactions = [];
      const result = await remote.run({
        text: 'run a command', turn: 1, selection: backend.defaultSelection,
        signal: new AbortController().signal, onText: () => {},
        onInteraction: request => interactions.push(request),
      });
      assert.equal(result.status, 'completed');
      assert.deepEqual(interactions, []);
      assert.deepEqual(fake.responses, [{
        id: 'approval-request-1',
        error: { code: -32602, message: `Server request belongs to ${scenario.expected}` },
      }]);
      await remote.close();
    });
  }
});

test('Codex consumes each native server request id only once', async () => {
  const fake = server({ includeApprovalRequest: true });
  const native = codexBackend(fake);
  const session = await native.create({ cwd: '/workspace', permission: 'workspace-write' });
  const result = await session.execute({ text: 'run a command', model: 'gpt-test' }, async event => {
    if (event.type !== 'server/request') return;
    await session.respond(event.data.requestId, { decision: 'accept' });
    await assert.rejects(session.respond(event.data.requestId, { decision: 'decline' }),
      /Unknown or already answered Codex request/);
  });
  assert.equal(result.status, 'completed');
  assert.deepEqual(fake.responses, [{ id: 'approval-request-1', result: { decision: 'accept' } }]);
  await session.close();
});

test('Codex question batch is validated and answered on its original request id', async () => {
  const fake = server({ includeQuestionRequest: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  let projected;
  await remote.run({
    text: 'continue with a decision', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
    onInteraction: async request => {
      projected = request;
      return { answers: { mode: ['Write'], notes: ['Keep the diff small'] } };
    },
  });
  assert.deepEqual(projected, {
    kind: 'questions',
    requestId: 'question-request-1',
    title: 'Choose a plan',
    callId: 'question-item-1',
    questions: [
      { id: 'mode', question: 'Which mode?', options: [
        { label: 'Read', description: 'Inspect only' }, { label: 'Write', description: 'Edit files' },
      ], multiple: false, allowOther: false, secret: false, optional: false },
      { id: 'notes', question: 'Additional context?', multiple: false, allowOther: true,
        secret: false, optional: false },
    ],
  });
  assert.deepEqual(fake.responses, [{
    id: 'question-request-1',
    result: { answers: { mode: { answers: ['Write'] }, notes: { answers: ['Keep the diff small'] } } },
  }]);
  await remote.close();
});

test('Codex invalid question answers fail closed and interrupt the turn', async () => {
  const fake = server({ includeQuestionRequest: true, holdAfterInteractionResponse: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  await assert.rejects(remote.run({
    text: 'continue with a decision', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
    onInteraction: async () => ({ answers: { mode: ['Invented option'], notes: ['context'] } }),
  }), /Codex interaction could not be completed/);
  assert.deepEqual(fake.responses, [{ id: 'question-request-1', result: { answers: {} } }]);
  assert.ok(fake.requests.some(request => request.method === 'turn/interrupt'));
  await remote.close();
});

test('Codex approval without a DSH answer handler is declined and never reported complete', async () => {
  const fake = server({ includeApprovalRequest: true, holdAfterInteractionResponse: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  await assert.rejects(remote.run({
    text: 'run a command', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
  }), /No DSH interaction handler is available/);
  assert.deepEqual(fake.responses, [{ id: 'approval-request-1', result: { decision: 'decline' } }]);
  assert.ok(fake.requests.some(request => request.method === 'turn/interrupt'));
  await remote.close();
});

test('Codex Fast is catalog-gated and only changes after matching settings confirmation', async () => {
  const fake = server();
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  const agent = { backend: remote };

  await backend.selectModel(agent, { provider: 'codex', model: 'gpt-test', serviceTier: 'priority', reasoningEffort: 'medium' });
  const update = fake.requests.find(request => request.method === 'thread/settings/update');
  assert.deepEqual(update.params, { threadId: 'thread-1', model: 'gpt-test', serviceTier: 'priority' });
  assert.deepEqual(await remote.selectModel({ model: 'gpt-test', serviceTier: 'priority' }), {
    model: 'gpt-test', serviceTier: 'priority', effort: 'medium',
  });

  await remote.run({ text: 'fast turn', turn: 1, selection: {
    provider: 'codex', model: 'gpt-test', serviceTier: 'priority', reasoningEffort: 'medium',
  }, signal: new AbortController().signal, onText: () => {} });
  const turn = fake.requests.find(request => request.method === 'turn/start');
  assert.equal(turn.params.serviceTier, 'priority');
  assert.equal(turn.params.effort, 'medium');
  await remote.close();
});

test('Codex Fast cannot be selected when priority is absent or native settings reject it', async () => {
  const unsupported = server({ includeFast: false });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(unsupported), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  assert.equal(backend.models.groups[0].models[0].fastServiceTier, undefined);
  assert.throws(() => backend.validateSelection({ provider: 'codex', model: 'gpt-test', serviceTier: 'priority' }), /unavailable/);
  const unsupportedRemote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  await assert.rejects(unsupportedRemote.selectModel({ model: 'gpt-test', serviceTier: 'priority' }), /unavailable/);
  await unsupportedRemote.close();

  const rejected = server({ failSettings: true });
  const rejectedBackend = createCodexWorkbenchBackend({ backend: codexBackend(rejected), permissionFor: () => 'workspace-write' });
  await rejectedBackend.preflight({ cwd: '/workspace', session });
  const rejectedRemote = await rejectedBackend.open({ cwd: '/workspace', session, selection: rejectedBackend.defaultSelection });
  await assert.rejects(rejectedRemote.selectModel({ model: 'gpt-test', serviceTier: 'priority' }), /settings rejected/);
  await rejectedRemote.close();
});

test('Codex Workbench resumes the exact native thread and confirms cancellation', async () => {
  const fake = server({ holdTurns: true });
  const nativeBackend = codexBackend(fake);
  const backend = createCodexWorkbenchBackend({ backend: nativeBackend, permissionFor: () => 'read-only' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const selection = { ...backend.defaultSelection, serviceTier: 'priority' };
  const remote = await backend.open({ cwd: '/workspace', reference: 'thread-existing', session, selection });
  assert.equal(remote.reference, 'thread-existing');
  const resume = fake.requests.find(request => request.method === 'thread/resume');
  assert.equal(resume.params.threadId, 'thread-existing');
  assert.equal(resume.params.model, 'gpt-test');
  assert.equal(resume.params.serviceTier, 'priority');

  const controller = new AbortController();
  const running = remote.run({ text: 'stop me', turn: 1, selection,
    signal: controller.signal, onText: () => {} });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort({ kind: 'user' });
  await remote.cancel();
  assert.deepEqual(await running, { status: 'cancelled' });
  assert.ok(fake.requests.some(request => request.method === 'turn/interrupt'));
  await remote.close();
});

test('trusted Codex import uses the exact opaque string and the same read/resume connection without a turn', async () => {
  const fake = server();
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-import', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const importReference = { harnessId: 'codex', nativeSessionId: 'opaque_thread.1', formatVersion: 1 };
  await assert.rejects(backend.open({ cwd: '/workspace', session, importReference }),
    { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
  assert.equal(fake.handles.length, 1);
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection,
    importReference });
  assert.equal(remote.reference, 'opaque_thread.1');
  assert.equal(remote.permission, 'workspace-write');
  assert.equal(fake.handles.length, 2); // catalog and the one native writer
  assert.deepEqual(fake.requests.filter(row => row.method.startsWith('thread/')).map(row => row.method),
    ['thread/read', 'thread/resume']);
  assert.equal(fake.requests.find(row => row.method === 'thread/resume').params.threadId, 'opaque_thread.1');
  assert.equal(fake.requests.some(row => ['thread/start', 'turn/start'].includes(row.method)), false);
  await remote.close();
  assert.ok(fake.handles.every(handle => handle.terminated));
});

test('exact Codex restore/import refuses busy, unknown, wrong cwd/identity and changed model before any turn', async () => {
  for (const invalid of [
    { readThread: { status: { type: 'active' } } },
    { readThread: { turns: [{ status: 'inProgress' }] } },
    { readThread: { status: { type: 'unknown' } } },
    { readThread: { cwd: '/other' } },
    { readThread: { id: 'other-id' } },
    { resumeThread: { status: { type: 'active' } } },
    { resumeThread: { status: { type: 'notLoaded' } } },
    { resumeThread: { status: undefined } },
    { resumeThread: { cwd: '/other' } },
    { resumeThread: { id: 'other-id' } },
    { resumeSettings: { model: 'other-model' } },
    { resumeSettings: { serviceTier: 'priority' } },
  ]) {
    const fake = server(invalid);
    const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'read-only' });
    await backend.preflight({ cwd: '/workspace' });
    await assert.rejects(backend.open({ cwd: '/workspace', session: { id: 'target' },
      reference: 'source-id', storedPermission: 'read-only', selection: backend.defaultSelection }));
    assert.equal(fake.requests.some(row => ['thread/start', 'turn/start'].includes(row.method)), false);
    if (invalid.readThread) assert.equal(fake.requests.some(row => row.method === 'thread/resume'), false);
    assert.ok(fake.handles.every(handle => handle.terminated));
  }
});

test('Codex Workbench returns the native per-turn usage snapshot from App Server events', async () => {
  const fake = server({ includeUsage: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  const result = await remote.run({
    text: 'inspect this project', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
  });
  assert.equal(result.status, 'completed');
  const { outputTokensPerSecond, timeToFirstOutputMs, ...stableUsage } = result.usage;
  assert.deepEqual(stableUsage, {
    inputTokens: 100, outputTokens: 20, cachedInputTokens: 50, cacheWriteInputTokens: 10,
    totalTokens: 120, contextUsedTokens: 130, contextWindowTokens: 200000,
  });
  assert.ok(outputTokensPerSecond === undefined || Number.isFinite(outputTokensPerSecond));
  assert.ok(timeToFirstOutputMs === undefined || Number.isFinite(timeToFirstOutputMs));
  await remote.close();
});

test('Codex Workbench projects reasoning and command lifecycle from App Server events', async () => {
  const fake = server({ includeActivity: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  const reasoning = [];
  const tools = [];
  const results = [];
  await remote.run({
    text: 'inspect this project', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal,
    onText: () => {},
    onReasoning: value => reasoning.push(value),
    onToolStart: value => tools.push(value),
    onToolResult: value => results.push(value),
  });
  assert.deepEqual(reasoning, ['Checking the request.']);
  assert.deepEqual(tools, [{
    callId: 'command-1', name: 'commandExecution',
    arguments: { command: 'pwd', cwd: '/workspace' },
  }]);
  assert.deepEqual(results, [{ callId: 'command-1', output: '/workspace\n', isError: false }]);
  await remote.close();
});

test('Codex Workbench forwards native file change start, patch replacement, and item outcome', async () => {
  const fake = server({ includeFileChanges: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await backend.preflight({ cwd: '/workspace', session });
  const remote = await backend.open({ cwd: '/workspace', session, selection: backend.defaultSelection });
  const changes = [];
  await remote.run({
    text: 'change a file', turn: 1, selection: backend.defaultSelection,
    signal: new AbortController().signal, onText: () => {},
    onFileChanges: value => changes.push(value),
  });
  assert.deepEqual(changes.map(({ itemId, status }) => ({ itemId, status })), [
    { itemId: 'file-1', status: 'inProgress' },
    { itemId: 'file-1', status: 'inProgress' },
    { itemId: 'file-1', status: 'completed' },
    { itemId: 'file-failed', status: 'inProgress' },
    { itemId: 'file-failed', status: 'failed' },
  ]);
  assert.equal(changes[1].changes[0].diff, '-old\n+done\n');
  await remote.close();
});

test('Codex protocol failures reject creation without silently changing Harness', async () => {
  const fake = server({ failStart: true });
  const backend = createCodexWorkbenchBackend({ backend: codexBackend(fake), permissionFor: () => 'workspace-write' });
  const session = { id: 'dsh-session', header: { cwd: '/workspace' } };
  await assert.rejects(backend.open({ cwd: '/workspace', session, selection: { provider: 'codex', model: 'gpt-test' } }), /start failed/);
  assert.ok(fake.requests.some(request => request.method === 'thread/start'));
  assert.equal(fake.requests.some(request => request.method === 'thread/resume'), false);
});

test('a read-only Codex Session cannot be restored with broader permissions', async () => {
  let resumed = false;
  const backend = createCodexWorkbenchBackend({ backend: {
    id: 'codex', listModels: async () => [], create: async () => { throw new Error('unexpected create'); },
    resume: async () => { resumed = true; throw new Error('unexpected resume'); },
  }, permissionFor: () => 'workspace-write' });
  await assert.rejects(backend.open({ cwd: '/workspace', reference: 'native-thread', storedPermission: 'read-only',
    session: { id: 'dsh-session', header: { cwd: '/workspace' } } }), error => error.code === 'WORKBENCH_PERMISSION_WIDENING');
  assert.equal(resumed, false);
});

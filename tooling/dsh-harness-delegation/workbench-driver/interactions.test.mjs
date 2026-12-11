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
import { createWorkbenchInteractionHandler } from './interactions.mjs';

function fixture({ ask, approval, isRoot = true } = {}) {
  const agent = { id: 'parent-session' };
  const calls = { questions: [], approvals: [], started: [], results: [] };
  const ctx = {
    agents: {
      get: id => id === agent.id ? agent : undefined,
      roots: () => isRoot ? [agent] : [],
    },
    userQuestions: {
      async ask(request) {
        calls.questions.push(request);
        if (ask) return ask(request);
        return { answers: request.questions.map(question => ({
          id: question.id,
          selected: question.options?.length ? [question.options[0].label] : [],
          ...(!question.options ? { custom: 'typed answer' } : {}),
        })) };
      },
    },
    approval: {
      async request(request) {
        calls.approvals.push(request);
        return approval ? approval(request) : 'allowed-once';
      },
    },
  };
  const handler = createWorkbenchInteractionHandler({
    ctx,
    agent,
    onQuestionStart: value => calls.started.push(value),
    onQuestionResult: value => calls.results.push(value),
  });
  return { agent, calls, ctx, handler };
}

function questionsRequest(overrides = {}) {
  return {
    kind: 'questions',
    requestId: 'native-request-1',
    callId: 'native-tool-call-1',
    title: 'Need a decision',
    questions: [{
      id: 'path',
      question: 'Which path should I take?',
      options: [{ label: 'A', description: 'First option' }, { label: 'B' }],
      multiple: false,
      allowOther: true,
    }],
    ...overrides,
  };
}

test('question requests use DSH structured composer and map selected labels back', async () => {
  const { calls, handler } = fixture();
  const response = await handler(questionsRequest());
  assert.deepEqual(response, { answers: { path: ['A'] } });
  assert.deepEqual(calls.questions[0], {
    agent: calls.questions[0].agent,
    wait: { callId: calls.started[0].callId },
    questions: [{
      id: 'path',
      question: 'Which path should I take?',
      header: 'Need a decision',
      options: [{ label: 'A', description: 'First option' }, { label: 'B' }],
    }],
  });
  assert.notEqual(calls.started[0].callId, 'native-tool-call-1');
  assert.deepEqual(calls.results[0], {
    callId: calls.started[0].callId,
    nativeCallId: 'native-tool-call-1',
    answer: response,
  });
});

test('DSH registries without roots use the exact live Session origin contract', async () => {
  const f = fixture();
  delete f.ctx.agents.roots;
  f.agent.session = { id: f.agent.id, header: {} };
  assert.deepEqual(await f.handler(questionsRequest()), { answers: { path: ['A'] } });
  for (const session of [
    undefined,
    { id: 'other', header: {} },
    { id: f.agent.id },
    { id: f.agent.id, header: { origin: 'subagent' } },
  ]) {
    const invalid = fixture();
    delete invalid.ctx.agents.roots;
    invalid.agent.session = session;
    await assert.rejects(invalid.handler(questionsRequest()), { code: 'WORKBENCH_INTERACTION_OWNER_INVALID' });
    assert.equal(invalid.calls.questions.length, 0);
  }
  const foreign = fixture();
  delete foreign.ctx.agents.roots;
  foreign.agent.session = { id: foreign.agent.id, header: {} };
  foreign.ctx.agents.get = () => ({ ...foreign.agent });
  await assert.rejects(foreign.handler(questionsRequest()), { code: 'WORKBENCH_INTERACTION_OWNER_INVALID' });
});

test('free text and multi-select preserve DSH answer semantics', async () => {
  const { calls, handler } = fixture({
    ask: async request => ({
      answers: [
        { id: 'text', selected: [], custom: 'two\nlines' },
        { id: 'features', selected: ['One', 'Two'] },
      ],
    }),
  });
  const response = await handler(questionsRequest({
    requestId: 'native-request-2',
    questions: [
      { id: 'text', question: 'Describe it', allowOther: true },
      {
        id: 'features', question: 'Choose features',
        options: [{ label: 'One' }, { label: 'Two' }],
        multiple: true,
      },
    ],
  }));
  assert.deepEqual(response, { answers: { text: ['two\nlines'], features: ['One', 'Two'] } });
  assert.deepEqual(calls.questions[0].questions[1], {
    id: 'features', question: 'Choose features', header: 'Need a decision',
    options: [{ label: 'One' }, { label: 'Two' }], multiSelect: true,
  });
});

test('approval uses the scoped DSH approval seam and only grants allowed-once', async () => {
  const { calls, handler } = fixture();
  assert.deepEqual(await handler({
    kind: 'approval', requestId: 'approval-1', callId: 'command-1',
    toolName: 'commandExecution', title: 'Run command', detail: 'npm test',
  }), { decision: 'allow' });
  assert.equal(calls.approvals[0].agent.id, 'parent-session');
  assert.equal(calls.approvals[0].toolName, 'commandExecution');
  assert.equal(calls.approvals[0].callId, 'command-1');
  assert.equal(calls.approvals[0].reason, 'npm test');

  const denied = fixture({ approval: async () => 'unavailable' });
  assert.deepEqual(await denied.handler({
    kind: 'approval', requestId: 'approval-2', toolName: 'fileChange',
  }), { decision: 'deny' });
});

test('secret questions are rejected before reaching the composer', async () => {
  const { calls, handler } = fixture();
  await assert.rejects(handler(questionsRequest({
    questions: [{ id: 'token', question: 'Token', secret: true, allowOther: true }],
  })), { code: 'WORKBENCH_SECRET_INTERACTION_UNSUPPORTED' });
  assert.equal(calls.questions.length, 0);
  assert.equal(calls.started.length, 0);
});

test('unanswered required questions and invalid DSH answer shapes fail closed', async t => {
  const cases = [
    ['missing required answer', { answers: [{ id: 'path', selected: [] }] }],
    ['unknown option', { answers: [{ id: 'path', selected: ['not offered'] }] }],
    ['multiple answers for single-select', { answers: [{ id: 'path', selected: ['A', 'B'] }] }],
    ['unoffered custom answer', { answers: [{ id: 'path', selected: ['A'], custom: 'other' }] }],
    ['missing question id', { answers: [{ id: 'other', selected: ['A'] }] }],
    ['duplicate answer id', { answers: [{ id: 'path', selected: ['A'] }, { id: 'path', selected: ['B'] }] }],
  ];
  for (const [name, answer] of cases) {
    await t.test(name, async () => {
      const { calls, handler } = fixture({ ask: async () => answer });
      const request = questionsRequest({
        questions: [{ ...questionsRequest().questions[0], allowOther: false }],
      });
      await assert.rejects(handler(request), {
        code: 'WORKBENCH_INTERACTION_RESPONSE_INVALID',
      });
      assert.equal(calls.results.length, 1);
      assert.ok(calls.results[0].error);
    });
  }
});

test('native request IDs are one-shot even after successful completion', async () => {
  const { handler } = fixture();
  const request = questionsRequest();
  await handler(request);
  await assert.rejects(handler(request), { code: 'WORKBENCH_INTERACTION_REPLAYED' });
});

test('the exact active DSH root owns the native interaction', async () => {
  const nonRoot = fixture({ isRoot: false });
  await assert.rejects(nonRoot.handler(questionsRequest()), { code: 'WORKBENCH_INTERACTION_OWNER_INVALID' });
  assert.equal(nonRoot.calls.questions.length, 0);

  const foreign = fixture();
  foreign.ctx.agents.get = () => undefined;
  await assert.rejects(foreign.handler(questionsRequest()), { code: 'WORKBENCH_INTERACTION_OWNER_INVALID' });
  assert.equal(foreign.calls.questions.length, 0);
});

test('turn cancellation withdraws the UI wait and ignores its late answer', async () => {
  let finishAnswer;
  const controller = new AbortController();
  const { calls, ctx, agent } = fixture({
    ask: () => new Promise(resolve => { finishAnswer = resolve; }),
  });
  const handler = createWorkbenchInteractionHandler({
    ctx, agent, signal: controller.signal,
    onQuestionResult: value => calls.results.push(value),
  });
  const pending = handler(questionsRequest());
  while (!finishAnswer) await new Promise(resolve => setImmediate(resolve));
  controller.abort(Object.assign(new Error('turn cancelled'), { code: 'WORKBENCH_INTERACTION_CANCELLED' }));
  await assert.rejects(pending, { code: 'WORKBENCH_INTERACTION_CANCELLED' });
  finishAnswer({ answers: [{ id: 'path', selected: ['A'] }] });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.results.map(result => Object.keys(result)), [['callId', 'nativeCallId', 'error']]);
  await assert.rejects(handler(questionsRequest()), { code: 'WORKBENCH_INTERACTION_REPLAYED' });
});

test('expired requests do not reach approval or question answerers', async () => {
  const { calls, handler } = fixture();
  const expired = new Date(Date.now() - 1000).toISOString();
  await assert.rejects(handler(questionsRequest({ expiresAt: expired })), {
    code: 'WORKBENCH_INTERACTION_EXPIRED',
  });
  assert.equal(calls.questions.length, 0);
  await assert.rejects(handler({
    kind: 'approval', requestId: 'expired-approval', toolName: 'commandExecution', expiresAt: expired,
  }), { code: 'WORKBENCH_INTERACTION_EXPIRED' });
  assert.equal(calls.approvals.length, 0);
});

test('pending expiry aborts the DSH answerer and does not accept a late answer', async () => {
  let finishAnswer;
  const { calls, handler } = fixture({
    ask: request => {
      request.signal.addEventListener('abort', () => {}, { once: true });
      return new Promise(resolve => { finishAnswer = resolve; });
    },
  });
  const pending = handler(questionsRequest({
    expiresAt: new Date(Date.now() + 20).toISOString(),
  }));
  await assert.rejects(pending, { code: 'WORKBENCH_INTERACTION_EXPIRED' });
  finishAnswer({ answers: [{ id: 'path', selected: ['A'] }] });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.results.map(result => Object.keys(result)), [['callId', 'nativeCallId', 'error']]);
});

test('missing answerers are surfaced as errors instead of implicit approval', async () => {
  const { calls, handler } = fixture({
    ask: async () => { throw Object.assign(new Error('no answerer'), { code: 'NO_PROVIDER' }); },
  });
  await assert.rejects(handler(questionsRequest()), { code: 'NO_PROVIDER' });
  assert.equal(calls.results[0].error.code, 'NO_PROVIDER');
});

test('duplicate pending native IDs cannot open two simultaneous questions', async () => {
  let finishAnswer;
  const { handler } = fixture({ ask: () => new Promise(resolve => { finishAnswer = resolve; }) });
  const request = questionsRequest();
  const first = handler(request);
  while (!finishAnswer) await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(handler(request), { code: 'WORKBENCH_INTERACTION_REPLAYED' });
  finishAnswer({ answers: [{ id: 'path', selected: ['A'] }] });
  assert.deepEqual(await first, { answers: { path: ['A'] } });
});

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
import { expandAssistantStream, joinAssistantStreamText } from '@deepseek-ai/dsh-llm';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { deterministicFixtureBackend } from './deterministic-fixture.mjs';
import { probeFailureRecovery } from './failure-recovery-probe.mjs';

export const inject = ['appReady', 'appExit', ...DRIVER_SERVICES];
export async function apply(ctx) {
  const testSessionId = process.env.WORKBENCH_TEST_ID;
  ctx.on('user-questions/request', async (request, next) => {
    if (request.agent?.id !== testSessionId) return next();
    return {
      answers: request.questions.map(question => ({
        id: question.id,
        selected: question.options?.length ? [question.options[0].label] : [],
        ...(!question.options ? { custom: 'deterministic fixture answer' } : {}),
      })),
    };
  });
  ctx.on('approval/request', async (request, next) => {
    if (request.agent?.id !== testSessionId) return next();
    return 'allowed-once';
  });
  if (!ctx.get('llm')) ctx.provide('llm', { fileRequestText: ref => `Attached file: ${ref.name} (${ref.bytes} bytes) [read-only /attachments/${ref.name}]` });
  const factory = await createWorkbenchAgentFactory(ctx, { backend: deterministicFixtureBackend({ delayMs: 2, chunkChars: 4 }) });
  const removeFactory = ctx.agents.setFactory(factory);
  let task;
  ctx.effect(() => async () => { await task; await factory.dispose(); await removeFactory(); });
  ctx.appReady.onReady(() => {
    task = probe(ctx, factory);
    void task.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1); });
  });
}

async function probe(ctx, factory) {
  const sessionId = process.env.WORKBENCH_TEST_ID;
  const mode = process.env.WORKBENCH_TEST_MODE;
  const frames = [];
  const errors = [];
  ctx.on('agent/assistant-stream', ({ agent, frame }) => { if (agent.id === sessionId) frames.push(frame); });
  ctx.on('agent/error', ({ agent, error }) => { if (agent.id === sessionId) errors.push(error); });
  let handle = mode === 'create'
    ? await ctx.agents.create({ sessionId, meta: { cwd: process.cwd(), agentPreset: 'local-harness/deterministic-fixture' } })
    : await ctx.agents.resume({ resumeSessionId: sessionId });
  const prompt = content => ({ content: Array.isArray(content) ? content : [{ type: 'text', text: content }], source: { kind: 'user' } });
  if (mode === 'create') {
    handle.agent.followup(prompt([{ type: 'text', text: 'First message' }, { type: 'file', attachment: {
      attachmentId: 'sha256:test', name: 'notes.txt', bytes: 42,
    } }]));
    assert.equal(handle.agent.status, 'running');
    await handle.agent.whenIdle();
    handle.agent.model.select({ provider: 'deterministic-fixture', model: 'uppercase' });
    handle.agent.followup(prompt('Second message'));
    await handle.agent.whenIdle();
    let resolveSteer;
    let activeAttempt;
    const steerAccepted = new Promise(resolve => { resolveSteer = resolve; });
    const unsubscribeSteer = ctx.on('agent/assistant-stream', ({ agent, frame }) => {
      if (agent.id !== sessionId) return;
      if (frame.type === 'start' && frame.turn === 3) activeAttempt = frame.attemptId;
      if (frame.type !== 'chunk' || frame.attemptId !== activeAttempt ||
          frame.chunk.type !== 'text-delta') return;
      unsubscribeSteer();
      handle.agent.steer(prompt('Replacement after steer'));
      resolveSteer();
    });
    handle.agent.followup(prompt('Active request to replace'));
    await steerAccepted;
    await handle.agent.whenIdle();
    const unsubscribe = ctx.on('agent/assistant-stream', ({ agent, frame }) => {
      if (agent.id === sessionId && frame.type === 'chunk' && frame.chunk.type === 'text-delta') agent.cancel({ kind: 'user' });
    });
    handle.agent.followup(prompt('Cancel this output'));
    await handle.agent.whenIdle();
    unsubscribe();
    assert.equal(handle.agent.status, 'idle');
    const queued = prompt('Pending after restart');
    handle.agent.inbox.append('next-turn', queued);
    await ctx.sessions.flush(handle.agent.session);
  } else {
    assert.equal(handle.agent.model.current().model, 'uppercase');
    assert.equal(handle.agent.inbox.nextTurn.length, 1);
    assert.equal(handle.agent.inbox.nextTurn[0].content[0].text, 'Pending after restart');
    handle.agent.inbox.clear();
    handle.agent.followup(prompt('Continued after process restart'));
    await handle.agent.whenIdle();
    handle.agent.followup(prompt('DSH_EVENT_PROJECTION_FIXTURE'));
    await handle.agent.whenIdle();
    handle.agent.followup(prompt('DSH_MULTI_TOOL_FIXTURE'));
    await handle.agent.whenIdle();
    handle.agent.followup(prompt('DSH_INTERACTION_FIXTURE'));
    await handle.agent.whenIdle();
  }
  if (errors.length) throw errors[0];
  const reader = await ctx.sessionPersistence.open(sessionId, 'read');
  let events;
  try { events = (await reader.read()).events; } finally { await reader.close(); }
  const messages = events.filter(event => event.type === 'assistant/message');
  assert.equal(messages.length, mode === 'create' ? 5 : 13);
  assert.equal(joinAssistantStreamText(messages[0].data.stream), 'Deterministic fixture, turn 1: First message\nAttached file: notes.txt (42 bytes) [read-only /attachments/notes.txt]');
  assert.equal(messages[1].data.message.source.model, 'uppercase');
  assert.equal(joinAssistantStreamText(messages[1].data.stream), 'DETERMINISTIC FIXTURE, TURN 2: SECOND MESSAGE');
  assert.equal(messages[2].data.interrupted, true);
  assert.equal(joinAssistantStreamText(messages[3].data.stream), 'DETERMINISTIC FIXTURE, TURN 4: REPLACEMENT AFTER STEER');
  assert.equal(events.find(event => event.type === 'turn/end' && event.data.turn === 3).data.reason.kind, 'aborted');
  assert.equal(events.find(event => event.type === 'turn/end' && event.data.turn === 4).data.reason.kind, 'completed');
  assert.equal(messages[4].data.interrupted, true);
  assert.equal(events.find(event => event.type === 'turn/end' && event.data.turn === 5).data.reason.kind, 'aborted');
  if (mode === 'restore') {
    assert.equal(joinAssistantStreamText(messages[5].data.stream), 'DETERMINISTIC FIXTURE, TURN 6: CONTINUED AFTER PROCESS RESTART');
    const projectedMessages = messages.filter(event => event.data.turn === 7);
    assert.equal(projectedMessages.length, 2);
    assert.deepEqual(projectedMessages[0].data.message.content.map(block => block.type), ['reasoning', 'tool-call']);
    const projectedCall = events.find(event => event.type === 'tool/call' && event.data.callId === 'fixture-call-7');
    const projectedResult = events.find(event => event.type === 'tool/result' && event.data.message.toolCallId === 'fixture-call-7');
    assert.equal(projectedCall.data.name, 'fixture.echo');
    assert.equal(projectedCall.data.arguments, '{"turn":7}');
    assert.equal(projectedResult.data.message.isError, undefined);
    assert.equal(projectedResult.data.message.content[0].text, 'Fixture tool result for turn 7.');
    assert.deepEqual(projectedResult.data.meta.diffs, [{ path: 'fixture.txt', oldText: 'before', newText: 'after' }]);
    const streamTypes = expandAssistantStream(projectedMessages[0].data.stream).map(({ chunk }) => chunk.type);
    assert.ok(streamTypes.includes('reasoning-delta'));
    assert.ok(streamTypes.includes('tool-call-delta'));
    const multiToolMessages = messages.filter(event => event.data.turn === 8);
    assert.equal(multiToolMessages.length, 3);
    assert.deepEqual(multiToolMessages.slice(0, 2).map(event => event.data.message.content[0].id), [
      'fixture-call-8-a', 'fixture-call-8-b',
    ]);
    const multiToolCalls = events.filter(event => event.type === 'tool/call' && event.data.turn === 8);
    const multiToolResults = events.filter(event => event.type === 'tool/result' && event.data.turn === 8);
    assert.deepEqual(multiToolCalls.map(event => event.data.callId), ['fixture-call-8-a', 'fixture-call-8-b']);
    assert.deepEqual(multiToolResults.map(event => [
      event.data.message.toolCallId,
      event.data.message.content[0].text,
    ]), [
      ['fixture-call-8-b', 'Fixture result for fixture-call-8-b.'],
      ['fixture-call-8-a', 'Fixture result for fixture-call-8-a.'],
    ]);
    const interactionCall = events.find(event =>
      event.type === 'tool/call' && event.data.turn === 9 && event.data.name === 'ask_user_question');
    assert.ok(interactionCall);
    assert.deepEqual(JSON.parse(interactionCall.data.arguments), {
      questions: [{
        id: 'fixture-choice',
        question: 'Which fixture option should I use?',
        header: 'Fixture question',
        options: [{ label: 'Option A' }, { label: 'Option B' }],
      }],
    });
    const interactionResult = events.find(event =>
      event.type === 'tool/result' && event.data.turn === 9 &&
      event.data.message.toolCallId === interactionCall.data.callId);
    assert.equal(interactionResult.data.message.isError, undefined);
    assert.deepEqual(JSON.parse(interactionResult.data.message.content[0].text), {
      answers: { 'fixture-choice': ['Option A'] },
    });
    const approvalAsked = events.find(event =>
      event.type === 'approval/asked' && event.data.toolName === 'fixture.command');
    assert.ok(approvalAsked);
    assert.equal(approvalAsked.data.callId, 'fixture-native-approval-9');
    assert.deepEqual(events.find(event =>
      event.type === 'approval/decided' && event.data.id === approvalAsked.data.id)?.data, {
      id: approvalAsked.data.id,
      outcome: 'allowed-once',
    });
    assert.equal(events.filter(event => event.type === 'turn/end' && event.data.turn === 9).length, 1);
  }
  for (const event of messages) {
    assert.equal(event.surfaceOp, 'append');
    assert.equal(expandAssistantStream(event.data.stream).at(-1).chunk.type, 'finish');
  }
  for (let i = 0; i < frames.length; i++) assert.equal(frames[i].revision, i + 1);
  const starts = frames.filter(frame => frame.type === 'start');
  assert.equal(starts.length, mode === 'create' ? 5 : 8);
  for (const start of starts) {
    const attempt = frames.filter(frame => frame.attemptId === start.attemptId);
    const chunks = attempt.filter(frame => frame.type === 'chunk');
    assert.deepEqual(chunks.map(frame => frame.index), chunks.map((_, index) => index));
    assert.equal(attempt.at(-1).type, 'end');
    assert.equal(attempt.at(-1).index, chunks.length);
    assert.equal(attempt.at(-1).outcome.kind, 'committed');
  }
  assert.deepEqual(handle.agent.session.deriveMessages().filter(message => message.role === 'assistant').map(message => message.content[0].text), messages.map(event => event.data.message.content[0].text));
  await handle.dispose();
  handle = undefined;
  assert.equal(ctx.agents.get(sessionId), undefined);
  assert.equal(ctx.sessions.get(sessionId), undefined);
  if (mode === 'create') {
    const draftId = `${sessionId}-draft`;
    const selected = { provider: 'deterministic-fixture', model: 'uppercase' };
    const foreign = { provider: 'native-test', model: 'alternate' };
    let draft = await ctx.agents.create({ sessionId: draftId, meta: { cwd: process.cwd() } });
    assert.deepEqual(draft.agent.model.current(), { provider: 'deterministic-fixture', model: 'echo' });
    draft.agent.model.select(selected);
    await ctx.sessions.flush(draft.agent.session);
    await draft.dispose();
    draft = await ctx.agents.resume({ resumeSessionId: draftId });
    assert.deepEqual(draft.agent.model.current(), selected);
    const selectionWithFast = { ...selected, serviceTier: 'priority' };
    await draft.dispose();
    draft = await ctx.agents.resume({ resumeSessionId: draftId, workbenchSelection: selectionWithFast });
    assert.deepEqual(draft.agent.model.current(), selectionWithFast);
    draft.agent.session.append('model/selection', foreign);
    await ctx.sessions.flush(draft.agent.session);
    await draft.dispose();
    draft = await ctx.agents.resume({ resumeSessionId: draftId });
    assert.deepEqual(draft.agent.model.current(), foreign);
    await draft.dispose();
    for (let attempt = 0; attempt < 3; attempt++) {
      const target = { ...selected, model: attempt % 2 ? 'echo' : 'uppercase' };
      draft = await ctx.agents.resume({ resumeSessionId: draftId, setup(_agentCtx, agent) { agent.model.select(target); } });
      assert.deepEqual(draft.agent.model.current(), target);
      assert.equal(draft.agent.status, 'idle');
      await ctx.sessions.flush(draft.agent.session);
      await draft.dispose();
      assert.equal(ctx.agents.get(draftId), undefined);
      assert.equal(ctx.sessions.get(draftId), undefined);
    }
    const draftReader = await ctx.sessionPersistence.open(draftId, 'write');
    try {
      const draftEvents = (await draftReader.read()).events;
      assert.equal(draftEvents.some(event => event.type === 'turn/start'), false);
      assert.equal(draftEvents.filter(event => event.type === 'model/selection').length, 5);
    } finally { await draftReader.close(); }
    const uncertainId = `${sessionId}-uncertain`;
    let closes = 0;
    const failureFactory = await createWorkbenchAgentFactory(ctx, { backend: {
      id: 'uncertain-fixture',
      async open() { return { reference: 'uncertain-test-reference',
        async run() { throw Object.assign(new Error('Deliberate uncertain backend failure'), { code: 'TEST_UNCERTAIN' }); },
        cancel() {}, async close() { closes++; },
      }; },
    } });
    try {
      const uncertain = await failureFactory.createAgent(ctx, { sessionId: uncertainId, meta: { cwd: process.cwd() } });
      uncertain.agent.followup(prompt('Must not be retried'));
      await uncertain.agent.whenIdle();
      assert.throws(() => uncertain.agent.followup(prompt('Do not resend')), { code: 'TEST_UNCERTAIN' });
      await uncertain.dispose();
      await assert.rejects(failureFactory.resume(ctx, { resumeSessionId: uncertainId }), { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
      assert.equal(closes, 1);
      assert.equal(ctx.agents.get(uncertainId), undefined);
      assert.equal(ctx.sessions.get(uncertainId), undefined);
      const acquired = await ctx.sessionPersistence.open(uncertainId, 'write');
      await acquired.close();
      const setupId = `${sessionId}-setup`;
      await assert.rejects(failureFactory.createAgent(ctx, { sessionId: setupId, meta: { cwd: process.cwd() }, setup() { throw new Error('Deliberate setup failure'); } }), /Deliberate setup failure/);
      assert.equal(ctx.agents.get(setupId), undefined);
      assert.equal(ctx.sessions.get(setupId), undefined);
      assert.equal(closes, 2);
    } finally { await failureFactory.dispose(); }
  }
  const importedSessionId = `${sessionId}-${mode}-imported`;
  const importedHistory = [
    { role: 'user', text: 'Imported original request' },
    { role: 'assistant', text: 'Imported original response' },
    { role: 'user', text: 'Imported follow-up' },
    { role: 'assistant', text: 'Imported follow-up response' },
  ];
  const imported = await factory.createAgent(ctx, {
    sessionId: importedSessionId,
    meta: { cwd: process.cwd() },
    workbenchImport: {
      harnessId: 'deterministic-fixture',
      nativeRef: {
        harnessId: 'deterministic-fixture',
        nativeSessionId: '11111111-1111-4111-8111-111111111111',
        formatVersion: 1,
      },
      history: importedHistory,
    },
  });
  assert.equal(await ctx.sessions.flush(imported.agent.session), true);
  const importedReader = await ctx.sessionPersistence.open(importedSessionId, 'read');
  let importedEvents;
  try { importedEvents = (await importedReader.read()).events; } finally { await importedReader.close(); }
  assert.equal(importedEvents.filter(event => event.type === 'turn/start').length, 2);
  assert.equal(importedEvents.filter(event => event.type === 'turn/end' && event.data.reason.kind === 'completed').length, 2);
  assert.equal(importedEvents.filter(event => event.type === 'user/message').length, 2);
  assert.equal(importedEvents.filter(event => event.type === 'assistant/message').length, 2);
  assert.deepEqual(imported.agent.session.deriveMessages().map(message => [
    message.role,
    message.content[0]?.text,
  ]), importedHistory.map(message => [message.role, message.text]));
  await imported.dispose();
  assert.equal(ctx.agents.get(importedSessionId), undefined);
  assert.equal(ctx.sessions.get(importedSessionId), undefined);
  const failureRecovery = await probeFailureRecovery(ctx, process.env.WORKBENCH_TEST_ROOT, `${sessionId}-${mode}`);
  const report = {
    passed: true,
    mode,
    sessionId,
    messageCount: messages.length,
    streamFrames: frames.length,
    nativeQuestions: mode === 'restore' ? 1 : 0,
    nativeApprovals: mode === 'restore' ? 1 : 0,
    importedHistoryMessages: importedHistory.length,
    failureRecovery,
    noModelOrCli: true,
  };
  await writeFile(join(process.env.WORKBENCH_TEST_ROOT, `${mode}.json`), JSON.stringify(report, null, 2));
  process.stdout.write(`WORKBENCH_DRIVER_RESULT ${JSON.stringify(report)}\n`);
}

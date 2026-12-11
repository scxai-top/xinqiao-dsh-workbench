/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test';
import assert from 'node:assert/strict';
import { callbacks, setup, waitFor } from './test-support.mjs';
import { deferred } from './protocol.mjs';
import { result } from './fixtures/sdk-events.mjs';

async function pending(t, extras = {}, options = {}) {
  const h = await setup(t, options);
  const handle = await h.backend.open(h.input), query = h.queries[0];
  const data = callbacks('permission', extras);
  const run = handle.run(data);
  run.catch(() => {});
  await waitFor(() => query.prompts.length === 1);
  return { ...h, handle, query, data, run };
}

test('allow/deny are returned to the same native pending callback with its signal', async t => {
  for (const decision of ['allow', 'deny']) {
    let request, liveSignal;
    const h = await pending(t, { onInteraction: async (value, signal) => { request = value; liveSignal = signal; return { decision }; } });
    const controller = new AbortController(), input = { command: 'git status' };
    const response = await h.query.options.canUseTool('run_shell_command', input, { signal: controller.signal });
    assert.equal(response.behavior, decision);
    if (decision === 'allow') assert.equal(response.updatedInput, input);
    assert.equal(request.kind, 'approval');
    assert.equal(request.toolName, 'run_shell_command');
    assert.match(request.requestId, /^qwen-/u);
    assert.equal(typeof request.expiresAt, 'string');
    assert.equal(liveSignal.aborted, true);
    h.query.emit(result(h.query.nativeSessionId));
    assert.equal((await h.run).status, 'completed');
    await h.handle.close();
  }
});

test('native abort/expiry deny once; a late answer cannot approve', async t => {
  for (const kind of ['abort', 'expiry']) {
    const answer = deferred(), seen = deferred();
    let live;
    const h = await pending(t, { onInteraction: (request, signal) => { live = signal; seen.resolve(); return answer.promise; } }, { timeoutMs: 30 });
    const controller = new AbortController();
    const response = h.query.options.canUseTool('write_file', { file_path: 'a' }, { signal: controller.signal });
    await seen.promise;
    if (kind === 'abort') controller.abort(Error('native cancelled'));
    assert.equal((await response).behavior, 'deny');
    assert.equal(live.aborted, true);
    answer.resolve({ decision: 'allow' });
    h.query.emit(result(h.query.nativeSessionId));
    assert.equal((await h.run).status, 'completed');
    await h.handle.close();
  }
});

test('cancel aborts approval and ACK stays separate from terminal; late allow is denied', async t => {
  const answer = deferred(), seen = deferred();
  const h = await pending(t, { onInteraction: () => { seen.resolve(); return answer.promise; } });
  const response = h.query.options.canUseTool('write_file', {}, { signal: new AbortController().signal });
  await seen.promise;
  const cancel = h.handle.cancel();
  assert.equal((await response).behavior, 'deny');
  answer.resolve({ decision: 'allow' });
  h.query.emit(result(h.query.nativeSessionId, { subtype: 'error_during_execution', is_error: true, error: { message: 'Native execution stopped' } }));
  assert.equal((await cancel).status, 'failed');
  assert.equal((await h.run).status, 'failed');
  await h.handle.close();
});

test('policy tightening during approval denies and closes the old confined process', async t => {
  const answer = deferred(), seen = deferred();
  const h = await pending(t, { onInteraction: () => { seen.resolve(); return answer.promise; } });
  const response = h.query.options.canUseTool('run_shell_command', {}, { signal: new AbortController().signal });
  await seen.promise;
  h.policy.mode = 'read-only';
  answer.resolve({ decision: 'allow' });
  assert.equal((await response).behavior, 'deny');
  await assert.rejects(h.run, { code: 'WORKBENCH_POLICY_CHANGED' });
  assert.equal(h.query.didClose, true);
});

test('Qwen option questions map numeric native answers; no ordinary chat reply', async t => {
  let request;
  const h = await pending(t, { onInteraction: async value => {
    request = value;
    return { answers: { '0': ['A'], '1': ['One', 'Two'] } };
  } });
  const input = { questions: [
    { question: 'Choose', header: 'Target', options: [{ label: 'A', description: 'First' }, { label: 'B' }] },
    { question: 'Select', multiSelect: true, options: [{ label: 'One' }, { label: 'Two' }] },
  ] };
  const response = await h.query.options.canUseTool('ask_user_question', input, { signal: new AbortController().signal });
  assert.equal(request.kind, 'questions');
  assert.equal(request.questions[1].multiple, true);
  assert.deepEqual(response, { behavior: 'allow', updatedInput: { ...input, answers: { '0': 'A', '1': 'One, Two' } } });
  assert.equal(h.query.prompts.length, 1);
  h.query.emit(result(h.query.nativeSessionId));
  await h.run;
  await h.handle.close();
});

test('secret/malformed questions and malformed approval responses fail explicitly', async t => {
  for (const [tool, input, answer] of [
    ['ask_user_question', { questions: [{ question: 'password', secret: true, options: [{ label: 'x' }] }] }, {}],
    ['ask_user_question', { questions: [] }, {}],
    ['run_shell_command', {}, { decision: 'accept' }],
  ]) {
    const h = await pending(t, { onInteraction: async () => answer });
    const response = await h.query.options.canUseTool(tool, input, { signal: new AbortController().signal });
    assert.equal(response.behavior, 'deny');
    h.query.emit(result(h.query.nativeSessionId));
    await assert.rejects(h.run, /Qwen|explicit/u);
  }
});

test('large permission input keeps bounded display text and returns the exact original input', async t => {
  let request;
  const h = await pending(t, { onInteraction: async value => { request = value; return { decision: 'allow' }; } });
  const input = { file_path: 'a', content: 'x'.repeat(50000) };
  const response = await h.query.options.canUseTool('write_file', input, { signal: new AbortController().signal });
  assert.ok(request.detail.length <= 20000);
  assert.match(request.detail, /truncated/u);
  assert.equal(response.updatedInput, input);
  h.query.emit(result(h.query.nativeSessionId));
  await h.run;
  await h.handle.close();
});

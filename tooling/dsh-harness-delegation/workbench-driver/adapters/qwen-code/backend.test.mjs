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
import { writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { encodeNativeReference, decodeNativeReference } from '../../native-reference.mjs';
import { createQwenCodeBackend } from './backend.mjs';
import { callbacks, setup, waitFor } from './test-support.mjs';
import { assistant, result, stream, toolResult } from './fixtures/sdk-events.mjs';
import { deferred } from './protocol.mjs';
import { checkBackend } from '../../protocol.mjs';

test('factory import is lazy; missing optional dependency is isolated', async t => {
  let loads = 0;
  const h = await setup(t);
  assert.doesNotThrow(() => checkBackend(h.backend));
  const backend = createQwenCodeBackend({ execution: h.execution, environment: h.environment,
    loadSdk: async () => { loads++; throw Object.assign(Error('missing'), { code: 'WORKBENCH_DEPENDENCY_UNAVAILABLE' }); } });
  assert.equal(loads, 0);
  await assert.rejects(backend.open(h.input), { code: 'WORKBENCH_DEPENDENCY_UNAVAILABLE' });
  assert.equal(loads, 1);
});

test('cold preflight without trusted Session fails closed; confined preflight sends no prompt', async t => {
  const h = await setup(t);
  await assert.rejects(h.backend.preflight({ sessionId: h.input.sessionId, cwd: h.cwd }), { code: 'WORKBENCH_QWEN_TRUSTED_SESSION_REQUIRED' });
  await h.backend.preflight(h.input);
  assert.equal(h.queries.length, 1);
  assert.deepEqual(h.queries[0].prompts, []);
  assert.equal(h.queries[0].didClose, true);
  assert.equal(h.prepares[0].session, h.session);
  assert.equal(h.backend.defaultSelection.model, 'qwen-max');
  assert.equal(h.backend.models.groups[0].models[0].id, 'catalog-first');
});

test('two turns reuse one native identity; cold restore sends only the new prompt', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input);
  const query = h.queries[0];
  const id = query.nativeSessionId;
  const reference = handle.reference;
  query.onPrompt = () => query.emit(result(id));
  assert.equal((await handle.run(callbacks('first'))).status, 'completed');
  assert.equal((await handle.run(callbacks('second'))).status, 'completed');
  assert.equal(query.prompts.length, 2);
  assert.equal(query.options.sessionId, id);
  assert.equal(query.options.resume, undefined);
  assert.equal(query.options.permissionMode, 'default');
  assert.equal(query.options.pathToQwenExecutable, '/confined/qwen');
  await handle.close();
  const restored = await h.backend.open({ ...h.input, reference, storedPermission: 'workspace-write' });
  assert.equal(restored.reference, reference);
  const resumed = h.queries[1];
  assert.equal(resumed.options.resume, id);
  assert.equal(resumed.options.sessionId, undefined);
  assert.deepEqual(resumed.prompts, []);
  resumed.onPrompt = () => resumed.emit(result(id));
  const output = callbacks('third');
  await restored.run(output);
  assert.deepEqual(resumed.prompts.map(row => row.message.content), ['third']);
  assert.deepEqual(output.events, []);
  await restored.close();
});

test('reference ownership/cwd, missing transcript and duplicate writer are rejected', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input);
  await assert.rejects(h.backend.open(h.input), { code: 'WORKBENCH_QWEN_WRITER_CONFLICT' });
  const reference = handle.reference;
  await handle.close();
  await assert.rejects(h.backend.open({ ...h.input, sessionId: 'other', reference }), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
  await assert.rejects(h.backend.open({ ...h.input, reference }), { code: 'WORKBENCH_QWEN_HISTORY' });
  const parsed = decodeNativeReference('qwen-code', reference, h.input);
  const wrong = encodeNativeReference('qwen-code', { ...parsed, cwd: h.root });
  await assert.rejects(h.backend.open({ ...h.input, reference: wrong }), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
  assert.equal(h.queries.length, 1);
});

test('getter, echoed native ID, cwd or success without persistence cannot prove success', async t => {
  for (const [options, code] of [
    [{ getterId: 'different' }, 'IDENTITY'], [{ init: false, timeoutMs: 15 }, 'TIMEOUT'],
    [{ initFields: { cwd: '/' } }, 'IDENTITY'], [{ initFields: { session_id: 'wrong' } }, 'IDENTITY'],
    [{ initFields: { qwen_code_version: '' } }, 'VERSION'],
  ]) {
    const h = await setup(t, options);
    await assert.rejects(h.backend.open(h.input), { code: `WORKBENCH_QWEN_${code}` });
  }
  const h = await setup(t, { persist: false });
  const handle = await h.backend.open(h.input);
  h.queries[0].onPrompt = () => h.queries[0].emit(result(h.queries[0].nativeSessionId));
  await assert.rejects(handle.run(callbacks()), { code: 'WORKBENCH_QWEN_HISTORY' });
});

test('SDK text/thinking are projected once, tools persist in order; no invented file diff', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), query = h.queries[0], id = query.nativeSessionId;
  query.onPrompt = () => {
    query.emit(stream(id, { type: 'message_start', message: { id: 'm1', role: 'assistant', model: 'qwen-max' } }));
    query.emit(stream(id, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }));
    query.emit(stream(id, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hello' } }));
    query.emit(assistant(id, [
      { type: 'text', text: 'hello world' }, { type: 'thinking', thinking: 'inspect' },
      { type: 'tool_use', id: 'call', name: 'write_file', input: { file_path: 'a', content: 'new' } },
    ], 'm1'));
    query.emit(toolResult(id, 'call', [{ type: 'text', text: 'Wrote a' }]));
    query.emit(result(id, { usage: { input_tokens: 20, output_tokens: 4, cache_read_input_tokens: 3, total_tokens: 24 } }));
  };
  const data = callbacks();
  const outcome = await handle.run(data);
  assert.deepEqual(data.events, [
    ['text', 'hello'], ['text', ' world'], ['reasoning', 'inspect'],
    ['tool-start', { callId: 'call', name: 'write_file', arguments: { file_path: 'a', content: 'new' } }],
    ['tool-result', { callId: 'call', output: 'Wrote a', isError: false }],
  ]);
  assert.deepEqual(outcome.usage, { inputTokens: 20, outputTokens: 4, cachedInputTokens: 3, totalTokens: 24 });
  await handle.close();
});

test('native error and authentication failure are confirmed failures, EOF is unknown', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), query = h.queries[0], id = query.nativeSessionId;
  query.onPrompt = () => query.emit(result(id, { subtype: 'error_during_execution', is_error: true,
    error: { message: 'Authentication required: sign in' }, usage: {} }));
  assert.deepEqual(await handle.run(callbacks()), {
    status: 'failed', error: { code: 'WORKBENCH_QWEN_AUTHENTICATION_REQUIRED', message: 'Authentication required: sign in' },
  });
  query.onPrompt = () => query.end();
  await assert.rejects(handle.run(callbacks('again')), { code: 'WORKBENCH_QWEN_EOF' });
  await assert.rejects(handle.run(callbacks('replay')), { code: 'WORKBENCH_QWEN_CLOSED' });
});

test('cancel ACK does not settle run; native success after ACK stays completed', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), query = h.queries[0];
  let settled = false;
  const running = handle.run(callbacks()).finally(() => { settled = true; });
  await waitFor(() => query.prompts.length === 1);
  const cancelling = handle.cancel();
  await waitFor(() => query.interrupts === 1);
  assert.equal(settled, false);
  query.emit(result(query.nativeSessionId));
  assert.equal((await cancelling).status, 'completed');
  assert.equal((await running).status, 'completed');
  await handle.close();
});

test('cancel with no result and close/late events never manufacture cancelled', async t => {
  const h = await setup(t, { timeoutMs: 25 });
  const handle = await h.backend.open(h.input), query = h.queries[0];
  const running = handle.run(callbacks());
  const rejection = assert.rejects(running, { code: 'WORKBENCH_QWEN_TIMEOUT' });
  await waitFor(() => query.prompts.length === 1);
  await assert.rejects(handle.cancel(), { code: 'WORKBENCH_QWEN_TIMEOUT' });
  await rejection;
  const h2 = await setup(t);
  const second = await h2.backend.open(h2.input), q2 = h2.queries[0];
  const data = callbacks(), pending = second.run(data);
  const rejected = assert.rejects(pending, { code: 'WORKBENCH_QWEN_CLOSED_WITHOUT_RESULT' });
  await waitFor(() => q2.prompts.length === 1);
  await second.close();
  await rejected;
  assert.deepEqual(data.events, []);
});

test('result waits for callback persistence; known late message/result cannot pollute next turn', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), query = h.queries[0], id = query.nativeSessionId;
  const gate = deferred(), reached = deferred();
  const data = callbacks('first', { onText: async text => { reached.resolve(); await gate.promise; data.events.push(['text', text]); } });
  const firstMessage = assistant(id, [{ type: 'text', text: 'one' }], 'old-message');
  const terminal = result(id);
  const first = handle.run(data);
  await waitFor(() => query.prompts.length === 1);
  query.emit(firstMessage);
  query.emit(terminal);
  await reached.promise;
  let finished = false;
  void first.then(() => { finished = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  gate.resolve();
  await first;
  const next = callbacks('second');
  const second = handle.run(next);
  await waitFor(() => query.prompts.length === 2);
  query.emit(assistant(id, [{ type: 'text', text: 'late' }], 'old-message'));
  query.emit(terminal);
  query.emit(assistant(id, [{ type: 'text', text: 'two' }], 'new-message'));
  query.emit(result(id));
  await second;
  assert.deepEqual(next.events, [['text', 'two']]);
  await handle.close();
});

test('unsupported tool media and unknown tools fail explicitly instead of dropping content', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0], id = q.nativeSessionId;
  q.onPrompt = () => {
    q.emit(assistant(id, [{ type: 'tool_use', id: 't', name: 'read_file', input: {} }]));
    q.emit(toolResult(id, 't', [{ type: 'image', data: 'unsupported' }]));
    q.emit(result(id));
  };
  await assert.rejects(handle.run(callbacks()), { code: 'WORKBENCH_QWEN_UNSUPPORTED_CONTENT' });
});

test('native persistence uses existing roots only; read-only, symlink escape and widening are rejected', async t => {
  const h = await setup(t);
  h.policy.mode = 'read-only';
  await assert.rejects(h.backend.open(h.input), { code: 'WORKBENCH_QWEN_PERSISTENCE_PERMISSION' });
  h.policy.mode = 'workspace-write';
  await assert.rejects(h.backend.open({ ...h.input, storedPermission: 'read-only' }), { code: 'WORKBENCH_PERMISSION_WIDENING' });
  await symlink(h.root, h.runtime);
  await assert.rejects(h.backend.open(h.input), { code: 'WORKBENCH_QWEN_PERSISTENCE_PERMISSION' });
});

test('live policy change stops the native handle before the next prompt', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0];
  h.policy.additionalWritableRoots.push(h.root);
  await assert.rejects(handle.run(callbacks()), { code: 'WORKBENCH_POLICY_CHANGED' });
  assert.deepEqual(q.prompts, []);
  assert.equal(q.didClose, true);
});

test('wrong/invalid native transcript is rejected without spawning resume', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0];
  q.onPrompt = () => q.emit(result(q.nativeSessionId));
  await handle.run(callbacks());
  const reference = handle.reference;
  await handle.close();
  const file = join(h.runtime, 'projects', h.cwd.replace(/[^a-zA-Z0-9]/gu, '-'), 'chats', `${q.nativeSessionId}.jsonl`);
  await writeFile(file, JSON.stringify({ type: 'user', sessionId: 'wrong', message: { role: 'user', content: 'old' } }));
  await assert.rejects(h.backend.open({ ...h.input, reference }), { code: 'WORKBENCH_QWEN_IDENTITY' });
  await writeFile(file, '{bad\n');
  await assert.rejects(h.backend.open({ ...h.input, reference }), { code: 'WORKBENCH_QWEN_HISTORY' });
  assert.equal(h.queries.length, 1);
});

test('concurrent run and model selection reject without poisoning the active writer', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0];
  const first = handle.run(callbacks());
  await assert.rejects(handle.run(callbacks('conflicting')), { code: 'WORKBENCH_QWEN_BUSY' });
  await assert.rejects(handle.selectModel({ model: 'catalog-first' }), { code: 'WORKBENCH_QWEN_BUSY' });
  await waitFor(() => q.prompts.length === 1);
  q.emit(result(q.nativeSessionId));
  assert.equal((await first).status, 'completed');
  await handle.close();
});

test('cancellation before the send boundary prevents a queued prompt', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0];
  const run = handle.run(callbacks('must not send'));
  const rejected = assert.rejects(run, /closed/u);
  await handle.cancel();
  await rejected;
  assert.deepEqual(q.prompts, []);
});

test('a retired partial stream is discarded as a stream, not appended to the new message', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0], id = q.nativeSessionId;
  q.onPrompt = message => {
    if (message.message.content === 'first') {
      q.emit(assistant(id, [{ type: 'text', text: 'old' }], 'retired'));
      q.emit(result(id));
    }
  };
  await handle.run(callbacks('first'));
  const data = callbacks('second'), run = handle.run(data);
  await waitFor(() => q.prompts.length === 2);
  q.emit(stream(id, { type: 'message_start', message: { id: 'retired', role: 'assistant' } }));
  q.emit(stream(id, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'late' } }));
  q.emit(stream(id, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'late' } }));
  q.emit(stream(id, { type: 'message_stop' }));
  q.emit(assistant(id, [{ type: 'text', text: 'fresh' }], 'fresh'));
  q.emit(result(id));
  await run;
  assert.deepEqual(data.events, [['text', 'fresh']]);
  await handle.close();
});

test('unsolicited novel late events poison the old handle instead of leaking into another turn', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0], id = q.nativeSessionId;
  q.onPrompt = () => q.emit(result(id));
  await handle.run(callbacks());
  q.emit(assistant(id, [{ type: 'text', text: 'unexpected' }]));
  await waitFor(() => q.didClose);
  await assert.rejects(handle.run(callbacks('next')), /outside the active|closed/u);
  assert.equal(q.prompts.length, 1);
});

test('startup ENOENT/auth errors and partial confinement remain explicit unavailable failures', async t => {
  for (const [error, code] of [
    [Object.assign(Error('spawn qwen ENOENT'), { code: 'ENOENT' }), 'NOT_INSTALLED'],
    [Error('No auth type is selected; sign in'), 'AUTHENTICATION_REQUIRED'],
  ]) {
    const h = await setup(t, { initializeError: error });
    await assert.rejects(h.backend.open(h.input), { code: `WORKBENCH_QWEN_${code}` });
  }
  const h = await setup(t);
  const prepare = h.execution.prepare;
  h.execution.prepare = async input => ({ ...await prepare(input), enforcement: 'partial' });
  await assert.rejects(h.backend.open(h.input), { code: 'WORKBENCH_QWEN_PERMISSION' });
  assert.equal(h.queries.length, 0);
});

test('turn signal abort requests interruption but cannot override the native terminal', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0];
  const controller = new AbortController();
  const run = handle.run(callbacks('signal', { signal: controller.signal }));
  await waitFor(() => q.prompts.length === 1);
  controller.abort(Error('user stop'));
  await waitFor(() => q.interrupts === 1);
  q.emit(result(q.nativeSessionId));
  assert.equal((await run).status, 'completed');
  await handle.close();
});

test('malformed result, identity drift and incomplete streamed tool calls are unknown failures', async t => {
  for (const kind of ['result', 'identity', 'tool']) {
    const h = await setup(t);
    const handle = await h.backend.open(h.input), q = h.queries[0], id = q.nativeSessionId;
    q.onPrompt = () => {
      if (kind === 'result') q.emit(result(id, { subtype: 'interrupted' }));
      if (kind === 'identity') q.emit(assistant('another-session', [{ type: 'text', text: 'wrong' }]));
      if (kind === 'tool') {
        q.emit(stream(id, { type: 'message_start', message: { id: 'unfinished', role: 'assistant' } }));
        q.emit(stream(id, { type: 'content_block_start', index: 0,
          content_block: { type: 'tool_use', id: 't', name: 'write_file', input: {} } }));
        q.emit(result(id));
      }
    };
    await assert.rejects(handle.run(callbacks()), { code: `WORKBENCH_QWEN_${kind === 'identity' ? 'IDENTITY' : 'PROTOCOL'}` });
  }
});

test('describe/preflight reuses an open handle catalog without a second writer or task', async t => {
  const h = await setup(t);
  const handle = await h.backend.open(h.input), q = h.queries[0];
  const run = handle.run(callbacks());
  await waitFor(() => q.prompts.length === 1);
  await h.backend.preflight(h.input);
  assert.equal(h.queries.length, 1);
  assert.equal(h.prepares.length, 1);
  assert.equal(q.prompts.length, 1);
  await assert.rejects(h.backend.preflight({ ...h.input, cwd: h.root }), { code: 'WORKBENCH_QWEN_IDENTITY' });
  q.emit(result(q.nativeSessionId));
  await run;
  await handle.close();
});

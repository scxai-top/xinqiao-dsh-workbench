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
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { adapterTestSdkLoader } from '../../optional-sdk.mjs';
import { createTrustedCliExecution } from '../../trusted-execution.mjs';
import { createQwenCodeBackend } from './backend.mjs';
import { callbacks, setup, waitFor } from './test-support.mjs';
import { deferred } from './protocol.mjs';

const child = fileURLToPath(new URL('./fixtures/native-child.mjs', import.meta.url));
// Leave room for cold SDK/process startup on Windows and under packaging load.
async function real(t, overrides = {}, timeoutMs = 5000) {
  const h = await setup(t, { deferCleanup: true });
  const handles = [];
  const confined = [];
  const execution = createTrustedCliExecution({
    sandboxPolicy: { resolve: ({ session }) => { assert.equal(session, h.session); return h.policy; } },
    // Records the full invocation and policy; OS confinement itself belongs to
    // the installed DSH probe, not this deterministic peer.
    sandbox: { confine: async (argv, policy) => { confined.push({ argv, policy }); return { argv, enforcement: 'full' }; } },
    directory: join(h.root, 'private-launchers'),
  });
  let query;
  const loader = adapterTestSdkLoader();
  const backend = createQwenCodeBackend({
    argv: [process.execPath, child], environment: { ...h.environment, ...overrides },
    execution, timeoutMs,
    loadSdk: async name => {
      const sdk = await loader(name);
      return { ...sdk, query: input => { query = sdk.query(input); return query; } };
    },
  });
  const open = backend.open;
  backend.open = async input => {
    const handle = await open(input);
    handles.push(handle);
    return handle;
  };
  t.after(async () => {
    try { for (const handle of handles) await handle.close(); }
    finally { await query?.close(); await h.cleanup(); }
  });
  return { ...h, backend, confined, getQuery: () => query };
}

test('real locked SDK: confined launcher, no-task discovery, two turns and cold resume', async t => {
  const h = await real(t);
  await h.backend.preflight(h.input);
  assert.equal(h.confined.length, 1);
  assert.deepEqual(h.confined[0].argv, [process.execPath, child]);
  assert.deepEqual(h.confined[0].policy, h.policy);
  const handle = await h.backend.open(h.input);
  const query = h.getQuery(), reference = handle.reference;
  const first = callbacks('first');
  assert.equal((await handle.run(first)).status, 'completed');
  assert.deepEqual(first.events, [['text', 'native:first']]);
  const second = callbacks('second');
  assert.equal((await handle.run(second)).status, 'completed');
  assert.equal(h.getQuery(), query);
  await handle.close();
  assert.notEqual(query.transport.childProcess.signalCode ?? query.transport.childProcess.exitCode, null);
  const restored = await h.backend.open({ ...h.input, reference, storedPermission: 'workspace-write' });
  const third = callbacks('third');
  await restored.run(third);
  assert.equal(restored.reference, reference);
  assert.deepEqual(third.events, [['text', 'native:third']]);
  await restored.close();
});

test('real locked SDK approval response returns through its original control request', async t => {
  const h = await real(t);
  const handle = await h.backend.open(h.input);
  let signal;
  const data = callbacks('approval', { onInteraction: async (request, nativeSignal) => {
    assert.equal(request.kind, 'approval');
    signal = nativeSignal;
    return { decision: 'allow' };
  } });
  assert.equal((await handle.run(data)).status, 'completed');
  assert.equal(signal.aborted, true);
  assert.deepEqual(data.events, [['text', 'approval:allow']]);
  await handle.close();
});

test('real SDK consumes child-emitted withdrawal while approval is pending; late allow never returns', async t => {
  const h = await real(t);
  const handle = await h.backend.open(h.input);
  const answer = deferred();
  let signal;
  const data = callbacks('approval-withdraw', { onInteraction: (_request, pendingSignal) => {
    signal = pendingSignal;
    return answer.promise;
  } });
  const running = handle.run(data);
  running.catch(() => {});
  try {
    await waitFor(() => signal);
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(signal.aborted, true, 'native withdrawal did not end the original UI pending signal');
    answer.resolve({ decision: 'allow' });
    assert.equal((await running).status, 'completed');
    assert.deepEqual(data.events, [['text', 'withdrawn']]);
  } finally { answer.resolve({ decision: 'deny' }); }
});

test('real SDK: child replaying the exact previous result leaves the current approval active', async t => {
  const h = await real(t);
  const handle = await h.backend.open(h.input), query = h.getQuery();
  const results = [];
  let stdout = '';
  const capture = chunk => {
    stdout += chunk.toString();
    let index;
    while ((index = stdout.indexOf('\n')) !== -1) {
      const line = stdout.slice(0, index);
      stdout = stdout.slice(index + 1);
      if (line.trim()) {
        const message = JSON.parse(line);
        if (message.type === 'result') results.push(message);
      }
    }
  };
  query.transport.childProcess.stdout.on('data', capture);
  const answer = deferred();
  let signal, settled = false;
  try {
    assert.equal((await handle.run(callbacks('first'))).status, 'completed');
    assert.equal(results.length, 1);
    assert.ok(results[0].uuid);
    const data = callbacks('approval-previous-result', { onInteraction: (_request, pendingSignal) => {
      signal = pendingSignal;
      return answer.promise;
    } });
    const running = handle.run(data);
    running.then(() => { settled = true; }, () => { settled = true; });
    // The child writes the first result unchanged, then a marker through stdout.
    // Seeing the marker proves the consumer passed the duplicate before allow.
    await waitFor(() => data.events.some(([, text]) => text === 'previous-result-replayed'));
    assert.equal(results.length, 2);
    assert.deepEqual(results[1], results[0]);
    assert.ok(signal);
    assert.equal(signal.aborted, false, 'previous result cancelled the current pending approval');
    assert.equal(settled, false);
    answer.resolve({ decision: 'allow' });
    assert.equal((await running).status, 'completed');
    assert.deepEqual(data.events, [['text', 'previous-result-replayed'], ['text', 'approval:allow']]);
    assert.equal(signal.aborted, true);
    assert.equal(results.length, 3);
    assert.notEqual(results[2].uuid, results[0].uuid);
  } finally {
    answer.resolve({ decision: 'deny' });
    query.transport.childProcess.stdout.off('data', capture);
    await handle.close();
  }
});

test('real SDK isolates two incoming IDs, unknown/repeated withdrawals and outgoing control responses', async t => {
  const h = await real(t);
  const handle = await h.backend.open(h.input), query = h.getQuery();
  const answers = [deferred(), deferred()], signals = [];
  const data = callbacks('approval-isolation', { onInteraction: (_request, signal) => {
    const index = signals.push(signal) - 1;
    return answers[index].promise;
  } });
  const running = handle.run(data);
  running.catch(() => {});
  try {
    await waitFor(() => data.events.some(([, text]) => text === 'unknown'));
    assert.equal(signals.length, 2);
    assert.deepEqual(signals.map(signal => signal.aborted), [false, false]);
    assert.equal((await query.getAvailableModels()).models[0].id, 'qwen-max');
    await assert.rejects(query.sendControlRequest('fixture_cancel_outgoing'), /Request cancelled/u);
    assert.deepEqual(signals.map(signal => signal.aborted), [false, false]);
    await waitFor(() => data.events.some(([, text]) => text === 'withdrawn:1'));
    assert.deepEqual(signals.map(signal => signal.aborted), [true, false]);
    answers[0].resolve({ decision: 'allow' });
    answers[1].resolve({ decision: 'allow' });
    assert.equal((await running).status, 'completed');
    assert.deepEqual(data.events, [
      ['text', 'unknown'], ['text', 'withdrawn:1'], ['text', 'approval:native-permission-2:allow'],
    ]);
    assert.deepEqual(signals.map(signal => signal.aborted), [true, true]);
    assert.equal(query.pendingControlRequests.size, 0);
  } finally { for (const answer of answers) answer.resolve({ decision: 'deny' }); }
});

test('real SDK preserves concurrent embedded MCP replies and drains withdrawn MCP without cancelling approval', async t => {
  for (const withdrawal of [false, true]) {
    const h = await real(t);
    const handle = await h.backend.open(h.input), query = h.getQuery();
    const answer = deferred();
    let signal, nativeMcp;
    query.sdkMcpTransports.set('fixture', {
      handleMessage(message) { assert.equal(message.method, 'fixture/method'); nativeMcp = query.pendingMcpResponses.get('fixture:7'); },
      async close() {},
    });
    const data = callbacks(withdrawal ? 'approval-mcp-withdraw' : 'approval-mcp', {
      onInteraction: (_request, pendingSignal) => { signal = pendingSignal; return answer.promise; },
    });
    const running = handle.run(data);
    running.catch(() => {});
    try {
      await waitFor(() => nativeMcp && signal);
      if (withdrawal) {
        await waitFor(() => data.events.some(([, text]) => text === 'mcp:withdrawn'));
        await waitFor(() => query.pendingMcpResponses.size === 0);
        nativeMcp.resolve({ jsonrpc: '2.0', id: 7, result: 'late' });
      } else {
        nativeMcp.resolve({ jsonrpc: '2.0', id: 7, result: 'ok' });
        await waitFor(() => data.events.some(([, text]) => text.startsWith('mcp:')));
      }
      assert.equal(signal.aborted, false);
      assert.equal((await query.getAvailableModels()).models.length, 2);
      answer.resolve({ decision: 'allow' });
      assert.equal((await running).status, 'completed');
      assert.deepEqual(data.events, [
        ['text', withdrawal ? 'mcp:withdrawn' : 'mcp:{"jsonrpc":"2.0","id":7,"result":"ok"}'],
        ['text', 'approval:allow'],
      ]);
      assert.equal(query.pendingMcpResponses.size, 0);
    } finally { answer.resolve({ decision: 'deny' }); }
    await handle.close();
  }
});

test('real SDK pending approval ends on close, EOF, native result and duplicate request; late allow cannot escape', async t => {
  for (const scenario of ['close', 'eof', 'terminal', 'duplicate']) {
    const h = await real(t);
    const handle = await h.backend.open(h.input), query = h.getQuery();
    const answer = deferred();
    let signal;
    const data = callbacks(`approval-${scenario}`, { onInteraction: (_request, value) => { signal = value; return answer.promise; } });
    const running = handle.run(data);
    const outcome = scenario === 'terminal' ? running : assert.rejects(running, {
      code: `WORKBENCH_QWEN_${scenario === 'close' ? 'CLOSED_WITHOUT_RESULT' : scenario === 'duplicate' ? 'PROTOCOL' : 'EOF'}`,
    });
    try {
      await waitFor(() => signal);
      if (scenario === 'close') await handle.close();
      await outcome;
      assert.equal(signal.aborted, true);
      answer.resolve({ decision: 'allow' });
      assert.deepEqual(data.events, []);
      await handle.close();
      assert.notEqual(query.transport.childProcess.signalCode ?? query.transport.childProcess.exitCode, null);
    } finally { answer.resolve({ decision: 'deny' }); }
  }
});

test('real SDK expiry and turn cancellation end pending approvals without late allow; callback rejection fails explicitly', async t => {
  for (const scenario of ['expiry', 'cancel', 'reject']) {
    const h = await real(t, {}, 1500);
    const handle = await h.backend.open(h.input), query = h.getQuery();
    const answer = deferred();
    let signal;
    const data = callbacks('approval', { onInteraction: (_request, value) => { signal = value; return answer.promise; } });
    const running = handle.run(data);
    running.catch(() => {});
    try {
      await waitFor(() => signal);
      if (scenario === 'cancel') {
        const cancelled = handle.cancel();
        cancelled.catch(() => {});
        await waitFor(() => signal.aborted);
        answer.resolve({ decision: 'allow' });
        await new Promise(resolve => setTimeout(resolve, 40));
        assert.deepEqual(data.events, []);
        const unknown = assert.rejects(running, { code: 'WORKBENCH_QWEN_CLOSED_WITHOUT_RESULT' });
        const noTerminal = assert.rejects(cancelled, { code: 'WORKBENCH_QWEN_CLOSED_WITHOUT_RESULT' });
        await handle.close();
        await unknown;
        await noTerminal;
      } else if (scenario === 'reject') {
        answer.reject(Error('UI approval service rejected'));
        await assert.rejects(running, /UI approval service rejected/u);
        assert.equal(signal.aborted, true);
        assert.deepEqual(data.events, [['text', 'approval:deny']]);
      } else {
        if (scenario === 'expiry') await new Promise(resolve => setTimeout(resolve, 1600));
        assert.equal((await running).status, 'completed');
        assert.equal(signal.aborted, true);
        answer.resolve({ decision: 'allow' });
        assert.deepEqual(data.events, [['text', 'approval:deny']]);
      }
      assert.equal(query.pendingControlRequests.size, 0);
    } finally { answer.resolve({ decision: 'deny' }); }
    await handle.close();
  }
});

test('real subprocess stdin closure produces EPIPE without uncaught host error', async t => {
  const h = await real(t);
  const handle = await h.backend.open(h.input);
  const seen = deferred();
  const pending = handle.run(callbacks('epipe', { onText: async text => { assert.equal(text, 'stdin closed'); seen.resolve(); } }));
  const failed = assert.rejects(pending, { code: 'WORKBENCH_QWEN_STDIN_CLOSED' });
  await seen.promise;
  const query = h.getQuery(), stdin = query.transport.childStdin;
  const nativeError = deferred();
  stdin.once('error', error => nativeError.resolve(error));
  // This is an OS write to the actual SDK child's closed fd, not emit('error').
  stdin.write(Buffer.alloc(2_000_000, 120));
  assert.equal((await nativeError.promise).code, 'EPIPE');
  await failed;
  assert.equal(query.transport.inputClosed, true);
  assert.notEqual(query.transport.childProcess.signalCode ?? query.transport.childProcess.exitCode, null);
});

test('real SDK EOF without result throws; close waits for actual child death', async t => {
  const h = await real(t, { QWEN_TEST_DELAY_EXIT: '1' });
  const handle = await h.backend.open(h.input);
  await assert.rejects(handle.run(callbacks('eof')), { code: 'WORKBENCH_QWEN_EOF' });
  const next = await h.backend.open(h.input);
  const query = h.getQuery(), started = Date.now();
  await next.close();
  assert.ok(Date.now() - started >= 60, 'close resolved before delayed process exit');
  assert.notEqual(query.transport.childProcess.exitCode, null);
});

test('real SDK interrupt ACK followed by close is unknown, never cancelled', async t => {
  const h = await real(t);
  const handle = await h.backend.open(h.input), query = h.getQuery();
  const started = deferred();
  const running = handle.run(callbacks('wait', { onText: async () => { started.resolve(); } }));
  const failed = assert.rejects(running, { code: 'WORKBENCH_QWEN_CLOSED_WITHOUT_RESULT' });
  await started.promise;
  const cancel = handle.cancel();
  const cancelled = assert.rejects(cancel, { code: 'WORKBENCH_QWEN_CLOSED_WITHOUT_RESULT' });
  await new Promise(resolve => setTimeout(resolve, 30));
  await handle.close();
  await failed;
  await cancelled;
});

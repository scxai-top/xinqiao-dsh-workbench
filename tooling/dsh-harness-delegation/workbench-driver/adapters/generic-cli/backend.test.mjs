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
import { PassThrough, Readable, Writable } from 'node:stream';
import { createGenericCliBackend } from './backend.mjs';
import { CLI_CATALOG } from '../../../cli-catalog.js';
import { readFile, stat, access } from 'node:fs/promises';

const cwd = '/workspace';

function session(events = []) {
  return { id: 'dsh-session', header: { cwd }, snapshotEvents: () => events };
}

function fixture({ output = 'done', exitCode = 0, timeoutMs = 1000, resolve = true, hang = false, cleanup = true,
  diagnostics = 'SECRET stderr diagnostic', adapter = {} } = {}) {
  const events = [];
  const calls = [];
  let preparedClosed = 0;
  const execution = {
    async prepare() {
      return {
        permission: 'workspace-write',
        enforcement: 'full',
        assertCurrent() {},
        async launcher() { return '/private/launcher'; },
        async close() { preparedClosed += 1; },
      };
    },
  };
  const subprocess = {
    async resolveExecutable(value) {
      if (!resolve) throw new Error('secret executable diagnostic');
      calls.push({ kind: 'resolve', value });
      return value;
    },
    spawn(spec) {
      calls.push({ kind: 'spawn', spec });
      const stdin = new Writable({ write(chunk, _encoding, callback) { calls.push({ kind: 'stdin', text: chunk.toString() }); callback(); } });
      const stdout = new PassThrough();
      const stderr = Readable.from([diagnostics]);
      let finish;
      const done = new Promise(resolveDone => { finish = resolveDone; });
      const terminate = () => {
        stdout.end();
        finish({ exitCode: hang ? 143 : exitCode });
      };
      if (!hang) {
        queueMicrotask(() => {
          stdout.end(output);
          finish({ exitCode });
        });
      }
      return { stdin, stdout, stderr, done, terminate, waitForExit: async () => cleanup };
    },
  };
  const backend = createGenericCliBackend({
    id: 'fixture-cli', name: 'Fixture CLI', argv: ['fixture-cli'], execution, subprocess, timeoutMs, ...adapter,
  });
  const makeInput = extra => ({ sessionId: 'dsh-session', cwd, session: session(events), ...extra });
  return { backend, execution, subprocess, calls, events, makeInput, get preparedClosed() { return preparedClosed; } };
}

test('generic CLI reuses trusted DSH history and does not execute during preflight', async () => {
  const f = fixture();
  f.events.push(
    { type: 'user/message', data: { content: [{ type: 'text', text: 'previous question' }] } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'previous answer' }] } } },
  );
  await f.backend.preflight(f.makeInput({ phase: 'create' }));
  assert.equal(f.calls.filter(call => call.kind === 'spawn').length, 0);
  const handle = await f.backend.open(f.makeInput());
  const chunks = [];
  const result = await handle.run({ text: 'current question', selection: f.backend.defaultSelection, onText: value => chunks.push(value) });
  assert.equal(result.status, 'completed');
  const spawn = f.calls.find(call => call.kind === 'spawn');
  assert.match(spawn.spec.argv[0], /launcher/u);
  assert.match(chunks.join(''), /done/u);
  await handle.close();
  assert.equal(f.preparedClosed, 2);
});

test('Grok uses headless stdin and returns only a confirmed JSON reply, not diagnostics or metadata', async () => {
  const row = CLI_CATALOG.find(row => row.id === 'grok');
  const f = fixture({ adapter: row.adapterConfig,
    output: JSON.stringify({ text: 'hello', stopReason: 'end_turn', type: 'result', subtype: 'success', is_error: false,
      sessionId: 'private-session-id', requestId: 'private-request-id' }),
    diagnostics: 'WARN No auth credentials for cli-chat-proxy; SECRET warning' });
  const handle = await f.backend.open(f.makeInput());
  const chunks = [];
  const text = 'question & $(not-a-command)\n你好';
  const result = await handle.run({ text, selection: f.backend.defaultSelection, onText: value => chunks.push(value) });
  assert.equal(result.status, 'completed');
  assert.deepEqual(chunks, ['hello']);
  const spawn = f.calls.find(call => call.kind === 'spawn').spec;
  assert.ok(spawn.argv.includes('--single'));
  assert.equal(spawn.argv[spawn.argv.indexOf('--output-format') + 1], 'json');
  assert.equal(spawn.argv[spawn.argv.indexOf('--permission-mode') + 1], 'dontAsk');
  assert.ok(!spawn.argv.includes('--always-approve'));
  assert.ok(!spawn.argv.includes(text));
  assert.ok(f.calls.some(call => call.kind === 'stdin' && call.text.includes(text)));
  await handle.close();
});

test('structured CLI failures never turn into successful or leaked assistant responses', async () => {
  for (const [output, code] of [
    ['', 'CLI_EMPTY_RESPONSE'], ['not json SECRET', 'CLI_OUTPUT_INVALID'],
    [JSON.stringify({ text: 'SECRET', stopReason: 'MaxTurns' }), 'CLI_RESPONSE_INCOMPLETE'],
    [JSON.stringify({ text: '', stopReason: 'EndTurn' }), 'CLI_EMPTY_RESPONSE'],
    [JSON.stringify({ error: 'SECRET', text: 'SECRET', stopReason: 'EndTurn' }), 'CLI_RESPONSE_INCOMPLETE'],
    [JSON.stringify({ is_error: true, text: 'SECRET', stopReason: 'end_turn' }), 'CLI_RESPONSE_INCOMPLETE'],
  ]) {
    const f = fixture({ output, adapter: { outputFormat: 'grok-json' } });
    const handle = await f.backend.open(f.makeInput());
    const chunks = [];
    const result = await handle.run({ text: 'test', selection: f.backend.defaultSelection, onText: text => chunks.push(text) });
    assert.equal(result.status, 'failed');
    assert.equal(result.error.code, code);
    assert.deepEqual(chunks, []);
    assert.doesNotMatch(result.error.message, /SECRET/);
    await handle.close();
  }
});

test('process errors distinguish terminal, unsupported args and authentication without exposing secrets', async () => {
  for (const [diagnostics, code] of [
    ['Error: Device not configured (os error 6) SECRET', 'CLI_TERMINAL_REQUIRED'],
    ['error: unexpected argument --single SECRET', 'CLI_ARGUMENTS_UNSUPPORTED'],
    ['Authentication required. Please run grok login. token=SECRET', 'CLI_AUTH_REQUIRED'],
    ['Error: FS_PERMISSION_DENIED Operation not permitted SECRET', 'CLI_STATE_PERMISSION_DENIED'],
    ['WARN No auth credentials for cli-chat-proxy\nError: unrelated SECRET', 'CLI_EXITED'],
  ]) {
    const f = fixture({ output: '', exitCode: 1, diagnostics, adapter: { outputFormat: 'grok-json' } });
    const handle = await f.backend.open(f.makeInput());
    const result = await handle.run({ text: 'test', selection: f.backend.defaultSelection, onText() { assert.fail('failed process must not emit reply'); } });
    assert.equal(result.error.code, code);
    assert.doesNotMatch(result.error.message, /SECRET|token=/);
    await handle.close();
  }
});

test('a zero exit status without stdout is not a completed generic CLI response', async () => {
  const f = fixture({ output: '' });
  const handle = await f.backend.open(f.makeInput());
  const result = await handle.run({ text: 'test', selection: f.backend.defaultSelection, onText() {} });
  assert.equal(result.error.code, 'CLI_EMPTY_RESPONSE');
  await handle.close();
});

test('failed plain-text exits never publish their stdout diagnostics as assistant replies', async () => {
  const f = fixture({ output: 'PRIVATE diagnostic', exitCode: 1 });
  const handle = await f.backend.open(f.makeInput());
  const chunks = [];
  const result = await handle.run({ text: 'test', selection: f.backend.defaultSelection, onText: text => chunks.push(text) });
  assert.equal(result.status, 'failed');
  assert.deepEqual(chunks, []);
  await handle.close();
});

test('a CLI rejecting flags before stdin closes reports its argument failure, not EPIPE or a replay', async () => {
  const f = fixture({ output: '', exitCode: 2, diagnostics: 'error: unknown option --print' });
  const original = f.subprocess.spawn;
  f.subprocess.spawn = spec => {
    const child = original(spec);
    child.stdin = new Writable({ write(_chunk, _encoding, callback) { callback(Object.assign(new Error('private'), { code: 'EPIPE' })); } });
    return child;
  };
  const handle = await f.backend.open(f.makeInput());
  const result = await handle.run({ text: 'test', selection: f.backend.defaultSelection, onText() { assert.fail(); } });
  assert.equal(result.error.code, 'CLI_ARGUMENTS_UNSUPPORTED');
  assert.equal(f.calls.filter(row => row.kind === 'spawn').length, 1);
  await handle.close();
});

test('prompt-file adapters use a private file rather than prompt argv, and remove it after confirmed exit', async () => {
  const f = fixture({ adapter: { inputFormat: 'file', promptFileFlag: '--prompt-file' } });
  let filename, observed;
  const original = f.subprocess.spawn;
  f.subprocess.spawn = spec => {
    filename = spec.argv[spec.argv.indexOf('--prompt-file') + 1];
    observed = Promise.all([readFile(filename, 'utf8'), stat(filename)]);
    return original(spec);
  };
  const handle = await f.backend.open(f.makeInput());
  const prompt = 'PRIVATE text $(not executed)';
  assert.equal((await handle.run({ text: prompt, selection: f.backend.defaultSelection, onText() {} })).status, 'completed');
  const [text, info] = await observed;
  assert.match(text, /PRIVATE text/);
  if (process.platform !== 'win32') assert.equal(info.mode & 0o777, 0o600);
  assert.ok(!f.calls.find(row => row.kind === 'spawn').spec.argv.includes(prompt));
  assert.ok(!f.calls.some(row => row.kind === 'stdin'));
  await assert.rejects(access(filename));
  await handle.close();
});

test('generic CLI rejects a nonempty DSH Session without a stored reference', async () => {
  const f = fixture();
  f.events.push({ type: 'turn/start' });
  await assert.rejects(f.backend.open(f.makeInput()), { code: 'WORKBENCH_REFERENCE_MISSING' });
});

test('generic CLI prevents duplicate opens and concurrent requests', async () => {
  const f = fixture({ hang: true });
  const first = await f.backend.open(f.makeInput());
  await assert.rejects(f.backend.open(f.makeInput()), { code: 'WORKBENCH_BUSY' });
  const firstRun = first.run({ text: 'one', selection: f.backend.defaultSelection, onText() {} });
  await assert.rejects(first.run({ text: 'two', selection: f.backend.defaultSelection, onText() {} }), { code: 'WORKBENCH_BUSY' });
  await first.cancel();
  assert.equal((await firstRun).status, 'cancelled');
  await first.close();
});

test('generic CLI separates timeout and process failure from cancellation', async () => {
  const timeout = fixture({ hang: true, timeoutMs: 10 });
  const timeoutHandle = await timeout.backend.open(timeout.makeInput());
  const timed = await timeoutHandle.run({ text: 'wait', selection: timeout.backend.defaultSelection, onText() {} });
  assert.deepEqual(timed, { status: 'failed', error: { code: 'WORKBENCH_TIMEOUT', message: 'Fixture CLI request timed out' } });
  await timeoutHandle.close();

  const uncertain = fixture({ hang: true, timeoutMs: 10, cleanup: false });
  const uncertainHandle = await uncertain.backend.open(uncertain.makeInput());
  const uncertainResult = await uncertainHandle.run({ text: 'uncertain', selection: uncertain.backend.defaultSelection, onText() {} });
  assert.equal(uncertainResult.error.code, 'CLI_CLEANUP_UNCONFIRMED');
  await assert.rejects(uncertainHandle.run({ text: 'again', selection: uncertain.backend.defaultSelection, onText() {} }), { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
  await uncertainHandle.close();

  const failed = fixture({ exitCode: 7 });
  const failedHandle = await failed.backend.open(failed.makeInput());
  const result = await failedHandle.run({ text: 'fail', selection: failed.backend.defaultSelection, onText() {} });
  assert.deepEqual(result, { status: 'failed', error: { code: 'CLI_EXITED', message: 'Fixture CLI exited before completing the request' } });
  await failedHandle.close();
});

test('generic CLI hides executable and process diagnostics', async () => {
  const missing = fixture({ resolve: false });
  await assert.rejects(missing.backend.preflight(missing.makeInput()), error => {
    assert.equal(error.code, 'WORKBENCH_CLI_NOT_FOUND');
    assert.doesNotMatch(error.message, /secret/u);
    return true;
  });

  const spawnFailure = fixture();
  spawnFailure.subprocess.spawn = () => { throw new Error('SECRET spawn diagnostic'); };
  const handle = await spawnFailure.backend.open(spawnFailure.makeInput());
  const result = await handle.run({ text: 'spawn', selection: spawnFailure.backend.defaultSelection, onText() {} });
  assert.equal(result.status, 'failed');
  assert.equal(result.error.code, 'CLI_SPAWN_FAILED');
  assert.doesNotMatch(result.error.message, /secret/u);
  await handle.close();
});


test('native confined argv bypasses POSIX launcher and retains execution environment',async()=>{
 const f=fixture(),prepare=f.execution.prepare.bind(f.execution)
 f.execution.prepare=async()=>({...await prepare(),launchArgv:['C:\\DSH\\runner.exe','--','C:\\CLI tools\\tool.exe'],launchEnvironment:{ELECTRON_RUN_AS_NODE:'1'},async launcher(){throw Error('must not use shebang')}})
 const handle=await f.backend.open(f.makeInput())
 assert.equal((await handle.run({text:'a & b',selection:f.backend.defaultSelection,onText(){}})).status,'completed')
 const spec=f.calls.find(call=>call.kind==='spawn').spec
 assert.deepEqual(spec.argv,['C:\\DSH\\runner.exe','--','C:\\CLI tools\\tool.exe']);assert.equal(spec.env.ELECTRON_RUN_AS_NODE,'1')
 await handle.close()
})

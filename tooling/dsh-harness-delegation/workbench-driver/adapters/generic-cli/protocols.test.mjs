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
import { mkdtemp, mkdir, writeFile, readlink, access, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { CLI_CATALOG, publicCli } from '../../../cli-catalog.js';
import { completedCliOutput } from './output.mjs';
import { createCliRuntimeExecution } from './runtime-state.mjs';

const message = { role: 'assistant', content: [{ type: 'thinking', thinking: 'PRIVATE' }, { type: 'text', text: 'OK' }], stopReason: 'stop' };
const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n') + '\n';
test('every generic CLI has a reviewed headless contract or an explicit pending reason, no raw-launch fallback', () => {
  for (const cli of CLI_CATALOG.filter(row => row.adapter === 'generic-stdio')) {
    const config = cli.adapterConfig;
    assert.ok(config, cli.id);
    if (config.pendingReason) { assert.match(config.pendingReason, /待验证/); continue; }
    assert.ok(config.promptArgs.length > 0, cli.id);
    assert.ok(!config.promptArgs.some(arg => /always-approve|allow-all|yolo|bypass/iu.test(arg)), cli.id);
    assert.equal(typeof config.outputFormat, 'string');
    assert.doesNotMatch(JSON.stringify(publicCli(cli)), /promptArgs|inputFormat|outputFormat/);
  }
});
test('per-protocol parsers return only settled reply text and reject tool continuations, errors and truncation', () => {
  const samples = [
    ['gemini-json', JSON.stringify({ response: 'OK', stats: { PRIVATE: true } })],
    ['result-json', JSON.stringify({ type: 'result', subtype: 'success', result: 'OK', session_id: 'PRIVATE' })],
    ['pi-jsonl', jsonl([{ type: 'message_end', message }, { type: 'agent_end', willRetry: false }, { type: 'agent_settled' }])],
    ['opencode-jsonl', jsonl([{ type: 'text', part: { text: 'OK' } }, { type: 'step_finish', part: { reason: 'stop' } }])],
  ];
  for (const [format, value] of samples) {
    assert.deepEqual(completedCliOutput(format, value, 'CLI'), { text: 'OK' });
    assert.ok(completedCliOutput(format, 'broken PRIVATE', 'CLI').error);
  }
  for (const [format, value] of [
    ['gemini-json', JSON.stringify({ error: { message: 'PRIVATE' }, response: 'not accepted' })],
    ['result-json', JSON.stringify({ type: 'result', subtype: 'error', result: 'PRIVATE' })],
    ['pi-jsonl', jsonl([{ type: 'message_end', message: { ...message, stopReason: 'toolUse' } }, { type: 'agent_end' }])],
    ['pi-jsonl', jsonl([{ type: 'message_end', message }, { type: 'agent_end', willRetry: true }])],
    ['pi-jsonl', jsonl([{ type: 'message_end', message }, { type: 'agent_end' }, { type: 'agent_settled', aborted: true }])],
    ['opencode-jsonl', jsonl([{ type: 'text', part: { text: 'PRIVATE' } }])],
    ['opencode-jsonl', jsonl([{ type: 'text', part: { text: 'PRIVATE' } }, { type: 'step_finish', part: { reason: 'tool-calls' } }])],
  ]) {
    const parsed = completedCliOutput(format, value, 'CLI');
    assert.ok(parsed.error);
    assert.doesNotMatch(parsed.error.message, /PRIVATE/);
  }
});
test('runtime layouts keep credentials/policies linked, isolate mutable state, and never change HOME or sandbox', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cli-layout-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'user');
  const sources = {
    pi: ['.pi/agent', 'PI_CODING_AGENT_DIR', 'sessions'], omp: ['.omp/agent', 'PI_CODING_AGENT_DIR', 'sessions'],
    codebuddy: ['.codebuddy', 'CODEBUDDY_CONFIG_DIR', 'projects'], qoder: ['.qoder', 'QODER_CONFIG_DIR', 'sessions'],
    'qoder-cn': ['.qoder-cn', 'QODERCN_CONFIG_DIR', 'sessions'],
    copilot: ['.copilot', 'COPILOT_HOME', 'session-state'], hermes: ['.hermes', 'HERMES_HOME', 'sessions'],
    'gemini-cli': ['.gemini', 'GEMINI_CLI_HOME', 'tmp'],
    opencode: ['.local/share/opencode', 'XDG_DATA_HOME', 'storage'],
  };
  for (const [id, [relative, variable, transient]] of Object.entries(sources)) {
    const source = join(home, relative);
    await mkdir(source, { recursive: true });
    for (const name of ['auth.json', 'settings.json', 'future-required-policy.sig']) await writeFile(join(source, name), 'PRIVATE');
    await mkdir(join(source, transient));
    let closed = 0;
    const base = { async prepare() { return { permission: 'read-only', enforcement: 'full', argv: ['original-sandbox'],
      launchEnvironment: { ORIGINAL: 'keep' }, async close() { closed++; } }; } };
    const prepared = await createCliRuntimeExecution(base, id, { home, temporaryRoot: root, environment: {} }).prepare({});
    const env = prepared.launchEnvironment;
    const target = id === 'gemini-cli' ? join(env[variable], '.gemini') : id === 'opencode' ? join(env[variable], 'opencode') : env[variable];
    assert.notEqual(target, source);
    assert.equal(env.HOME, undefined);
    assert.equal(prepared.permission, 'read-only');
    assert.deepEqual(prepared.argv, ['original-sandbox']);
    assert.equal(env.ORIGINAL, 'keep');
    for (const name of ['auth.json', 'settings.json', 'future-required-policy.sig']) {
      assert.equal(await readlink(join(target, name)), join(source, name), id);
    }
    await assert.rejects(access(join(target, transient)));
    await prepared.close(); await prepared.close();
    assert.equal(closed, 1);
    await assert.rejects(access(target));
    await access(source);
  }
});
test('named OMP profile and unavailable private-state storage fail without changing config or execution policy', async t => {
  const root = await mkdtemp(join(tmpdir(), 'cli-layout-error-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let opened = 0, closed = 0;
  const base = { async prepare() { opened++; return { async close() { closed++; } }; } };
  await assert.rejects(createCliRuntimeExecution(base, 'omp', { environment: { PI_PROFILE: 'personal' } }).prepare({}),
    { code: 'WORKBENCH_CLI_PROFILE_UNSUPPORTED' });
  assert.equal(opened, 0);
  await assert.rejects(createCliRuntimeExecution(base, 'pi', { home: root, temporaryRoot: join(root, 'missing') }).prepare({}),
    { code: 'WORKBENCH_CLI_STATE_UNAVAILABLE' });
  assert.equal(closed, 1);
  assert.equal(createCliRuntimeExecution(base, 'kiro-cli'), base);
});

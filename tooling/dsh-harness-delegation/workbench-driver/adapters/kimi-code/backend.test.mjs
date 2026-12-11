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
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createKimiCodeBackend } from './backend.mjs';
import { modelId } from './models.mjs';
import { kimiUsage } from './projection.mjs';
import { adapterTestSdkLoader } from '../../optional-sdk.mjs';
import { createTrustedCliExecution } from '../../trusted-execution.mjs';
import { encodeNativeReference } from '../../native-reference.mjs';
import { nativeSessionUsage } from '../../native-usage.mjs';
import { createWorkbenchInteractionHandler } from '../../interactions.mjs';

const fixturePath = fileURLToPath(new URL('./fixture.mjs', import.meta.url));
const dataRoot = fileURLToPath(new URL('../../../artifacts/kimi-code-tests/', import.meta.url));
const selection = { provider: 'kimi-code', model: modelId('relay') };
async function fixture(t, scenario = 'normal', options = {}) {
  await mkdir(dataRoot, { recursive: true });
  const root = await mkdtemp(join(dataRoot, 'case-'));
  const home = join(root, '.kimi-code');
  await mkdir(home);
  await writeFile(join(home, 'config.toml'), 'default_model = "relay"\n[models.relay]\nmodel = "kimi-native"\nprovider = "private-provider"\napi_key = "SECRET_DO_NOT_EXPOSE"\n');
  const specs = [], children = [], confinements = [], prepares = [], events = [];
  const session = { id: 'dsh-session', header: { cwd: root }, snapshotEvents: () => events };
  // A real child exits normally; only trusted managed-range confirmation is
  // controlled. A false result is not evidence of a real escaped descendant.
  const managed = { checks: 0, terminations: 0, preparedCloses: 0, check: async () => true, scenario };
  const policy = { mode: 'workspace-write', workspaceRoot: root, additionalWritableRoots: [], network: 'restricted', ...options.policy };
  let cancelWritesFail = false;
  const subprocess = {
    async resolveExecutable(value) { return value; },
    spawn(spec) {
      specs.push(spec);
      assert.equal(spec.graceMs, 1000);
      const child = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, env: { ...process.env, ...spec.env, KIMI_FIXTURE_SCENARIO: managed.scenario }, stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(child);
      let stderr = '';
      child.stderr.on('data', data => { stderr += data; });
      const done = new Promise((yes, no) => { child.once('error', no); child.once('close', (exitCode, signal) => yes({ exitCode, signal })); });
      const handle = { stdin: child.stdin, stdout: child.stdout, done,
        terminate() {
          managed.terminations++;
          child.kill('SIGTERM');
          if (managed.stopError) throw managed.stopError;
        },
        async waitForExit(signal) { await done; managed.checks++; return managed.check(signal); },
      };
      if (scenario === 'cancel-write-failure') {
        const write = child.stdin.write.bind(child.stdin);
        child.stdin.write = (chunk, ...args) => {
          if (cancelWritesFail && Buffer.from(chunk).toString().includes('session/cancel')) {
            child.stdin.destroy(Object.assign(new Error('fixture EPIPE'), { code: 'EPIPE' }));
            return false;
          }
          return write(chunk, ...args);
        };
      }
      Object.defineProperty(handle, 'stderr', { get: () => stderr });
      return handle;
    },
  };
  // Unit boundary only: the real shared helper gets full live policy, while
  // this fixture's sandbox returns argv unchanged. OS enforcement is separate.
  const trustedExecution = createTrustedCliExecution({
    sandboxPolicy: { resolve: () => structuredClone(policy) },
    sandbox: { async confine(argv, full) {
      confinements.push(full);
      return { enforcement: options.enforcement ?? 'full', argv };
    } },
    directory: join(root, 'unused-launchers'),
  });
  const execution = {
    async prepare(input) {
      prepares.push(input);
      const prepared = await trustedExecution.prepare(input);
      const close = prepared.close.bind(prepared);
      prepared.close = async () => { managed.preparedCloses++; await managed.beforePreparedClose?.(); await close(); };
      return prepared;
    },
  };
  const environment = { KIMI_CODE_HOME: home, KIMI_FIXTURE_SCENARIO: scenario };
  const makeBackend = (overrides = {}) => createKimiCodeBackend({ argv: [process.execPath, fixturePath], environment, execution, subprocess, loadSdk: adapterTestSdkLoader(), timeoutMs: options.timeoutMs ?? 2000, ...overrides });
  const backend = makeBackend();
  const opened = [];
  const open = async (overrides = {}) => {
    const handle = await backend.open({ sessionId: 'dsh-session', session, cwd: root, selection, ...overrides });
    opened.push(handle);
    return handle;
  };
  t.after(async () => {
    managed.check = async () => true;
    for (const handle of opened) await handle.close().catch(() => {});
    // Failed open has no public handle. Exercise its retained recovery through
    // the same admission path before removing native evidence.
    if (options.failedOpenCleanup) {
      managed.scenario = 'normal';
      const recovered = await open().catch(() => undefined);
      await recovered?.close();
    }
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await Promise.all(children.map(child => child.exitCode !== null || child.signalCode !== null ? undefined : new Promise(yes => child.once('close', yes))));
    await rm(root, { recursive: true, force: true });
  });
  return { root, home, backend, open, policy, specs, children, confinements, managed, makeBackend, session, prepares, events,
    context: (overrides = {}) => ({ sessionId: session.id, cwd: root, session, phase: 'describe', ...overrides }),
    preflight: (overrides = {}) => backend.preflight({ sessionId: session.id, cwd: root, session, phase: 'describe', ...overrides }),
    failCancelWrites: () => { cancelWritesFail = true; },
    async rows(file) { try { return (await readFile(join(home, file), 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch (error) { if (error.code === 'ENOENT') return []; throw error; } },
    async waitPrompt() {
      return this.waitMethod('session/prompt');
    },
    async waitMethod(method) {
      for (let index = 0; index < 100; index++) {
        if ((await this.rows('requests.jsonl')).some(row => row.method === method)) return;
        await delay(10);
      }
      throw new Error(`fixture never received ${method}`);
    },
  };
}
function callbacks(extra = {}) {
  const events = [];
  return { events, text: 'test prompt', selection,
    onText: async text => { events.push(['text', text]); },
    onReasoning: async text => { events.push(['reasoning', text]); },
    onToolStart: async value => { await delay(10); events.push(['start', value]); },
    onToolResult: async value => { events.push(['result', value]); },
    onFileChanges: async value => { events.push(['files', value]); },
    ...extra,
  };
}

test('lazy factory and trusted new preflight expose real ACP catalog without a model prompt', async t => {
  const f = await fixture(t);
  assert.deepEqual(f.backend.models, { groups: [], failures: [] });
  assert.equal(f.specs.length, 0); // Import/factory stays lazy.
  const result = await f.preflight({ phase: 'create' });
  assert.equal(f.specs.length, 1);
  const state = f.backend.modelState(f.context());
  assert.equal(result.models, state.models);
  assert.equal(result.defaultSelection, state.defaultSelection);
  assert.deepEqual(f.backend.models.groups, []);
  assert.equal(result.models.groups[0].models.length, 2); // TOML contains only one.
  assert.equal(result.defaultSelection.model, modelId('relay'));
  assert.equal(result.defaultSelection.reasoningEffort, 'off');
  assert.ok(!JSON.stringify(result).includes('SECRET'));
  assert.ok(!JSON.stringify(result).includes('private-provider'));
  assert.equal(result.handshake, 'verified');
  assert.equal(result.source, 'session/new');
  assert.deepEqual((await f.rows('requests.jsonl')).map(row => row.method), ['initialize', 'authenticate', 'session/new']);
  assert.equal(f.prepares[0].session, f.session);
  assert.equal(f.managed.preparedCloses, 1);
  assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
  assert.deepEqual(f.events, []);
  assert.equal(await readFile(join(f.home, 'sessions/opaque-native-session/agents/main/wire.jsonl'), 'utf8'), '');
});
test('preflight requires trusted Session identity/cwd/phase and honors early cancellation', async t => {
  const f = await fixture(t);
  for (const input of [{ session: undefined }, { session: {} }, { sessionId: 'another' }, { cwd: f.home }, { phase: 'live' }]) {
    await assert.rejects(f.preflight(input), { code: 'WORKBENCH_KIMI_TRUSTED_SESSION_REQUIRED' });
  }
  const abort = new AbortController();
  abort.abort(new Error('inspection cancelled'));
  await assert.rejects(f.preflight({ signal: abort.signal }), /inspection cancelled/u);
  assert.equal(f.specs.length, 0);
  assert.equal(f.prepares.length, 0);
});
test('scoped model hooks require confirmed exact context and are synchronous without native IO', async t => {
  const f = await fixture(t);
  assert.throws(() => f.backend.modelState(f.context()), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  assert.throws(() => f.backend.validateSelection(selection), { code: 'WORKBENCH_KIMI_TRUSTED_SESSION_REQUIRED' });
  await f.preflight();
  const state = f.backend.modelState(f.context());
  const childCount = f.specs.length, prepareCount = f.prepares.length;
  f.backend.validateSelection({ ...selection, reasoningEffort: 'high' }, f.context());
  assert.equal(typeof state.then, 'undefined');
  assert.equal(state.validateSelection, undefined);
  assert.throws(() => f.backend.modelState(f.context({ session: { ...f.session } })), { code: 'WORKBENCH_KIMI_IDENTITY' });
  const handle = await f.open();
  const bound = f.context({ reference: handle.reference, storedPermission: handle.permission });
  assert.throws(() => f.backend.modelState(f.context()), { code: 'WORKBENCH_KIMI_IDENTITY' });
  f.backend.validateSelection(selection, bound);
  assert.equal(f.specs.length, childCount + 1);
  assert.equal(f.prepares.length, prepareCount + 1);
  await handle.close();
  assert.throws(() => f.backend.modelState(bound), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  // A new official prepare object is accepted only after its own native check.
  const cold = { ...f.session };
  const context = { ...bound, session: cold, phase: 'resume' };
  assert.throws(() => f.backend.modelState(context), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  await f.backend.preflight(context);
  f.backend.validateSelection(selection, context);
  assert.throws(() => f.backend.modelState(bound), { code: 'WORKBENCH_KIMI_IDENTITY' });
});
test('idle native config confirmation updates only its live catalog before a prompt', async t => {
  const f = await fixture(t, 'idle-catalog'), handle = await f.open();
  const context = f.context({ reference: handle.reference, storedPermission: handle.permission });
  const state = f.backend.modelState(context), models = state.models, defaults = state.defaultSelection;
  assert.equal(defaults.model, modelId('relay'));
  for (let index = 0; index < 100 && defaults.model !== modelId('second'); index++) await delay(10);
  assert.equal(defaults.model, modelId('second'));
  assert.equal(f.backend.modelState(context).models, models);
  f.backend.validateSelection({ provider: 'kimi-code', model: modelId('second'), reasoningEffort: 'off' }, context);
  assert.throws(() => f.backend.validateSelection({ ...selection, reasoningEffort: 'high' }, context), { code: 'WORKBENCH_KIMI_MODEL' });
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/prompt'), false);
});
for (const first of ['open', 'preflight']) test(`pending ${first} cannot lose its catalog owner to a concurrent same-Session admission`, async t => {
  const f = await fixture(t, 'new-delay');
  const pending = first === 'open' ? f.open() : f.preflight();
  await f.waitMethod('session/new');
  await assert.rejects(first === 'open' ? f.preflight() : f.open(), { code: 'WORKBENCH_KIMI_BUSY' });
  const result = await pending;
  const context = first === 'open' ? f.context({ reference: result.reference, storedPermission: result.permission }) : f.context();
  f.backend.validateSelection(selection, context);
  assert.equal(f.specs.length, 1);
});
test('cold preflight exact-loads the saved native identity and publishes its effective catalog', async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  const reference = handle.reference;
  await handle.close();
  const wire = await readFile(join(f.home, 'sessions/opaque-native-session/agents/main/wire.jsonl'), 'utf8');
  f.managed.scenario = 'load-catalog';
  const result = await f.preflight({ reference, storedPermission: 'workspace-write', phase: 'resume' });
  assert.equal(result.source, 'session/load');
  const { models, defaultSelection: defaults } = f.backend.modelState(f.context({ reference, storedPermission: 'workspace-write' }));
  assert.equal(result.models, models);
  assert.equal(result.defaultSelection, defaults);
  assert.equal(defaults.model, modelId('second'));
  assert.equal(defaults.reasoningEffort, 'high');
  assert.equal(f.prepares.at(-1).storedPermission, 'workspace-write');
  const rows = await f.rows('requests.jsonl');
  assert.equal(rows.filter(row => row.method === 'session/new').length, 1);
  assert.equal(rows.filter(row => row.method === 'session/prompt').length, 1);
  assert.deepEqual(rows.filter(row => row.method === 'session/load').map(row => row.params), [
    { sessionId: 'opaque-native-session', cwd: f.root, mcpServers: [] },
  ]);
  assert.equal(rows.some(row => row.method === 'session/set_config_option'), false);
  assert.equal(await readFile(join(f.home, 'sessions/opaque-native-session/agents/main/wire.jsonl'), 'utf8'), wire);
  assert.equal(f.managed.preparedCloses, 2);
});
test('preflight passes saved permission to trusted prepare and cannot widen read-only', async t => {
  const f = await fixture(t);
  await assert.rejects(f.preflight({ storedPermission: 'read-only' }), /broader/u);
  assert.equal(f.prepares[0].storedPermission, 'read-only');
  assert.equal(f.prepares[0].session, f.session);
  assert.equal(f.specs.length, 0);
  await assert.rejects(f.preflight({ storedPermission: 'invented' }), /stored Kimi permission/u);
  assert.equal(f.prepares.length, 1);
});
test('preflight rejects read-only, partial confinement and native home outside existing writable roots', async t => {
  for (const options of [{ policy: { mode: 'read-only' } }, { enforcement: 'partial' }, {}]) {
    const f = await fixture(t, 'normal', options);
    let cwd = f.root;
    if (!options.policy && !options.enforcement) {
      cwd = join(f.root, 'workspace');
      await mkdir(cwd);
      f.policy.workspaceRoot = cwd;
      f.session.header.cwd = cwd;
    }
    await assert.rejects(f.preflight({ cwd }));
    assert.equal(f.specs.length, 0);
    assert.ok(f.confinements.every(policy => policy.additionalWritableRoots.length === 0));
  }
});
test('cold preflight rejects wrong bound references, missing state and unconfirmed native turns without a probe', async t => {
  const f = await fixture(t);
  const other = encodeNativeReference('kimi-code', { sessionId: 'other', cwd: f.root, nativeSessionId: 'opaque-native-session' });
  await assert.rejects(f.preflight({ reference: other }), /another DSH Session/u);
  const missing = encodeNativeReference('kimi-code', { sessionId: f.session.id, cwd: f.root, nativeSessionId: 'missing' });
  await assert.rejects(f.preflight({ reference: missing }));
  assert.equal(f.specs.length, 0);
  const handle = await f.open();
  await handle.close();
  const path = join(f.home, 'sessions/opaque-native-session/agents/main/wire.jsonl');
  await writeFile(path, `${JSON.stringify({ type: 'turn.prompt', turnId: 1, input: [{ type: 'text', text: 'unknown' }] })}\n`);
  await assert.rejects(f.preflight({ reference: handle.reference, live: true }), /unconfirmed turn/u);
  f.events.push({ type: 'turn/start' });
  await assert.rejects(f.preflight({ live: true }), /no native reference/u);
  assert.equal(f.specs.length, 1);
  assert.equal((await f.rows('requests.jsonl')).filter(row => row.method === 'session/new').length, 1);
});
for (const scenario of ['load-other-id', 'load-corrupt-state', 'load-no-state', 'no-load']) test(`preflight ${scenario} cannot substitute an identity echo for native evidence`, async t => {
  const f = await fixture(t, scenario), handle = await f.open();
  await handle.close();
  await assert.rejects(f.preflight({ reference: handle.reference, phase: 'resume' }));
  const rows = await f.rows('requests.jsonl');
  assert.equal(rows.filter(row => row.method === 'session/new').length, 1);
  assert.equal(rows.some(row => row.method === 'session/prompt'), false);
  assert.equal(rows.filter(row => row.method === 'session/load').length, scenario === 'no-load' ? 0 : 1);
  assert.equal(f.managed.preparedCloses, 2);
});
for (const scenario of ['missing-catalog', 'invalid-current', 'auth', 'protocol']) test(`preflight ${scenario} fails closed rather than publishing TOML readiness`, async t => {
  const f = await fixture(t, scenario);
  await assert.rejects(f.preflight());
  assert.deepEqual(f.backend.models, { groups: [], failures: [] });
  assert.deepEqual(f.backend.defaultSelection, {});
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/prompt'), false);
  assert.equal(f.managed.preparedCloses, 1);
});
for (const scenario of ['initialize-wait', 'new-wait', 'load-wait']) test(`preflight ${scenario} cancellation closes its process without a model request`, async t => {
  const f = await fixture(t, 'normal');
  let reference;
  if (scenario === 'load-wait') {
    const handle = await f.open();
    reference = handle.reference;
    await handle.close();
  }
  f.managed.scenario = scenario;
  const abort = new AbortController();
  const inspection = f.preflight({ reference, signal: abort.signal });
  const rejected = assert.rejects(inspection, /lifetime ended|inspection cancelled/u);
  await f.waitMethod(scenario === 'initialize-wait' ? 'initialize' : scenario === 'load-wait' ? 'session/load' : 'session/new');
  abort.abort(new Error('inspection cancelled'));
  await rejected;
  assert.ok(f.prepares.at(-1).signal.aborted);
  assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
  assert.equal((await f.rows('requests.jsonl')).some(row => ['session/prompt', 'session/cancel'].includes(row.method)), false);
});
test('preflight notices policy tightening during handshake and terminates the stale process', async t => {
  const f = await fixture(t, 'initialize-wait');
  const inspection = f.preflight();
  const rejected = assert.rejects(inspection, /policy changed/u);
  await f.waitMethod('initialize');
  f.policy.network = 'disabled';
  await rejected;
  assert.equal(f.managed.preparedCloses, 1);
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/new'), false);
});
test('preflight cleanup failure retains its writer and trusted preparation for subsequent inspection repair', async t => {
  const f = await fixture(t, 'normal', { failedOpenCleanup: true });
  f.managed.check = async () => false;
  await assert.rejects(f.preflight(), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.managed.preparedCloses, 0);
  assert.deepEqual(f.backend.models.groups, []);
  await assert.rejects(f.preflight(), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.specs.length, 1);
  f.managed.check = async () => true;
  assert.equal((await f.preflight()).source, 'session/new');
  assert.equal(f.specs.length, 2);
  assert.equal(f.managed.preparedCloses, 2);
});
test('preflight handshake and cleanup failures retain both causes and a recovery path', async t => {
  const f = await fixture(t, 'auth', { failedOpenCleanup: true });
  f.managed.check = async () => false;
  await assert.rejects(f.preflight(), error => error instanceof AggregateError &&
    error.errors.some(row => /Login required/u.test(row.message)) &&
    error.errors.some(row => row.code === 'WORKBENCH_KIMI_CLEANUP'));
  f.managed.scenario = 'normal';
  await assert.rejects(f.preflight(), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.specs.length, 1);
  f.managed.check = async () => true;
  await f.preflight();
  assert.equal(f.specs.length, 2);
});
for (const change of ['abort', 'policy']) test(`cold preflight rechecks ${change} after resource cleanup`, async t => {
  const f = await fixture(t);
  let entered, release;
  const cleaning = new Promise(yes => { entered = yes; });
  const gate = new Promise(yes => { release = yes; });
  f.managed.beforePreparedClose = async () => { entered(); await gate; };
  const abort = new AbortController();
  const inspection = f.preflight({ signal: abort.signal });
  const rejected = assert.rejects(inspection, change === 'abort' ? /inspection cancelled/u : /policy changed/u);
  await cleaning;
  if (change === 'abort') abort.abort(new Error('inspection cancelled'));
  else f.policy.network = 'disabled';
  release();
  await rejected;
  assert.equal(f.managed.preparedCloses, 1);
  assert.deepEqual(f.backend.models.groups, []);
  assert.deepEqual(f.backend.defaultSelection, {});
  f.managed.beforePreparedClose = undefined;
  f.policy.network = 'restricted';
  assert.equal((await f.preflight()).source, 'session/new');
  assert.equal(f.specs.length, 2);
});
test('live running preflight reuses confirmed ACP catalog without spawn, configuration changes or cancellation', async t => {
  const f = await fixture(t, 'live-catalog'), handle = await f.open();
  const { models, defaultSelection: defaults } = f.backend.modelState(f.context({ reference: handle.reference, storedPermission: handle.permission }));
  let updated;
  const update = new Promise(yes => { updated = yes; });
  const run = handle.run(callbacks({ onText: async text => { assert.equal(text, 'catalog-updated'); updated(); } }));
  await update;
  const methods = (await f.rows('requests.jsonl')).map(row => row.method);
  const result = await f.preflight({ reference: handle.reference, storedPermission: 'workspace-write' });
  assert.equal(result.source, 'live');
  assert.equal(result.models, models);
  assert.equal(result.defaultSelection, defaults);
  assert.equal(defaults.model, modelId('second'));
  assert.equal(defaults.reasoningEffort, 'high');
  assert.equal(f.specs.length, 1);
  assert.deepEqual((await f.rows('requests.jsonl')).map(row => row.method), methods);
  const cancelledInspection = new AbortController();
  cancelledInspection.abort(new Error('describe cancelled'));
  await assert.rejects(f.preflight({ reference: handle.reference, signal: cancelledInspection.signal }), /describe cancelled/u);
  await assert.rejects(f.preflight({ reference: handle.reference, session: { ...f.session }, live: true }), /live ownership/u);
  await assert.rejects(f.preflight({ live: true }), /live ownership/u);
  await assert.rejects(f.preflight({ reference: handle.reference, storedPermission: 'read-only' }), /permission cap/u);
  assert.equal(f.managed.terminations, 0);
  await handle.cancel();
  assert.equal((await run).status, 'cancelled');
});
test('live idle preflight rechecks trusted policy and native health without another writer', async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  const methods = (await f.rows('requests.jsonl')).map(row => row.method);
  assert.equal((await f.preflight({ reference: handle.reference })).source, 'live');
  assert.equal(f.specs.length, 1);
  assert.equal(f.prepares.length, 2);
  assert.equal(f.managed.preparedCloses, 2);
  assert.deepEqual((await f.rows('requests.jsonl')).map(row => row.method), methods);
  assert.equal((await handle.run(callbacks())).status, 'completed');
});
test('aborting an already returned live inspection cannot revoke its owner catalog or turn', async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  const abort = new AbortController();
  const context = f.context({ reference: handle.reference, storedPermission: handle.permission });
  await f.preflight({ ...context, signal: abort.signal });
  abort.abort(new Error('description scope ended'));
  f.backend.validateSelection(selection, context);
  assert.equal((await handle.run(callbacks())).status, 'completed');
});
test('live running preflight cannot publish readiness after a concurrent close', async t => {
  const f = await fixture(t, 'wait'), handle = await f.open();
  const rejectedRun = assert.rejects(handle.run(callbacks()), /closed|lifetime ended/u);
  await f.waitPrompt();
  const inspection = f.preflight({ reference: handle.reference });
  const closing = handle.close();
  await assert.rejects(inspection, /lost its live owner/u);
  await closing;
  await rejectedRun;
  assert.equal(f.specs.length, 1);
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/cancel'), false);
});
for (const change of ['close', 'abort', 'policy']) test(`live idle preflight rechecks ${change} after resource cleanup`, async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  let entered, release;
  const cleaning = new Promise(yes => { entered = yes; });
  const gate = new Promise(yes => { release = yes; });
  f.managed.beforePreparedClose = async () => { entered(); await gate; };
  const abort = new AbortController();
  const inspection = f.preflight({ reference: handle.reference, signal: abort.signal });
  const rejected = assert.rejects(inspection, change === 'close' ? /lost its live owner/u : change === 'abort' ? /inspection cancelled/u : /policy changed/u);
  await cleaning;
  let closing;
  if (change === 'close') closing = handle.close();
  else if (change === 'abort') abort.abort(new Error('inspection cancelled'));
  else f.policy.network = 'disabled';
  release();
  await rejected;
  await closing;
  assert.equal(f.specs.length, 1);
  assert.equal(f.managed.preparedCloses, 2);
  assert.deepEqual(f.backend.models.groups, []);
  f.managed.beforePreparedClose = undefined;
});
test('live idle preflight retains failed preparation cleanup until its owner retries close', async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  f.managed.beforePreparedClose = async () => { throw new Error('fixture preparation cleanup'); };
  await assert.rejects(f.preflight({ reference: handle.reference }), /fixture preparation cleanup/u);
  await assert.rejects(f.open({ reference: handle.reference }), /fixture preparation cleanup/u);
  assert.equal(f.specs.length, 1);
  f.managed.beforePreparedClose = undefined;
  await handle.close();
  const next = await f.open({ reference: handle.reference });
  assert.equal(next.reference, handle.reference);
  assert.equal(f.specs.length, 2);
});
test('live running preflight rejects tightened policy and existing turn remains unknown', async t => {
  const f = await fixture(t, 'wait'), handle = await f.open();
  const run = handle.run(callbacks());
  const rejected = assert.rejects(run, /policy changed/u);
  await f.waitPrompt();
  f.policy.mode = 'read-only';
  await assert.rejects(f.preflight({ reference: handle.reference }), /policy changed/u);
  await rejected;
  assert.equal(f.specs.length, 1);
  assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
  await assert.rejects(f.preflight({ reference: handle.reference }));
  assert.equal(f.specs.length, 1);
});
test('real SDK NDJSON handshake, native new, two prompts and cold load retain ID/cwd', async t => {
  const f = await fixture(t);
  const handle = await f.open();
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/prompt'), false);
  const a = callbacks(), b = callbacks();
  assert.equal((await handle.run(a)).status, 'completed');
  assert.equal((await handle.run(b)).status, 'completed');
  const reference = handle.reference;
  await handle.close();
  const cold = await f.open({ reference });
  assert.equal(cold.reference, reference);
  assert.equal((await cold.run(callbacks())).status, 'completed');
  const requests = await f.rows('requests.jsonl');
  assert.deepEqual(requests.filter(row => row.method === 'session/prompt').map(row => row.params.sessionId), Array(3).fill('opaque-native-session'));
  assert.equal(requests.filter(row => row.method === 'session/new').length, 1);
  assert.equal(requests.filter(row => row.method === 'session/load').length, 2);
  assert.equal(new Set(requests.filter(row => row.method === 'session/prompt').map(row => row.pid)).size, 3);
  assert.ok(f.confinements.every(policy => policy.network === 'restricted' && policy.workspaceRoot === f.root));
  assert.ok(f.specs.every(spec => spec.env.KIMI_CODE_NO_AUTO_UPDATE === '1' && spec.argv.at(-1) === 'acp'));
  assert.deepEqual(a.events.map(row => row[0]), ['reasoning', 'start', 'result', 'files', 'text']);
  assert.equal(a.events.find(row => row[0] === 'files')[1].changes[0].kind, 'update');
  assert.match(a.events.find(row => row[0] === 'files')[1].changes[0].diff, /-old\n\+new/u);
});
test('model options come from handshake, model changes refresh thinking, default mode replaces yolo', async t => {
  const f = await fixture(t, 'yolo');
  const handle = await f.open();
  const state = f.backend.modelState(f.context({ reference: handle.reference, storedPermission: handle.permission }));
  assert.equal(state.models.groups[0].models.length, 2);
  assert.equal(state.defaultSelection.reasoningEffort, 'off');
  assert.ok((await f.rows('requests.jsonl')).some(row => row.method === 'session/set_config_option' && row.params.configId === 'mode' && row.params.value === 'default'));
  await assert.rejects(handle.run(callbacks({ selection: { provider: 'kimi-code', model: modelId('second'), reasoningEffort: 'high' } })), /does not advertise/u);
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/prompt'), false);
});
test('unsupported protocol and authentication fail before new/prompt and clean process', async t => {
  for (const scenario of ['protocol', 'auth']) {
    const f = await fixture(t, scenario);
    await assert.rejects(f.open());
    assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/new'), false);
    assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
  }
});
test('wrong session notifications/permission cannot reach this turn', async t => {
  const f = await fixture(t, 'wrong-session'), handle = await f.open();
  const events = callbacks({ onInteraction: () => { throw Error('wrong session reached DSH'); } });
  assert.equal((await handle.run(events)).status, 'completed');
  assert.ok(!JSON.stringify(events.events).includes('WRONG_SESSION'));
});
test('native state ID mismatch is rejected, no prompt', async t => {
  const f = await fixture(t, 'wrong-id');
  await assert.rejects(f.open(), /ID or working directory/u);
});
test('bound reference rejects other DSH ID/cwd before process spawn', async t => {
  const f = await fixture(t);
  const reference = encodeNativeReference('kimi-code', { sessionId: 'other', cwd: f.root, nativeSessionId: 'opaque-native-session' });
  await assert.rejects(f.open({ reference }), /another DSH Session/u);
  assert.equal(f.specs.length, 0);
});
test('cold load requires persisted state; requested identity echo is not proof', async t => {
  const f = await fixture(t);
  const reference = encodeNativeReference('kimi-code', { sessionId: 'dsh-session', cwd: f.root, nativeSessionId: 'nonexistent' });
  await assert.rejects(f.open({ reference }));
  assert.equal(f.specs.length, 0);
});
test('cold load rejects changed state cwd and missing load capability', async t => {
  for (const scenario of ['normal', 'no-load', 'load-other-id']) {
    const f = await fixture(t, scenario), handle = await f.open();
    await handle.run(callbacks());
    const reference = handle.reference;
    await handle.close();
    if (scenario === 'normal') {
      const path = join(f.home, 'sessions/opaque-native-session/state.json');
      const state = JSON.parse(await readFile(path, 'utf8'));
      state.cwd = f.home;
      await writeFile(path, JSON.stringify(state));
    }
    await assert.rejects(f.open({ reference }));
  }
});
test('wire turn identity must be unique and terminal; no result auto-replay', async t => {
  for (const scenario of ['missing-turn', 'wrong-turn']) {
    const f = await fixture(t, scenario, { timeoutMs: 300 }), handle = await f.open();
    await assert.rejects(handle.run(callbacks()), /unique|ambiguous/u);
    await assert.rejects(handle.run(callbacks()));
    assert.equal((await f.rows('requests.jsonl')).filter(row => row.method === 'session/prompt').length, 1);
  }
});
test('native incomplete turn and tombstone block restoration', async t => {
  const f = await fixture(t), handle = await f.open();
  const reference = handle.reference;
  await handle.close();
  const wire = join(f.home, 'sessions/opaque-native-session/agents/main/wire.jsonl');
  await writeFile(wire, `${JSON.stringify({ type: 'turn.prompt', turnId: 1, input: [{ type: 'text', text: 'unfinished' }] })}\n`);
  await assert.rejects(f.open({ reference }), /unconfirmed turn/u);
  await writeFile(wire, '');
  const rows = await f.rows('session_index.jsonl');
  await writeFile(join(f.home, 'session_index.jsonl'), `${JSON.stringify({ ...rows[0], deleted: true })}\n`);
  await assert.rejects(f.open({ reference }), /active persistence/u);
});
test('native symlink escape fails closed', async t => {
  const f = await fixture(t), handle = await f.open();
  const reference = handle.reference;
  await handle.close();
  const directory = join(f.home, 'sessions/opaque-native-session');
  const outsider = join(f.root, 'outside');
  await mkdir(outsider);
  await rm(join(directory, 'state.json'));
  await writeFile(join(outsider, 'state.json'), '{}');
  await symlink(join(outsider, 'state.json'), join(directory, 'state.json'));
  await assert.rejects(f.open({ reference }), /escapes/u);
});
test('duplicate writer refuses admission without spawning', async t => {
  const f = await fixture(t), handle = await f.open();
  await assert.rejects(f.open({ reference: handle.reference }), /writer/u);
  assert.equal(f.specs.length, 1);
});
test('streaming prompt exceeds 500ms control deadline and waits for its 1300ms native terminal', { timeout: 10000 }, async t => {
  const f = await fixture(t, 'long-stream', { timeoutMs: 500 }), handle = await f.open();
  const output = callbacks();
  let settled = false;
  const started = Date.now();
  const run = handle.run(output).finally(() => { settled = true; });
  void run.catch(() => {});
  await delay(700);
  assert.equal(settled, false);
  assert.ok(output.events.filter(row => row[0] === 'text').length >= 5);
  assert.equal((await run).status, 'completed');
  assert.ok(Date.now() - started >= 1300);
  assert.deepEqual(output.events.map(row => row[1]), Array.from({ length: 13 }, (_, index) => `progress-${index + 1}`));
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/cancel'), false);
  assert.equal(f.managed.preparedCloses, 1);
});
test('silent prompt also has no control deadline; explicit close still rejects it as unknown', async t => {
  const f = await fixture(t, 'wait', { timeoutMs: 300 }), handle = await f.open();
  let settled = false;
  const run = handle.run(callbacks()).finally(() => { settled = true; });
  const rejection = assert.rejects(run, /closed|lifetime ended/u);
  await f.waitPrompt();
  await delay(450);
  assert.equal(settled, false);
  await handle.close();
  await rejection;
});
test('initialize retains its control deadline and cannot admit a native prompt', async t => {
  const f = await fixture(t, 'initialize-wait', { timeoutMs: 300 });
  await assert.rejects(f.open(), /initialize timed out/u);
  assert.equal(f.specs.length, 1);
  assert.equal((await f.rows('requests.jsonl')).some(row => row.method === 'session/new'), false);
  assert.equal(f.managed.preparedCloses, 1);
});
test('failed close retains writer and prepared resources until a later trusted range confirmation', async t => {
  const f = await fixture(t), first = await f.open();
  f.managed.check = async () => false;
  await assert.rejects(first.close(), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
  assert.equal(f.managed.checks, 1);
  assert.equal(f.managed.preparedCloses, 0);
  await assert.rejects(f.open({ reference: first.reference }), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.specs.length, 1);
  await assert.rejects(first.close(), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.managed.checks, 3);
  assert.equal(f.managed.preparedCloses, 0);
  f.managed.check = async () => true;
  // Another factory uses the same reservation and repairs abandoned teardown.
  const second = await f.makeBackend().open({ sessionId: 'dsh-session', session: { ...f.session }, cwd: f.root, reference: first.reference, selection });
  try {
    assert.equal(f.managed.checks, 4);
    assert.equal(f.managed.preparedCloses, 1);
    assert.equal(f.specs.length, 2);
    await first.close();
    assert.equal(f.managed.checks, 4);
    await assert.rejects(f.open({ reference: first.reference }), /writer/u);
    assert.equal(f.specs.length, 2);
  } finally { await second.close(); }
});
test('concurrent close coalesces each attempt; rejected attempt is retryable and success is idempotent', async t => {
  const f = await fixture(t), handle = await f.open();
  let enter, release;
  const entered = new Promise(yes => { enter = yes; });
  const gate = new Promise(yes => { release = yes; });
  f.managed.check = async () => { enter(); return gate; };
  const first = handle.close(), concurrent = handle.close();
  assert.equal(concurrent, first);
  const results = Promise.allSettled([first, concurrent]);
  await entered;
  assert.equal(f.managed.checks, 1);
  assert.equal(f.managed.preparedCloses, 0);
  release(false);
  assert.ok((await results).every(row => row.status === 'rejected' && row.reason.code === 'WORKBENCH_KIMI_CLEANUP'));
  f.managed.check = async () => true;
  const retry = handle.close();
  assert.notEqual(retry, first);
  assert.equal(handle.close(), retry);
  await retry;
  await handle.close();
  assert.equal(f.managed.checks, 2);
  assert.equal(f.managed.preparedCloses, 1);
  await f.open({ reference: handle.reference });
});
for (const scenario of ['protocol', 'wrong-id']) test(`${scenario} open failure retains teardown ownership without a returned handle`, async t => {
  const f = await fixture(t, scenario, { failedOpenCleanup: true });
  f.managed.check = async () => false;
  await assert.rejects(f.open(), error => error instanceof AggregateError &&
    error.errors.some(row => row.code === 'WORKBENCH_KIMI_CLEANUP'));
  assert.equal(f.managed.checks, 1);
  assert.equal(f.managed.preparedCloses, 0);
  await assert.rejects(f.open(), { code: 'WORKBENCH_KIMI_CLEANUP' });
  await assert.rejects(f.open({ sessionId: 'different-dsh-session' }), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.specs.length, 1);
  assert.equal(f.managed.checks, 3);
  f.managed.check = async () => true;
  f.managed.scenario = 'normal';
  const repaired = await f.open();
  assert.equal(f.managed.checks, 4);
  assert.equal(f.managed.preparedCloses, 1);
  assert.equal(f.specs.length, 2);
  assert.equal((await repaired.run(callbacks())).status, 'completed');
});
test('run finally cleanup failure cannot return completed or admit another process before repair', async t => {
  const f = await fixture(t), handle = await f.open();
  f.managed.check = async () => false;
  const output = callbacks();
  await assert.rejects(handle.run(output), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(output.events.at(-1)[1], 'answer-1');
  assert.equal(f.managed.preparedCloses, 0);
  await assert.rejects(handle.run(callbacks()), { code: 'WORKBENCH_KIMI_CLEANUP' });
  await assert.rejects(f.open({ reference: handle.reference }), { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(f.specs.length, 1);
  f.managed.check = async () => true;
  const repaired = await f.open({ reference: handle.reference });
  assert.equal(f.managed.preparedCloses, 1);
  assert.equal(f.specs.length, 2);
  assert.equal((await repaired.run(callbacks())).status, 'completed');
});
test('close and run finally share pending cleanup, drain callbacks, and retain both failure causes', async t => {
  const f = await fixture(t), handle = await f.open();
  let show, drain, checked, confirm;
  const shown = new Promise(yes => { show = yes; });
  const callbacksGate = new Promise(yes => { drain = yes; });
  const checking = new Promise(yes => { checked = yes; });
  const rangeGate = new Promise(yes => { confirm = yes; });
  f.managed.check = async () => { checked(); return rangeGate; };
  let callbackFinished = false;
  const run = handle.run(callbacks({ async onToolStart() { show(); await callbacksGate; callbackFinished = true; } }));
  const runRejected = assert.rejects(run, error => error instanceof AggregateError &&
    error.errors.some(row => row.code === 'WORKBENCH_KIMI_CLEANUP') &&
    error.errors.some(row => /closed|lifetime ended/u.test(row.message)));
  await shown;
  const closing = handle.close();
  const closeRejected = assert.rejects(closing, { code: 'WORKBENCH_KIMI_CLEANUP' });
  assert.equal(handle.close(), closing);
  await checking;
  drain();
  await delay(40);
  assert.equal(callbackFinished, true);
  assert.equal(f.managed.checks, 1);
  assert.equal(f.managed.preparedCloses, 0);
  confirm(false);
  await runRejected; await closeRejected;
  assert.equal(f.managed.checks, 1);
  f.managed.check = async () => true;
  await handle.close();
  assert.equal(f.managed.checks, 2);
  assert.equal(f.managed.preparedCloses, 1);
});
test('a stop error cannot skip trusted range confirmation or hide an unconfirmed range', async t => {
  const f = await fixture(t), handle = await f.open();
  f.managed.stopError = new Error('trusted terminate error');
  f.managed.check = async () => false;
  await assert.rejects(handle.close(), error => error instanceof AggregateError &&
    error.errors.some(row => /trusted terminate error/u.test(row.message)) &&
    error.errors.some(row => row.code === 'WORKBENCH_KIMI_CLEANUP'));
  assert.equal(f.managed.checks, 1);
  assert.equal(f.managed.preparedCloses, 0);
  f.managed.check = async () => true;
  await handle.close();
  assert.equal(f.managed.checks, 2);
  assert.equal(f.managed.preparedCloses, 1);
});
for (const kind of ['error', 'timeout']) test(`managed-range ${kind} keeps close retryable without disposing trusted preparation`, async t => {
  const f = await fixture(t, 'normal', { timeoutMs: 300 }), handle = await f.open();
  f.managed.check = kind === 'error'
    ? async () => { throw new Error('trusted range unavailable'); }
    : signal => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason), { once: true }); });
  await assert.rejects(handle.close(), kind === 'error' ? /trusted range unavailable/u : /timed out|aborted/u);
  assert.equal(f.managed.preparedCloses, 0);
  assert.equal(f.specs.length, 1);
  f.managed.check = async () => true;
  await handle.close();
  assert.equal(f.managed.checks, 2);
  assert.equal(f.managed.preparedCloses, 1);
  await f.open({ reference: handle.reference });
});
test('cancel ACK and 550ms do not settle prompt; native cancelled result does', async t => {
  const f = await fixture(t, 'wait-cancel'), handle = await f.open();
  let settled = false;
  const run = handle.run(callbacks()).finally(() => { settled = true; });
  await f.waitPrompt();
  const cancellation = handle.cancel();
  await delay(550);
  assert.equal(settled, false);
  assert.equal((await run).status, 'cancelled');
  await cancellation;
});
test('cancel timeout remains unknown and kills managed process', async t => {
  const f = await fixture(t, 'never-cancel', { timeoutMs: 400 }), handle = await f.open();
  const run = handle.run(callbacks());
  const rejection = assert.rejects(run, /timed out/u);
  await f.waitPrompt();
  await assert.rejects(handle.cancel(), /timed out/u);
  await rejection;
  await assert.rejects(handle.run(callbacks()));
  assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
});
test('cancel write failure propagates and cannot manufacture a cancelled result', async t => {
  const f = await fixture(t, 'cancel-write-failure'), handle = await f.open();
  const run = handle.run(callbacks());
  const rejection = assert.rejects(run, /input failed|EPIPE/u);
  await f.waitPrompt();
  f.failCancelWrites();
  await assert.rejects(handle.cancel(), /input failed|EPIPE/u);
  await rejection;
});
test('process exit, EOF and close during a prompt are unknown', async t => {
  for (const scenario of ['exit', 'disconnect', 'wait']) {
    const f = await fixture(t, scenario, { timeoutMs: 500 }), handle = await f.open();
    const run = handle.run(callbacks());
    const rejection = assert.rejects(run);
    if (scenario === 'wait') { await f.waitPrompt(); await handle.close(); }
    await rejection;
    await assert.rejects(handle.run(callbacks()));
  }
});
test('old connection late messages cannot contaminate another turn', async t => {
  const f = await fixture(t, 'late'), handle = await f.open();
  await handle.run(callbacks());
  const next = callbacks();
  await handle.run(next);
  await delay(80);
  assert.ok(!JSON.stringify(next.events).includes('LATE_OLD_CONNECTION'));
  assert.equal(next.events.filter(row => row[0] === 'text')[0][1], 'answer-2');
});
test('callback persistence is awaited in native order before result and terminal', async t => {
  const f = await fixture(t), handle = await f.open();
  let start = false, result = false;
  await handle.run(callbacks({
    async onToolStart() { await delay(80); start = true; },
    async onToolResult() { assert.equal(start, true); await delay(50); result = true; },
    async onText() { assert.equal(result, true); },
  }));
  assert.equal(result, true);
});
test('unsupported media and callback failure keep outcome unknown', async t => {
  for (const scenario of ['media', 'normal']) {
    const f = await fixture(t, scenario), handle = await f.open();
    await assert.rejects(handle.run(callbacks({ onToolStart: () => { throw Error('persistence failed'); } })), /media|text|persistence/u);
  }
});
for (const decision of ['allow', 'deny']) test(`ordinary ${decision} answers exact once option, never always`, async t => {
  const f = await fixture(t, 'approval'), handle = await f.open();
  await handle.run(callbacks({ onInteraction: async request => {
    assert.equal(request.kind, 'approval');
    assert.equal(request.callId, 'tool-approval');
    assert.ok(Number.isFinite(Date.parse(request.expiresAt)));
    return { decision };
  } }));
  assert.equal((await f.rows('answers.jsonl'))[0].outcome.optionId, decision === 'allow' ? 'once' : 'deny');
});
for (const [label, id] of [['Approve native plan', 'plan_opt_1'], ['Modify native plan', 'plan_revise'], ['Reject and exit', 'plan_reject_and_exit']]) test(`plan ${id} preserves exact native pending action`, async t => {
  const f = await fixture(t, 'plan'), handle = await f.open();
  await handle.run(callbacks({ onInteraction: async request => {
    assert.equal(request.kind, 'questions');
    return { answers: { planApproval: [label] } };
  } }));
  assert.equal((await f.rows('answers.jsonl'))[0].outcome.optionId, id);
});
test('ambiguous plan, secret and unrepresentable questions explicitly fail', async t => {
  for (const scenario of ['plan-invalid', 'secret', 'schema']) {
    const f = await fixture(t, scenario), handle = await f.open();
    await assert.rejects(handle.run(callbacks({ onInteraction: () => { throw Error('unsupported question reached DSH'); } })));
  }
});
test('question labels map back to native constants on the original request', async t => {
  const f = await fixture(t, 'question'), handle = await f.open();
  await handle.run(callbacks({ onInteraction: async request => {
    assert.equal(request.questions[0].multiple, false);
    return { answers: { target: ['Beta'] } };
  } }));
  assert.deepEqual((await f.rows('answers.jsonl'))[0], { action: 'accept', content: { target: 'b-native' } });
});
test('expired approval aborts pending signal and refuses late allow', async t => {
  const f = await fixture(t, 'approval-expire'), handle = await f.open();
  let pendingSignal;
  await assert.rejects(handle.run(callbacks({ onInteraction: async (_, signal) => {
    pendingSignal = signal;
    await delay(200);
    return { decision: 'allow' };
  } })), /expired/u);
  assert.equal(pendingSignal.aborted, true);
  await delay(220);
  assert.ok(!(await f.rows('answers.jsonl')).some(row => row.outcome?.optionId === 'once'));
});
test('turn cancel aborts a plan question and late answer cannot approve', async t => {
  const f = await fixture(t, 'plan-wait'), handle = await f.open();
  let shown, pendingSignal;
  const question = new Promise(yes => { shown = yes; });
  const run = handle.run(callbacks({ onInteraction: async (_, signal) => {
    pendingSignal = signal; shown();
    await delay(200); return { answers: { planApproval: ['Approve native plan'] } };
  } }));
  await question;
  await handle.cancel();
  assert.equal((await run).status, 'cancelled');
  assert.equal(pendingSignal.aborted, true);
  assert.ok(!(await f.rows('answers.jsonl')).some(row => row.outcome?.optionId === 'plan_opt_1'));
});
test('trusted full policy is required; read-only and unavailable enforcement never spawn', async t => {
  for (const options of [{ enforcement: 'partial' }, { policy: { mode: 'read-only' } }]) {
    const f = await fixture(t, 'normal', options);
    await assert.rejects(f.open());
    assert.equal(f.specs.length, 0);
  }
});
test('native home outside writable roots is rejected without adding roots', async t => {
  const f = await fixture(t);
  const sub = join(f.root, 'workspace'); await mkdir(sub);
  f.policy.workspaceRoot = sub;
  f.session.header.cwd = sub;
  await assert.rejects(f.open({ cwd: sub }), /writable root/u);
  assert.equal(f.specs.length, 0);
  assert.deepEqual(f.confinements[0].additionalWritableRoots, []);
});
test('stored read-only never restores with broader permission', async t => {
  const f = await fixture(t);
  await assert.rejects(f.open({ storedPermission: 'read-only' }), /broader/u);
  assert.equal(f.specs.length, 0);
});
test('mid-turn policy tightening stops old process and cannot send another prompt', async t => {
  const f = await fixture(t, 'wait'), handle = await f.open();
  const run = handle.run(callbacks());
  const rejection = assert.rejects(run, /policy changed/u);
  await f.waitPrompt();
  f.policy.mode = 'read-only';
  await rejection;
  assert.ok(f.children.every(child => child.exitCode !== null || child.signalCode !== null));
  await assert.rejects(handle.run(callbacks()));
});
test('policy tightening during approval refuses the pending allow', async t => {
  const f = await fixture(t, 'approval'), handle = await f.open();
  await assert.rejects(handle.run(callbacks({ onInteraction: async () => {
    f.policy.network = 'disabled';
    return { decision: 'allow' };
  } })), /policy changed/u);
  assert.ok(!(await f.rows('answers.jsonl')).some(row => row.outcome?.optionId === 'once'));
});
test('Kimi uncached source becomes inclusive input once, with native cache buckets', async t => {
  const f = await fixture(t), handle = await f.open();
  const result = await handle.run(callbacks());
  assert.deepEqual(result.usage, { inputTokens: 14, outputTokens: 3, totalTokens: 17, cachedInputTokens: 5, cacheWriteInputTokens: 2 });
  assert.deepEqual(nativeSessionUsage(result.usage), { inputTokens: 7, outputTokens: 3, totalTokens: 17, cacheReadTokens: 5, cacheWriteTokens: 2 });
});
test('per-turn wire usage sums request records, never prior turns or prompt aggregate again', async t => {
  const f = await fixture(t, 'wire-usage'), handle = await f.open();
  const first = await handle.run(callbacks()), second = await handle.run(callbacks());
  assert.deepEqual(first.usage, { inputTokens: 10, outputTokens: 3, totalTokens: 13, cachedInputTokens: 3, cacheWriteInputTokens: 1 });
  assert.deepEqual(second.usage, first.usage);
});
test('context-only telemetry remains sparse and invalid usage fails explicitly', () => {
  assert.deepEqual(kimiUsage({ used: 10, size: 100 }), { contextUsedTokens: 10, contextWindowTokens: 100 });
  assert.equal(nativeSessionUsage(kimiUsage({ used: 10, size: 100 })), undefined);
  assert.throws(() => kimiUsage({ inputOther: 2, output: 1, inputCacheRead: -1 }));
  assert.throws(() => kimiUsage({ inputOther: 2, output: 1, inputCacheRead: 3, totalTokens: 3 }));
});
test('confirmed native failure returns a typed failure, rather than unknown transport classification', async t => {
  const f = await fixture(t, 'failed'), handle = await f.open();
  const result = await handle.run(callbacks());
  assert.equal(result.status, 'failed');
  assert.equal(result.error.code, 'KIMI_NATIVE_FAILED');
});
test('concurrent run is rejected during second-turn reconnect', async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  const next = handle.run(callbacks());
  await assert.rejects(handle.run(callbacks()), /busy/u);
  assert.equal((await next).status, 'completed');
  assert.equal((await f.rows('requests.jsonl')).filter(row => row.method === 'session/prompt').length, 2);
});
test('close waits for in-flight callback drainage and allows no further callbacks', async t => {
  const f = await fixture(t), handle = await f.open();
  let shown, release, returned = false, callbackFinished = false;
  const started = new Promise(yes => { shown = yes; });
  const gate = new Promise(yes => { release = yes; });
  const run = handle.run(callbacks({ async onToolStart() { shown(); await gate; callbackFinished = true; } }));
  const rejection = assert.rejects(run);
  await started;
  const closing = handle.close().then(() => { returned = true; });
  await delay(40);
  assert.equal(returned, false);
  release();
  await closing; await rejection;
  assert.equal(callbackFinished, true);
});
test('cancel during reconnect never sends another prompt', async t => {
  const f = await fixture(t), handle = await f.open();
  await handle.run(callbacks());
  const run = handle.run(callbacks());
  const rejection = assert.rejects(run);
  await assert.rejects(handle.cancel(), /preparation/u);
  await rejection;
  assert.equal((await f.rows('requests.jsonl')).filter(row => row.method === 'session/prompt').length, 1);
});
test('SDK request-scoped elicitation must match current JSON-RPC prompt ID', async t => {
  for (const scenario of ['request-question', 'stale-question']) {
    const f = await fixture(t, scenario), handle = await f.open();
    let asked = false;
    assert.equal((await handle.run(callbacks({ onInteraction: async () => { asked = true; return { answers: { target: ['Alpha'] } }; } }))).status, 'completed');
    assert.equal(asked, scenario === 'request-question');
    const answer = (await f.rows('answers.jsonl'))[0];
    assert.equal(answer.action, scenario === 'request-question' ? 'accept' : 'cancel');
  }
});
test('multi-choice question preserves native array constants', async t => {
  const f = await fixture(t, 'multi-question'), handle = await f.open();
  await handle.run(callbacks({ onInteraction: async request => {
    assert.equal(request.questions[0].multiple, true);
    return { answers: { target: ['Beta', 'Alpha'] } };
  } }));
  assert.deepEqual((await f.rows('answers.jsonl'))[0].content, { target: ['b-native', 'a-native'] });
});
test('malformed ACP frame fails without becoming assistant prose or completed', async t => {
  const f = await fixture(t, 'malformed'), handle = await f.open();
  const output = callbacks();
  await assert.rejects(handle.run(output));
  assert.deepEqual(output.events, []);
});
test('unsolicited native yolo config update cannot continue a turn', async t => {
  const f = await fixture(t, 'mode-change'), handle = await f.open();
  await assert.rejects(handle.run(callbacks()), /approval mode changed/u);
  await assert.rejects(handle.run(callbacks()));
});
test('native agent.switched branch history is explicitly unsupported', async t => {
  const f = await fixture(t), handle = await f.open();
  const reference = handle.reference;
  await handle.close();
  await writeFile(join(f.home, 'sessions/opaque-native-session/agents/main/wire.jsonl'), `${JSON.stringify({ type: 'agent.switched', branch: 'fork', base: { branch: 'main', line: 0 } })}\n`);
  await assert.rejects(f.open({ reference }), /Branched native history/u);
});
test('Kimi approvals/plans/questions satisfy the actual shared typed interaction handler', async t => {
  for (const scenario of ['approval-empty', 'plan', 'question']) {
    const f = await fixture(t, scenario), handle = await f.open();
    const agent = { id: 'visible-kimi-agent' };
    let calls = 0;
    const ctx = {
      agents: { get: id => id === agent.id ? agent : undefined, roots: () => [agent] },
      approval: { async request(request) { calls++; assert.equal(request.agent, agent); return 'allowed-once'; } },
      userQuestions: { async ask(request) {
        calls++; assert.equal(request.agent, agent);
        return { answers: request.questions.map(question => ({ id: question.id, selected: [question.options[0].label] })) };
      } },
    };
    const onInteraction = createWorkbenchInteractionHandler({ ctx, agent });
    assert.equal((await handle.run(callbacks({ onInteraction }))).status, 'completed');
    assert.equal(calls, 1);
    const answer = (await f.rows('answers.jsonl'))[0];
    assert.equal(scenario === 'question' ? answer.action : answer.outcome.outcome, scenario === 'question' ? 'accept' : 'selected');
  }
});

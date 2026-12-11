/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from '../../index.mjs';
import { WorkbenchCore } from '../../workbench-host/core.js';
import { createTrustedCliExecution } from '../../trusted-execution.mjs';
import { encodeNativeReference } from '../../native-reference.mjs';
import { createKimiCodeBackend } from './backend.mjs';
import { modelId } from './models.mjs';

export const inject = ['appReady', 'appExit', 'sandboxPolicy', ...DRIVER_SERVICES];
export function apply(ctx) {
  let task;
  ctx.effect(() => async () => { await task; });
  ctx.appReady.onReady(() => {
    task = probe(ctx);
    void task.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1); });
  });
}

async function probe(ctx) {
  const root = process.env.KIMI_PROBE_ROOT, mode = process.env.KIMI_PROBE_MODE;
  const presetId = 'local-harness/kimi-code', ids = ['kimi-A', 'kimi-B'];
  const source = process.env.KIMI_PROBE_SOURCE;
  const { adapterTestSdkLoader } = await import(pathToFileURL(join(source, '../../optional-sdk.mjs')).href);
  const home = join(process.cwd(), '.kimi-code');
  await mkdir(home, { recursive: true });
  const savedPath = join(root, 'selections.json');
  const saved = new Map(mode === 'restore' ? JSON.parse(await readFile(savedPath, 'utf8')) : []);
  const core = new WorkbenchCore({
    agents: ctx.agents, sessions: ctx.sessions, sessionPersistence: ctx.sessionPersistence,
    agentPresets: { presetForSession: session => session.header.agentPreset,
      resolve: async id => ({ id }), list: async () => [{ id: presetId }] },
    workspaceRegistry: { archivedSessionIds: [], list: () => [], get: () => undefined },
  }, { createScope: () => { throw new Error('Metadata reads cannot mount'); }, scopeOf: () => undefined,
    selectionStore: { get: id => saved.get(id), put: async (id, value) => {
      saved.set(id, structuredClone(value));
      await writeFile(savedPath, JSON.stringify([...saved]));
    } } });
  const counts = { preflight: 0, open: 0, run: 0, cancel: 0, spawn: 0, prepare: 0, validate: 0 };
  const contexts = new Map(), children = [], fixtureIdentities = new WeakMap();
  // Actual DSH Session/policy and shared prepare, deliberately fixture confine.
  const trusted = createTrustedCliExecution({ sandboxPolicy: ctx.sandboxPolicy,
    sandbox: { confine: async (argv, policy, signal) => {
      signal?.throwIfAborted(); assert.equal(policy.mode, 'workspace-write');
      return { argv, enforcement: 'full' };
    } } });
  const execution = { async prepare(input) {
    counts.prepare++;
    const prepared = await trusted.prepare(input);
    fixtureIdentities.set(prepared.argv, `native-${input.session.id}`);
    return prepared;
  } };
  const subprocess = { spawn(spec) {
    counts.spawn++;
    assert.equal(spec.graceMs, 1000);
    const child = spawn(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd,
      env: { ...process.env, ...spec.env, KIMI_FIXTURE_ID: fixtureIdentities.get(spec.argv) },
      stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    const done = new Promise((yes, no) => {
      child.once('error', no); child.once('close', (exitCode, signal) => yes({ exitCode, signal }));
    });
    return { stdin: child.stdin, stdout: child.stdout, done, get stderr() { return stderr; },
      terminate: () => child.kill('SIGTERM'), waitForExit: async () => { await done; return true; } };
  } };
  const backend = createKimiCodeBackend({ argv: [process.env.KIMI_PROBE_NODE, join(source, 'fixture.mjs')],
    environment: { KIMI_CODE_HOME: home, KIMI_FIXTURE_SCENARIO: 'consumer' },
    execution, subprocess, loadSdk: adapterTestSdkLoader(), timeoutMs: 2000 });
  // Counters observe production entry points without replacing their behavior.
  for (const method of ['preflight', 'open', 'validateSelection']) {
    const original = backend[method].bind(backend);
    backend[method] = (...args) => {
      counts[method === 'validateSelection' ? 'validate' : method]++;
      if (method === 'preflight') contexts.set(args[0].sessionId, args[0]);
      const result = original(...args);
      if (method !== 'open') return result;
      return result.then(handle => {
        for (const name of ['run', 'cancel']) {
          const call = handle[name].bind(handle);
          handle[name] = (...values) => { counts[name]++; return call(...values); };
        }
        return handle;
      });
    };
  }
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  core.register({ ...backend, ready: true, presetId, factory });
  const expected = id => ({ provider: 'kimi-code', model: modelId(id === ids[0] ? 'relay' : 'second'),
    reasoningEffort: id === ids[0] ? 'high' : 'off' });
  const describe = async id => {
    const result = await core.describe(id);
    assert.deepEqual(result.selected, expected(id));
    const model = result.models.groups[0].models.find(row => row.id === expected(id).model);
    assert.ok(model.reasoning.efforts.some(row => row.id === expected(id).reasoningEffort));
    return result;
  };
  const rows = async () => (await readFile(join(home, 'requests.jsonl'), 'utf8')).split('\n').filter(Boolean).map(JSON.parse);
  const waitHeld = async (agent, baseline, text) => {
    for (let index = 0; index < 400; index++) {
      if (agent.blocked) throw agent.blocked;
      let ready;
      try { ready = await readFile(join(home, `sessions/native-${agent.id}/held-ready`), 'utf8'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if ((await rows()).filter(row => row.method === 'session/prompt').length > baseline && ready === text) return;
      await delay(10);
    }
    throw new Error('Driver never reached held native progress');
  };
  const previous = mode === 'restore' ? JSON.parse(await readFile(join(root, 'native-refs.json'), 'utf8')) : {};
  const priorHistory = mode === 'restore' ? JSON.parse(await readFile(join(root, 'history.json'), 'utf8')) : {};
  const newSessionsBefore = mode === 'restore' ? (await rows()).filter(row => row.method === 'session/new').length : 0;
  const userTexts = session => session.snapshotEvents().filter(row => row.type === 'user/message')
    .map(row => row.data.content.filter(block => block.type === 'text').map(block => block.text).join('\n'));
  try {
    for (const id of ids) {
      const cwd = process.cwd();
      if (mode === 'restore') await describe(id); // cold metadata does not mount
      await core.invokeFactory({}, mode === 'restore' ? 'resume' : 'createAgent', ctx,
        mode === 'restore' ? { resumeSessionId: id } : { sessionId: id, meta: { cwd, agentPreset: presetId } });
      assert.deepEqual(ctx.agents.get(id).model.current(), expected(id));
      if (mode === 'restore') {
        assert.equal(ctx.agents.get(id).record.reference, previous[id]);
        assert.deepEqual(userTexts(ctx.agents.get(id).session), priorHistory[id]);
      }
    }
    const refs = Object.fromEntries(ids.map(id => [id, ctx.agents.get(id).record.reference]));
    assert.notEqual(refs[ids[0]], refs[ids[1]]);
    await writeFile(join(root, 'native-refs.json'), JSON.stringify(refs));
    // A genuinely failing trusted prepare, rather than manually clearing caches.
    const c = ctx.sessions.prepare('kimi-C', { meta: { cwd: process.cwd(), agentPreset: presetId } });
    // Fixture seeds a saved cap in the real Driver table. Public request fields
    // never supply the permission/reference consumed by backend.preflight.
    await ctx.agents.get(ids[0]).records.put(c.id, { backendId: 'kimi-code', cwd: c.header.cwd, state: 'ready',
      reference: encodeNativeReference('kimi-code', { sessionId: c.id, cwd: c.header.cwd, nativeSessionId: 'native-kimi-C' }),
      permission: 'read-only' });
    await assert.rejects(factory.preflight({ session: c }), { code: 'WORKBENCH_PERMISSION_WIDENING' });
    assert.throws(() => backend.modelState(contexts.get(c.id)), { code: 'WORKBENCH_PERMISSION_WIDENING' });
    for (const id of [ids[0], ids[1], ids[0], ids[1]]) {
      const agent = ctx.agents.get(id);
      await describe(id);
      await core.selectModel({ sessionId: id, ...expected(id), session: ctx.agents.get(ids[1]).session });
      const invalid = { ...expected(id), reasoningEffort: id === ids[0] ? 'missing' : 'high' };
      const beforeSelect = { ...counts };
      assert.throws(() => agent.model.select(invalid), { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
      await assert.rejects(core.selectModel({ sessionId: id, ...invalid }), { code: 'local-harness/model-unavailable' });
      assert.equal(counts.run, beforeSelect.run);
      assert.equal(counts.spawn, beforeSelect.spawn);
      const baseline = (await rows()).filter(row => row.method === 'session/prompt').length;
      const text = `held ${mode} ${id} ${baseline}`;
      agent.followup({ content: [{ type: 'text', text }], source: { kind: 'user' } });
      await waitHeld(agent, baseline, text);
      const heldCounts = { ...counts };
      for (const target of [ids[0], ids[1], ids[0]]) await describe(target);
      for (const key of ['preflight', 'open', 'run', 'cancel', 'spawn', 'prepare']) assert.equal(counts[key], heldCounts[key], key);
      await writeFile(join(home, `sessions/native-${id}/release`), '');
      await agent.whenIdle();
      assert.equal(agent.blocked, undefined);
      assert.equal(agent.record.state, 'ready');
    }
    // A replacement prepared object cannot use the former object's snapshot.
    for (const id of ids) await core.handles.get(id).dispose();
    const cold = (await core.stored(ids[0])).session;
    assert.throws(() => backend.modelState({ ...contexts.get(ids[0]), session: cold, reference: refs[ids[0]],
      storedPermission: 'workspace-write' }), /catalog owner|released|closed/);
    await factory.preflight({ session: cold });
    const coldState = factory.modelState({ session: cold });
    coldState.validateSelection(expected(ids[0]));
    const replacement = (await core.stored(ids[0])).session;
    assert.throws(() => factory.modelState({ session: replacement }), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
    await factory.preflight({ session: replacement });
    assert.throws(() => backend.modelState({ ...contexts.get(ids[0]), session: cold }), { code: 'WORKBENCH_KIMI_IDENTITY' });
    for (const id of ids) {
      await describe(id);
      await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id });
      assert.deepEqual(ctx.agents.get(id).model.current(), expected(id));
      const turns = ctx.agents.get(id).session.snapshotEvents().filter(row => row.type === 'turn/end');
      assert.ok(turns.length >= (mode === 'restore' ? 4 : 2), 'Real DSH history survives fresh-process restore');
    }
    // Policy invalidates A only; Model.select and runTurn both reject before
    // native prompt/turn admission. B remains healthy.
    const a = ctx.agents.get(ids[0]), b = ctx.agents.get(ids[1]);
    const resolvePolicy = ctx.sandboxPolicy.resolve.bind(ctx.sandboxPolicy);
    ctx.sandboxPolicy.resolve = input => input.session === a.session
      ? { ...resolvePolicy(input), mode: 'read-only' } : resolvePolicy(input);
    const priorRuns = counts.run, priorPrompts = (await rows()).filter(row => row.method === 'session/prompt').length;
    const starts = a.session.snapshotEvents().filter(row => row.type === 'turn/start').length;
    assert.throws(() => a.model.select(expected(ids[0])), /policy changed/);
    a.followup({ content: [{ type: 'text', text: 'must fail before admission' }], source: { kind: 'user' } });
    await a.whenIdle();
    assert.ok(a.blocked);
    assert.equal(counts.run, priorRuns);
    assert.equal((await rows()).filter(row => row.method === 'session/prompt').length, priorPrompts);
    assert.equal(a.session.snapshotEvents().filter(row => row.type === 'turn/start').length, starts);
    await describe(ids[1]);
    assert.deepEqual(b.model.current(), expected(ids[1]));
    ctx.sandboxPolicy.resolve = resolvePolicy;
    // Remove deliberately rejected fixture inbox input before the next process.
    const blocked = a.blocked;
    try { a.blocked = undefined; a.inbox.clear(); } finally { a.blocked = blocked; }
    await ctx.sessions.flush(a.session);
    await writeFile(join(root, 'history.json'), JSON.stringify(Object.fromEntries(ids.map(id => [id, userTexts(ctx.agents.get(id).session)]))));
    const requests = await rows();
    assert.equal(requests.some(row => row.method === 'session/cancel'), false);
    if (mode === 'restore') assert.equal(requests.filter(row => row.method === 'session/new').length, newSessionsBefore);
    const result = { passed: true, mode, realDshProfile: true, realAcpSdkAndChild: true,
      fixtureConfineAndSubprocess: true, realKimi: false, realModel: false,
      alternatingDescribeSelectSend: true, cFailureIsolated: true, independentDefaults: true,
      liveReadsNoNativeIo: true, exactColdReferenceAndHistory: true, staleAndMissingSnapshotRejected: true,
      modelSelectAndRunBeforeAdmission: true, counts, prompts: priorPrompts, references: refs };
    await writeFile(join(root, `${mode}.json`), JSON.stringify(result, null, 2));
    process.stdout.write(`KIMI_CONSUMER_RESULT ${JSON.stringify(result)}\n`);
  } finally {
    await core.dispose();
    await factory.dispose();
    assert.ok(children.every(child => child.exitCode !== null || child.signalCode !== null));
  }
}

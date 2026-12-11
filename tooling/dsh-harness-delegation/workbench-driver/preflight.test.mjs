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
import { assertLivePreflightState, backendModelState, externalAgentOptions, trustedPreflightContext } from './preflight.mjs';
import { createTrustedCliExecution } from './trusted-execution.mjs';
import { CLI_CATALOG } from '../cli-catalog.js';

test('every external CLI uses its own model defaults without native reasoning or Fast leakage', () => {
  const options = Object.freeze({ provider: 'deepseek-official', model: 'deepseek-flash',
    reasoningEffort: 'high', serviceTier: 'priority', maxSteps: 7 });
  for (const cli of CLI_CATALOG) {
    const target = Object.freeze({ provider: cli.id, model: 'default' });
    assert.deepEqual(externalAgentOptions(options, target), { maxSteps: 7, ...target });
  }
  assert.equal(options.reasoningEffort, 'high');
  assert.equal(options.serviceTier, 'priority');
});

test('target reasoning and Fast are preserved, missing target defaults never reuse native options', () => {
  const options = { provider: 'deepseek-official', model: 'native', reasoningEffort: 'high', serviceTier: 'priority', maxSteps: 7 };
  const target = { provider: 'fixture', model: 'relay', reasoningEffort: 'off', serviceTier: 'fast' };
  assert.deepEqual(externalAgentOptions(options, target), { maxSteps: 7, ...target });
  assert.deepEqual(externalAgentOptions(options), { maxSteps: 7 });
  assert.deepEqual(externalAgentOptions(undefined, target), target);
});

const session = (events = []) => ({ id: 'child', header: { cwd: process.cwd() }, snapshotEvents: () => events });
const row = () => ({ backendId: 'fixture', cwd: process.cwd(), reference: 'exact-native', permission: 'read-only', state: 'ready' });

test('optional per-Session model state clones facts and supplies exact trusted validation context', () => {
  const a = session(), b = { ...session(), id: 'other' };
  const snapshot = model => ({ models: { groups: [{ id: 'fixture', models: [{ id: model,
    reasoning: { efforts: [{ id: model === 'relay' ? 'high' : 'off' }] } }] }] },
    defaultSelection: { provider: 'fixture', model, reasoningEffort: model === 'relay' ? 'high' : 'off' } });
  const snapshots = new Map([[a, snapshot('relay')], [b, snapshot('second')]]);
  const contexts = [];
  const backend = { models: { groups: [] }, defaultSelection: { provider: 'fixture', model: 'poison' },
    modelState: ({ session }) => snapshots.get(session),
    validateSelection: (_value, context) => { contexts.push(context); } };
  const context = { sessionId: a.id, cwd: a.header.cwd, session: a, reference: 'exact-native', storedPermission: 'read-only' };
  const state = backendModelState(backend, context);
  state.validateSelection(state.defaultSelection);
  assert.equal(contexts[0], context);
  assert.equal(contexts[0].session, a);
  state.models.groups.length = 0;
  assert.equal(backendModelState(backend, context).models.groups.length, 1);
  assert.throws(() => backendModelState(backend, context).validateSelection(snapshots.get(b).defaultSelection),
    { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
  assert.throws(() => backendModelState(backend, { ...context, session: { ...a } }),
    { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
  for (const modelState of [() => undefined, () => Promise.resolve(snapshots.get(a)), () => ({ models: {} })]) {
    assert.throws(() => backendModelState({ ...backend, modelState }, context), { code: 'WORKBENCH_MODEL_UNAVAILABLE' });
  }
  const legacy = { models: snapshots.get(a).models, defaultSelection: snapshots.get(a).defaultSelection,
    validateSelection: value => assert.equal(value.model, 'relay') };
  backendModelState(legacy, context).validateSelection(legacy.defaultSelection);
});

test('owned live validation accepts active work and rejects stale, blocked or mismatched records', () => {
  const actual = session(), record = row();
  let stored = record;
  const records = { get: () => stored };
  const agent = { id: actual.id, session: actual, record, status: 'idle', backend: { reference: record.reference } };
  assertLivePreflightState('fixture', records, agent);
  stored = { ...record, state: 'running' };
  assert.throws(() => assertLivePreflightState('fixture', records, agent), { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
  Object.assign(agent, { status: 'running', activity: Promise.resolve(), abort: new AbortController() });
  assertLivePreflightState('fixture', records, agent);
  for (const change of [{ blocked: new Error('blocked') }, { closing: true }, { disposed: true }]) {
    assert.throws(() => assertLivePreflightState('fixture', records, { ...agent, ...change }),
      { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
  }
  for (const state of ['unknown', 'other']) {
    stored = { ...record, state };
    assert.throws(() => assertLivePreflightState('fixture', records, agent), { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
  }
  for (const change of [{ reference: 'foreign' }, { backendId: 'foreign' }, { cwd: '/foreign' }, { permission: 'workspace-write' }]) {
    stored = { ...record, ...change };
    assert.throws(() => assertLivePreflightState('fixture', records, agent), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
  }
  // Claude's native fresh->ready reference can advance before saveState resolves.
  agent.backend.reference = 'known-advanced-reference';
  stored = { ...record, reference: agent.backend.reference };
  assertLivePreflightState('fixture', records, agent);
});

test('trusted context takes identity and saved native facts only from Session and Driver table', () => {
  const saved = row(), actual = session(), signal = new AbortController().signal;
  const context = trustedPreflightContext('fixture', { get: id => { assert.equal(id, 'child'); return saved; } },
    { session: actual, signal, phase: 'resume', sessionId: 'forged', cwd: '/forged', reference: 'forged', storedPermission: 'workspace-write', policy: {} });
  assert.deepEqual(context, { sessionId: 'child', cwd: process.cwd(), session: actual,
    signal, phase: 'resume', reference: 'exact-native', storedPermission: 'read-only' });
  assert.equal(saved.state, 'ready');
});

test('unknown/running/mismatched/missing native state fails before any consumer executes', () => {
  for (const state of ['running', 'unknown', 'other']) {
    assert.throws(() => trustedPreflightContext('fixture', { get: () => ({ ...row(), state }) }, { session: session() }),
      { code: 'WORKBENCH_RECONCILIATION_REQUIRED' });
  }
  for (const change of [{ backendId: 'other' }, { cwd: '/other' }]) {
    assert.throws(() => trustedPreflightContext('fixture', { get: () => ({ ...row(), ...change }) }, { session: session() }),
      { code: 'WORKBENCH_REFERENCE_MISMATCH' });
  }
  assert.throws(() => trustedPreflightContext('fixture', { get: () => undefined },
    { session: session([{ type: 'turn/start' }]) }), { code: 'WORKBENCH_REFERENCE_MISSING' });
  assert.throws(() => trustedPreflightContext('fixture', { get: () => ({ ...row(), reference: '' }) },
    { session: session() }), { code: 'WORKBENCH_REFERENCE_MISSING' });
  assert.throws(() => trustedPreflightContext('fixture', { get: () => undefined }, { session: {} }), TypeError);
});

test('both consumer shapes confine with actual Session, saved permission cap and abort signal', async () => {
  const actual = session(), saved = row(), abort = new AbortController();
  let mode = 'workspace-write', calls = 0;
  const execution = createTrustedCliExecution({
    sandboxPolicy: { resolve: ({ session }) => { assert.equal(session, actual); return { mode, workspaceRoot: process.cwd() }; } },
    sandbox: { confine: async argv => { calls++; return { argv, enforcement: 'full' }; } },
  });
  const context = trustedPreflightContext('fixture', { get: () => saved }, { session: actual, signal: abort.signal });
  const sessionConsumer = ({ session, cwd, storedPermission, signal }) =>
    execution.prepare({ session, cwd, storedPermission, signal, argv: ['/trusted/fixture'] });
  const referenceConsumer = async input => {
    assert.equal(input.reference, 'exact-native');
    assert.equal(input.phase, 'describe');
    return sessionConsumer(input);
  };
  await assert.rejects(sessionConsumer(context), { code: 'WORKBENCH_PERMISSION_WIDENING' });
  assert.equal(calls, 0);
  mode = 'read-only';
  for (const consumer of [sessionConsumer, referenceConsumer]) {
    const prepared = await consumer(context);
    assert.equal(prepared.permission, 'read-only');
    await prepared.close();
  }
  assert.equal(calls, 2);
  abort.abort(new Error('disposed'));
  await assert.rejects(referenceConsumer(context), /disposed/);
  assert.equal(calls, 2);
});

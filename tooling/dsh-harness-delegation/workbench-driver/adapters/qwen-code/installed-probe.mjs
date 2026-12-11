/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from '../../index.mjs';
import { createTrustedCliExecution } from '../../trusted-execution.mjs';
import { decodeNativeReference } from '../../native-reference.mjs';
import { WorkbenchCore } from '../../workbench-host/core.js';
import { createQwenCodeBackend } from './backend.mjs';

export const inject = ['appReady', 'appExit', 'sandboxPolicy', ...DRIVER_SERVICES];
export function apply(ctx) {
  let task;
  ctx.effect(() => async () => { await task; });
  ctx.appReady.onReady(() => {
    task = probe(ctx);
    void task.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1); });
  });
}

async function until(test) {
  const end = Date.now() + 10000;
  while (!test()) {
    assert.ok(Date.now() < end, 'Fixture state did not arrive');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

async function probe(ctx) {
  const root = process.env.QWEN_PROBE_ROOT, id = process.env.QWEN_PROBE_ID, mode = process.env.QWEN_PROBE_MODE;
  const cwd = process.cwd(), presetId = 'local-harness/qwen-code';
  const parentSelection = { provider: 'deepseek', model: 'unchanged-parent-fixture' };
  const parentSession = ctx.sessions.prepare(`${id}-parent`, { meta: { cwd, agentPreset: 'native' } });
  const parent = { id: parentSession.id, session: parentSession, model: { current: () => ({ ...parentSelection }) } };
  const workspace = { id: 'fixture-workspace', path: cwd, sessionIds: [parent.id] };
  const hostCtx = {
    agents: { get: value => value === parent.id ? parent : ctx.agents.get(value),
      list: () => [...ctx.agents.list(), parent], turnBoundaryOf: session => ctx.agents.turnBoundaryOf(session), isOwnedBy: () => false },
    sessions: ctx.sessions, sessionPersistence: ctx.sessionPersistence,
    agentPresets: { presetForSession: session => session.header.agentPreset,
      resolve: async value => ({ id: value }), list: async () => [{ id: 'native' }, { id: presetId }] },
    workspaceRegistry: { archivedSessionIds: [], list: () => [workspace], get: value => value === workspace.id ? workspace : undefined },
  };
  const selectionPath = join(root, 'selection.json'), statePath = join(root, 'expected.json');
  let savedSelection = mode === 'restore' ? JSON.parse(await readFile(selectionPath, 'utf8')) : undefined;
  const core = new WorkbenchCore(hostCtx, {
    createScope: () => { throw Error('Probe must not mount a product adapter'); }, scopeOf: () => undefined,
    selectionStore: { get: () => savedSelection, put: async (_id, value) => {
      savedSelection = value;
      await writeFile(selectionPath, JSON.stringify(value));
    } },
  });
  const confine = [], inspections = [], opens = [], queries = [];
  let runCalls = 0, cancelCalls = 0;
  const execution = createTrustedCliExecution({ sandboxPolicy: ctx.sandboxPolicy,
    directory: join(root, 'private-launchers'),
    // Records the actual DSH policy. This peer does NOT enforce OS confinement.
    sandbox: { confine: async (argv, policy, signal) => {
      signal?.throwIfAborted();
      assert.equal(policy.workspaceRoot, cwd);
      assert.equal(policy.mode, 'workspace-write');
      assert.deepEqual(policy.additionalWritableRoots ?? [], []);
      confine.push({ argv, policy });
      return { argv, enforcement: 'full' };
    } },
  });
  const { adapterTestSdkLoader } = await import(pathToFileURL(join(process.env.QWEN_PROBE_SOURCE, '../../optional-sdk.mjs')).href);
  const loader = adapterTestSdkLoader();
  const backend = createQwenCodeBackend({
    argv: [process.env.QWEN_PROBE_NODE, fileURLToPath(new URL('./fixtures/native-child.mjs', import.meta.url))],
    environment: { QWEN_RUNTIME_DIR: join(cwd, '.qwen-fixture') }, execution,
    // Only the isolated probe's control budget; production remains 30000ms.
    timeoutMs: 10000,
    loadSdk: async name => {
      const sdk = await loader(name);
      return { ...sdk, query: input => {
        const query = sdk.query(input);
        const entry = { query, options: { sessionId: input.options.sessionId ?? null, resume: input.options.resume ?? null,
          model: input.options.model ?? null }, messages: [] };
        queries.push(entry);
        let buffer = '';
        query.transport.childProcess.stdout.on('data', chunk => {
          buffer += chunk;
          let index;
          while ((index = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, index);
            buffer = buffer.slice(index + 1);
            if (line.trim()) entry.messages.push(JSON.parse(line));
          }
        });
        return query;
      } };
    },
  });
  const models = backend.models, groups = models.groups, defaults = backend.defaultSelection;
  const preflight = backend.preflight, open = backend.open;
  backend.preflight = async input => {
    assert.equal(input.sessionId, id);
    assert.equal(input.session.id, id);
    assert.equal(input.session.header.cwd, cwd);
    assert.equal(typeof input.session.snapshotEvents, 'function');
    assert.ok(input.signal instanceof AbortSignal);
    assert.equal(ctx.sessions.get(id), undefined);
    assert.equal(ctx.agents.get(id), undefined);
    inspections.push({ phase: input.phase, reference: input.reference ?? null, permission: input.storedPermission ?? null });
    await preflight(input);
  };
  backend.open = async input => {
    assert.equal(ctx.sessions.get(id), undefined);
    assert.equal(ctx.agents.get(id), undefined);
    opens.push({ reference: input.reference ?? null, permission: input.storedPermission ?? null, selection: input.selection });
    const handle = await open(input), run = handle.run, cancel = handle.cancel;
    handle.run = callbacks => { runCalls++; return run(callbacks); };
    handle.cancel = () => { cancelCalls++; return cancel(); };
    return handle;
  };
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  const definition = { ...backend, presetId, ready: true, factory };
  core.register(definition);
  const stable = (model = 'qwen-max') => {
    assert.equal(backend.models, models);
    assert.equal(definition.models, models);
    assert.equal(models.groups, groups);
    assert.equal(definition.defaultSelection, defaults);
    assert.deepEqual(groups[0].models.map(model => model.id), ['qwen-max', 'qwen-other']);
    assert.deepEqual(defaults, { provider: 'qwen-code', model });
  };
  const counts = () => ({ inspections: inspections.length, opens: opens.length, queries: queries.length, runCalls, cancelCalls });
  const texts = agent => agent.session.snapshotEvents().filter(event => event.type === 'assistant/message')
    .map(event => event.data.message.content.filter(block => block.type === 'text').map(block => block.text).join(''));
  const turn = async (agent, text) => {
    const before = agent.session.snapshotEvents().filter(event => event.type === 'turn/end').length;
    agent.followup({ content: [{ type: 'text', text }], source: { kind: 'user' } });
    await agent.whenIdle();
    assert.equal(agent.blocked, undefined);
    const ends = agent.session.snapshotEvents().filter(event => event.type === 'turn/end');
    assert.equal(ends.length, before + 1);
    assert.equal(ends.at(-1).data.reason.kind, 'completed');
    assert.equal(agent.record.state, 'ready');
  };
  let expected, heldEvidence, rejected = [];
  try {
    if (mode === 'create') {
      await core.create({ agentPreset: presetId, workspaceId: workspace.id, session: {}, reference: 'forged', storedPermission: 'read-only' },
        async () => {
          await core.invokeFactory({}, 'createAgent', ctx, {
            sessionId: id, meta: { cwd, agentPreset: presetId }, session: {}, reference: 'forged', storedPermission: 'read-only',
          });
          return { sessionId: id };
        });
      assert.deepEqual(inspections, [{ phase: 'create', reference: null, permission: null }]);
      assert.equal(queries.length, 2);
      stable();
      const agent = ctx.agents.get(id), reference = agent.record.reference;
      assert.equal(agent.record.permission, 'workspace-write');
      assert.equal(agent.session.header.agentPreset, presetId);
      const native = decodeNativeReference('qwen-code', reference, { sessionId: id, cwd });
      const historyPath = join(cwd, '.qwen-fixture/projects', cwd.replace(/[^a-zA-Z0-9]/gu, '-'), 'chats', `${native.nativeSessionId}.jsonl`);
      await turn(agent, 'first');
      await turn(agent, 'second');
      assert.equal(queries.length, 2);
      assert.equal(queries[1].options.sessionId, native.nativeSessionId);
      await core.selectModel({ sessionId: id, provider: 'qwen-code', model: 'qwen-other' });
      assert.equal(agent.model.current().model, 'qwen-other');
      assert.equal((await queries[1].query.getContextUsage()).modelName, 'qwen-other');
      agent.followup({ content: [{ type: 'text', text: 'wait' }], source: { kind: 'user' } });
      await until(() => queries[1].messages.some(message => message.type === 'assistant' &&
        message.message.content.some(block => block.text === 'waiting')));
      assert.equal(agent.status, 'running');
      assert.equal(agent.records.get(id).state, 'running');
      const before = counts(), events = agent.session.snapshotEvents(), row = agent.records.get(id);
      for (let read = 0; read < 2; read++) {
        const description = await core.describe(id);
        assert.equal(description.selected.model, 'qwen-other');
        assert.equal(description.session.harnessId, 'qwen-code');
      }
      assert.deepEqual(counts(), before);
      assert.deepEqual(agent.session.snapshotEvents(), events);
      assert.deepEqual(agent.records.get(id), row);
      assert.equal(agent.backend.reference, reference);
      heldEvidence = { before, after: counts(), unchangedEvents: true, unchangedReference: true };
      await queries[1].query.sendControlRequest('fixture_release_held');
      await agent.whenIdle();
      assert.equal(agent.record.state, 'ready');
      assert.equal(agent.session.snapshotEvents().filter(event => event.type === 'turn/end').at(-1).data.reason.kind, 'completed');
      assert.deepEqual(texts(agent), ['native:first', 'native:second', 'waiting']);
      expected = { reference, nativeSessionId: native.nativeSessionId, historyPath, record: agent.record,
        events: agent.session.snapshotEvents() };
      await ctx.sessions.flush(agent.session);
      await writeFile(statePath, JSON.stringify(expected));
    } else {
      expected = JSON.parse(await readFile(statePath, 'utf8'));
      assert.deepEqual(groups, []);
      const history = await readFile(expected.historyPath, 'utf8');
      for (let read = 0; read < 2; read++) {
        const description = await core.describe(id);
        assert.equal(description.selected.model, 'qwen-other');
        stable();
        assert.equal(ctx.agents.get(id), undefined);
        assert.equal(ctx.sessions.get(id), undefined);
        assert.equal(opens.length, 0);
        assert.equal(runCalls, 0);
        assert.deepEqual(inspections.at(-1), { phase: 'describe', reference: expected.reference, permission: 'workspace-write' });
        assert.equal(queries.at(-1).options.resume, expected.nativeSessionId);
        assert.equal(queries.at(-1).messages.some(message => message.type === 'result' || message.type === 'assistant'), false);
        assert.equal(await readFile(expected.historyPath, 'utf8'), history);
      }
      await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id, reference: 'forged', storedPermission: 'read-only' });
      let agent = ctx.agents.get(id);
      assert.deepEqual(inspections.at(-1), { phase: 'resume', reference: expected.reference, permission: 'workspace-write' });
      assert.equal(agent.record.reference, expected.reference);
      assert.equal(agent.record.permission, 'workspace-write');
      assert.equal(agent.model.current().model, 'qwen-other');
      const resumedEvents = agent.session.snapshotEvents();
      assert.deepEqual(resumedEvents.slice(0, expected.events.length), expected.events);
      assert.deepEqual(resumedEvents.slice(expected.events.length).map(event => event.type), ['session/end-seed']);
      assert.equal(queries.at(-1).options.resume, expected.nativeSessionId);
      assert.equal(queries.at(-1).options.model, 'qwen-other');
      stable('qwen-other');
      await turn(agent, 'third');
      assert.equal(agent.session.snapshotEvents().filter(event => event.type === 'user/message').length, 4);
      assert.deepEqual(texts(agent), ['native:first', 'native:second', 'waiting', 'native:third']);
      const prompts = (await readFile(expected.historyPath, 'utf8')).trim().split('\n').map(line => JSON.parse(line).message.parts[0].text);
      assert.deepEqual(prompts, ['first', 'second', 'wait', 'third']);
      const records = agent.records, ready = agent.record;
      await core.handles.get(id).dispose();
      assert.equal(await records.delete(id), true);
      const missingCounts = counts();
      await assert.rejects(core.describe(id), { code: 'WORKBENCH_REFERENCE_MISSING' });
      await assert.rejects(core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id }), { code: 'WORKBENCH_REFERENCE_MISSING' });
      assert.deepEqual(counts(), missingCounts);
      rejected.push({ label: 'missing-record', code: 'WORKBENCH_REFERENCE_MISSING', nativeQueries: 0 });
      for (const [label, changes, code] of [
        ['unknown', { state: 'unknown' }, 'WORKBENCH_RECONCILIATION_REQUIRED'],
        ['running', { state: 'running' }, 'WORKBENCH_RECONCILIATION_REQUIRED'],
        ['missing-reference', { reference: '' }, 'WORKBENCH_REFERENCE_MISSING'],
        ['saved-read-only-cap', { permission: 'read-only' }, 'WORKBENCH_PERMISSION_WIDENING'],
      ]) {
        await records.put(id, { ...ready, ...changes });
        const before = counts();
        await assert.rejects(core.describe(id), { code });
        await assert.rejects(core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id }), { code });
        assert.equal(opens.length, before.opens);
        assert.equal(queries.length, before.queries);
        assert.equal(runCalls, before.runCalls);
        if (label !== 'saved-read-only-cap') assert.equal(inspections.length, before.inspections);
        else assert.equal(inspections.at(-1).permission, 'read-only');
        assert.equal(ctx.sessions.get(id), undefined);
        assert.equal(ctx.agents.get(id), undefined);
        rejected.push({ label, code, nativeQueries: 0 });
      }
      await records.put(id, ready); // Controlled fixture mutation only; no production repair.
      await core.invokeFactory({}, 'resume', ctx, { resumeSessionId: id });
      agent = ctx.agents.get(id);
      assert.equal(agent.record.reference, expected.reference);
      assert.equal(agent.record.permission, 'workspace-write');
      assert.equal(agent.model.current().model, 'qwen-other');
      stable('qwen-other');
    }
    assert.deepEqual(parent.model.current(), parentSelection);
    assert.equal(parentSession.header.agentPreset, 'native');
    assert.deepEqual(workspace.sessionIds, [parent.id]);
    assert.equal(cancelCalls, 0);
    await core.dispose();
    assert.equal(cancelCalls, 0);
    for (const { query } of queries) {
      assert.notEqual(query.transport.childProcess.exitCode ?? query.transport.childProcess.signalCode, null);
    }
    const report = { passed: true, sessionId: id, mode, contract: '1.2.1', counts: counts(),
      inspections, opens, queries: queries.map(({ options, messages }) => ({
        ...options, terminals: messages.filter(message => message.type === 'result').length,
        assistants: messages.filter(message => message.type === 'assistant').length,
      })), confine, heldEvidence, rejected, parentFixtureUnchanged: true, stableSharedCatalog: true,
      nativeReference: expected.reference, realDshSessionFactoryPersistence: true,
      realSdk: '0.1.26', peer: 'controlled native-child; no model/network work',
      confinement: 'recording full-policy fixture; not OS enforcement evidence' };
    await writeFile(join(root, `${mode}.json`), JSON.stringify(report, null, 2));
    process.stdout.write(`QWEN_CONSUMER_RESULT ${JSON.stringify(report)}\n`);
  } finally { await core.dispose(); await factory.dispose(); }
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Actual installed harness_session -> registered driver -> confined mock CLI. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export const inject = ['appReady', 'appExit', 'agents', 'sessions', 'sessionPersistence',
  'tools', 'sessionController', 'agentDefaultModel', 'localHarnessWorkbench'];
export function apply(ctx) {
  let pending;
  ctx.effect(() => async () => { await pending; });
  ctx.appReady.onReady(() => {
    pending = probe(ctx);
    void pending.then(() => ctx.appExit(0), error => { process.stderr.write(error.stack + '\n'); ctx.appExit(1); });
  });
}
async function probe(ctx) {
  const root = process.env.MODEL_PROBE_ROOT, plugin = process.env.MODEL_PROBE_PLUGIN;
  const { CLI_CATALOG } = await import(pathToFileURL(join(plugin, 'cli-catalog.js')).href);
  const mode = process.env.DELEGATION_PROBE_MODE;
  const restore = mode === 'restore';
  const referencePath = join(root, 'children.json');
  const references = restore ? JSON.parse(await readFile(referencePath, 'utf8')) : {};
  const parent = restore ? await ctx.agents.resume({ resumeSessionId: 'delegation-parent' })
    : await ctx.agents.create({ sessionId: 'delegation-parent', meta: { cwd: process.cwd() },
      setup(_scope, agent) { agent.model.select({ provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'high' }); } });
  const foreign = await ctx.agents.create({ sessionId: 'unrelated-parent-' + mode, meta: { cwd: process.cwd() } });
  const selection = parent.agent.model.current();
  const originalPrompt = ctx.sessionController.prompt;
  ctx.sessionController.prompt = function(request, signal) {
    // Background watches are exercised, but this probe must never invoke a
    // native coordinator model to consume notifications.
    if ([parent.agent.id, foreign.agent.id].includes(request.sessionId)) {
      throw Object.assign(new Error('Fixture parent never executes a model'), { notStarted: true });
    }
    return originalPrompt.call(this, request, signal);
  };
  const tool = ctx.tools.get('harness_session');
  assert.ok(tool);
  const call = async (args, agent = parent.agent) => JSON.parse(await tool.execute(args,
    { agent, signal: new AbortController().signal, callId: `fixture-${mode}-${args.request_id ?? args.action}` }));
  const wait = async (id, requestId) => {
    const deadline = Date.now() + 10000;
    while (true) {
      const value = await call({ action: 'read', session_id: id, request_id: requestId, wait_ms: 1000 });
      if (value.terminalConfirmed) return value;
      assert.ok(Date.now() < deadline, `${id}/${requestId}: terminal not observed`);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  };
  const traces = async () => {
    try { return (await readFile(join(root, 'workspace/dispatch.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  };
  const durable = async id => {
    const live = ctx.agents.get(id);
    if (live) await ctx.sessions.flush(live.session);
    const reader = await ctx.sessionPersistence.open(id, 'read');
    try { return await reader.read(); } finally { await reader.close(); }
  };
  const report = { passed: false, mode, cases: [], pending: [], missing: [], realModelCalls: 0, runs: 0 };
  try {
    const roster = await ctx.localHarnessWorkbench.describe();
    for (const row of CLI_CATALOG.filter(row => row.adapter === 'generic-stdio')) {
      if (row.adapterConfig.pendingReason) {
        assert.ok(!tool.parameters.properties.harness.enum.includes(row.id));
        assert.equal(roster.harnesses.find(item => item.id === row.id).available, false);
        const count = (await traces()).length;
        await assert.rejects(call({ action: 'delegate', harness: row.id, request_id: 'pending-' + row.id,
          text: 'must not dispatch', wait_ms: 0 }), { code: 'CLI_PROTOCOL_PENDING' });
        assert.equal((await traces()).length, count);
        report.pending.push(row.id);
        continue;
      }
      assert.ok(tool.parameters.properties.harness.enum.includes(row.id));
      assert.equal(roster.harnesses.find(item => item.id === row.id).available, true);
      let child;
      if (!restore) {
        const request = { action: 'delegate', harness: row.id, request_id: 'initial-' + row.id,
          task_name: 'Fixture ' + row.id, text: 'INITIAL_TOKEN concise task', wait_ms: 0 };
        child = await call(request);
        const id = child.session_id;
        assert.equal((await ctx.localHarnessWorkbench.identity(id)).harnessId, row.id);
        const done = await wait(id, request.request_id);
        assert.equal(done.operation.outcome.status, 'completed');
        assert.equal(done.text, row.id + ':OK:INITIAL_TOKEN');
        const beforeDuplicate = (await traces()).length;
        const duplicate = await call(request);
        assert.equal(duplicate.session_id, id);
        assert.equal((await traces()).length, beforeDuplicate);
        await assert.rejects(call({ ...request, text: 'CHANGED_TOKEN' }), /request-conflict/);
        for (const action of ['read', 'send', 'cancel']) {
          await assert.rejects(call({ action, session_id: id, request_id: request.request_id, text: 'must not dispatch' }, foreign.agent), /not-owned/);
        }
        const followup = 'followup-' + row.id;
        await call({ action: 'send', session_id: id, request_id: followup, text: 'FOLLOWUP_TOKEN continue same task' });
        const continued = await wait(id, followup);
        assert.equal(continued.text, row.id + ':OK:FOLLOWUP_TOKEN');
        assert.equal((await wait(id, request.request_id)).text, row.id + ':OK:INITIAL_TOKEN');
        const historyTrace = (await traces()).findLast(item => item.id === row.id && item.action === 'FOLLOWUP_TOKEN');
        assert.equal(historyTrace.hasInitial, true);
        assert.equal(historyTrace.hasFollowup, true);
        references[row.id] = { id, nativeReference: ctx.agents.get(id).record.reference,
          originalRequest: request.request_id, selected: ctx.agents.get(id).model.current() };
        child = { session_id: id };
      } else {
        const ref = references[row.id], id = ref.id;
        assert.equal(ctx.agents.get(id), undefined);
        const old = await call({ action: 'read', session_id: id, request_id: ref.originalRequest });
        assert.equal(old.text, row.id + ':OK:INITIAL_TOKEN');
        const request = 'restored-' + row.id;
        await call({ action: 'send', session_id: id, request_id: request, text: 'RESTORE_TOKEN resume after host restart' });
        assert.equal((await wait(id, request)).text, row.id + ':OK:RESTORE_TOKEN');
        assert.equal(ctx.agents.get(id).record.reference, ref.nativeReference);
        assert.deepEqual(ctx.agents.get(id).model.current(), ref.selected);
        child = { session_id: id };
      }
      const id = child.session_id;
      if (!restore) {
        const failId = 'failure-' + row.id;
        await call({ action: 'send', session_id: id, request_id: failId, text: 'FORCE_AUTH_FAILURE' });
        const failed = await wait(id, failId);
        assert.equal(failed.operation.outcome.status, 'failed');
        assert.doesNotMatch(JSON.stringify(failed), /SECRET/);
        const waitingId = 'cancel-' + row.id;
        await call({ action: 'send', session_id: id, request_id: waitingId, text: 'WAIT_FOR_CANCEL' });
        const deadline = Date.now() + 8000;
        while (!(await traces()).some(item => item.id === row.id && item.action === 'WAIT_FOR_CANCEL')) {
          assert.ok(Date.now() < deadline, 'cancel fixture did not start');
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        await call({ action: 'cancel', session_id: id });
        assert.equal((await wait(id, waitingId)).operation.outcome.status, 'cancelled');
      }
      const events = (await durable(id)).events;
      assert.equal(events.findLast(event => event.type === 'turn/end').data.reason.kind, restore ? 'completed' : 'aborted');
      assert.deepEqual(parent.agent.model.current(), selection);
      report.cases.push({ id: row.id, childId: id, passed: true,
        realTool: true, registeredAdapter: true, durableTerminal: true, parentUnchanged: true });
    }
    // Configured CLI absent from disk: fail before creating a request or task.
    const beforeMissing = (await call({ action: 'list' })).total;
    await assert.rejects(call({ action: 'delegate', harness: 'qwen-code', request_id: 'unconfigured', text: 'no dispatch' }),
      { code: 'CLI_NOT_CONFIGURED' });
    assert.equal((await call({ action: 'list' })).total, beforeMissing);
    report.missing.push('qwen-code');
    await assert.rejects(call({ action: 'delegate', harness: 'codex', request_id: 'missing-executable', text: 'no dispatch' }),
      { code: 'CLI_NOT_INSTALLED' });
    assert.equal((await call({ action: 'list' })).total, beforeMissing);
    report.missing.push('codex executable');
    const watches = await call({ action: 'watches' });
    assert.ok(Array.isArray(watches.watches));
    const original = await durable(parent.agent.id);
    assert.ok(!original.events.some(event => event.type === 'turn/start'));
    assert.deepEqual(parent.agent.model.current(), selection);
    await writeFile(referencePath, JSON.stringify(references, null, 2));
    report.passed = true;
  } finally {
    ctx.sessionController.prompt = originalPrompt;
    await parent.dispose(); await foreign.dispose();
    await writeFile(join(root, mode + '.json'), JSON.stringify(report, null, 2));
  }
}

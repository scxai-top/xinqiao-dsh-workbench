/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const inject = ['appReady', 'appExit', 'agents', 'sessions', 'agentDefaultModel', 'sandbox', 'sandboxPolicy', 'subprocess'];
export function apply(ctx) {
  let pending;
  ctx.effect(() => async () => { await pending; });
  ctx.appReady.onReady(() => {
    pending = probe(ctx);
    void pending.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1); });
  });
}
async function probe(ctx) {
  const root = process.env.KIMI_PROBE_ROOT, source = process.env.KIMI_PROBE_SOURCE;
  const mode = process.env.KIMI_PROBE_MODE;
  const { createKimiCodeBackend } = await import(pathToFileURL(join(source, 'backend.mjs')).href);
  const { adapterTestSdkLoader } = await import(pathToFileURL(join(source, '../../optional-sdk.mjs')).href);
  const { createTrustedCliExecution } = await import(pathToFileURL(join(source, '../../trusted-execution.mjs')).href);
  const { modelId } = await import(pathToFileURL(join(source, 'models.mjs')).href);
  const nativeSelection = ctx.agentDefaultModel.currentSelection();
  const parent = mode === 'restore'
    ? await ctx.agents.resume({ resumeSessionId: 'kimi-probe-native-parent' })
    : await ctx.agents.create({ sessionId: 'kimi-probe-native-parent', meta: { cwd: process.cwd() }, setup(_scope, agent) { agent.model.select(nativeSelection); } });
  assert.equal(parent.agent.status, 'idle');
  const policy = { ...ctx.sandboxPolicy.resolve({ session: parent.agent.session }), mode: 'workspace-write', workspaceRoot: process.cwd(), additionalWritableRoots: [] };
  const execution = createTrustedCliExecution({ sandboxPolicy: { resolve: () => policy }, sandbox: ctx.sandbox });
  const home = join(process.cwd(), '.kimi-code');
  await mkdir(home, { recursive: true });
  if (mode === 'create') await writeFile(join(home, 'config.toml'), 'default_model = "relay"\n[models.relay]\nmodel = "fixture-native"\n');
  let spawnCount = 0;
  const subprocess = { resolveExecutable: value => ctx.subprocess.resolveExecutable(value), spawn(spec) {
    spawnCount++;
    assert.equal(spec.graceMs, 1000);
    assert.notDeepEqual(spec.argv, [process.env.KIMI_PROBE_NODE, join(source, 'fixture.mjs'), 'acp']);
    return ctx.subprocess.spawn(spec);
  } };
  const backend = createKimiCodeBackend({ argv: [process.env.KIMI_PROBE_NODE, join(source, 'fixture.mjs')],
    environment: { KIMI_CODE_HOME: home, KIMI_FIXTURE_SCENARIO: 'native-confinement', KIMI_FIXTURE_OUTSIDE: join(root, `outside-${mode}.txt`) },
    execution, subprocess, loadSdk: adapterTestSdkLoader(), timeoutMs: 10000 });
  const selection = { provider: 'kimi-code', model: modelId('relay') };
  const saved = mode === 'restore' ? JSON.parse(await readFile(join(root, 'bound.json'), 'utf8')) : {};
  const childSession = ctx.sessions.prepare('fixture-child', { meta: { cwd: process.cwd() } });
  const handle = await backend.open({ sessionId: childSession.id, session: childSession, cwd: process.cwd(), selection, reference: saved.reference });
  const events = [];
  const run = text => handle.run({ text, selection, onText: value => events.push(value), onToolStart() {}, onToolResult() {}, onFileChanges() {} });
  try {
    assert.equal((await run(`installed fixture ${mode} one`)).status, 'completed');
    assert.equal((await run(`installed fixture ${mode} two`)).status, 'completed');
    if (mode === 'restore') assert.equal(handle.reference, saved.reference);
    await writeFile(join(root, 'bound.json'), JSON.stringify({ reference: handle.reference }));
  } finally { await handle.close(); }
  const confinement = JSON.parse(await readFile(join(home, 'confinement.json'), 'utf8'));
  assert.deepEqual(confinement, { outsideWrite: false, nativeHomeWrite: true });
  await assert.rejects(access(join(root, `outside-${mode}.txt`)));
  assert.deepEqual(parent.agent.model.current(), nativeSelection);
  await ctx.sessions.flush(parent.agent.session);
  const reader = await ctx.get('sessionPersistence').open(parent.agent.id, 'read');
  try { assert.equal((await reader.read()).events.some(event => event.type === 'turn/start'), false); }
  finally { await reader.close(); }
  await parent.dispose();
  const result = { passed: true, mode, installedDshSandbox: true, installedDshSubprocess: true,
    workspaceNativePersistence: true, outsideWriteDenied: true, twoTurns: true,
    coldNativeReference: mode === 'restore', spawnCount, events, parentModelUnchanged: true,
    parentModelRequests: 0, realKimiCli: false, realModel: false };
  await writeFile(join(root, `${mode}.json`), JSON.stringify(result, null, 2));
  process.stdout.write(`KIMI_INSTALLED_RESULT ${JSON.stringify(result)}\n`);
}

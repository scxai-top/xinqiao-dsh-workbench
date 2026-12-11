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
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const source = dirname(fileURLToPath(import.meta.url));
const repository = resolve(source, '../../..');
const idleOnly = process.argv.includes('--idle-release');
const preflightOnly = process.argv.includes('--preflight') || idleOnly;
const launcher = process.argv.slice(2).find(value => !value.startsWith('--')) ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
assert(isAbsolute(launcher));
await mkdir(join(repository, 'artifacts'), { recursive: true });
const root = await mkdtemp(join(repository, idleOnly ? 'artifacts/management-completion/CLI-0/idle-' : preflightOnly ? 'artifacts/workbench-preflight-' : 'artifacts/workbench-driver-'));
const profile = join(root, 'home/profiles/driver-test');
for (const path of [profile, join(profile, 'node_modules'), join(root, 'workspace'), join(root, 'agents'), join(root, 'tmp')]) await mkdir(path, { recursive: true });
await cp(source, join(root, 'fixture'), { recursive: true });
if (preflightOnly) {
  await cp(join(source, '../workbench-host'), join(root, 'fixture/workbench-host'), { recursive: true });
  for (const file of ['cli-catalog.js', 'cli-protocols.js', 'cli-brands.json']) await cp(join(source, '..', file), join(root, 'fixture', file));
  await mkdir(join(root, 'fixture/workbench-driver'), { recursive: true });
  await cp(join(source, 'harness-session-import.mjs'), join(root, 'fixture/workbench-driver/harness-session-import.mjs'));
}
await cp(join(source, '../session-import-id.mjs'), join(root, 'session-import-id.mjs'));
await cp(join(source, '../session-import-id.mjs'), join(root, 'fixture/session-import-id.mjs'));
await cp(join(source, '../visible-controller.js'), join(root, 'fixture/visible-controller.js'));
await cp(join(source, 'test-package.json'), join(root, 'fixture/package.json'));
await symlink(join(root, 'fixture'), join(profile, 'node_modules/local-workbench-driver-test'));
await writeFile(join(root, 'home/cordis.patch.yml'), '[]\n');
await writeFile(join(profile, 'package.json'), JSON.stringify({ name: 'driver-test', private: true, type: 'module', dependencies: { 'local-workbench-driver-test': 'link:../../../fixture' }, dsh: { profile: { bundles: ['local-workbench-driver-test'] } } }));
const entries = [
  ['sessions', '@deepseek-ai/dsh-session'], ['projections', '@deepseek-ai/dsh-session-projection'], ['agents', '@deepseek-ai/dsh-agent'],
  ['persistence', '@deepseek-ai/dsh-session-persistence-jsonl', { root: join(root, 'sessions'), compression: 'none' }],
  ['storage', '@deepseek-ai/dsh-storage'], ['storage-json', '@deepseek-ai/dsh-storage-json', { root: join(root, 'domains') }],
  ['storage-domain', '@deepseek-ai/dsh-storage-domain', { backend: 'json' }],
  ['user-approval', '@deepseek-ai/dsh-user-approval', { policy: 'ask' }],
  ['user-questions', '@deepseek-ai/dsh-user-questions'],
  ...(preflightOnly ? [['policy', '@deepseek-ai/dsh-sandbox-policy', { mode: 'read-only' }]] : []),
  ['probe', `local-workbench-driver-test/${idleOnly ? 'idle-probe' : preflightOnly ? 'preflight-probe' : 'probe'}`],
].map(([id, name, config]) => ({ id, name, ...(config ? { config } : {}) }));
await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([{ insert: entries }]));
const sessionId = `workbench-test-${randomUUID()}`;
process.stdout.write(`Isolated artifacts: ${root}\n`);
const stages = [];
for (const mode of ['create', 'restore']) {
  const child = spawn(launcher, ['--profile', 'driver-test'], { cwd: join(root, 'workspace'), stdio: ['ignore', 'pipe', 'pipe'], env: {
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8', TMPDIR: join(root, 'tmp'), DSH_HOME: join(root, 'home'), DSH_AGENTS_HOME: join(root, 'agents'), DSH_TELEMETRY_DISABLED: '1',
    WORKBENCH_TEST_ID: sessionId, WORKBENCH_TEST_ROOT: root, WORKBENCH_TEST_MODE: mode,
  } });
  let output = '';
  let stderr = '';
  let expired = false;
  let overflow = false;
  const reports = [];
  const record = chunk => { output += chunk; if (Buffer.byteLength(output) > 131072) { overflow = true; child.kill('SIGTERM'); } };
  child.stdout.on('data', record);
  child.stderr.on('data', chunk => { stderr += chunk; record(chunk); });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => { if (line.startsWith('WORKBENCH_DRIVER_RESULT ')) { try { reports.push(JSON.parse(line.slice(24))); } catch { reports.push(null); } } });
  const timeout = setTimeout(() => { expired = true; child.kill('SIGTERM'); }, 25000);
  const force = setTimeout(() => child.kill('SIGKILL'), 30000);
  const result = await new Promise((resolveResult, reject) => { child.once('error', reject); child.once('close', (code, signal) => resolveResult({ code, signal })); }).finally(() => { clearTimeout(timeout); clearTimeout(force); lines.close(); });
  await writeFile(join(root, `${mode}.log`), output);
  assert.equal(expired || overflow, false, `Timeout/output limit: ${root}`);
  assert.equal(result.code, 0, `Runtime failed: ${root}\n${output}`);
  assert.equal(result.signal, null);
  assert.equal(reports.length, 1);
  assert.equal(reports[0]?.passed, true);
  assert.equal(reports[0]?.sessionId, sessionId);
  assert.equal(reports[0]?.mode, mode);
  assert.deepEqual(reports[0], JSON.parse(await readFile(join(root, `${mode}.json`), 'utf8')));
  stages.push({ mode, ...result, stderr, report: reports[0] });
}
await writeFile(join(root, 'result.json'), JSON.stringify({ passed: true, stages }, null, 2));
process.stdout.write(`PASS: ${idleOnly ? 'held approval protected, idle release, exact resume, no model, and restart' : preflightOnly ? 'trusted preflight, real unpublished Session, native reference/permission, no model, and restart' : 'public installed driver transcript, interactions, stream, cancellation, and restart'}.\nReport: ${join(root, 'result.json')}\n`);

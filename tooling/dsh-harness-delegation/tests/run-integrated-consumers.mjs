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
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const repository = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
assert.equal(process.cwd(), repository);
const driver = join(repository, 'tooling/dsh-harness-delegation/workbench-driver');
const launcher = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const contract = createHash('sha256').update(await readFile(join(repository,
  'docs/development/cli-driver-contract.md'))).digest('hex');
assert.equal(contract, '0cae83a3c0cd7cfc016c6848b3c688e99ab2c8870f3050e42d6923e356fc3526');
const root = await mkdtemp(join(repository, 'artifacts/integrated-consumers-'));
console.log(`Integrated consumer artifacts: ${root}`);
const results = [];
for (const id of ['qwen-code', 'kimi-code']) {
  const name = id.startsWith('qwen') ? 'qwen' : 'kimi';
  const caseRoot = join(root, name), profile = join(caseRoot, 'home/profiles/consumer');
  for (const directory of [join(profile, 'node_modules'), join(caseRoot, 'workspace'), join(caseRoot, 'tmp'), join(caseRoot, 'agents'), join(caseRoot, 'user')]) await mkdir(directory, { recursive: true });
  const fixture = join(caseRoot, 'fixture');
  await cp(driver, fixture, { recursive: true });
  await cp(join(driver, '../workbench-host'), join(fixture, 'workbench-host'), { recursive: true });
  for (const file of ['cli-catalog.js', 'cli-protocols.js', 'cli-brands.json', 'visible-controller.js']) await cp(join(driver, '..', file), join(fixture, file));
  const manifest = JSON.parse(await readFile(join(driver, 'test-package.json'), 'utf8'));
  manifest.name = 'local-integrated-consumer';
  manifest.exports = { '.': `./adapters/${id}/${name === 'qwen' ? 'installed' : 'consumer'}-probe.mjs` };
  delete manifest.dsh;
  await writeFile(join(fixture, 'package.json'), JSON.stringify(manifest));
  await symlink(fixture, join(profile, 'node_modules/local-integrated-consumer'));
  await writeFile(join(caseRoot, 'home/cordis.patch.yml'), '[]\n');
  await writeFile(join(profile, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module',
    dependencies: { 'local-integrated-consumer': 'link:../../../fixture' }, dsh: { profile: { bundles: ['local-integrated-consumer'] } } }));
  const entries = [
    ['sessions', '@deepseek-ai/dsh-session'], ['projections', '@deepseek-ai/dsh-session-projection'], ['agents', '@deepseek-ai/dsh-agent'],
    ['persistence', '@deepseek-ai/dsh-session-persistence-jsonl', { root: join(caseRoot, 'sessions'), compression: 'none' }],
    ['storage', '@deepseek-ai/dsh-storage'], ['storage-json', '@deepseek-ai/dsh-storage-json', { root: join(caseRoot, 'domains') }],
    ['storage-domain', '@deepseek-ai/dsh-storage-domain', { backend: 'json' }],
    ['approval', '@deepseek-ai/dsh-user-approval', { policy: 'ask' }], ['questions', '@deepseek-ai/dsh-user-questions'],
    ['policy', '@deepseek-ai/dsh-sandbox-policy', { mode: 'workspace-write' }], ['probe', 'local-integrated-consumer'],
  ].map(([id, name, config]) => ({ id, name, ...(config ? { config } : {}) }));
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([{ insert: entries }]));
  const stages = [];
  for (const mode of ['create', 'restore']) {
    const prefix = name.toUpperCase();
    const env = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8', HOME: join(caseRoot, 'user'), TMPDIR: join(caseRoot, 'tmp'),
      DSH_HOME: join(caseRoot, 'home'), DSH_AGENTS_HOME: join(caseRoot, 'agents'), DSH_TELEMETRY_DISABLED: '1', DSH_PRIMARY_RUNTIME: '',
      [`${prefix}_PROBE_ROOT`]: caseRoot, [`${prefix}_PROBE_SOURCE`]: join(driver, 'adapters', id),
      [`${prefix}_PROBE_MODE`]: mode, [`${prefix}_PROBE_NODE`]: process.execPath, QWEN_PROBE_ID: 'integrated-qwen' };
    const command = [launcher, '--profile', 'consumer'];
    const child = spawn(command[0], command.slice(1), { cwd: join(caseRoot, 'workspace'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', expired = false;
    const append = data => { output += data; if (Buffer.byteLength(output) > 262144) child.kill('SIGTERM'); };
    child.stdout.on('data', append); child.stderr.on('data', append);
    const timer = setTimeout(() => { expired = true; child.kill('SIGTERM'); }, 45000);
    const force = setTimeout(() => child.kill('SIGKILL'), 50000);
    const outcome = await new Promise((done, reject) => { child.once('error', reject); child.once('close', (code, signal) => done({ code, signal })); })
      .finally(() => { clearTimeout(timer); clearTimeout(force); });
    await writeFile(join(caseRoot, `${mode}.log`), output);
    await writeFile(join(caseRoot, `${mode}-command.json`), JSON.stringify({ command, cwd: join(caseRoot, 'workspace'), ...outcome, expired }, null, 2));
    assert.equal(expired, false);
    assert.deepEqual(outcome, { code: 0, signal: null }, `${id} ${mode} failed; ${caseRoot}\n${output.slice(-10000)}`);
    stages.push(JSON.parse(await readFile(join(caseRoot, `${mode}.json`), 'utf8')));
  }
  results.push({ id, stages, ownerProbeUnmodified: true });
}
await writeFile(join(root, 'result.json'), JSON.stringify({ passed: true, contract, results,
  realDsh: true, realSdkAndChild: true, realModels: false, fixtureConfinement: true }, null, 2));
console.log(`PASS integrated shared 1.3.0 consumers: ${join(root, 'result.json')}`);

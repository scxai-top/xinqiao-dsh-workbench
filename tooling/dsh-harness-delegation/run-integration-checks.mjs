/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readdir, writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';

const repository = resolve(fileURLToPath(new URL('../..', import.meta.url)));
if (process.cwd() !== repository) throw Error('Run explicitly from CLI-0 root');
const root = 'tooling/dsh-harness-delegation';
const output = join(repository, 'artifacts/integration');
await mkdir(join(output, 'tmp'), { recursive: true });
const focused = process.argv.includes('--focused');
async function walk(path) {
  const files = [];
  for (const item of await readdir(path, { withFileTypes: true })) {
    if (['node_modules', 'adapter-dependencies', 'artifacts'].includes(item.name)) continue;
    const child = `${path}/${item.name}`;
    if (item.isDirectory()) files.push(...await walk(child));
    else if (item.name.endsWith('.test.mjs')) files.push(child);
  }
  return files.sort();
}
const files = focused ? ['cli-catalog', 'connection-manager', 'management', 'console-host', 'host', 'package-plugin'].map(name => `${root}/${name}.test.mjs`)
  .concat(`${root}/workbench-driver/shared-contract.test.mjs`) : await walk(root);
const args = ['--test', '--test-concurrency=2', '--test-timeout=30000', '--test-reporter=tap', ...files];
const child = spawn(process.execPath, args, { cwd: repository, env: { ...process.env, TMPDIR: join(output, 'tmp') }, stdio: ['ignore', 'pipe', 'pipe'] });
let text = '';
child.stdout.on('data', chunk => { text += chunk; });
child.stderr.on('data', chunk => { text += chunk; });
const outcome = await new Promise((done, reject) => { child.once('error', reject); child.once('close', (code, signal) => done({ code, signal })); });
const name = focused ? 'focused' : 'full';
const log = join(output, `${name}.tap`);
await writeFile(log, text);
const report = { command: [process.execPath, ...args], cwd: repository, node: process.version,
  head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim(),
  fileCount: files.length, adapterFiles: files.filter(path => path.includes('/adapters/')), ...outcome, log };
for (const field of ['tests', 'pass', 'fail', 'cancelled', 'skipped']) report[field] = Number(new RegExp(`^# ${field} (\\d+)$`, 'm').exec(text)?.[1] ?? 0);
report.logSha256 = createHash('sha256').update(await readFile(log)).digest('hex');
await writeFile(join(output, `${name}.json`), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
process.exitCode = outcome.code ?? 1;

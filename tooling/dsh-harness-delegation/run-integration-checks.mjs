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

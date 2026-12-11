import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { packagePlugin } from './package-plugin.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
if (process.cwd() !== repository) throw new Error('Run explicitly from CLI-0 root');
await mkdir(join(repository, 'artifacts'), { recursive: true });
const liveOnly = process.argv.includes('--live-only');
const output = await mkdtemp(join(repository, liveOnly ? 'artifacts/live-preflight-checks-' : 'artifacts/shared-preflight-checks-'));
await mkdir(join(output, 'tmp'));
const files = (liveOnly ? [
  'management.test.mjs', 'workbench-host/core.test.mjs', 'workbench-driver/preflight.test.mjs',
  'workbench-driver/shared-contract.test.mjs', 'workbench-driver/adapters/generic-cli/backend.test.mjs',
  'workbench-driver/codex-backend.test.mjs',
  'workbench-driver/claude-backend.test.mjs',
] : [
  'cli-catalog.test.mjs', 'management.test.mjs', 'host.test.mjs', 'connection-manager.test.mjs',
  'installation-version.test.mjs', 'package-plugin.test.mjs', 'workbench-host/core.test.mjs',
  'workbench-driver/preflight.test.mjs', 'workbench-driver/shared-contract.test.mjs',
  'workbench-driver/adapters/generic-cli/backend.test.mjs',
  'workbench-driver/codex-backend.test.mjs', 'workbench-driver/claude-backend.test.mjs',
]).map(file => `tooling/dsh-harness-delegation/${file}`);
const args = ['--test', '--test-reporter=tap', ...files];
const child = spawn(process.execPath, args, { cwd: repository,
  env: { ...process.env, TMPDIR: join(output, 'tmp') }, stdio: ['ignore', 'pipe', 'pipe'] });
let text = '';
child.stdout.on('data', chunk => { text += chunk; });
child.stderr.on('data', chunk => { text += chunk; });
const exitCode = await new Promise((done, reject) => { child.once('error', reject); child.once('close', done); });
await writeFile(join(output, 'focused.tap'), text);
const result = { command: [process.execPath, ...args], cwd: repository, node: process.version, exitCode,
  tests: Number(/^# tests (\d+)$/m.exec(text)?.[1] ?? 0),
  pass: Number(/^# pass (\d+)$/m.exec(text)?.[1] ?? 0),
  fail: Number(/^# fail (\d+)$/m.exec(text)?.[1] ?? 0),
  skipped: Number(/^# skipped (\d+)$/m.exec(text)?.[1] ?? 0), output };
await writeFile(join(output, 'focused.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
if (exitCode !== 0) process.exit(exitCode ?? 1);
if (liveOnly) process.exit(0);
const archive = await packagePlugin({ root: fileURLToPath(new URL('./', import.meta.url)), output: join(output, 'package') });
await writeFile(join(output, 'package.json'), JSON.stringify(archive, null, 2) + '\n');
console.log(JSON.stringify(archive));

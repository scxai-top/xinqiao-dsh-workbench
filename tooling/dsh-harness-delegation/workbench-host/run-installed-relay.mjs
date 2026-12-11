/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = dirname(fileURLToPath(import.meta.url))
const repository = resolve(source, '../../..')
const launcher = process.argv[2] ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
assert(isAbsolute(launcher))
await mkdir(join(repository, 'artifacts'), { recursive: true })
const root = await mkdtemp(join(repository, 'artifacts/workbench-relay-'))
const profile = join(root, 'home/profiles/relay-test')
for (const directory of [join(profile, 'node_modules'), join(root, 'fixture'), join(root, 'workspace'), join(root, 'agents'), join(root, 'tmp')]) await mkdir(directory, { recursive: true })
for (const file of ['removal-relay.js', 'installed-relay-probe.mjs']) await cp(join(source, file), join(root, 'fixture', file))
const manifest = {
  name: 'local-workbench-relay-test', private: true, type: 'module', version: '0.0.0',
  engines: { dsh: '0.2.2-rc.1' },
  peerDependencies: { '@deepseek-ai/cordis': '~4.1.0', '@deepseek-ai/dsh-scope': '0.2.2-rc.1', '@deepseek-ai/dsh-session': '0.2.2-rc.1' },
  exports: { './probe': './installed-relay-probe.mjs' },
  dsh: { bundle: { patch: './cordis.patch.yml' } },
}
await writeFile(join(root, 'fixture/package.json'), JSON.stringify(manifest))
await writeFile(join(root, 'fixture/cordis.patch.yml'), '[]\n')
await symlink(join(root, 'fixture'), join(profile, 'node_modules/local-workbench-relay-test'))
await writeFile(join(root, 'home/cordis.patch.yml'), '[]\n')
await writeFile(join(profile, 'package.json'), JSON.stringify({
  name: 'relay-test', private: true, type: 'module', dependencies: { 'local-workbench-relay-test': 'link:../../../fixture' },
  dsh: { profile: { bundles: ['local-workbench-relay-test'] } },
}))
await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([{ insert: [
  { id: 'relay-sessions', name: '@deepseek-ai/dsh-session' },
  { id: 'relay-probe', name: 'local-workbench-relay-test/probe' },
] }]))
const runId = randomUUID()
process.stdout.write(`Isolated artifacts: ${root}\n`)
const child = spawn(launcher, ['--profile', 'relay-test'], { cwd: join(root, 'workspace'), stdio: ['ignore', 'pipe', 'pipe'], env: {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8', TMPDIR: join(root, 'tmp'),
  DSH_HOME: join(root, 'home'), DSH_AGENTS_HOME: join(root, 'agents'), DSH_TELEMETRY_DISABLED: '1',
  WORKBENCH_RELAY_ROOT: root, WORKBENCH_RELAY_RUN_ID: runId,
} })
let output = '', expired = false, overflow = false
const record = chunk => {
  output += chunk
  if (Buffer.byteLength(output) > 131072) { overflow = true; child.kill('SIGTERM') }
}
child.stdout.on('data', record)
child.stderr.on('data', record)
const timeout = setTimeout(() => { expired = true; child.kill('SIGTERM') }, 25000)
const force = setTimeout(() => child.kill('SIGKILL'), 30000)
let outcome
try {
  outcome = await new Promise((done, reject) => { child.once('error', reject); child.once('close', (code, signal) => done({ code, signal })) })
} finally { clearTimeout(timeout); clearTimeout(force); await writeFile(join(root, 'run.log'), output) }
assert.equal(expired || overflow, false, `Timeout/output overflow: ${root}`)
assert.deepEqual(outcome, { code: 0, signal: null }, `Runtime failed: ${root}\n${output}`)
const lines = output.split('\n').filter(line => line.startsWith('WORKBENCH_RELAY_RESULT '))
assert.equal(lines.length, 1)
const report = JSON.parse(lines[0].slice('WORKBENCH_RELAY_RESULT '.length))
assert.deepEqual(report, JSON.parse(await readFile(join(root, 'result.json'), 'utf8')))
assert.equal(report.runId, runId)
assert.equal(report.pid, child.pid)
assert.equal(report.passed, true)
assert.equal(report.results.length, 5)
assert.ok(report.results.every(item => item.passed))
process.stdout.write(`PASS: installed Cordis relay registration, scope routing, teardown, and drift checks.\nReport: ${join(root, 'result.json')}\n`)

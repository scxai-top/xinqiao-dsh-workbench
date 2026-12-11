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
import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLI_CATALOG } from '../cli-catalog.js'

const source = dirname(fileURLToPath(import.meta.url))
const repository = resolve(source, '../../..')
assert.ok(process.argv[2], 'Usage: node tests/run-model-isolation.mjs <candidate.tgz> [dsh-launcher]')
const tarball = resolve(process.argv[2])
const cliRequests = process.argv.includes('--cli-requests')
const delegation = process.argv.includes('--delegation')
const launcher = process.argv[3] && !process.argv[3].startsWith('--')
  ? process.argv[3] : '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
assert.ok(isAbsolute(launcher))
const packageSha256 = createHash('sha256').update(await readFile(tarball)).digest('hex')
const root = await mkdtemp(join(repository, 'artifacts/model-isolation-'))
const profile = join(root, 'home/profiles/model-test')
for (const path of [profile, join(profile, 'node_modules'), join(root, 'fixture'), join(root, 'workspace'), join(root, 'agents'), join(root, 'tmp'), join(root, 'user')]) await mkdir(path, { recursive: true })
await cp(join(source, delegation ? 'cli-delegation-probe.mjs' : cliRequests ? 'cli-request-probe.mjs' : 'model-isolation-probe.mjs'), join(root, 'fixture/probe.mjs'))
await writeFile(join(root, 'fixture/package.json'), JSON.stringify({
  name: 'local-model-isolation-probe', version: '0.0.0', private: true, type: 'module',
  exports: { '.': './probe.mjs' },
}))
await symlink(join(root, 'fixture'), join(profile, 'node_modules/local-model-isolation-probe'))
await writeFile(join(root, 'home/cordis.patch.yml'), '[]\n')
const fixtureChild = join(root, 'fixture/child.mjs')
if (delegation) {
  await cp(join(source, 'fixtures/cli-delegation/child.mjs'), fixtureChild)
  await writeFile(join(root, 'contracts.json'), JSON.stringify(Object.fromEntries(
    CLI_CATALOG.filter(row => row.adapter === 'generic-stdio').map(row => [row.id, row.adapterConfig]))))
}

await writeFile(join(profile, 'package.json'), JSON.stringify({
  name: 'model-test', private: true, type: 'module',
  dependencies: { 'local-model-isolation-probe': 'link:../../../fixture' },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
}))
await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
  { id: 'webserver', disabled: true }, { id: 'web-runtime', disabled: true },
  { id: 'hmr', disabled: true }, { id: 'session-title-llm', disabled: true },
  { id: 'skill-filesystem', disabled: true },
  ...['open-in-app', 'directory-picker', 'harness-dev-context', 'client-hmr'].map(id => ({ id, disabled: true })),
  { id: 'local-dsh-harness-delegation', config: {
    argv: [delegation ? join(root, 'missing-codex') : '/usr/bin/false'], claudeArgv: ['/usr/bin/false'],
    ...(delegation ? { cli: Object.fromEntries(CLI_CATALOG.filter(row => row.adapter === 'generic-stdio').map(row =>
      [row.id, { argv: [process.execPath, fixtureChild, row.id, root], entryIndex: 1 }])) } : {}),
    directory: join(root, 'delegations'),
    graceMs: 3000, rpcTimeoutMs: 30000, maxFrameBytes: 8388608,
    stderrMaxBytes: 65536, maxTaskChars: 65536, maxResultChars: 12000,
    maxOutputChars: 65536, maxListItems: 20, maxWaitMs: 60000,
    toolTimeoutMs: 120000, promptOrder: 70,
  } },
  { id:'sandbox-policy',config:{mode:'workspace-write'} },
  { insert: [{ id: 'model-isolation-probe', name: 'local-model-isolation-probe' }] },
]))
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8',
  HOME: join(root, 'user'), TMPDIR: join(root, 'tmp'),
  DSH_HOME: join(root, 'home'), DSH_AGENTS_HOME: join(root, 'agents'),
  DSH_TELEMETRY_DISABLED: '1', DSH_PRIMARY_RUNTIME: '',
  MODEL_PROBE_ROOT: root, MODEL_PROBE_PLUGIN: join(profile, 'node_modules/@local/dsh-harness-delegation'),
}
async function run(stage, args, extra = {}, timeoutMs = 35_000) {
  const child = spawn(launcher, args, { cwd: join(root, 'workspace'), env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = '', expired = false, overflow = false
  const append = chunk => {
    output += chunk
    if (Buffer.byteLength(output) > 262144) { overflow = true; child.kill('SIGTERM') }
  }
  child.stdout.on('data', append)
  child.stderr.on('data', append)
  const timer = setTimeout(() => { expired = true; child.kill('SIGTERM') }, timeoutMs)
  const force = setTimeout(() => child.kill('SIGKILL'), timeoutMs + 5_000)
  let outcome
  try {
    outcome = await new Promise((done, reject) => { child.once('error', reject); child.once('close', (code, signal) => done({ code, signal })) })
  } finally {
    clearTimeout(timer); clearTimeout(force)
    await writeFile(join(root, `${stage}.log`), output)
  }
  assert.equal(expired || overflow, false, `${stage} exceeded its bound; ${root}`)
  assert.deepEqual(outcome, { code: 0, signal: null }, `${stage} failed; ${root}\n${output.slice(-12000)}`)
  return output
}
process.stdout.write(`Model isolation artifacts: ${root}\n`)
await run('install', ['plugin', '--profile', 'model-test', 'add', tarball, '--offline', '--ignore-scripts', '--config.auto-install-peers=false'], {}, 60000)
let report
if (delegation) {
  const stages = []
  for (const mode of ['create', 'restore']) {
    await run(mode, ['--profile', 'model-test'], { DELEGATION_PROBE_MODE: mode }, 120000)
    stages.push(JSON.parse(await readFile(join(root, mode + '.json'), 'utf8')))
  }
  report = { passed: stages.every(stage => stage.passed), runs: 0,
    cases: stages.flatMap(stage => stage.cases), stages }
} else {
  await run('probe', ['--profile', 'model-test'], {}, 60000)
  report = JSON.parse(await readFile(join(root, 'result.json'), 'utf8'))
}
assert.equal(report.passed, true)
assert.equal(report.runs, 0)
report.tarball = tarball
report.packageSha256 = packageSha256
await writeFile(join(root, 'result.json'), JSON.stringify(report, null, 2))
process.stdout.write(`PASS ${report.cases.length} ${delegation ? 'full installed delegation lifecycle cases (create + cold restore)' : cliRequests ? 'headless fixture requests with real DSH confinement' : 'target-default/create/restore model isolation cases'}; zero model calls.\n`)

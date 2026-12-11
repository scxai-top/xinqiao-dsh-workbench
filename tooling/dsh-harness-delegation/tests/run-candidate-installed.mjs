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
import { createHash, randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = dirname(fileURLToPath(import.meta.url))
const repository = resolve(source, '../../..')
assert.ok(process.argv[2], 'Usage: node tests/run-candidate-installed.mjs <candidate.tgz> [dsh-launcher]')
const tarball = resolve(process.argv[2])
const managementOnly = process.argv.includes('--management-only')
const launcher = process.argv[3] && !process.argv[3].startsWith('--')
  ? process.argv[3] : '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
assert.ok(isAbsolute(launcher))
const packageSha256 = createHash('sha256').update(await readFile(tarball)).digest('hex')
const root = await mkdtemp(join(repository, 'artifacts/candidate-installed-'))
const profile = join(root, 'home/profiles/candidate-test')
for (const path of [profile, join(profile, 'node_modules'), join(root, 'fixture'), join(root, 'workspace'), join(root, 'agents'), join(root, 'tmp'), join(root, 'user')]) await mkdir(path, { recursive: true })
await cp(join(source, 'candidate-installed-probe.mjs'), join(root, 'fixture/probe.mjs'))
await writeFile(join(root, 'fixture/package.json'), JSON.stringify({
  name: 'local-candidate-installed-probe', version: '0.0.0', private: true, type: 'module',
  exports: { '.': './probe.mjs' },
}))
await symlink(join(root, 'fixture'), join(profile, 'node_modules/local-candidate-installed-probe'))
await writeFile(join(root, 'home/cordis.patch.yml'), '[]\n')
await writeFile(join(profile, 'package.json'), JSON.stringify({
  name: 'candidate-test', private: true, type: 'module',
  dependencies: { 'local-candidate-installed-probe': 'link:../../../fixture' },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
}))
await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
  { id: 'webserver', disabled: true }, { id: 'web-runtime', disabled: true },
  { id: 'hmr', disabled: true }, { id: 'session-title-llm', disabled: true },
  { id: 'skill-filesystem', disabled: true },
  ...['open-in-app', 'directory-picker', 'harness-dev-context', 'client-hmr'].map(id => ({ id, disabled: true })),
  { id: 'local-dsh-harness-delegation', config: {
    argv: ['/usr/bin/false'], claudeArgv: ['/usr/bin/false'],
    directory: join(root, 'delegations'),
    graceMs: 3000, rpcTimeoutMs: 30000, maxFrameBytes: 8388608,
    stderrMaxBytes: 65536, maxTaskChars: 65536, maxResultChars: 12000,
    maxOutputChars: 65536, maxListItems: 20, maxWaitMs: 60000,
    toolTimeoutMs: 120000, promptOrder: 70,
  } },
  { id:'sandbox-policy',config:{mode:'workspace-write'} },
  { insert: [{ id: 'candidate-installed-probe', name: 'local-candidate-installed-probe' }] },
]))
const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8',
  HOME: join(root, 'user'), TMPDIR: join(root, 'tmp'),
  DSH_HOME: join(root, 'home'), DSH_AGENTS_HOME: join(root, 'agents'),
  DSH_TELEMETRY_DISABLED: '1', DSH_PRIMARY_RUNTIME: '',
  CANDIDATE_PROBE_ROOT: root, CANDIDATE_PROBE_SESSION: `candidate-${randomUUID()}`,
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
process.stdout.write(`Isolated candidate artifacts: ${root}\n`)
await run('install', ['plugin', '--profile', 'candidate-test', 'add', tarball, '--offline', '--ignore-scripts', '--config.auto-install-peers=false'], {}, 60_000)
const installed = JSON.parse(await readFile(join(profile, 'package.json'), 'utf8'))
assert.ok(installed.dependencies['@local/dsh-harness-delegation'])
const stages = []
for (const mode of ['create', 'restore']) {
  await run(mode, ['--profile', 'candidate-test'], { CANDIDATE_PROBE_MODE: mode })
  stages.push(JSON.parse(await readFile(join(root, `${mode}.json`), 'utf8')))
}
if (!managementOnly) {
const patchPath=join(profile,'cordis.patch.yml')
const patch=JSON.parse(await readFile(patchPath,'utf8'))
const configuration=patch.find(row=>row.id==='local-dsh-harness-delegation').config
const driver=resolve(source,'../workbench-driver')
configuration.cli={
  'qwen-code':{argv:[process.execPath,join(driver,'adapters/qwen-code/fixtures/native-child.mjs')],entryIndex:1},
  'kimi-code':{argv:[process.execPath,join(driver,'adapters/kimi-code/fixture.mjs')],entryIndex:1},
}
await mkdir(join(root,'workspace/.qwen'),{recursive:true})
await mkdir(join(root,'workspace/.kimi-code'),{recursive:true})
await writeFile(join(root,'workspace/.kimi-code/config.toml'),'default_model = "relay"\n[models.relay]\nmodel = "fixture-native"\n')
await writeFile(patchPath,JSON.stringify(patch))
for(const mode of ['drivers-create','drivers-restore']) {
  await run(mode,['--profile','candidate-test'],{CANDIDATE_PROBE_MODE:mode,CANDIDATE_DRIVER_PROBE:'1',
    QWEN_RUNTIME_DIR:join(root,'workspace/.qwen'),KIMI_CODE_HOME:join(root,'workspace/.kimi-code')},60000)
  stages.push(JSON.parse(await readFile(join(root,`${mode}.json`),'utf8')))
}
}
await run('remove', ['plugin', '--profile', 'candidate-test', 'remove', '@local/dsh-harness-delegation', '--config.offline=true', '--config.ignore-scripts=true', '--config.auto-install-peers=false'], {}, 60_000)
await run('uninstalled', ['--profile', 'candidate-test'], { CANDIDATE_PROBE_MODE: 'uninstalled' })
stages.push(JSON.parse(await readFile(join(root, 'uninstalled.json'), 'utf8')))
for (const stage of stages) assert.equal(stage.passed, true)
assert.deepEqual(stages.map(stage => stage.mode), managementOnly
  ? ['create', 'restore', 'uninstalled']
  : ['create', 'restore', 'drivers-create', 'drivers-restore', 'uninstalled'])
const report = { passed: true, tarball, packageSha256, managementOnly, noPersonalProfileOrCredentials: true, noRealModelRequest: true, controlledNativeChildren:!managementOnly, stages }
await writeFile(join(root, 'result.json'), JSON.stringify(report, null, 2))
process.stdout.write(`PASS candidate install, native fallback, ${managementOnly ? 'management modules' : 'driver discovery'}, cold restore and uninstall.\nReport: ${join(root, 'result.json')}\nSHA256: ${packageSha256}\n`)

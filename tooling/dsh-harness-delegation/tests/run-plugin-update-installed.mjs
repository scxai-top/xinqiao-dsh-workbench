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
import { access, copyFile, mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [oldArg, newArg, ...extra] = process.argv.slice(2)
assert.ok(oldArg && newArg && !extra.length && process.env.SOURCE_ROOT,
  'Usage: SOURCE_ROOT=<plugin source snapshot> node run-plugin-update-installed.mjs <old.tgz> <new.tgz>')
const tests = dirname(fileURLToPath(import.meta.url))
const sourceRoot = await realpath(resolve(process.env.SOURCE_ROOT))
const oldArchive = await realpath(resolve(oldArg))
const newArchive = await realpath(resolve(newArg))
assert.notEqual(oldArchive, newArchive)
const launcher = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
await Promise.all([launcher, ...['profile-plugin-installer.js', 'plugin-updates.js', 'plugin-update-worker.mjs']
  .map(file => join(sourceRoot, file))].map(path => access(path)))

const name = '@local/dsh-harness-delegation'
const oldVersion = '0.1.9-preview.55'
const newVersion = '0.1.9-preview.56'
const profileName = 'plugin-update-test'
const helperName = 'local-plugin-update-installed-probe'
const artifacts = resolve(tests, '../../../artifacts')
await mkdir(artifacts, { recursive: true })
const root = await realpath(await mkdtemp(join(artifacts, 'plugin-update-installed-')))
const home = join(root, 'home')
const profile = join(home, 'profiles', profileName)
const fixture = join(root, 'fixture')
const reportPath = join(root, 'result.json')
const report = { passed: false, root, profile, launcher, sourceRoot, oldArchive, newArchive,
  oldVersion, newVersion, noModelRequest: true, stages: {} }
const emit = entry => process.stdout.write(JSON.stringify(entry) + '\n')
const saveReport = () => writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

const env = {
  PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8',
  HOME: join(root, 'user'), TMPDIR: join(root, 'tmp'),
  DSH_HOME: home, DSH_AGENTS_HOME: join(root, 'agents'),
  DSH_TELEMETRY_DISABLED: '1', DSH_PRIMARY_RUNTIME: '',
  SOURCE_ROOT: sourceRoot, PLUGIN_UPDATE_PROBE_ROOT: root,
  PLUGIN_UPDATE_PROBE_PROFILE: profileName,
  PLUGIN_UPDATE_PROBE_OLD_VERSION: oldVersion, PLUGIN_UPDATE_PROBE_NEW_VERSION: newVersion,
  PLUGIN_UPDATE_PROBE_NEW_ARCHIVE: newArchive,
}

async function run(stage, args, timeoutMs) {
  const logPath = join(root, stage + '.log')
  const child = spawn(launcher, args, {
    cwd: join(root, 'workspace'), env: { ...env, PLUGIN_UPDATE_PROBE_MODE: stage },
    stdio: ['ignore', 'pipe', 'pipe'], detached: true,
  })
  const output = []
  const limit = 512 * 1024
  let size = 0
  let bound = null
  function stop(reason) {
    if (bound) return
    bound = reason
    if (!child.pid) return
    try { process.kill(-child.pid, 'SIGKILL') }
    catch (error) { if (error.code !== 'ESRCH') throw error }
  }
  function append(chunk) {
    const remaining = limit - size
    if (remaining > 0) output.push(chunk.subarray(0, remaining))
    size += chunk.length
    if (size > limit) stop('output-limit')
  }
  child.stdout.on('data', append)
  child.stderr.on('data', append)
  const timer = setTimeout(() => stop('timeout'), timeoutMs)
  let outcome
  try {
    outcome = await new Promise((done, reject) => {
      child.once('error', reject)
      child.once('close', (code, signal) => done({ code, signal }))
    })
  } finally {
    clearTimeout(timer)
    await writeFile(logPath, Buffer.concat(output))
    report.stages[stage] = { ...outcome, bound, logPath }
  }
  assert.equal(bound, null, stage + ' exceeded its bound')
  assert.deepEqual(outcome, { code: 0, signal: null }, stage + ' failed; see ' + logPath)
}

let stage = 'setup'
emit({ event: 'root', root, reportPath })
try {
  for (const directory of [join(profile, 'node_modules'), fixture, join(root, 'workspace'),
    env.HOME, env.TMPDIR, env.DSH_AGENTS_HOME]) await mkdir(directory, { recursive: true })
  await copyFile(join(tests, 'plugin-update-installed-probe.mjs'), join(fixture, 'probe.mjs'))
  await writeFile(join(fixture, 'package.json'), JSON.stringify({
    name: helperName, version: '0.0.0', private: true, type: 'module', exports: { '.': './probe.mjs' },
  }))
  await symlink(fixture, join(profile, 'node_modules', helperName))
  await writeFile(join(home, 'cordis.patch.yml'), '[]\n')
  await writeFile(join(profile, 'package.json'), JSON.stringify({
    name: profileName, private: true, type: 'module',
    dependencies: { [helperName]: 'link:../../../fixture' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] } },
  }))
  await writeFile(join(profile, 'cordis.patch.yml'), JSON.stringify([
    ...['webserver', 'web-runtime', 'hmr', 'session-title-llm', 'skill-filesystem',
      'open-in-app', 'directory-picker', 'harness-dev-context', 'client-hmr']
      .map(id => ({ id, disabled: true })),
    { id: 'local-dsh-harness-delegation', config: {
      argv: ['/usr/bin/false'], claudeArgv: ['/usr/bin/false'], directory: join(root, 'delegations'),
      graceMs: 3000, rpcTimeoutMs: 30000, maxFrameBytes: 8388608, stderrMaxBytes: 65536,
      maxTaskChars: 65536, maxResultChars: 12000, maxOutputChars: 65536, maxListItems: 20,
      maxWaitMs: 60000, toolTimeoutMs: 120000, promptOrder: 70,
    } },
    { id: 'sandbox-policy', config: { mode: 'workspace-write' } },
    { insert: [{ id: 'plugin-update-installed-probe', name: helperName }] },
  ]))

  stage = 'install-old'
  await run(stage, ['plugin', '--profile', profileName, 'add', oldArchive,
    '--offline', '--ignore-scripts', '--config.auto-install-peers=false'], 60_000)
  const installedManifest = join(profile, 'node_modules', name, 'package.json')
  const installed = await readJson(installedManifest)
  assert.equal(installed.name, name)
  assert.equal(installed.version, oldVersion)
  const profileManifest = await readJson(join(profile, 'package.json'))
  assert.ok(profileManifest.dependencies[name])
  assert.ok(profileManifest.dsh.profile.bundles.includes(name))
  report.stages[stage].installedVersion = installed.version

  for (const mode of ['update', 'restart']) {
    stage = mode
    await run(stage, ['--profile', profileName], mode === 'update' ? 100_000 : 35_000)
    const result = await readJson(join(root, mode + '.json'))
    report.stages[mode].probe = result
    assert.equal(result.mode, mode)
    assert.equal(result.passed, true)
    emit({ event: 'stage', ...result })
  }

  stage = 'verify-retained'
  const archive = report.stages.update.probe.retainedArchive
  const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex')
  assert.equal(sha256, report.stages.update.probe.sha256)
  assert.equal((await readJson(installedManifest)).version, newVersion)
  report.retainedArchive = { path: archive, sha256 }
  report.passed = true
} catch (error) {
  report.failure = { stage, message: error.message, stack: error.stack }
  process.exitCode = 1
} finally {
  await saveReport()
  emit({ event: 'result', passed: report.passed, reportPath, failure: report.failure?.message })
}

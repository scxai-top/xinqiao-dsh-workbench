/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {mkdir, mkdtemp, readFile, realpath, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname, join, relative} from 'node:path'
import test from 'node:test'
import {createProfilePluginInstaller} from './profile-plugin-installer.js'
import {runUpdateWorker} from './plugin-update-worker.mjs'

const name = '@local/dsh-harness-delegation'
const previousVersion = '1.0.0'
const version = '1.1.0'
const expected = {name, version}
const bytes = Buffer.from('archive fixture')
const sha256 = createHash('sha256').update(bytes).digest('hex')
const manifest = JSON.stringify({
  dependencies: {[name]: previousVersion},
  dsh: {profile: {bundles: [name]}},
})
const signal = () => new AbortController().signal
const unexpectedSpawn = () => assert.fail('unexpected subprocess')
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'profile-plugin-installer-')))
  t.after(() => rm(root, {recursive: true, force: true}))
  const directory = join(root, 'updates')
  const archive = join(root, 'download.tgz')
  const status = join(directory, 'desktop-install.json')
  const profile = {
    dir: join(root, 'Profile with spaces & punctuation'),
    home: join(root, 'home'),
    name: 'test-profile',
    installAnchor: join(root, 'desktop','node_modules','@deepseek-ai','dsh','package.json'),
    packageManager: {
      command: join(root, 'fake node'),
      args: ['--expose-internals', join(root, 'pnpm.cjs'), 'ignored-pnpm-argument'],
      env: {ELECTRON_RUN_AS_NODE: '1', GH_TOKEN: 'fixture-secret'},
    },
  }
  const hostRoot=join(root,'desktop','node_modules','@deepseek-ai','dsh-desktop-host')
  const cli = join(hostRoot, 'lib', 'cli.js')
  const installed = join(profile.dir, 'node_modules', name, 'package.json')
  await mkdir(directory)
  await mkdir(join(hostRoot,'lib'),{recursive:true})
  await writeFile(join(hostRoot,'package.json'),JSON.stringify({name:'@deepseek-ai/dsh-desktop-host',main:'lib/index.js'}))
  await writeFile(join(hostRoot,'lib','index.js'),'')
  await mkdir(dirname(installed), {recursive: true})
  await writeFile(archive, bytes)
  await writeFile(join(profile.dir, 'package.json'), manifest)
  await writeFile(join(profile.dir, 'pnpm-lock.yaml'), 'fixture lockfile\n')
  await writeFile(installed, JSON.stringify({name, version: previousVersion}))

  const leases = {acquired: 0, released: 0}
  const workbench = {loadedSessions: () => [{state: 'idle'}]}
  const runtime = {
    generation: 1,
    controller: {
      async beginReconfiguration() {
        leases.acquired++
        const release = () => { leases.released++ }
        release.guard = () => {}
        return release
      },
    },
  }
  const values = {
    profileContext: profile,
    localHarnessWorkbench: workbench,
    localHarnessRuntime: runtime,
  }
  const makeInstaller = (spawnWorker = unexpectedSpawn, currentVersion = previousVersion) => {
    const {installer} = createProfilePluginInstaller({get: key => values[key]}, {
      directory,
      currentVersion,
      spawnWorker,
      exists: path => [cli, profile.packageManager.command].includes(path),
    })
    assert.ok(installer)
    return installer
  }
  return {directory, archive, status, profile, cli, installed, leases, workbench, makeInstaller}
}

test('passes the official CLI exact argv without a shell and retains update evidence across restart',
  {timeout: 5000}, async t => {
    const f = await fixture(t)
    const workerCalls = []
    const cliCalls = []
    let workerDone
    let unrefs = 0
    const spawnProcess = (command, argv, options) => {
      cliCalls.push({command, argv, options})
      const child = new EventEmitter()
      const installed = writeFile(f.installed, JSON.stringify(expected))
      installed.then(() => child.emit('close', 0), error => child.emit('error', error))
      return child
    }
    const installer = f.makeInstaller((command, argv, options) => {
      workerCalls.push({command, argv, options})
      const child = new EventEmitter()
      child.unref = () => { unrefs++ }
      queueMicrotask(() => child.emit('spawn'))
      workerDone = runUpdateWorker(argv.at(-1), {spawnProcess})
      return child
    })

    await installer.prepare({signal: signal()})
    assert.deepEqual(await installer.install(f.archive, {expected, release: {version, sha256}}),
      {application: 'restart-required'})
    await workerDone
    await installer.finish({installed: true})
    assert.deepEqual(f.leases, {acquired: 1, released: 0})
    assert.equal(unrefs, 1)

    assert.equal(workerCalls.length, 1)
    const worker = workerCalls[0]
    const planPath = worker.argv.at(-1)
    const plan = await readJson(planPath)
    assert.equal(worker.command, f.profile.packageManager.command)
    assert.deepEqual(worker.argv, ['--expose-internals', join(dirname(planPath), 'update-worker.mjs'), planPath])
    assert.equal(worker.options.cwd, f.profile.dir)
    assert.equal(worker.options.detached, true)
    assert.ok(worker.options.shell === undefined || worker.options.shell === false)

    assert.equal(cliCalls.length, 1)
    const cli = cliCalls[0]
    assert.equal(cli.command, f.profile.packageManager.command)
    assert.deepEqual(cli.argv, [
      '--expose-internals', f.cli, 'plugin', '--profile', f.profile.name, 'add', plan.archive,
      '--offline', '--ignore-scripts', '--config.auto-install-peers=false',
    ])
    assert.ok(cli.options.shell === undefined || cli.options.shell === false)
    assert.equal(cli.options.cwd, f.profile.dir)
    assert.equal(cli.options.env.DSH_HOME, f.profile.home)
    assert.equal(cli.options.env.ELECTRON_RUN_AS_NODE, '1')
    assert.equal(Object.hasOwn(plan.environment, 'GH_TOKEN'), false)

    await rm(f.archive)
    assert.match(relative(f.directory, plan.archive).replaceAll('\\','/'), /^releases\/1\.1\.0\/[^/]+\/plugin\.tgz$/)
    assert.deepEqual(await readFile(plan.archive), bytes)
    assert.equal(await readFile(join(dirname(planPath), 'metadata-before', 'package.json'), 'utf8'), manifest)
    assert.equal(await readFile(join(dirname(planPath), 'metadata-before', 'pnpm-lock.yaml'), 'utf8'), 'fixture lockfile\n')

    const receipt = await readJson(f.status)
    assert.deepEqual(f.makeInstaller().recovery(),
      {version, application: 'restart-required', appliedAt: receipt.updatedAt})
    assert.equal(f.makeInstaller(unexpectedSpawn, version).recovery(), null)
  })

test('installer refuses a bad hash before spawning and releases the lease exactly once', async t => {
  const f = await fixture(t)
  const installer = f.makeInstaller()
  await installer.prepare({signal: signal()})
  await assert.rejects(installer.install(f.archive, {expected, release: {version, sha256: '0'.repeat(64)}}),
    {managementCode: 'integrity'})
  assert.deepEqual(f.leases, {acquired: 1, released: 1})
  await installer.finish()
  assert.deepEqual(f.leases, {acquired: 1, released: 1})
  assert.equal(installer.recovery(), null)
})

test('worker rechecks hash before invoking the CLI', async t => {
  const f = await fixture(t)
  const planPath = join(f.directory, 'plan.json')
  await writeFile(planPath, JSON.stringify({
    format: 1, name, version, sha256, parentPid: process.pid,
    command: f.profile.packageManager.command, runtimeArgs: [], cli: f.cli,
    profileDir: f.profile.dir, profileName: f.profile.name, dshHome: f.profile.home,
    status: f.status, archive: f.archive, environment: {}, electron: false,
  }))
  await writeFile(f.archive, 'tampered archive')
  let spawnCount = 0
  await runUpdateWorker(planPath, {spawnProcess() {
    spawnCount++
    return unexpectedSpawn()
  }})
  assert.equal(spawnCount, 0)
  const receipt = await readJson(f.status)
  assert.equal(receipt.application, 'failed')
  assert.equal(receipt.version, version)
  assert.deepEqual(await readJson(f.installed), {name, version: previousVersion})
})

test('busy before lease acquisition leaves admission untouched', async t => {
  const f = await fixture(t)
  f.workbench.loadedSessions = () => [{state: 'idle'}, {state: 'running'}]
  await assert.rejects(f.makeInstaller().prepare({signal: signal()}), {managementCode: 'busy'})
  assert.deepEqual(f.leases, {acquired: 0, released: 0})
})

test('a session becoming busy while acquiring the lease releases it', async t => {
  const f = await fixture(t)
  f.workbench.loadedSessions = () => [{state: f.leases.acquired ? 'running' : 'idle'}]
  const installer = f.makeInstaller()
  await assert.rejects(installer.prepare({signal: signal()}), {managementCode: 'busy'})
  assert.deepEqual(f.leases, {acquired: 1, released: 1})
  await installer.finish()
  assert.deepEqual(f.leases, {acquired: 1, released: 1})
})

test('recovery fences a live worker and treats a stale start as uncertain', async t => {
  const f = await fixture(t)
  await writeFile(f.status, JSON.stringify({
    version, application: 'installing', updatedAt: Date.now(), workerPid: process.pid,
  }))
  assert.deepEqual(f.makeInstaller().recovery(), {version, application: 'installing'})
  await writeFile(f.status, JSON.stringify({version, application: 'starting', updatedAt: 0}))
  const installer = f.makeInstaller()
  assert.deepEqual(installer.recovery(), {version, application: 'unknown'})
  await assert.rejects(installer.prepare({signal: signal()}), {managementCode: 'unknown'})
  assert.deepEqual(f.leases, {acquired: 0, released: 0})
})

test('failed worker spawn releases the lease and permits retry', async t => {
  const f = await fixture(t)
  const spawnError = Object.assign(new Error('mock spawn failure'), {code: 'ENOENT'})
  const installer = f.makeInstaller(() => {
    const child = new EventEmitter()
    queueMicrotask(() => child.emit('error', spawnError))
    return child
  })
  await installer.prepare({signal: signal()})
  await assert.rejects(installer.install(f.archive, {expected, release: {version, sha256}}))
  await installer.finish()
  assert.deepEqual(f.leases, {acquired: 1, released: 1})
  const retry = f.makeInstaller()
  assert.equal(retry.recovery(), null)
  await retry.prepare({signal: signal()})
  await retry.finish()
  assert.deepEqual(f.leases, {acquired: 2, released: 2})
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'
import assert from 'node:assert/strict'
import { chmod, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { PassThrough, Readable } from 'node:stream'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRemoteConnectionsManager } from './remote-connections.mjs'
import { createLocalHarnessFeatureHost } from './feature-host.js'
import { apply as applyRemoteFeature } from './packages/dsh-feature-remote-connections/index.js'

const sample = {
  name: 'Build host',
  host: 'dev@example.test',
  port: 2222,
  identityPath: '~/.ssh/work_key',
}
const response = [
  'startup noise',
  'DSH_REMOTE_DIAG_V1',
  'Linux',
  'v24.2.1',
  'codex-cli 0.166.0',
  '2.1.259 (Claude Code)',
  'DSH_REMOTE_DIAG_END',
  '',
].join('\n')

async function fixture(t, makeSpawn = () => successSpawn(), timeoutMs = 25) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-remote-connections-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const calls = []
  const subprocess = {
    async resolveExecutable(name) {
      assert.equal(name, 'ssh')
      return '/usr/bin/ssh'
    },
    spawn(spec) {
      calls.push(spec)
      return makeSpawn(spec)
    },
  }
  const filePath = join(root, 'private', 'remote-connections.json')
  const manager = createRemoteConnectionsManager({ filePath, subprocess, timeoutMs })
  return { calls, filePath, manager, root }
}

function successSpawn(spec, { stdout = response, stderr = '', exitCode = 0 } = {}) {
  const stdin = new PassThrough()
  const input = []
  stdin.on('data', chunk => input.push(chunk))
  return {
    stdin,
    stdout: Readable.from([stdout]),
    stderr: Readable.from([stderr]),
    done: Promise.resolve({ exitCode }),
    terminate() {},
    async waitForExit() { return true },
    input,
    spec,
  }
}

async function add(manager, draft = sample) {
  const initial = await manager.list()
  return manager.save({ expectedRevision: initial.revision, draft })
}

test('stores bounded SSH connection metadata privately and rejects option injection', async t => {
  const f = await fixture(t)
  await assert.rejects(add(f.manager, { ...sample, host: '-oProxyCommand=bad' }), /invalid/)
  const saved = await add(f.manager)
  assert.equal(saved.items.length, 1)
  assert.equal(saved.items[0].status, 'unchecked')
  assert.equal(JSON.stringify(saved).includes('SECRET'), false)
  assert.equal((await lstat(join(f.root, 'private'))).mode & 0o777, 0o700)
  assert.equal((await lstat(f.filePath)).mode & 0o777, 0o600)
  await assert.rejects(f.manager.save({ expectedRevision: saved.revision, draft: { ...sample, name: 'build HOST' } }), /duplicate-name/)
  await assert.rejects(f.manager.save({ expectedRevision: saved.revision, draft: { ...sample, port: 65536 } }), /invalid/)
  await chmod(f.filePath, 0o644)
  await assert.rejects(f.manager.list(), /store-invalid/)
})

test('feature-package reuses the preview.37/.38 format-1 store without migration', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-remote-legacy-store-'))
  const host = createLocalHarnessFeatureHost({ storageDirectory: directory })
  t.after(async () => { await host.close(); await rm(directory, { recursive: true, force: true }) })
  const legacyDirectory = join(directory, 'remote-connections')
  const filePath = join(legacyDirectory, 'connections.json')
  const legacy = { id: 'a4b3d851-2647-4116-a2da-6ba419d73bce', ...sample, lastCheckedAt: null,
    status: 'unchecked', remote: null, diagnostic: null }
  const legacyBytes = JSON.stringify({ format: 1, connections: [legacy] }, null, 2) + '\n'
  await mkdir(legacyDirectory, { mode: 0o700 })
  await writeFile(filePath, legacyBytes, { mode: 0o600 })

  let route
  const subprocess = { resolveExecutable() { assert.fail('reading or saving metadata must not resolve SSH') },
    spawn() { assert.fail('reading or saving metadata must not spawn SSH') } }
  const registration = applyRemoteFeature({
    localHarnessFeatureHost: host, effect: fn => fn(), subprocess,
    connection: { requestRejection: () => undefined, admit: () => ({ peer: { principal: { kind: 'owner' } } }),
      fetch: { register(value) { route = value; return () => {} } } },
  })
  assert.equal(registration.storageDirectory, legacyDirectory)
  const url = 'http://localhost/api/local-harness-remote-connections'
  const listed = await route.fetch(new Request(url))
  assert.equal(listed.status, 200)
  const view = await listed.json()
  assert.deepEqual(view.items, [legacy])
  assert.equal(await readFile(filePath, 'utf8'), legacyBytes)

  const draft = { ...sample, name: 'Renamed host' }
  const saved = await route.fetch(new Request(url, { method: 'POST', body: JSON.stringify({
    action: 'save', id: legacy.id, expectedRevision: view.revision, draft,
  }) }))
  assert.equal(saved.status, 200)
  const expected = { ...legacy, ...draft }
  assert.deepEqual(JSON.parse(await readFile(filePath, 'utf8')), { format: 1, connections: [expected] })
  assert.equal((await lstat(filePath)).mode & 0o777, 0o600)
  assert.deepEqual((await createRemoteConnectionsManager({ filePath, subprocess }).list()).items, [expected])
})

test('probes over fixed noninteractive SSH arguments and projects only verified versions', async t => {
  const f = await fixture(t, spec => successSpawn(spec))
  const saved = await add(f.manager)
  const checked = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.calls[0].argv, [
    '/usr/bin/ssh', '-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
    '-o', 'ConnectionAttempts=1', '-o', 'StrictHostKeyChecking=yes', '-o', 'UpdateHostKeys=no',
    '-p', '2222', '-i', '~/.ssh/work_key', 'dev@example.test', 'sh -s',
  ])
  assert.equal(f.calls[0].signal instanceof AbortSignal, true)
  assert.ok(Object.keys(f.calls[0].env).every(key => ['HOME', 'PATH', 'USER', 'LOGNAME', 'SSH_AUTH_SOCK'].includes(key)))
  assert.equal(checked.items[0].status, 'ready')
  assert.deepEqual(checked.items[0].remote, {
    platform: 'Linux',
    nodeVersion: '24.2.1',
    harnesses: {
      codex: { available: true, version: '0.166.0' },
      claude: { available: true, version: '2.1.259' },
    },
  })
  assert.equal(checked.items[0].lastCheckedAt > 0, true)
})

test('maps host-key and authentication failures without returning SSH diagnostics', async t => {
  for (const [stderr, code] of [
    ['Host key verification failed. PRIVATE_HOST', 'ssh-host-key'],
    ['Permission denied (publickey). PRIVATE_USER', 'ssh-authentication'],
  ]) {
    const f = await fixture(t, spec => successSpawn(spec, { stdout: '', stderr, exitCode: 255 }))
    const saved = await add(f.manager)
    const checked = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
    assert.equal(checked.diagnostic, code)
    assert.equal(checked.items[0].status, 'failed')
    assert.equal(JSON.stringify(checked).includes('PRIVATE_'), false)
  }
})

test('times out through the owned subprocess signal and waits for process quiescence', async t => {
  let terminated = 0
  let settled = false
  const f = await fixture(t, spec => {
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    const stdin = new PassThrough()
    const done = new Promise(resolve => spec.signal.addEventListener('abort', () => {
      settled = true
      stdout.end()
      stderr.end()
      resolve({ exitCode: 143 })
    }, { once: true }))
    return {
      stdin, stdout, stderr, done,
      terminate() { terminated++ },
      async waitForExit() { return settled },
    }
  })
  const saved = await add(f.manager)
  const checked = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
  assert.equal(checked.diagnostic, 'ssh-timeout')
  assert.equal(terminated, 0)
  assert.equal(settled, true)
})

test('rejects malformed remote output and never retries after an uncertain probe', async t => {
  const f = await fixture(t, spec => successSpawn(spec, { stdout: 'not protocol output' }))
  const saved = await add(f.manager)
  const checked = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
  assert.equal(checked.diagnostic, 'ssh-response-invalid')
  assert.equal(checked.items[0].remote, null)
  await assert.rejects(f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id }), /conflict/)
  assert.equal(f.calls.length, 1)
})

test('refuses symlinked stores and stale mutations', async t => {
  const f = await fixture(t)
  const saved = await add(f.manager)
  await assert.rejects(f.manager.remove({ expectedRevision: '0'.repeat(64), id: saved.items[0].id }), /conflict/)
  assert.equal((await f.manager.list()).items.length, 1)
  await rm(f.filePath)
  const target = join(f.root, 'target.json')
  await writeFile(target, '{}')
  await symlink(target, f.filePath)
  await assert.rejects(f.manager.list(), /store-invalid/)
})

test('diagnostic success never enables remote execution or native session capabilities', async t => {
  const f = await fixture(t)
  const saved = await add(f.manager)
  const checked = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
  assert.equal(checked.items[0].status, 'ready')
  assert.deepEqual(f.manager.capabilities, { targetManagement: true, versionDiagnostics: true,
    remoteWorkbench: false, reason: 'remote-host-transport-required' })
  assert.equal(f.manager.openSession, undefined)
  await f.manager.close()
})

test('rejects malformed paths/types/hosts without spawning and validates deadlines', async t => {
  const f = await fixture(t)
  for (const draft of [
    { ...sample, identityPath: 123 }, { ...sample, identityPath: 'relative/key' },
    { ...sample, identityPath: '/tmp/key\ncommand' }, { ...sample, host: 'host;echo bad' },
    { ...sample, host: 'user@host -oProxyCommand=bad' }, { ...sample, cwd: '/remote/path' },
  ]) await assert.rejects(add(f.manager, draft), /invalid/)
  assert.equal(f.calls.length, 0)
  assert.throws(() => createRemoteConnectionsManager({ filePath: f.filePath, subprocess: {
    resolveExecutable() {}, spawn() {},
  }, timeoutMs: -1 }), /require/)
})

test('cancels owned diagnostics without changing persisted ready state or returning late output', async t => {
  let exited = false
  const f = await fixture(t, spec => {
    const stdout = new PassThrough(), stderr = new PassThrough(), stdin = new PassThrough()
    const done = new Promise(resolve => spec.signal.addEventListener('abort', () => {
      exited = true
      stdout.end(response); stderr.end()
      resolve({ exitCode: 0 })
    }, { once: true }))
    return { stdin, stdout, stderr, done, terminate() {}, waitForExit: async () => exited }
  })
  const saved = await add(f.manager)
  const abort = new AbortController()
  const probe = f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id, signal: abort.signal })
  setTimeout(() => abort.abort(new Error('view changed')), 5)
  await assert.rejects(probe, /view changed/)
  assert.deepEqual(await f.manager.list(), saved)
  assert.ok(exited)
  await f.manager.close()
})

test('retains unconfirmed managed cleanup, blocks another probe, and retries on close', async t => {
  let confirmed = false, waits = 0
  const f = await fixture(t, spec => ({ ...successSpawn(spec),
    async waitForExit() { waits++; return confirmed } }))
  const saved = await add(f.manager)
  const first = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
  assert.equal(first.diagnostic, 'ssh-cleanup')
  const blocked = await f.manager.probe({ expectedRevision: first.revision, id: first.items[0].id })
  assert.equal(blocked.diagnostic, 'ssh-cleanup')
  assert.equal(f.calls.length, 1)
  await assert.rejects(f.manager.close(), /ssh-cleanup/)
  confirmed = true
  await Promise.all([f.manager.close(), f.manager.close()])
  assert.equal(waits, 3)
  await assert.rejects(f.manager.probe({ expectedRevision: blocked.revision, id: blocked.items[0].id }), /closed/)
})

test('pre-cancelled probe never resolves executable/spawns or mutates the store', async t => {
  const f = await fixture(t)
  const saved = await add(f.manager)
  const abort = new AbortController()
  abort.abort(new Error('cancelled'))
  await assert.rejects(f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id, signal: abort.signal }), /cancelled/)
  assert.deepEqual(await f.manager.list(), saved)
  assert.equal(f.calls.length, 0)
})

test('diagnostics drain a real local transport child and cancel its owned process', async t => {
  let hold = false, exits = 0
  const f = await fixture(t, spec => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./remote-diagnostics.fixture.mjs', import.meta.url))], {
      cwd: spec.cwd, env: { ...process.env, DSH_REMOTE_FIXTURE_HOLD: hold ? '1' : '0' },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let exited = false
    const done = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (exitCode, signal) => { exited = true; exits++; resolve({ exitCode, signal }) })
    })
    const terminate = () => child.kill('SIGTERM')
    spec.signal.addEventListener('abort', terminate, { once: true })
    void done.finally(() => spec.signal.removeEventListener('abort', terminate)).catch(() => {})
    return { stdin: child.stdin, stdout: child.stdout, stderr: child.stderr, done,
      terminate, waitForExit: async () => exited }
  }, 2000)
  const saved = await add(f.manager)
  const checked = await f.manager.probe({ expectedRevision: saved.revision, id: saved.items[0].id })
  assert.equal(checked.items[0].status, 'ready')
  hold = true
  const abort = new AbortController()
  const pending = f.manager.probe({ expectedRevision: checked.revision, id: checked.items[0].id, signal: abort.signal })
  setTimeout(() => abort.abort(new Error('transport cancelled')), 5)
  await assert.rejects(pending, /transport cancelled/)
  await f.manager.close()
  assert.equal(exits, 2)
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CodexSessionImportIndex, validCodexImportId } from './codex-session-import.mjs'
import { createCodexBackend, managedCodexPort } from '../runtime.mjs'
import { createCodexWorkbenchBackend } from './codex-backend.mjs'
import { effectiveDshPermission } from './permissions.mjs'

const peer = fileURLToPath(new URL('./codex-session-import.fixture.mjs', import.meta.url))
const code = name => error => error.code === name

async function fixture(t, options = {}) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'dsh-codex-import-')))
  const cwd = path.join(root, 'workspace')
  const home = path.join(root, 'codex-home')
  await mkdir(cwd)
  await mkdir(path.join(home, 'sessions'), { recursive: true })
  const file = path.join(root, 'peer.json')
  const state = { threads: [], ...options.peer }
  const requests = []
  const handles = []
  const save = () => writeFile(file, JSON.stringify(state))
  const launcher = ({ signal } = {}) => {
    const child = spawn(process.execPath, [peer], {
      cwd, env: { ...process.env, DSH_IMPORT_FIXTURE: file }, stdio: ['pipe', 'pipe', 'pipe'],
    })
    let exited = false
    const done = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (exitCode, signal) => { exited = true; resolve({ exitCode, signal }) })
    })
    const write = child.stdin.write.bind(child.stdin)
    child.stdin.write = (line, ...args) => {
      requests.push(JSON.parse(line))
      return write(line, ...args)
    }
    const abort = () => child.kill('SIGTERM')
    signal?.addEventListener('abort', abort, { once: true })
    void done.finally(() => signal?.removeEventListener('abort', abort)).catch(() => {})
    const handle = { stdin: child.stdin, stdout: child.stdout, stderr: child.stderr, done,
      terminate: abort, waitForExit: async () => exited }
    handles.push(handle)
    return handle
  }
  const index = new CodexSessionImportIndex({ spawn: launcher, cwd, codexHome: home, allowedRoots: [cwd],
    timeoutMs: 2000, ...options.index })
  t.after(async () => { await index.close(); await rm(root, { recursive: true, force: true }) })
  const add = async (id = 'native-thread-a', changes = {}) => {
    const rollout = path.join(home, 'sessions', `${id}.jsonl`)
    const row = { id, cwd, path: rollout, name: `Thread ${id}`, updatedAt: 100,
      status: { type: 'idle' }, turns: [{ id: 'turn-old', status: 'completed', items: [
        { id: 'u1', type: 'userMessage', content: [{ type: 'text', text: 'Original question' }] },
        { id: 'a1', type: 'agentMessage', text: 'Original answer' },
      ] }], ...changes }
    await writeFile(rollout, [
      { type: 'session_meta', payload: { id, cwd: row.cwd } },
      { type: 'turn_context', payload: { model: 'gpt-fixture', effort: 'high' } },
    ].map(entry => JSON.stringify(entry)).join('\n') + '\n')
    state.threads.push(row)
    await save()
    return row
  }
  await save()
  return { root, cwd, home, file, state, requests, handles, save, launcher, index, add }
}

test('native opaque IDs are not forced to UUID, but paths/options/control input are rejected', () => {
  for (const id of ['native-thread-a', '01abc-def', '11111111-1111-4111-8111-111111111111']) assert.ok(validCodexImportId(id))
  for (const id of ['', '..', '../thread', '-option', 'x/y', 'x\n', 'x'.repeat(201)]) assert.equal(validCodexImportId(id), false)
})

test('bounded paged native listing searches all pages, filters cwd and never activates a Thread', async t => {
  const f = await fixture(t, { peer: { pageSize: 1 } })
  await f.add('a', { updatedAt: 1 })
  await f.add('b', { updatedAt: 3, name: 'Search needle' })
  await f.add('c', { updatedAt: 2 })
  assert.deepEqual((await f.index.list({ limit: 1, offset: 1 })).candidates.map(row => row.nativeSessionId), ['c'])
  const result = await f.index.list({ query: 'NEEDLE', cwd: f.cwd })
  assert.equal(result.total, 1)
  assert.equal(result.candidates[0].updatedAt, 3000)
  const excluded = await f.index.list({ excludeNativeIds: ['b'], limit: 1 })
  assert.equal(excluded.total, 2)
  assert.equal(excluded.candidates[0].nativeSessionId, 'c')
  assert.ok(f.requests.every(row => ['initialize', 'initialized', 'thread/list'].includes(row.method)))
  assert.ok(f.handles.every(handle => handle.stdin.destroyed))
})

test('discovery has explicit resource/cursor failure instead of silent truncation', async t => {
  const f = await fixture(t, { peer: { pageSize: 1 }, index: { maxPages: 1 } })
  await f.add('a'); await f.add('b')
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_LIMIT'))
  const second = new CodexSessionImportIndex({ spawn: f.launcher, cwd: f.cwd, codexHome: f.home, allowedRoots: [f.cwd], maxCandidates: 1 })
  t.after(() => second.close())
  await assert.rejects(second.list(), code('SESSION_IMPORT_LIMIT'))
  await assert.rejects(f.index.list({ offset: -1 }), code('SESSION_IMPORT_QUERY'))
})

test('same-page duplicates and overlapping pages yield unique candidates before search, sort and paging', async t => {
  const f = await fixture(t)
  const a = await f.add('a', { updatedAt: 1 })
  const b = await f.add('b', { updatedAt: 3, name: 'Search needle' })
  const c = await f.add('c', { updatedAt: 2 })
  f.state.listPages = [
    { data: [a, b, a], nextCursor: '1' },
    { data: [b, c, c], nextCursor: null },
  ]
  await f.save()
  const all = await f.index.list()
  assert.equal(all.total, 3)
  assert.deepEqual(all.candidates.map(row => row.nativeSessionId), ['b', 'c', 'a'])
  assert.deepEqual(await f.index.list({ offset: 1, limit: 1 }), { candidates: [all.candidates[1]], total: 3 })
  assert.deepEqual(await f.index.list({ query: 'NEEDLE', cwd: f.cwd }), { candidates: [all.candidates[0]], total: 1 })
  assert.deepEqual(await f.index.list({ excludeNativeIds: ['b'], limit: 1 }), { candidates: [all.candidates[1]], total: 2 })
  assert.ok(f.requests.every(row => ['initialize', 'initialized', 'thread/list'].includes(row.method)))
  assert.equal(f.index.connections.size, 0)
  assert.ok(f.handles.every(handle => handle.stdin.destroyed))
})

test('confirmed duplicate metadata uses newest timestamp and retains any observed active status', async t => {
  const f = await fixture(t)
  const a = await f.add('a', { updatedAt: 1, name: 'Old', status: { type: 'active' } })
  const b = await f.add('b', { updatedAt: 2 })
  f.state.listPages = [
    { data: [a, b], nextCursor: '1' },
    { data: [{ ...a, updatedAt: 3, name: 'Renamed needle', status: { type: 'idle' } }], nextCursor: null },
  ]
  await f.save()
  const result = await f.index.list({ query: 'needle' })
  assert.equal(result.total, 1)
  assert.deepEqual(result.candidates[0], { nativeSessionId: 'a', cwd: f.cwd, title: 'Renamed needle', updatedAt: 3000, running: true })
  f.state.listPages[1].data[0].updatedAt = 'invalid'
  await f.save()
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_PROTOCOL'))
})

test('out-of-scope duplicate locators cannot poison unrelated candidates or hide an in-scope collision', async t => {
  const f = await fixture(t)
  const a = await f.add('a')
  const outside = { ...a, id: 'outside', cwd: f.root }
  f.state.listPages = [
    { data: [outside, a], nextCursor: '1' },
    { data: [{ ...outside, path: path.join(f.home, 'sessions', 'another.jsonl') }], nextCursor: null },
  ]
  await f.save()
  assert.deepEqual((await f.index.list()).candidates.map(row => row.nativeSessionId), ['a'])
  assert.deepEqual((await f.index.list({ cwd: f.cwd })).candidates.map(row => row.nativeSessionId), ['a'])
  // Even a previously excluded/conflicting identity must fail if it later enters scope.
  f.state.listPages.push({ data: [{ ...a, id: 'outside' }], nextCursor: null })
  f.state.listPages[1].nextCursor = '2'
  await f.save()
  await assert.rejects(f.index.list({ query: 'no-match', excludeNativeIds: ['outside'] }), code('SESSION_IMPORT_IDENTITY'))
  f.state.listPages = [
    { data: [a], nextCursor: '1' },
    { data: [{ ...a, cwd: f.root }], nextCursor: null },
  ]
  await f.save()
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_IDENTITY'))
})

test('conflicting cwd/locator and unconfirmed duplicate locators remain identity failures before filtering', async t => {
  const f = await fixture(t)
  const a = await f.add('a')
  const subdir = path.join(f.cwd, 'nested')
  await mkdir(subdir)
  for (const changed of [{ cwd: subdir },
    { path: null }, { path: 'relative.jsonl' }, { path: 42 }]) {
    const original = Object.hasOwn(changed, 'path') && !path.isAbsolute(typeof changed.path === 'string' ? changed.path : '')
      ? { ...a, path: changed.path } : a
    f.state.listPages = [
      { data: [original], nextCursor: '1' },
      { data: [{ ...a, ...changed }], nextCursor: null },
    ]
    await f.save()
    await assert.rejects(f.index.list({ query: 'no-match', excludeNativeIds: ['a'] }), code('SESSION_IMPORT_IDENTITY'))
  }
  assert.equal(f.requests.some(row => ['thread/read', 'thread/start', 'thread/resume', 'turn/start'].includes(row.method)), false)
})

test('advancing empty/duplicate-only pages are scanned fully, but duplicates still consume the raw budget', async t => {
  const f = await fixture(t)
  const a = await f.add('a')
  const b = await f.add('b')
  f.state.listPages = [
    { data: [], nextCursor: '1' }, { data: [a], nextCursor: '2' },
    { data: [a], nextCursor: '3' }, { data: [b], nextCursor: null },
  ]
  await f.save()
  assert.equal((await f.index.list()).total, 2)
  const limited = limits => new CodexSessionImportIndex({ spawn: f.launcher, cwd: f.cwd,
    codexHome: f.home, allowedRoots: [f.cwd], ...limits })
  for (const limits of [{ maxCandidates: 2 }, { maxPages: 3 }]) {
    const index = limited(limits)
    t.after(() => index.close())
    await assert.rejects(index.list(), code('SESSION_IMPORT_LIMIT'))
    assert.equal(index.connections.size, 0)
  }
  f.state.listPages = [{ data: [a], nextCursor: '1' }, { data: [a], nextCursor: '1' }]
  await f.save()
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_CURSOR'))
})

test('resolve preserves exact identity/history/model without manufacturing DSH authorization', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const before = await readFile(row.path, 'utf8')
  const source = await f.index.resolve(row.id)
  assert.deepEqual(source.nativeRef, { harnessId: 'codex', nativeSessionId: row.id, formatVersion: 1 })
  assert.equal(source.reference, row.id)
  assert.deepEqual(source.selection, { provider: 'codex', model: 'gpt-fixture', reasoningEffort: 'high' })
  assert.equal(Object.hasOwn(source, 'storedPermission'), false)
  assert.equal(Object.hasOwn(source, 'permission'), false)
  assert.deepEqual(source.history.map(message => message.text), ['Original question', 'Original answer'])
  assert.equal(await readFile(row.path, 'utf8'), before)
  assert.equal(source.candidate.running, null)
  assert.ok(f.requests.every(row => !['thread/start', 'thread/resume', 'turn/start'].includes(row.method)))
})

test('selected source is isolated to native home and allowed real cwd, never fallback new', async t => {
  const f = await fixture(t)
  const row = await f.add()
  row.path = path.join(f.root, 'outside.jsonl')
  await writeFile(row.path, '{"type":"session_meta","payload":{}}\n')
  await f.save()
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_SCOPE'))
  row.path = path.join(f.home, 'sessions', 'link.jsonl')
  await symlink(path.join(f.root, 'outside.jsonl'), row.path)
  await f.save()
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_SCOPE'))
  row.cwd = f.root; await f.save()
  assert.equal((await f.index.list()).total, 0)
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_SCOPE'))
  assert.equal(f.requests.some(row => row.method === 'thread/start'), false)
})

test('wrong source identity, corrupt/missing rollout and missing config are explicit failures', async t => {
  const f = await fixture(t)
  const row = await f.add()
  await writeFile(row.path, '{"type":"session_meta","payload":{"id":"other"}}\n')
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_IDENTITY'))
  await writeFile(row.path, 'broken\n')
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_CORRUPT'))
  await writeFile(row.path, JSON.stringify({ type: 'session_meta', payload: { id: row.id, cwd: f.cwd } }) + '\n')
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_CONFIGURATION_UNAVAILABLE'))
  await rm(row.path)
  await assert.rejects(f.index.resolve(row.id), code('ENOENT'))
  await assert.rejects(f.index.resolve('missing'), code('SESSION_IMPORT_RPC'))
})

test('active native turn and unsupported history are rejected before Host admission', async t => {
  const f = await fixture(t)
  const row = await f.add('busy', { status: { type: 'active' } })
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_BUSY'))
  row.status.type = 'idle'; row.turns[0].status = 'inProgress'; await f.save()
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_BUSY'))
  row.turns[0].status = 'completed'
  row.turns[0].items[0].content.push({ type: 'image', url: 'private-image' })
  await f.save()
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_HISTORY_UNSUPPORTED'))
})

test('optional prepare accepts unknown external activity without a lease and detects changed source', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const source = await f.index.resolve(row.id)
  assert.equal(source.candidate.running, null)
  assert.deepEqual(await f.index.prepareImport(source), source)
  await appendFile(row.path, '{"type":"event_msg","payload":{"type":"changed"}}\n')
  await assert.rejects(f.index.prepareImport(source), code('SESSION_IMPORT_CHANGED'))
  assert.ok(f.requests.every(row => ['initialize', 'initialized', 'thread/read'].includes(row.method)))
})

test('prepare rejects invalid internal locators before reading and never uses caller paths', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const source = await f.index.resolve(row.id)
  const count = f.handles.length
  for (const changed of [null, { ...source, revision: '' }, { ...source, reference: 'other' },
    { ...source, nativeRef: { ...source.nativeRef, harnessId: 'claude' } },
    { ...source, candidate: { ...source.candidate, nativeSessionId: 'other' } }]) {
    await assert.rejects(f.index.prepareImport(changed), code('SESSION_IMPORT_IDENTITY'))
  }
  assert.equal(f.handles.length, count)
  await assert.rejects(f.index.prepareImport({ ...source, candidate: { ...source.candidate, cwd: f.root } }),
    code('SESSION_IMPORT_CHANGED'))
})

test('prepare rechecks native busy admission without opening a native writer', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const source = await f.index.resolve(row.id)
  row.status.type = 'active'
  await f.save()
  await assert.rejects(f.index.prepareImport(source), code('SESSION_IMPORT_BUSY'))
  row.status.type = 'idle'; row.turns[0].status = 'inProgress'
  await f.save()
  await assert.rejects(f.index.prepareImport(source), code('SESSION_IMPORT_BUSY'))
  assert.equal(f.requests.some(row => ['thread/start', 'thread/resume', 'turn/start'].includes(row.method)), false)
})

test('new import uses trusted workspace-write policy and returns its permission for exact cold resume', async t => {
  const f = await fixture(t)
  const row = await f.add()
  await appendFile(row.path, JSON.stringify({ type: 'turn_context', payload: {
    model: 'gpt-fixture', effort: 'high', sandbox_policy: { type: 'read-only' },
  } }) + '\n')
  const source = await f.index.resolve(row.id)
  const nativeBackend = createCodexBackend({ spawn: input => managedCodexPort(f.launcher(input)),
    inspect: async () => ({ available: true }) })
  const session = Object.freeze({ id: 'trusted-session' })
  const backend = createCodexWorkbenchBackend({ backend: nativeBackend, permissionFor: target => {
    assert.equal(target, session)
    return effectiveDshPermission(target, { resolve: ({ session: actual }) => {
      assert.equal(actual, session)
      return { mode: 'workspace-write' }
    } })
  } })
  let storedPermission
  for (let restart = 0; restart < 2; restart++) {
    // reference is explicit: shared importReference consumption is still CLI-0's integration task.
    const handle = await backend.open({ cwd: source.candidate.cwd, session, storedPermission,
      reference: source.reference, selection: source.selection })
    assert.equal(handle.reference, row.id)
    assert.equal(handle.permission, 'workspace-write')
    storedPermission = handle.permission
    await handle.close()
  }
  const resumes = f.requests.filter(row => row.method === 'thread/resume')
  assert.equal(resumes.length, 2)
  assert.ok(resumes.every(row => row.params.threadId === source.reference &&
    row.params.cwd === f.cwd && row.params.sandbox === 'workspace-write' && row.params.model === source.selection.model))
  assert.equal(f.requests.some(row => ['thread/start', 'turn/start'].includes(row.method)), false)
})

test('native permissive history cannot grant authorization over trusted read-only DSH policy', async t => {
  const f = await fixture(t)
  const row = await f.add()
  await appendFile(row.path, JSON.stringify({ type: 'turn_context', payload: {
    model: 'gpt-fixture', effort: 'high', sandbox_policy: { type: 'danger-full-access' },
    storedPermission: 'workspace-write', permission: 'workspace-write',
  } }) + '\n')
  const source = await f.index.resolve(row.id)
  assert.equal(Object.hasOwn(source, 'storedPermission'), false)
  assert.equal(Object.hasOwn(source.selection, 'permission'), false)
  const session = Object.freeze({ id: 'read-only-session' })
  const nativeBackend = createCodexBackend({ spawn: input => managedCodexPort(f.launcher(input)),
    inspect: async () => ({ available: true }) })
  const backend = createCodexWorkbenchBackend({ backend: nativeBackend, permissionFor: target => {
    assert.equal(target, session)
    return effectiveDshPermission(target, { resolve: () => ({ mode: 'read-only' }) })
  } })
  const handle = await backend.open({ cwd: f.cwd, session, reference: source.reference,
    storedPermission: 'read-only', selection: source.selection })
  assert.equal(handle.permission, 'read-only')
  await handle.close()
  assert.equal(f.requests.find(row => row.method === 'thread/resume').params.sandbox, 'read-only')
})

test('a genuinely saved read-only import cap rejects broader trusted policy before native spawn', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const source = await f.index.resolve(row.id)
  const nativeBackend = createCodexBackend({ spawn: input => managedCodexPort(f.launcher(input)),
    inspect: async () => ({ available: true }) })
  const session = Object.freeze({ id: 'saved-read-only' })
  const backend = createCodexWorkbenchBackend({ backend: nativeBackend, permissionFor: target => {
    assert.equal(target, session)
    return effectiveDshPermission(target, { resolve: () => ({ mode: 'workspace-write' }) })
  } })
  const count = f.handles.length
  await assert.rejects(backend.open({ cwd: f.cwd, session, reference: source.reference,
    storedPermission: 'read-only', selection: source.selection }), code('WORKBENCH_PERMISSION_WIDENING'))
  assert.equal(f.handles.length, count)
  assert.equal(f.requests.some(row => ['thread/resume', 'thread/start', 'turn/start'].includes(row.method)), false)
})

test('cancellation/timeout close real fixture child and reject late reads', async t => {
  const f = await fixture(t, { peer: { hold: 'thread/list' }, index: { timeoutMs: 100 } })
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_TIMEOUT'))
  const abort = new AbortController()
  const read = f.index.list({ signal: abort.signal })
  setTimeout(() => abort.abort(Object.assign(new Error('cancelled'), { code: 'CANCELLED' })), 40)
  await assert.rejects(read, code('CANCELLED'))
  await f.index.close()
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_CLOSED'))
})

test('unconfirmed managed exit retains cleanup handle for retry', async t => {
  const f = await fixture(t)
  await f.add()
  let confirmed = false, waits = 0
  const index = new CodexSessionImportIndex({ spawn: input => {
    const handle = f.launcher(input)
    handle.waitForExit = async () => { waits++; return confirmed }
    return handle
  }, cwd: f.cwd, codexHome: f.home, allowedRoots: [f.cwd] })
  await assert.rejects(index.list(), code('SESSION_IMPORT_CLEANUP'))
  assert.equal(index.connections.size, 1)
  await assert.rejects(index.close(), /cleanup/)
  confirmed = true
  await Promise.all([index.close(), index.close()])
  assert.equal(index.connections.size, 0)
  assert.equal(waits, 3)
})

test('prepare cancellation closes the read child and never hands a late source to the Host', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const source = await f.index.resolve(row.id)
  f.state.hold = 'thread/read'
  await f.save()
  const controller = new AbortController()
  const preparing = f.index.prepareImport(source, { signal: controller.signal })
  setTimeout(() => controller.abort(Object.assign(new Error('cancelled'), { code: 'CANCELLED' })), 50)
  await assert.rejects(preparing, code('CANCELLED'))
  assert.equal(f.index.connections.size, 0)
  assert.ok(f.handles.every(handle => handle.stdin.destroyed))
})

test('closed helper cannot prepare even a previously resolved source', async t => {
  const f = await fixture(t)
  const row = await f.add()
  const source = await f.index.resolve(row.id)
  await f.index.close()
  const count = f.handles.length
  await assert.rejects(f.index.prepareImport(source), code('SESSION_IMPORT_CLOSED'))
  assert.equal(f.handles.length, count)
})

test('preserves native cwd spelling while enforcing its real allowed root', async t => {
  const f = await fixture(t)
  const alias = path.join(f.root, 'workspace-alias')
  await symlink(f.cwd, alias)
  const row = await f.add('alias-thread', { cwd: alias })
  assert.equal((await f.index.resolve(row.id)).candidate.cwd, alias)
  assert.equal((await f.index.list({ cwd: alias })).candidates[0].cwd, alias)
})

test('rejects native history changes between read and final snapshot confirmation', async t => {
  const f = await fixture(t, { peer: { changeOnRead: true } })
  const row = await f.add()
  await assert.rejects(f.index.resolve(row.id), code('SESSION_IMPORT_CHANGED'))
})

test('malformed framing and excessive stderr fail with owned child cleanup', async t => {
  const f = await fixture(t, { peer: { rawReply: 'broken-json\n' } })
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_PROTOCOL'))
  delete f.state.rawReply
  f.state.stderrBytes = 9000
  await f.save()
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_LIMIT'))
  assert.ok(f.handles.every(handle => handle.stdin.destroyed))
})

test('a repeated upstream cursor is an explicit pagination error', async t => {
  const f = await fixture(t, { peer: { loopCursor: true } })
  await f.add()
  await assert.rejects(f.index.list(), code('SESSION_IMPORT_CURSOR'))
})

test('multi-segment native list verifies actual metadata before merging and tolerates removed old segments', async t => {
 const f=await fixture(t)
 const a=await f.add('segmented')
 const segment=path.join(f.home,'sessions','second.jsonl')
 await writeFile(segment,JSON.stringify({type:'session_meta',payload:{id:a.id,cwd:f.cwd}})+'\n')
 f.state.listPages=[{data:[a,{...a,path:segment,updatedAt:120}],nextCursor:'1'},
  {data:[{...a,path:path.join(f.home,'sessions','removed-old-segment.jsonl'),updatedAt:130}],nextCursor:null}]
 await f.save()
 const result=await f.index.list()
 assert.equal(result.total,1)
 assert.equal(result.candidates[0].nativeSessionId,a.id)
 assert.equal(f.requests.some(row=>['thread/resume','thread/start','turn/start'].includes(row.method)),false)
 await writeFile(segment,JSON.stringify({type:'session_meta',payload:{id:'foreign-id',cwd:f.cwd}})+'\n')
 await assert.rejects(f.index.list(),code('SESSION_IMPORT_IDENTITY'))
})

test('missing-only duplicated segment IDs do not block unrelated readable candidates', async t => {
 const f=await fixture(t)
 const a=await f.add('readable')
 const missing={...a,id:'removed',path:path.join(f.home,'sessions','missing-one.jsonl')}
 f.state.listPages=[{data:[a,missing,{...missing,path:path.join(f.home,'sessions','missing-two.jsonl')}],nextCursor:null}]
 await f.save()
 assert.deepEqual((await f.index.list()).candidates.map(row=>row.nativeSessionId),['readable'])
})

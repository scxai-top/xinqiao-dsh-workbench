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
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createVisibleHarnessController } from './visible-controller.js'

function fixture(storageFile, workspaceRegistry) {
  const sessions = new Map()
  const agents = new Map()
  const calls = { create: 0, prompt: 0, contents: [] }
  const controller = {
    async create({ sessionId, cwd, agentPreset }) {
      calls.create++
      sessions.set(sessionId, { header: { cwd, agentPreset }, events: [] })
      agents.set(sessionId, { status: 'idle', whenIdle: async () => {} })
      return { sessionId, agentPreset }
    },
    async prompt({ sessionId, requestId, content }) {
      calls.prompt++
      calls.contents.push(structuredClone(content))
      const stored = sessions.get(sessionId)
      const agent = agents.get(sessionId)
      const turn = stored.events.filter(event => event.type === 'turn/start').length + 1
      const append = (type, data) => stored.events.push({ seq: stored.events.length, type, data })
      agent.status = 'running'
      append('turn/start', { turn })
      append('step/start', { turn, step: 1 })
      append('user/message', { source: { kind: 'user', rpcId: requestId }, content: [{ type: 'text', text: requestId }] })
      return { accepted: true }
    },
    async cancel({ sessionId }) { agents.get(sessionId).status = 'idle' },
  }
  const persistence = {
    async open(id) {
      const stored = sessions.get(id)
      if (!stored) throw new Error(`session/not-found: ${id}`)
      return { header: stored.header, async read() { return { header: stored.header, events: [...stored.events] } }, async close() {} }
    },
  }
  const finish = (id, requestId, text, reason = { kind: 'completed' }) => {
    const stored = sessions.get(id)
    const agent = agents.get(id)
    const user = stored.events.find(event => event.type === 'user/message' && event.data.source.rpcId === requestId)
    const turnStart = [...stored.events].reverse().find(event => event.type === 'turn/start' && event.seq < user.seq)
    const turn = turnStart.data.turn
    stored.events.push({ seq: stored.events.length, type: 'assistant/message', data: { turn, message: { content: [{ type: 'text', text }] } } })
    stored.events.push({ seq: stored.events.length, type: 'turn/end', data: { turn, reason } })
    agent.status = 'idle'
  }
  const parent = { sessionId: 'parent', permission: 'workspace-write' }
  return { controller, persistence, sessions, agents, calls, finish, parent, make: () => createVisibleHarnessController({ sessionController: controller, sessionPersistence: persistence, agents, harnesses: ['claude'], storageFile, workspaceRegistry }) }
}

test('visible sessions deduplicate concurrent create/send and associate each reply with its request', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await Promise.all([
    visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' }),
    visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' }),
  ])
  assert.equal(created[0].hostId, created[1].hostId)
  assert.equal(f.calls.create, 1)
  const id = created[0].hostId
  const first = await Promise.all([
    visible.send(f.parent, id, { requestId: 'one', text: 'first' }),
    visible.send(f.parent, id, { requestId: 'one', text: 'first' }),
  ])
  assert.equal(first[0].duplicate, false)
  assert.equal(first[1].duplicate, false)
  assert.equal(f.calls.prompt, 1)
  f.finish(id, 'one', 'reply one')
  const one = await visible.read(f.parent, id, { requestId: 'one' })
  assert.equal(one.text, 'reply one')
  assert.equal(one.operation.outcome.status, 'completed')
  await visible.send(f.parent, id, { requestId: 'two', text: 'second' })
  f.finish(id, 'two', 'reply two')
  const stillOne = await visible.read(f.parent, id, { requestId: 'one' })
  assert.equal(stillOne.text, 'reply one')
  assert.equal((await visible.read(f.parent, id, { requestId: 'two' })).text, 'reply two')
})

test('visible sends preserve ordered DSH file references and bind them into request deduplication', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'create-files', harness: 'claude', cwd: '/workspace' })
  const files = [
    { attachmentId: 'sha256:first', name: 'one.txt', bytes: 10 },
    { attachmentId: 'sha256:second', name: 'two.txt', bytes: 20 },
  ]
  await visible.send(f.parent, created.hostId, { requestId: 'with-files', text: 'Review the attached files', attachments: files })
  assert.deepEqual(f.calls.contents[0], [
    { type: 'text', text: 'Review the attached files' },
    { type: 'file', attachment: files[0] },
    { type: 'file', attachment: files[1] },
  ])
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'with-files', text: 'Review the attached files' }), /request-conflict/)
  assert.equal(f.calls.prompt, 1)
})

test('visible journal survives controller recreation without storing prompt text', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-visible-'))
  const storageFile = join(directory, 'visible.json')
  try {
    const first = fixture(storageFile)
    const visible = first.make()
    const created = await visible.create(first.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
    await visible.send(first.parent, created.hostId, { requestId: 'one', text: 'private prompt' })
    const raw = await readFile(storageFile, 'utf8')
    assert.equal(raw.includes('private prompt'), false)
    const second = fixture(storageFile)
    second.sessions.set(created.hostId, structuredClone(first.sessions.get(created.hostId)))
    second.agents.set(created.hostId, { status: 'idle', whenIdle: async () => {} })
    const restored = second.make()
    const duplicate = await restored.create(second.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
    assert.equal(duplicate.hostId, created.hostId)
    assert.equal(second.calls.create, 0)
    await assert.rejects(restored.send(second.parent, created.hostId, { requestId: 'one', text: 'changed prompt' }), /request-conflict/)
    assert.equal((await restored.send(second.parent, created.hostId, { requestId: 'one', text: 'private prompt' })).duplicate, true)
    assert.equal(second.calls.prompt, 0)

    const third = fixture(storageFile)
    third.sessions.set(created.hostId, { header: { cwd: '/workspace', agentPreset: 'local-harness/claude' }, events: [] })
    third.agents.set(created.hostId, { status: 'idle', whenIdle: async () => {} })
    await assert.rejects(third.make().send(third.parent, created.hostId, { requestId: 'one', text: 'private prompt' }), /unknown-outcome/)
    assert.equal(third.calls.prompt, 0)
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test('visible controller enforces parent ownership and request conflicts', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
  await assert.rejects(visible.read({ sessionId: 'other' }, created.hostId), /not-owned/)
  await visible.send(f.parent, created.hostId, { requestId: 'one', text: 'first' })
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'one', text: 'different' }), /request-conflict/)
})

test('visible reads never turn an unclosed assistant message into a completed outcome', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
  await visible.send(f.parent, created.hostId, { requestId: 'pending', text: 'work' })
  const stored = f.sessions.get(created.hostId)
  const turn = stored.events.find(event => event.type === 'turn/start').data.turn
  stored.events.push({
    seq: stored.events.length,
    type: 'assistant/message',
    data: { turn, message: { content: [{ type: 'text', text: 'partial result' }] } },
  })
  const result = await visible.read(f.parent, created.hostId, { requestId: 'pending' })
  assert.equal(result.text, 'partial result')
  assert.equal(result.operation.state, 'reserved')
  assert.equal(result.operation.outcome, undefined)
  assert.equal(result.lastOutcome, undefined)
})

test('visible reads classify unrecognized turn endings as unknown, not completed', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
  await visible.send(f.parent, created.hostId, { requestId: 'unknown', text: 'work' })
  f.finish(created.hostId, 'unknown', 'unconfirmed result', { kind: 'stop' })
  const result = await visible.read(f.parent, created.hostId, { requestId: 'unknown' })
  assert.equal(result.state, 'unknown')
  assert.equal(result.operation.state, 'unknown')
  assert.equal(result.operation.outcome.status, 'unknown')
  assert.equal(result.lastOutcome.status, 'unknown')
  assert.equal(result.lastOutcome.status === 'completed', false)
})

test('an already-aborted send does not reserve a prompt or block a later attempt', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
  const cancelled = new AbortController()
  cancelled.abort(new Error('cancelled before admission'))
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'retry', text: 'retry safely', signal: cancelled.signal }), /cancelled before admission/)
  assert.equal(f.calls.prompt, 0)
  await visible.send(f.parent, created.hostId, { requestId: 'retry', text: 'retry safely' })
  assert.equal(f.calls.prompt, 1)
})

test('management reads latest transcript boundaries without executing, reconciling or returning task content', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-visible-management-'))
  const storageFile = join(directory, 'visible.json')
  try {
    const f = fixture(storageFile)
    const visible = f.make()
    const { hostId } = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace', taskName: 'Boundary task' })
    await visible.send(f.parent, hostId, { requestId: 'one', text: 'SECRET-PROMPT' })
    let page = await visible.inspectSessions({ limit: 1 })
    assert.equal(page.items[0].state, 'running')
    const events = f.sessions.get(hostId).events
    events.push({ seq: events.length, type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'SECRET-RESULT completed' }] } } })
    f.agents.get(hostId).status = 'idle'
    assert.equal((await visible.inspectSessions()).items[0].state, 'unknown')
    f.finish(hostId, 'one', 'SECRET-RESULT')
    const before = await readFile(storageFile, 'utf8')
    page = await visible.inspectSessions()
    assert.equal(page.source, 'delegations')
    assert.equal(page.items[0].state, 'completed')
    assert.equal(page.items[0].taskName, 'Boundary task')
    assert.equal(page.items[0].parentId, 'parent')
    assert.equal(page.items[0].readable, true)
    assert.doesNotMatch(JSON.stringify(page), /SECRET|textHash|requestId|outcome|nativeRef/)
    assert.equal(await readFile(storageFile, 'utf8'), before)
    assert.equal(f.calls.create, 1)
    assert.equal(f.calls.prompt, 1)
    await visible.read(f.parent, hostId, { requestId: 'one' })
    await visible.send(f.parent, hostId, { requestId: 'two', text: 'followup' })
    f.finish(hostId, 'two', 'failed', { kind: 'error', error: { code: 'NATIVE', message: 'SECRET' } })
    assert.equal((await visible.inspectSessions()).items[0].state, 'failed')
    await visible.read(f.parent, hostId, { requestId: 'two' })
    await visible.send(f.parent, hostId, { requestId: 'three', text: 'last' })
    f.finish(hostId, 'three', 'cancelled', { kind: 'aborted' })
    assert.equal((await visible.inspectSessions()).items[0].state, 'cancelled')
    events.push({ seq: events.length, type: 'turn/start', data: { turn: 4 } })
    assert.equal((await visible.inspectSessions()).items[0].state, 'unknown')
    events.push({ seq: events.length, type: 'turn/end', data: { turn: 4, reason: { kind: 'completed' } } })
    assert.equal((await visible.inspectSessions()).items[0].state, 'completed')
    f.sessions.delete(hostId)
    page = await visible.inspectSessions()
    assert.equal(page.items[0].state, 'unknown')
    assert.equal(page.items[0].readable, false)
    assert.equal((await visible.inspectSessions({ offset: 1 })).items.length, 0)
    await assert.rejects(visible.inspectSessions({ limit: 1001 }), /invalid-pagination/)
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test('management summary counts restored records without reading transcripts; full pages read only their rows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-visible-summary-'))
  const storageFile = join(directory, 'visible.json')
  try {
    const first = fixture(storageFile)
    const original = first.make()
    for (let i = 0; i < 3; i++) {
      await original.create(first.parent, { requestId: `create-${i}`, harness: 'claude', cwd: '/workspace' })
    }
    const before = await readFile(storageFile, 'utf8')
    const restored = fixture(storageFile)
    let reads = 0
    const open = restored.persistence.open
    restored.persistence.open = async id => { reads++; return open(id) }
    const visible = restored.make()
    assert.deepEqual(await visible.inspectSessions({ summary: true }), {
      items: [], total: 3, nextOffset: null, source: 'delegations',
    })
    assert.equal(reads, 0)
    const page = await visible.inspectSessions({ offset: 1, limit: 1 })
    assert.equal(reads, 1)
    assert.equal(page.items.length, 1)
    assert.equal(page.items[0].state, 'unknown')
    assert.equal(page.items[0].readable, false)
    assert.equal(page.nextOffset, 2)
    await visible.inspectSessions({ summary: true })
    assert.equal(reads, 1)
    assert.equal(restored.calls.create, 0)
    assert.equal(restored.calls.prompt, 0)
    assert.equal(await readFile(storageFile, 'utf8'), before)
    await assert.rejects(visible.inspectSessions({ summary: 'true' }), /invalid-pagination/)
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test('a named child uses the official title API without changing its brief or retry identity', async () => {
  const f = fixture()
  const renamed = []
  f.controller.rename = async request => { renamed.push(request) }
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'named', harness: 'claude', cwd: '/workspace', taskName: '修复路径解析' })
  assert.deepEqual(renamed, [{ sessionId: created.hostId, title: '修复路径解析' }])
  await visible.send(f.parent, created.hostId, { requestId: 'work', text: 'Full brief\nwith all details' })
  assert.equal(f.calls.contents[0][0].text, 'Full brief\nwith all details')
  const duplicate = await visible.create(f.parent, { requestId: 'named', harness: 'claude', cwd: '/workspace', taskName: 'Different display name' })
  assert.equal(duplicate.hostId, created.hostId)
  assert.equal(f.calls.create, 1)
  assert.equal(renamed.length, 1)
})

test('management distinguishes live approval and question waits from stale or settled interactions', async () => {
  const f = fixture()
  const visible = f.make()
  const { hostId } = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
  await visible.send(f.parent, hostId, { requestId: 'one', text: 'SECRET' })
  const events = f.sessions.get(hostId).events
  const append = (type, data) => events.push({ seq: events.length, type, data })
  const state = async () => (await visible.inspectSessions()).items[0].state
  append('tool/call', { turn: 1, name: 'ask_user_question', callId: 'question-one' })
  assert.equal(await state(), 'waiting-answer')
  append('approval/asked', { id: 'approval-one', reason: 'SECRET', toolName: 'Bash' })
  append('approval/asked', { id: 'approval-two', toolName: 'Write' })
  assert.equal(await state(), 'waiting-approval')
  append('approval/decided', { id: 'approval-one', outcome: 'allowed-once' })
  assert.equal(await state(), 'waiting-approval')
  append('approval/decided', { id: 'unrelated', outcome: 'rejected' })
  assert.equal(await state(), 'waiting-approval')
  append('approval/decided', { id: 'approval-two', outcome: 'rejected' })
  assert.equal(await state(), 'waiting-answer')
  append('tool/result', { turn: 1, message: { toolCallId: 'unrelated' } })
  assert.equal(await state(), 'waiting-answer')
  append('tool/result', { turn: 1, message: { toolCallId: 'question-one' } })
  assert.equal(await state(), 'running')
  append('approval/asked', { id: 'stale', toolName: 'Bash' })
  f.agents.get(hostId).status = 'idle'
  assert.equal(await state(), 'unknown')
  f.finish(hostId, 'one', 'done')
  assert.equal(await state(), 'completed')
  await visible.read(f.parent, hostId, { requestId: 'one' })
  await visible.send(f.parent, hostId, { requestId: 'two', text: 'followup' })
  assert.equal(await state(), 'running')
  f.agents.get(hostId).blocked = { message: 'SECRET' }
  assert.equal(await state(), 'failed')
  assert.doesNotMatch(JSON.stringify(await visible.inspectSessions()), /SECRET|approval-one|question-one/)
  assert.equal(f.calls.prompt, 2)
})

test('terminal evidence belongs to the exact durable request; native UNKNOWN stays unknown', async () => {
  const f = fixture()
  const visible = f.make()
  const created = await visible.create(f.parent, { requestId: 'create', harness: 'claude', cwd: '/workspace' })
  await visible.send(f.parent, created.hostId, { requestId: 'one', text: 'work' })
  f.finish(created.hostId, 'one', 'partial', { kind: 'error', error: { code: 'UNKNOWN', message: 'Native acknowledgement lost' } })
  const result = await visible.read(f.parent, created.hostId, { requestId: 'one' })
  assert.equal(result.terminalConfirmed, true)
  assert.equal(result.operation.outcome.status, 'unknown')
  assert.equal(result.operation.outcome.turn, 1)
  assert.ok(Number.isSafeInteger(result.operation.outcome.endSeq))
  f.sessions.get(created.hostId).events.pop()
  const unreadableEnd = await visible.read(f.parent, created.hostId, { requestId: 'one' })
  assert.equal(unreadableEnd.terminalConfirmed, false)
  assert.equal(unreadableEnd.operation.outcome, undefined)
})

test('delegated children inherit only a verified unique Workspace and never send both placement fields', async () => {
  const workspaces = [{ id: 'workspace', path: '/workspace', sessionIds: ['parent'] }]
  const f = fixture(undefined, { list: () => workspaces })
  const requests = []
  const create = f.controller.create
  f.controller.create = async request => { requests.push(request); return create({ ...request, cwd: '/workspace' }) }
  const visible = f.make()
  await visible.create(f.parent, { requestId: 'member', harness: 'claude', cwd: '/workspace' })
  assert.equal(requests[0].workspaceId, 'workspace')
  assert.equal(requests[0].cwd, undefined)
  workspaces.push({ id: 'ambiguous', path: '/workspace', sessionIds: ['parent'] })
  await visible.create(f.parent, { requestId: 'ambiguous', harness: 'claude', cwd: '/workspace' })
  assert.equal(requests[1].workspaceId, undefined)
  assert.equal(requests[1].cwd, '/workspace')
})

test('live admission check fails before reservation; existing results remain readable after CLI removal', async () => {
  const f = fixture();
  let available = false;
  const visible = createVisibleHarnessController({ sessionController: f.controller, sessionPersistence: f.persistence,
    agents: f.agents, harnesses: ['claude'], assertTargetAvailable: async () => {
      if (!available) throw Object.assign(new Error('CLI not ready'), { code: 'CLI_DRIVER_UNAVAILABLE' });
    } });
  const request = { requestId: 'same-create', harness: 'claude', cwd: '/workspace' };
  await assert.rejects(visible.create(f.parent, request), { code: 'CLI_DRIVER_UNAVAILABLE' });
  assert.equal(f.calls.create, 0);
  assert.equal((await visible.inspectSessions({ summary: true })).total, 0);
  available = true;
  const created = await visible.create(f.parent, request);
  await visible.send(f.parent, created.hostId, { requestId: 'one', text: 'question' });
  f.finish(created.hostId, 'one', 'durable reply');
  await visible.read(f.parent, created.hostId, { requestId: 'one' });
  available = false;
  assert.equal((await visible.read(f.parent, created.hostId, { requestId: 'one' })).text, 'durable reply');
  assert.equal((await visible.create(f.parent, request)).hostId, created.hostId);
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'two', text: 'followup' }), { code: 'CLI_DRIVER_UNAVAILABLE' });
  available = true;
  await visible.send(f.parent, created.hostId, { requestId: 'two', text: 'followup' });
  assert.equal(f.calls.prompt, 2);
});

test('concurrent request IDs bind create identity and send payload before asynchronous admission checks', async () => {
  const f = fixture();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const visible = createVisibleHarnessController({ sessionController: f.controller, sessionPersistence: f.persistence,
    agents: f.agents, harnesses: ['claude', 'codex'], assertTargetAvailable: () => gate });
  const first = visible.create(f.parent, { requestId: 'stable', harness: 'claude', cwd: '/workspace' });
  await assert.rejects(visible.create(f.parent, { requestId: 'stable', harness: 'codex', cwd: '/workspace' }), /request-conflict/);
  release();
  const created = await first;
  assert.equal((await visible.create(f.parent, { requestId: 'stable', harness: 'claude', cwd: '/workspace', taskName: 'changed' })).hostId, created.hostId);
  const sending = visible.send(f.parent, created.hostId, { requestId: 'same-send', text: 'original' });
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'same-send', text: 'changed' }), /request-conflict/);
  await sending;
  assert.equal(f.calls.create, 1);
  assert.equal(f.calls.prompt, 1);
});

test('an unknown previous admission blocks new sends rather than allowing another request ID to replay work', async () => {
  const f = fixture(), visible = f.make();
  const created = await visible.create(f.parent, { requestId: 'created', harness: 'claude', cwd: '/workspace' });
  f.controller.prompt = async () => { throw new Error('receipt lost'); };
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'original', text: 'do work' }), /receipt lost/);
  await assert.rejects(visible.send(f.parent, created.hostId, { requestId: 'replacement', text: 'do work' }), /unknown-outcome/);
});

test('latest task status does not reuse a previous successful reply when the newest turn fails or is cancelled without text', async () => {
  const f = fixture(), visible = f.make();
  const child = await visible.create(f.parent, { requestId: 'created', harness: 'claude', cwd: '/workspace' });
  await visible.send(f.parent, child.hostId, { requestId: 'first', text: 'one' });
  f.finish(child.hostId, 'first', 'previous success');
  await visible.read(f.parent, child.hostId, { requestId: 'first' });
  await visible.send(f.parent, child.hostId, { requestId: 'second', text: 'two' });
  assert.equal((await visible.read(f.parent, child.hostId)).text, undefined);
  const events = f.sessions.get(child.hostId).events;
  events.push({ seq: events.length, type: 'turn/end', data: { turn: 2, reason: { kind: 'aborted' } } });
  f.agents.get(child.hostId).status = 'idle';
  const latest = await visible.read(f.parent, child.hostId);
  assert.equal(latest.lastOutcome.status, 'cancelled');
  assert.equal(latest.text, undefined);
  assert.equal((await visible.read(f.parent, child.hostId, { requestId: 'first' })).text, 'previous success');
  assert.equal((await visible.list(f.parent))[0].state, 'cancelled');
});

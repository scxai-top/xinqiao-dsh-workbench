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
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ClaudeSessionImportIndex, claudeProjectsDirectory } from './claude-session-import.mjs'

const roots = []
const sessionId = '11111111-1111-4111-8111-111111111111'

async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-claude-import-')))
  roots.push(root)
  const config = join(root, 'claude-config')
  const project = join(config, 'projects', '-encoded-workspace')
  const cwd = join(root, 'workspace')
  await mkdir(project, { recursive: true })
  await mkdir(cwd)
  const environment = { CLAUDE_CONFIG_DIR: config, HOME: root }
  const save = async (entries, id = sessionId, directory = project) => {
    const file = join(directory, `${id}.jsonl`)
    await mkdir(directory, { recursive: true })
    await writeFile(file, `${entries.map(entry => JSON.stringify(entry)).join('\n')}\n`)
    return file
  }
  const user = (text, uuid = '22222222-2222-4222-8222-222222222222') => ({
    type: 'user', uuid, parentUuid: null, isSidechain: false,
    sessionId, cwd, message: { role: 'user', content: text },
  })
  const assistant = (text, uuid = '33333333-3333-4333-8333-333333333333') => ({
    type: 'assistant', uuid, parentUuid: null, isSidechain: false,
    sessionId, cwd, message: { role: 'assistant', content: [{ type: 'text', text }] },
  })
  return { root, config, project, cwd, environment, save, user, assistant }
}

test.afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

test('resolves Claude config directory and home fallback', () => {
  assert.equal(claudeProjectsDirectory({ HOME: '/tmp/test-home' }), '/tmp/test-home/.claude/projects')
  assert.equal(claudeProjectsDirectory({ HOME: '/tmp/test-home', CLAUDE_CONFIG_DIR: '/tmp/custom-claude' }), '/tmp/custom-claude/projects')
})

test('lists safe metadata and re-resolves the current transcript for import', async () => {
  const f = await fixture()
  const file = await f.save([
    f.user('  First   prompt\nwith spaces  '),
    f.assistant('First answer'),
    f.assistant('Continued answer', '44444444-4444-4444-8444-444444444444'),
    { type: 'custom-title', customTitle: 'Imported title', sessionId },
    { ...f.user('ignored sidechain'), isSidechain: true, uuid: '55555555-5555-4555-8555-555555555555' },
  ])
  const index = new ClaudeSessionImportIndex(f.environment)
  const listed = await index.list()
  assert.equal(listed.length, 1)
  assert.deepEqual({
    ...listed[0],
    candidate: { ...listed[0].candidate, updatedAt: Number.isFinite(listed[0].candidate.updatedAt) ? 'finite' : 'invalid' },
  }, {
    candidate: {
      nativeSessionId: sessionId,
      cwd: f.cwd,
      title: 'Imported title',
      updatedAt: 'finite',
      running: null,
    },
    nativeRef: { harnessId: 'claude', nativeSessionId: sessionId, formatVersion: 1 },
  })
  assert.doesNotMatch(JSON.stringify(listed), /claude-config|jsonl/)

  const imported = await index.resolve(sessionId)
  assert.equal(imported.candidate.cwd, f.cwd)
  assert.equal(imported.nativeRef.nativeSessionId, sessionId)
  assert.deepEqual(imported.history, [
    { role: 'user', text: 'First   prompt\nwith spaces', nativeIds: ['22222222-2222-4222-8222-222222222222'] },
    { role: 'assistant', text: 'First answer\nContinued answer', nativeIds: ['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'] },
  ])
})

test('uses visible text only and skips internal messages, sidechains, wrong identities, and missing workspaces', async () => {
  const f = await fixture()
  const ids = {
    sidechain: '66666666-6666-4666-8666-666666666666',
    wrong: '77777777-7777-4777-8777-777777777777',
    missing: '88888888-8888-4888-8888-888888888888',
  }
  await f.save([
    f.user('visible prompt'),
    { ...f.user('<command-name>/login</command-name>'), uuid: '99999999-9999-4999-8999-999999999999' },
    f.assistant('answer'),
  ])
  await f.save([f.user('wrong identity'), f.assistant('wrong')], ids.wrong)
  await f.save([f.user('missing cwd'), f.assistant('answer')].map(entry => ({ ...entry, cwd: join(f.root, 'missing') })), ids.missing)
  await f.save([f.user('sidechain only'), f.assistant('hidden')].map(entry => ({ ...entry, sessionId: ids.sidechain, isSidechain: true })), ids.sidechain)

  const index = new ClaudeSessionImportIndex(f.environment)
  const listed = await index.list()
  assert.deepEqual(listed.map(item => item.candidate.nativeSessionId), [sessionId])
  assert.equal((await index.resolve(sessionId)).history.some(message => message.text.includes('/login')), false)
  assert.equal(await index.resolve(ids.missing), null)
})

test('ignores invalid or empty transcripts and rejects ambiguous UUIDs', async () => {
  const f = await fixture()
  await f.save([f.user('valid'), f.assistant('answer')])
  await f.save([f.user('ambiguous'), f.assistant('answer')], sessionId, join(f.config, 'projects', '-second'))
  await f.save([{ type: 'user', sessionId: 'not-a-uuid', cwd: f.cwd, message: { role: 'user', content: 'x' } }], 'not-a-uuid')
  await f.save([{ type: 'summary', summary: 'No conversation', sessionId }], 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
  const index = new ClaudeSessionImportIndex(f.environment)
  await assert.rejects(index.list(), /ambiguous/)
  await assert.rejects(index.resolve(sessionId), /ambiguous/)
})

test('returns no source when the selected transcript disappears before import', async () => {
  const f = await fixture()
  const file = await f.save([f.user('prompt'), f.assistant('answer')])
  const index = new ClaudeSessionImportIndex(f.environment)
  assert.equal((await index.list()).length, 1)
  await rm(file)
  assert.equal(await index.resolve(sessionId), null)
})

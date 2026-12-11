/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Keyless bundled-runtime smoke: same native identity across turns and restore; no Codex/model execution. */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HarnessSessions, FileSessionRepository } from './runtime.mjs'
const directory = await mkdtemp(join(tmpdir(), 'native-runtime-bundle-'))
let creates = 0
let resumes = 0
let closed = 0
const native = () => ({
  nativeRef: 'fixture-native-thread',
  source: { provider: 'fixture', model: 'fixture-model' },
  async execute({ text }, emit) { await emit({ type: 'fixture/completed', data: { text } }); return { status: 'completed', text: `result:${text}` } },
  async cancel() {},
  async close() { closed++ },
})
const backend = {
  id: 'fixture',
  async inspect() { return { available: true, detail: 'test-only' } },
  async create() { creates++; return native() },
  async resume(record) { assert.equal(record.nativeRef, 'fixture-native-thread'); resumes++; return native() },
}
let dispose
try {
  let manager = new HarnessSessions(new FileSessionRepository(directory), () => 'fixture-host')
  dispose = manager.register(backend)
  const first = await manager.create({ backendId: 'fixture', requestId: 'create-once', cwd: directory, permission: 'read-only' })
  const duplicate = await manager.create({ backendId: 'fixture', requestId: 'create-once', cwd: directory, permission: 'read-only' })
  assert.equal(first.hostId, duplicate.hostId)
  assert.equal((await manager.send(first.hostId, { text: 'first' })).lastOutcome.text, 'result:first')
  assert.equal((await manager.send(first.hostId, { text: 'follow-up' })).lastOutcome.text, 'result:follow-up')
  await dispose()
  manager = new HarnessSessions(new FileSessionRepository(directory), () => { throw new Error('resume must not mint identity') })
  dispose = manager.register(backend)
  assert.equal((await manager.restore(first.hostId)).nativeRef, first.nativeRef)
  assert.equal((await manager.send(first.hostId, { text: 'after-restore' })).lastOutcome.text, 'result:after-restore')
  await dispose()
  dispose = undefined
  assert.equal(creates, 1)
  assert.equal(resumes, 1)
  assert.equal(closed, 2)
  console.log(JSON.stringify({ ok: true, creates, resumes, closed, modelCalls: 0, sameNativeIdentity: true }))
} finally {
  await dispose?.()
  // directory is exclusively owned by this mkdtemp invocation.
  assert.ok(directory.startsWith(join(tmpdir(), 'native-runtime-bundle-')))
  await rm(directory, { recursive: true, force: true })
}

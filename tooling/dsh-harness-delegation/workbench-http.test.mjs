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
import { createWorkbenchHandler } from './workbench-http.js'

function fixture(principal = 'owner') {
  const calls = []
  const service = {
    async describe(sessionId) { calls.push(['describe', sessionId]); return { session: { id: sessionId } } },
    async identity(sessionId) { calls.push(['identity', sessionId]); return { sessionId, harnessId: 'claude' } },
    async selectModel(input) { calls.push(['selectModel', input]); return { selected: input } },
    async switch(input) { calls.push(['switch', input]); return { sessionId: input.sessionId } },
    async usage(sessionId) {
      calls.push(['usage', sessionId])
      return { harnessId: 'claude', turnsObserved: 1, session: {}, latest: { outputTokens: 12 } }
    },
    async fileChanges(sessionId) {
      calls.push(['fileChanges', sessionId])
      return { sessionId, harnessId: 'codex', turns: [] }
    },
    async fileChange(sessionId, request) {
      calls.push(['fileChange', sessionId, request])
      return { sessionId, harnessId: 'codex', turn: request.turn, fileId: request.fileId, items: [] }
    },
  }
  const ctx = {
    connection: {
      requestRejection: () => undefined,
      admit: () => ({ peer: { principal: { kind: principal } } }),
    },
    localHarnessWorkbench: service,
  }
  return { handler: createWorkbenchHandler(ctx), calls }
}

test('usage view is owner-only, requires one Session ID, and returns the sanitized Host snapshot', async () => {
  const f = fixture()
  const response = await f.handler(new Request('http://localhost/api/local-harness/workbench?sessionId=child-1&view=usage'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), {
    harnessId: 'claude', turnsObserved: 1, session: {}, latest: { outputTokens: 12 },
  })
  assert.deepEqual(f.calls, [['usage', 'child-1']])

  const noSession = await f.handler(new Request('http://localhost/api/local-harness/workbench?view=usage'))
  assert.equal(noSession.status, 400)
  assert.deepEqual(f.calls, [['usage', 'child-1']])

  const nonOwner = fixture('plugin')
  const denied = await nonOwner.handler(new Request('http://localhost/api/local-harness/workbench?sessionId=child-1&view=usage'))
  assert.equal(denied.status, 403)
  assert.deepEqual(nonOwner.calls, [])
})

test('unknown workbench views are rejected without calling the service', async () => {
  const f = fixture()
  const response = await f.handler(new Request('http://localhost/api/local-harness/workbench?sessionId=child-1&view=raw'))
  assert.equal(response.status, 400)
  assert.deepEqual(f.calls, [])
})

test('file change views are owner-only, session-scoped, and validate lazy detail keys', async () => {
  const f = fixture()
  const summary = await f.handler(new Request('http://localhost/api/local-harness/workbench?sessionId=child-1&view=file-changes'))
  assert.equal(summary.status, 200)
  assert.equal(summary.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await summary.json(), { sessionId: 'child-1', harnessId: 'codex', turns: [] })
  const fileId = 'a'.repeat(64)
  const detail = await f.handler(new Request(`http://localhost/api/local-harness/workbench?sessionId=child-1&view=file-change&turn=2&fileId=${fileId}`))
  assert.equal(detail.status, 200)
  assert.deepEqual(await detail.json(), {
    sessionId: 'child-1', harnessId: 'codex', turn: 2, fileId, items: [],
  })
  assert.deepEqual(f.calls, [
    ['fileChanges', 'child-1'],
    ['fileChange', 'child-1', { turn: 2, fileId }],
  ])

  const invalid = await f.handler(new Request('http://localhost/api/local-harness/workbench?sessionId=child-1&view=file-change&turn=0&fileId=no'))
  assert.equal(invalid.status, 400)
  assert.equal(f.calls.length, 2)
  const nonOwner = fixture('plugin')
  const denied = await nonOwner.handler(new Request('http://localhost/api/local-harness/workbench?sessionId=child-1&view=file-changes'))
  assert.equal(denied.status, 403)
  assert.deepEqual(nonOwner.calls, [])
})

test('model selection accepts an explicit Fast tier and still rejects unknown request fields', async () => {
  const f = fixture()
  const response = await f.handler(new Request('http://localhost/api/local-harness/workbench', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'model', sessionId: 'child-1', provider: 'codex', model: 'gpt-test', serviceTier: 'priority' }),
  }))
  assert.equal(response.status, 200)
  assert.deepEqual(f.calls, [
    ['selectModel', { sessionId: 'child-1', provider: 'codex', model: 'gpt-test', serviceTier: 'priority' }],
    ['describe', 'child-1'],
  ])

  const invalid = await f.handler(new Request('http://localhost/api/local-harness/workbench', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'model', sessionId: 'child-1', provider: 'codex', model: 'gpt-test', serviceTier: 'priority', extra: true }),
  }))
  assert.equal(invalid.status, 400)
  assert.equal(f.calls.length, 2)
})

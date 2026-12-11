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
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from './management.js'

const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
const message = (id, date, usage, provider = 'fixture-relay') => ({
  type: 'assistant/message', surfaceOp: 'append', time: Date.parse(`${date}T12:00:00Z`),
  data: { message: { id, source: { kind: 'model', provider, model: 'fixture-model' } }, usage },
})
const known = { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 }

async function fixture(t, events = []) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-management-usage-'))
  const saved = { CODEX_HOME: process.env.CODEX_HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR }
  process.env.CODEX_HOME = join(directory, 'empty-codex')
  process.env.CLAUDE_CONFIG_DIR = join(directory, 'empty-claude')
  const effects = [], routes = new Map(), calls = { list: 0, open: 0, close: 0 }
  const header = { id: 'parent', cwd: '/fixture', title: 'Native parent' }
  const persistence = {
    async list() { calls.list++; return [{ header }] },
    async open(id, mode) {
      calls.open++
      assert.equal(id, 'parent'); assert.equal(mode, 'read')
      return { header, read: async () => ({ events }), close: async () => { calls.close++ } }
    },
  }
  let principal = 'owner'
  apply({
    sessionPersistence: persistence,
    get: key => key === 'localHarnessRuntime' ? { generation: 'fixture', controller: {}, config: { directory } } : undefined,
    effect: callback => { effects.push(callback()) },
    connection: {
      requestRejection: () => undefined,
      admit: () => ({ peer: { principal: { kind: principal } } }),
      fetch: { register: route => { routes.set(route.path, route); return () => {} } },
    },
  })
  const dispose = async () => { await Promise.all(effects.map(cleanup => cleanup())) }
  t.after(async () => {
    await dispose()
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(directory, { recursive: true, force: true })
  })
  const request = (query = '', options = {}) => routes.get('/api/local-harness-usage-statistics')
    .fetch(new Request(`http://localhost/api/local-harness-usage-statistics?range=all&timeZone=UTC${query}`, options))
  return { calls, persistence, request, dispose, deny: () => { principal = 'api' } }
}

test('real management DTO and both exports share exact filters, unknown money and read-only persistence', async t => {
  const f = await fixture(t, [
    message('known', '2026-11-14', known),
    message('unmetered', '2026-11-14', undefined),
    message('older', '2026-11-13', known),
    message('mirror', '2026-11-14', known, 'qwen-code'),
  ])
  const filters = '&harness=deepseek&model=fixture-model&project=%2Ffixture&date=2026-11-14'
  const response = await f.request(filters)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const dto = await response.json()
  assert.equal(dto.contractVersion, '2.1.0')
  assert.deepEqual(dto.coverage.harnesses, ['deepseek', 'codex', 'claude'])
  assert.deepEqual(dto.capabilities.formats, ['json', 'csv', 'cost-csv'])
  assert.deepEqual(dto.capabilities.pricing, { available: false, reason: 'source-unconfigured' })
  assert.deepEqual(dto.pricing, { configured: false, failures: 0, automaticExternalSource: false })
  assert.equal(dto.totals.requests, 2)
  assert.equal(dto.totals.unmeteredRequests, 1)
  assert.equal(dto.totals.inputTokens, 10)
  assert.equal(dto.totals.tokenCountsComplete, false)
  assert.equal(dto.totals.cacheCountsComplete, false)
  assert.equal(dto.totals.cost.amount, null)
  assert.equal(dto.totals.cost.currency, null)
  assert.equal(dto.totals.cost.unknownRequests, 2)
  assert.equal(dto.daily.length, 2)
  assert.deepEqual(dto.filters, { harness: 'deepseek', model: 'fixture-model', project: '/fixture', date: '2026-11-14' })
  const legacy = await f.request(`${filters}&format=csv`)
  assert.match(legacy.headers.get('content-disposition'), /dsh-usage-statistics\.csv/)
  assert.equal(await legacy.text(), 'Date,Harness,Requests,Input tokens,Output tokens,Cached input tokens,Cache write tokens\r\n2026-11-14,deepseek,2,,,,\r\n')
  const extended = await f.request(`${filters}&format=cost-csv`)
  assert.match(extended.headers.get('content-type'), /text\/csv/)
  assert.match(extended.headers.get('content-disposition'), /dsh-usage-costs\.csv/)
  const text = await extended.text()
  assert.equal(text.split('\r\n').length, 3)
  assert.match(text, /"Known subtotals by currency","Cost sources"/)
  assert.match(text, /"2026-11-14","deepseek","2","10","2","1","0","false","false","unknown","","","0","2","0","0","\[\]","\[\]"/)
  assert.doesNotMatch(text, /2026-11-13|mirror/)
  assert.deepEqual(f.calls, { list: 1, open: 1, close: 1 })
})

test('owner admission, strict export validation and already aborted requests never collect', async t => {
  const f = await fixture(t)
  for (const query of ['&format=xml', '&format=cost-csv&format=csv', '&harness=kimi-code', '&date=2026-02-30'])
    assert.equal((await f.request(query)).status, 400)
  const controller = new AbortController()
  controller.abort(Error('private reason'))
  const cancelled = await f.request('', { signal: controller.signal })
  assert.equal(cancelled.status, 499)
  assert.deepEqual(await cancelled.json(), { error: { code: 'cancelled' } })
  f.deny()
  assert.equal((await f.request('&format=cost-csv')).status, 403)
  assert.deepEqual(f.calls, { list: 0, open: 0, close: 0 })
})

test('disconnect cancels only its route waiter; another reader completes the real shared collection', async t => {
  const f = await fixture(t), entered = deferred(), listed = deferred()
  f.persistence.list = () => { f.calls.list++; entered.resolve(); return listed.promise }
  const controller = new AbortController()
  const first = f.request('&refresh=1', { signal: controller.signal })
  await entered.promise
  const second = f.request()
  controller.abort(Error('private disconnected peer'))
  const cancelled = await first
  assert.equal(cancelled.status, 499)
  assert.deepEqual(await cancelled.json(), { error: { code: 'cancelled' } })
  listed.resolve([])
  assert.equal((await second).status, 200)
  assert.equal((await f.request()).status, 200)
  assert.equal(f.calls.list, 1)
})

test('actual collection deadline maps to safe timeout without publishing a late result', async t => {
  const f = await fixture(t), entered = deferred(), listed = deferred(), deadline = new AbortController()
  t.mock.method(AbortSignal, 'timeout', milliseconds => {
    assert.equal(milliseconds, 60000)
    return deadline.signal
  })
  f.persistence.list = () => { entered.resolve(); return listed.promise }
  const pending = f.request()
  await entered.promise
  deadline.abort(new DOMException('private deadline', 'TimeoutError'))
  const response = await pending
  assert.equal(response.status, 504)
  assert.deepEqual(await response.json(), { error: { code: 'timeout' } })
  listed.resolve([])
})

test('management dispose closes the active collection and fences further reads before service creation', async t => {
  const f = await fixture(t), entered = deferred(), listed = deferred()
  f.persistence.list = () => { f.calls.list++; entered.resolve(); return listed.promise }
  const pending = f.request()
  await entered.promise
  await f.dispose()
  const response = await pending
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: { code: 'closed' } })
  listed.resolve([])
  const again = await f.request()
  assert.equal(again.status, 503)
  assert.deepEqual(await again.json(), { error: { code: 'closed' } })
  assert.equal(f.calls.list, 1)
})

test('source failure remains a partial safe DTO, not a complete empty bill', async t => {
  const f = await fixture(t)
  f.persistence.open = async () => { throw Error('private credential or path') }
  const response = await f.request()
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.reading.complete, false)
  assert.equal(result.totals.cost.sourceComplete, false)
  assert.equal(result.totals.cost.amount, null)
  assert.equal(result.totals.cost.status, 'unknown')
  assert.equal(result.failures[0].harness, 'deepseek')
  assert.doesNotMatch(JSON.stringify(result), /private credential/)
})

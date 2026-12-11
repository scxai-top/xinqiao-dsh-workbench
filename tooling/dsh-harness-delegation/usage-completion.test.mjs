/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { setImmediate as tick, setTimeout as delay } from 'node:timers/promises'
import { UsageStatistics, usageStatisticsCostCsv, usageStatisticsCsv, validateUsageStatisticsQuery } from './usage-statistics.mjs'
import { createUsagePriceResolver } from './usage-costs.mjs'
import { abortable } from './usage-lifetime.mjs'
import { jsonRecords } from './usage-source-io.mjs'

const NOW = Date.parse('2026-11-14T12:00:00Z')
const THREAD = '00000000-0000-4000-8000-000000000001'
const known = { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 }
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const event = (id, time = NOW, usage = known, provider = 'fixture-relay') => ({
  type: 'assistant/message', surfaceOp: 'append', time,
  data: { message: { id, source: { kind: 'model', provider, model: 'fixture' } }, usage },
})
const session = (events, id = 'dsh', extra = {}) => ({ header: { id, cwd: '/fixture', ...extra }, events })
const store = (sessions = []) => ({
  list: async () => sessions.map(({ header }) => ({ header })),
  open: async id => ({
    header: sessions.find(value => value.header.id === id).header,
    read: async () => ({ events: sessions.find(value => value.header.id === id).events }),
    close: async () => {},
  }),
})

async function fixture(t, sessions = [], options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'usage-completion-'))
  const stats = new UsageStatistics({ sessionPersistence: store(sessions), environment: { HOME: root },
    now: () => NOW, ...options })
  t.after(async () => { await stats.close(); await rm(root, { recursive: true, force: true }) })
  const source = async (relative, rows) => {
    const file = path.join(root, relative)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, rows.map(value => typeof value === 'string' ? value : JSON.stringify(value)).join('\n') + '\n')
    return file
  }
  return { stats, root, source, get: (query = {}, options) => stats.get({ range: 'all', timeZone: 'UTC', ...query }, options) }
}

const claude = (id, time = NOW, usage = { input_tokens: 10, output_tokens: 2 }) => ({
  type: 'assistant', timestamp: time, sessionId: 'native', cwd: '/fixture',
  message: { id, model: 'fixture', usage },
})
const codexPath = `.codex/sessions/rollout-${THREAD}.jsonl`
const meta = { type: 'session_meta', timestamp: NOW - 1000, payload: { id: THREAD, model_provider: 'fixture-relay' } }
const context = { type: 'turn_context', payload: { turn_id: 't1', model: 'fixture' } }
const row = (type, payload, timestamp = NOW) => ({ type, timestamp, payload })
const count = (input, output, timestamp = NOW, last = { input_tokens: 10, output_tokens: 2 }) =>
  row('event_msg', { type: 'token_count', info: {
    total_token_usage: { input_tokens: input, output_tokens: output }, last_token_usage: last,
  } }, timestamp)
const response = (id, input = 10, output = 2, at = NOW) => row('token_usage_record', {
  response_id: id, session_id: THREAD, usage: { input_tokens: input, output_tokens: output },
}, at)

test('native CLI histories count once while both actual Driver projection markers are excluded', async t => {
  const { source, get } = await fixture(t, [
    session([event('projection', NOW, known, 'codex')]),
    session([event('projection2')], 'legacy-child', { agentPreset: 'local-harness/codex' }),
    session([event('native-parent')], 'parent'),
  ])
  await source(codexPath, [meta, context, response('r1')])
  const result = await get()
  assert.equal(result.totals.requests, 2)
  assert.deepEqual(result.byHarness.map(row => [row.harness, row.requests]).sort(), [['codex', 1], ['deepseek', 1]])
  assert.equal(result.totals.cost.unknownRequests, 2)
})

test('final DSH usage wins over stream snapshots; absent cache counts remain unknown', async t => {
  const final = event('final')
  final.data.stream = [{ chunk: { type: 'usage', usage: { ...known, inputTokens: 999 } } }]
  const streamed = event('streamed')
  delete streamed.data.usage
  streamed.data.stream = [1, 3].map(inputTokens => ({ type: 'usage', usage: { ...known, inputTokens } }))
  const { get } = await fixture(t, [session([final, streamed,
    event('uncached-only', NOW, { inputTokens: 5, outputTokens: 1 }),
    event('unmetered', NOW, null),
  ])])
  const result = await get()
  assert.equal(result.totals.requests, 4)
  assert.equal(result.totals.inputTokens, 18)
  assert.equal(result.totals.outputTokens, 5)
  assert.equal(result.totals.unmeteredRequests, 1)
  assert.equal(result.totals.partialInputRequests, 1)
  assert.equal(result.totals.cacheKnownRequests, 2)
  assert.equal(result.totals.cacheCountsComplete, false)
  assert.equal(result.totals.tokenCountsComplete, false)
  assert.equal(usageStatisticsCsv(result).split('\r\n')[1], '2026-11-14,deepseek,4,,,,')
  assert.match(usageStatisticsCostCsv(result), /"Partial input requests"/)
})

test('legacy cumulative checkpoints use deltas, ignore repeated snapshots, and recognize a reset', async t => {
  const { source, get } = await fixture(t)
  await source(codexPath, [meta, context, count(10, 2), count(10, 2, NOW + 1),
    count(20, 4, NOW + 2), count(3, 1, NOW + 3, { input_tokens: 3, output_tokens: 1 }),
    count(6, 2, NOW + 4, { input_tokens: 3, output_tokens: 1 }),
  ])
  const result = await get()
  assert.equal(result.reading.complete, true)
  assert.equal(result.totals.requests, 4)
  assert.equal(result.totals.inputTokens, 26)
  assert.equal(result.totals.outputTokens, 6)
})

test('response/counter pairing works in either order and is one to one for equal-sized requests', async t => {
  const { source, get } = await fixture(t)
  await source(codexPath, [meta, context, count(10, 2), response('r1'),
    response('r1', 10, 2, NOW + 1), // Updated same response must not claim two checkpoints.
    response('r2', 10, 2, NOW + 2), count(20, 4, NOW + 2), count(30, 6, NOW + 3),
  ])
  const result = await get()
  assert.equal(result.totals.requests, 3)
  assert.equal(result.totals.inputTokens, 30)
})

test('equal-sized requests in different native turns cannot consume each other when pairing', async t => {
  const { source, get } = await fixture(t)
  await source(codexPath, [meta, context, response('r1'),
    { type: 'turn_context', payload: { turn_id: 't2', model: 'fixture' } }, count(10, 2),
  ])
  assert.equal((await get()).totals.requests, 2)
})

test('corrected native message wins across copied files without moving its first date', async t => {
  const { source, get } = await fixture(t)
  await source('.claude/projects/app/b.jsonl', [claude('shared', NOW - 86400000, {
    input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
  })])
  await source('.claude/projects/app/a.jsonl', [claude('shared', NOW, {
    input_tokens: 10, output_tokens: 4, cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
  })])
  const result = await get()
  assert.equal(result.totals.requests, 1)
  assert.equal(result.totals.outputTokens, 4)
  assert.equal(result.daily[0].date, '2026-11-13')
})

test('conflicting equal-timestamp copies count one unknown request instead of choosing a bill', async t => {
  const { source, get } = await fixture(t)
  await source('.claude/projects/app/a.jsonl', [claude('shared')])
  await source('.claude/projects/app/b.jsonl', [claude('shared', NOW, { input_tokens: 20, output_tokens: 2 })])
  const result = await get()
  assert.equal(result.reading.complete, false)
  assert.equal(result.totals.requests, 1)
  assert.equal(result.totals.unmeteredRequests, 1)
  assert.equal(result.totals.inputTokens, 0)
})

test('missing request usage is retained and unsupported native histories are explicitly partial', async t => {
  const { source, get } = await fixture(t)
  await source(codexPath, [meta, context, row('token_usage_record', { response_id: 'missing' }),
    row('compacted', {}), count(100, 20), // Earlier checkpoints are unavailable.
  ])
  const result = await get()
  assert.equal(result.reading.complete, false)
  assert.equal(result.totals.requests, 2)
  assert.equal(result.totals.unmeteredRequests, 1)
  assert.equal(result.totals.cost.amount, null)
})

test('malformed rows remain partial across cached/restarted reads and recover after repair', async t => {
  const { source, get, root, stats } = await fixture(t)
  const file = await source('.claude/projects/app/a.jsonl', [claude('one'), '{"unfinished"'])
  stats.cacheFile = path.join(root, 'cache/native-v2.json')
  const failed = await get()
  assert.equal(failed.totals.requests, 1)
  assert.equal(failed.reading.complete, false)
  assert.equal((await get({}, { refresh: true })).reading.complete, false)
  const restarted = new UsageStatistics({ sessionPersistence: store(), environment: { HOME: root },
    directory: path.dirname(stats.cacheFile), now: () => NOW })
  t.after(() => restarted.close())
  assert.equal((await restarted.get()).reading.complete, false)
  assert.deepEqual(restarted.cached.value.work, { parsed: 0, reused: 1 })
  await writeFile(file, JSON.stringify(claude('one')))
  assert.equal((await get({}, { refresh: true })).reading.complete, true)
  assert.equal(JSON.parse(await readFile(stats.cacheFile, 'utf8')).version, 2)
})

test('DST skipped/repeated hours and nonwhole offsets use local calendar dates; CSV follows selected date', async t => {
  const times = ['2026-03-08T09:30:00Z', '2026-03-08T10:30:00Z',
    '2026-11-01T08:30:00Z', '2026-11-01T09:30:00Z']
  const { get } = await fixture(t, [session(times.map((at, index) => event(`r${index}`, Date.parse(at))))])
  const spring = await get({ timeZone: 'America/Los_Angeles', date: '2026-03-08' })
  assert.deepEqual(spring.hourly.map(row => [row.hour, row.requests]), [[1, 1], [3, 1]])
  assert.equal(spring.totals.requests, 2)
  assert.equal(spring.daily.length, 2)
  assert.equal(usageStatisticsCsv(spring).includes('2026-11-01'), false)
  assert.equal(usageStatisticsCostCsv(spring).includes('2026-11-01'), false)
  const fall = await get({ timeZone: 'America/Los_Angeles', date: '2026-11-01' })
  assert.deepEqual(fall.hourly.map(row => [row.hour, row.requests]), [[1, 2]])
  const nepal = await get({ timeZone: 'Asia/Kathmandu', date: '2026-11-01' })
  assert.deepEqual(nepal.hourly.map(row => [row.hour, row.requests]), [[14, 1], [15, 1]])
  for (const date of ['2026-02-30', '2026-13-01', '2026-00-00']) {
    assert.throws(() => validateUsageStatisticsQuery({ date }), /Invalid usage date/)
  }
})

test('summary and every breakdown share explicit cost facts; unknowns and mixed currencies never yield one amount', async t => {
  const resolveCost = record => record.id === 'unknown' ? null : {
    amount: record.id === 'usd' ? 2 : 3, currency: record.id === 'usd' ? 'USD' : 'CNY',
    kind: 'reported', source: 'fixture/request-receipt',
  }
  const { get } = await fixture(t, [session(['usd', 'cny', 'unknown'].map(id => event(id)))], { resolveCost })
  const result = await get()
  const cost = result.totals.cost
  assert.equal(cost.status, 'mixed-currency')
  assert.equal(cost.complete, false)
  assert.equal(cost.amount, null)
  assert.equal(cost.unknownRequests, 1)
  assert.equal(cost.reportedRequests, 2)
  assert.deepEqual(cost.byCurrency, [{ currency: 'CNY', amount: 3, requests: 1 }, { currency: 'USD', amount: 2, requests: 1 }])
  for (const key of ['byHarness', 'byModel', 'byProject', 'daily', 'hourly', 'sessions']) {
    assert.deepEqual(result[key][0].cost, cost, key)
  }
  const csv = usageStatisticsCostCsv(result)
  assert.match(csv, /mixed-currency/)
  assert.match(csv, /fixture\/request-receipt/)
  assert.equal(usageStatisticsCsv(result).split('\r\n')[0].split(',').length, 7)
})

test('local tariff estimates carry provenance while unconfigured relay cost stays unknown', async t => {
  const tariff = { provider: 'fixture-relay', model: 'fixture', currency: 'USD', source: 'fixture/local-contract',
    effectiveFromMs: NOW - 1000, unitTokens: 1000, input: 1, output: 2 }
  const { get, stats } = await fixture(t, [session([event('known')])])
  assert.equal((await get()).totals.cost.status, 'unknown')
  stats.resolveCost = createUsagePriceResolver([tariff])
  const result = await get()
  assert.equal(result.totals.cost.estimatedRequests, 1)
  assert.equal(result.totals.cost.amount, 0.014)
  assert.equal(result.totals.cost.sources[0].unitTokens, 1000)
  assert.equal(result.totals.cost.sources[0].effectiveFromMs, NOW - 1000)
  assert.equal(result.pricing.automaticExternalSource, false)
  stats.resolveCost = () => { throw new Error('private backend error') }
  const failed = await get()
  assert.equal(failed.totals.cost.status, 'unknown')
  assert.equal(failed.pricing.failures, 1)
  assert.equal(JSON.stringify(failed).includes('private backend error'), false)
})

test('a missing source prevents a complete bill even when every observed request has a cost', async t => {
  const { get } = await fixture(t, [session([event('known')])], {
    environment: { HOME: '/dev/null', CODEX_HOME: '/dev/null', CLAUDE_CONFIG_DIR: '/dev/null' },
    resolveCost: () => ({ amount: 1, currency: 'USD', kind: 'reported', source: 'fixture-receipt' }),
  })
  const result = await get()
  assert.equal(result.reading.complete, false)
  assert.equal(result.totals.cost.status, 'partial')
  assert.equal(result.totals.cost.sourceComplete, false)
  assert.equal(result.totals.cost.amount, null)
  assert.equal(result.totals.cost.unknownRequests, 0)
  assert.equal(result.totals.cost.byCurrency[0].amount, 1)
})

test('unchanged forced refresh retains timezone indexes; appends invalidate them', async t => {
  const { source, get, stats } = await fixture(t)
  const file = await source('.claude/projects/app/a.jsonl', [claude('one')])
  await get()
  const indexed = stats.indexes.get(stats.cached.value).get('UTC')
  await get({}, { refresh: true })
  assert.equal(stats.indexes.get(stats.cached.value).get('UTC'), indexed)
  assert.deepEqual(stats.cached.value.work, { parsed: 0, reused: 1 })
  await appendFile(file, `\n${JSON.stringify(claude('two'))}`)
  assert.equal((await get({}, { refresh: true })).totals.requests, 2)
  assert.notEqual(stats.indexes.get(stats.cached.value).get('UTC'), indexed)
})

test('one caller cancelling its wait does not cancel another single-flight reader', async t => {
  const listed = deferred(), listing = deferred()
  let lists = 0
  const { stats } = await fixture(t, [], { sessionPersistence: {
    list: () => { lists++; listed.resolve(); return listing.promise },
    open: async () => { throw new Error('no sessions') },
  } })
  const controller = new AbortController()
  const cancelled = stats.get({}, { signal: controller.signal })
  const survivor = stats.get()
  await listed.promise
  controller.abort(new Error('caller cancelled'))
  await assert.rejects(cancelled, /caller cancelled/)
  listing.resolve([])
  assert.equal((await survivor).reading.complete, true)
  assert.equal(lists, 1)
})

test('a cancelled sole refresh waiter cannot leave later cached reads or refreshes on the old source generation', async t => {
  const entered = deferred(), release = deferred()
  let blocked = false, lists = 0
  const { stats, source, get } = await fixture(t, [], { sessionPersistence: {
    list: () => {
      lists++
      if (!blocked) return Promise.resolve([])
      entered.resolve()
      return release.promise
    },
    open: async () => { throw new Error('no DSH sessions') },
  } })
  t.after(() => release.resolve([]))
  const file = await source('.claude/projects/app/a.jsonl', [claude('one')])
  assert.equal((await get()).totals.requests, 1)
  const oldIndexed = stats.indexes.get(stats.cached.value).get('UTC')
  await appendFile(file, JSON.stringify(claude('two')) + '\n')
  blocked = true
  const controller = new AbortController()
  const waiter = get({}, { refresh: true, signal: controller.signal })
  await entered.promise
  const collection = stats.reading
  controller.abort(new Error('page closed'))
  await assert.rejects(waiter, /page closed/)
  release.resolve([])
  await collection
  blocked = false
  assert.equal((await get()).totals.requests, 2)
  assert.equal(lists, 2, 'cached reads use the successfully published waiter-free collection')
  const newIndexed = stats.indexes.get(stats.cached.value).get('UTC')
  assert.notEqual(newIndexed, oldIndexed)
  assert.equal((await get({}, { refresh: true })).totals.requests, 2)
  assert.deepEqual(stats.cached.value.work, { parsed: 0, reused: 1 })
  assert.equal(stats.indexes.get(stats.cached.value).get('UTC'), newIndexed)
  assert.equal((await get()).totals.requests, 2)
})

test('timeout or close during cache persistence cannot publish a late snapshot or reuse a mismatched generation', async t => {
  for (const reason of ['timeout', 'close']) {
    const entered = deferred(), release = deferred()
    const { stats, source, get } = await fixture(t, [], { readTimeoutMs: 150 })
    const file = await source('.claude/projects/app/a.jsonl', [claude('one')])
    assert.equal((await get()).totals.requests, 1)
    const previous = stats.cached
    await appendFile(file, JSON.stringify(claude('two')) + '\n')
    const persist = stats.persistCache.bind(stats)
    // Hold the async persistence boundary after the staged source maps are committed.
    stats.persistCache = () => { entered.resolve(); return release.promise }
    const pending = get({}, { refresh: true })
    await entered.promise
    const rejection = assert.rejects(pending, reason === 'timeout' ? { name: 'TimeoutError' } : { code: 'USAGE_CLOSED' })
    if (reason === 'timeout') await Promise.all([rejection, delay(200)])
    else {
      const closing = stats.close()
      release.resolve()
      await closing
      await rejection
    }
    assert.equal(stats.cached, previous)
    release.resolve()
    const collecting = stats.reading
    await collecting?.catch(() => {})
    await tick()
    assert.equal(stats.cached, previous, 'aborted collection never publishes after persistence returns')
    if (reason === 'timeout') {
      stats.persistCache = persist
      assert.equal((await get({}, { refresh: true })).totals.requests, 2)
      assert.deepEqual(stats.cached.value.work, { parsed: 0, reused: 1 })
      assert.equal((await get()).totals.requests, 2)
    }
  }
})

test('timeout/close drain late open cleanup without late publication or losing a later retry', async t => {
  const opened = deferred(), opening = deferred()
  let closes = 0, late = true
  const persistence = {
    list: async () => [{ header: { id: 'late' } }],
    open: () => { opened.resolve(); return late ? opening.promise : {
      header: { id: 'late' }, read: async () => ({ events: [event('fresh')] }), close: async () => {},
    } },
  }
  const { stats } = await fixture(t, [], { sessionPersistence: persistence, readTimeoutMs: 30 })
  const timed = stats.get()
  await opened.promise
  // Keep the event loop alive for AbortSignal.timeout's unref timer.
  await Promise.all([assert.rejects(timed, { name: 'TimeoutError' }), delay(50)])
  assert.equal(stats.cached, null)
  assert.equal(stats.dshSources.size, 0)
  late = false
  assert.equal((await stats.get()).totals.requests, 1)
  const snapshot = stats.cached
  opening.resolve({ close: async () => { closes++ } })
  await tick()
  assert.equal(closes, 1)
  assert.equal(stats.cached, snapshot)
  await stats.close()
  await assert.rejects(stats.get(), { code: 'USAGE_CLOSED' })
})

test('close interrupts an uncooperative read or close and drains a late read rejection', async t => {
  for (const stage of ['read', 'close']) {
    const entered = deferred(), hanging = deferred()
    const { stats } = await fixture(t, [], { sessionPersistence: {
      list: async () => [{ header: { id: 'one' } }],
      open: async () => ({ header: { id: 'one' },
        read: () => stage === 'read' ? (entered.resolve(), hanging.promise) : { events: [] },
        close: () => stage === 'close' ? (entered.resolve(), hanging.promise) : undefined,
      }),
    } })
    const pending = stats.get()
    await entered.promise
    const rejected = assert.rejects(pending, { code: 'USAGE_CLOSED' })
    await stats.close()
    await rejected
    hanging.reject(new Error('late fixture failure'))
    await tick()
    assert.equal(stats.cached, null)
  }
})

test('read-handle close failure is partial and not pinned under a successful revision', async t => {
  const persistence = {
    list: async () => [{ header: { id: 'one' }, revision: 'r1' }],
    stat: async () => ({ revision: 'r1' }),
    open: async () => ({ header: { id: 'one' }, read: async () => ({ events: [event('one')] }),
      close: async () => { throw new Error('close fixture') } }),
  }
  const { get, stats } = await fixture(t, [], { sessionPersistence: persistence })
  const result = await get()
  assert.equal(result.totals.requests, 1)
  assert.equal(result.reading.complete, false)
  assert.equal(stats.dshSources.size, 0)
  assert.equal(JSON.stringify(result).includes('close fixture'), false)
})

test('native streaming JSON reader observes cancellation between records', async t => {
  const { source } = await fixture(t)
  const file = await source('rows.jsonl', Array.from({ length: 1000 }, (_, index) => ({ index })))
  const controller = new AbortController()
  const reading = jsonRecords(file, undefined, { signal: controller.signal })
  assert.equal((await reading.next()).value.index, 0)
  controller.abort(new Error('stop native read'))
  await assert.rejects(Array.fromAsync(reading), /stop native read/)
})

test('cancelled late cleanup drains synchronous errors as well as rejected promises', async () => {
  for (const cleanup of [() => { throw new Error('synchronous cleanup') },
    async () => { throw new Error('asynchronous cleanup') }]) {
    const controller = new AbortController(), late = deferred()
    const pending = abortable(late.promise, controller.signal, cleanup)
    controller.abort(new Error('cancelled'))
    await assert.rejects(pending, /cancelled/)
    late.resolve({})
    await tick()
  }
})

test('unsafe integer totals are unavailable rather than rounded precise-looking counts', async t => {
  const { get } = await fixture(t, [session([
    event('one', NOW, { ...known, inputTokens: Number.MAX_SAFE_INTEGER - 2, outputTokens: 1 }),
    event('two'),
  ])])
  const result = await get()
  assert.equal(result.totals.inputTokens, null)
  assert.equal(result.totals.totalTokens, null)
  assert.equal(result.totals.tokenCountsComplete, false)
  assert.equal(result.totals.outputTokens, 3)
})

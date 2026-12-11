/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { appendFile, mkdtemp, mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { zstdCompressSync } from 'node:zlib'
import { UsageStatistics, usageStatisticsCsv } from './usage-statistics.mjs'
import { jsonRecords, sourceStamp } from './usage-source-io.mjs'

const NOW = Date.parse('2026-11-09T12:00:00.000Z')
const THREAD = '00000000-0000-4000-8000-000000000001'
let home

test.beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), 'dsh-usage-statistics-'))
})

test.afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

function dshEvent(id, at, usage, model = 'deepseek-v4-pro') {
  return {
    type: 'assistant/message',
    surfaceOp: 'append',
    time: at,
    data: {
      message: { id, role: 'assistant', source: { kind: 'model', provider: 'deepseek-official', model } },
      usage,
      stream: [],
    },
  }
}

function persistence(sessions = []) {
  const opened = []
  return {
    opened,
    async list() {
      return sessions.map(({ header }) => ({ header }))
    },
    async open(id, mode) {
      assert.equal(mode, 'read')
      const session = sessions.find(({ header }) => header.id === id)
      if (!session) throw new Error('missing session')
      opened.push(id)
      return {
        header: session.header,
        async read() { return { events: session.events } },
        async close() {},
      }
    },
  }
}

function statistics(sessionPersistence, environment = {}, now = NOW) {
  return new UsageStatistics({
    sessionPersistence,
    environment: { ...environment, HOME: environment.HOME ?? home },
    now: () => now,
  })
}

test('reads DSH request usage and uses persisted user content for the session title', async () => {
  const sessionPersistence = persistence([{
    header: { id: 'dsh-session-1', cwd: '/work/dsh' },
    events: [
      { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '  Fix the login flow  ' }] } },
      dshEvent('message-1', NOW, {
        inputTokens: 107,
        outputTokens: 32,
        cacheReadTokens: 7,
        cacheWriteTokens: 4,
        reasoningTokens: 12,
      }),
      dshEvent('message-no-usage', NOW + 1, undefined),
      { type: 'assistant/message', surfaceOp: 'append', time: NOW + 2, data: { message: { id: 'tool', source: { kind: 'tool' } }, usage: { inputTokens: 1, outputTokens: 1 } } },
    ],
  }])
  const result = await statistics(sessionPersistence).get({ range: 'all', timeZone: 'UTC' })
  assert.equal(result.reading.complete, true)
  assert.equal(result.totals.requests, 2)
  assert.equal(result.totals.unmeteredRequests, 1)
  assert.equal(result.totals.tokenCountsComplete, false)
  assert.equal(result.totals.inputTokens, 118)
  assert.equal(result.totals.cachedInputTokens, 7)
  assert.equal(result.totals.cacheWriteInputTokens, 4)
  assert.equal(result.totals.outputTokens, 32)
  assert.equal(result.totals.reasoningOutputTokens, 12)
  assert.deepEqual(result.sessions.map(({ title, project }) => [title, project]), [['Fix the login flow', '/work/dsh']])
})

test('reads native Codex and Claude histories without estimating cost', async () => {
  const codexHome = path.join(home, '.codex')
  const rolloutDirectory = path.join(codexHome, 'sessions', '2026', '11', '09')
  const claudeHome = path.join(home, '.claude')
  const claudeProject = path.join(claudeHome, 'projects', '-work-app')
  await mkdir(rolloutDirectory, { recursive: true })
  await mkdir(claudeProject, { recursive: true })
  const codexRows = [
    { type: 'session_meta', timestamp: new Date(NOW).toISOString(), payload: { id: THREAD, cwd: '/work/codex' } },
    { type: 'turn_context', timestamp: new Date(NOW).toISOString(), payload: { model: 'codex-test-model', turn_id: 'turn-1' } },
    { type: 'response_item', timestamp: new Date(NOW).toISOString(), payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Review the migration' }] } },
    { type: 'token_usage_record', timestamp: new Date(NOW).toISOString(), payload: { session_id: THREAD, response_id: 'response-1', usage: { input_tokens: 100, cached_input_tokens: 40, cache_write_input_tokens: 5, output_tokens: 20, reasoning_output_tokens: 7 } } },
  ]
  await writeFile(path.join(rolloutDirectory, `rollout-2026-11-09T12-00-00-${THREAD}.jsonl`), codexRows.map(JSON.stringify).join('\n'))
  const claudeAssistant = (timestamp, output) => JSON.stringify({
    type: 'assistant',
    timestamp,
    sessionId: 'claude-session-1',
    cwd: '/work/claude',
    message: {
      id: 'claude-message-1',
      model: 'claude-sonnet-test',
      usage: { input_tokens: 10, cache_read_input_tokens: 20, cache_creation_input_tokens: 5, output_tokens: output },
    },
  })
  await writeFile(path.join(claudeProject, 'claude-session-1.jsonl'), [
    JSON.stringify({ type: 'user', message: { content: 'Build the settings view' } }),
    claudeAssistant(new Date(NOW - 1000).toISOString(), 8),
    claudeAssistant(new Date(NOW).toISOString(), 8),
  ].join('\n'))

  const result = await statistics(persistence(), {
    CODEX_HOME: codexHome,
    CLAUDE_CONFIG_DIR: claudeHome,
  }).get({ range: 'all', timeZone: 'UTC' })
  assert.equal(result.reading.complete, true)
  assert.deepEqual(result.byHarness.map(({ harness, requests }) => [harness, requests]).sort(), [
    ['claude', 1],
    ['codex', 1],
  ])
  assert.equal(result.totals.requests, 2)
  assert.equal(result.totals.inputTokens, 135)
  assert.equal(result.totals.outputTokens, 28)
  assert.equal(result.sessions.find(({ harness }) => harness === 'codex')?.title, 'Review the migration')
  assert.equal(result.sessions.find(({ harness }) => harness === 'claude')?.title, 'Build the settings view')
  assert.equal(Object.hasOwn(result.totals, 'costUsd'), false)
})

test('deduplicates copied DSH requests and applies date, Harness, model and project filters', async () => {
  const first = {
    header: { id: 'dsh-parent', cwd: '/work/app' },
    events: [
      dshEvent('shared-request', Date.parse('2026-11-08T02:00:00.000Z'), { inputTokens: 10, outputTokens: 2, cacheReadTokens: 2, cacheWriteTokens: 0 }),
      dshEvent('new-request', Date.parse('2026-11-09T01:00:00.000Z'), { inputTokens: 20, outputTokens: 4, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    ],
  }
  const fork = {
    header: { id: 'dsh-fork', cwd: '/work/app' },
    events: [dshEvent('shared-request', Date.parse('2026-11-08T02:00:00.000Z'), { inputTokens: 10, outputTokens: 2, cacheReadTokens: 2, cacheWriteTokens: 0 })],
  }
  const result = await statistics(persistence([first, fork])).get({
    range: '7d',
    timeZone: 'Asia/Taipei',
    date: '2026-11-09',
    harness: 'deepseek',
    model: 'deepseek-v4-pro',
    project: '/work/app',
  })
  assert.equal(result.totals.requests, 1)
  assert.equal(result.totals.inputTokens, 20)
  assert.deepEqual(result.byHarness.map(({ harness, requests }) => [harness, requests]), [['deepseek', 1]])
  assert.deepEqual(result.byModel.map(({ model, requests }) => [model, requests]), [['deepseek-v4-pro', 1]])
  assert.deepEqual(result.byProject.map(({ project, requests }) => [project, requests]), [['/work/app', 1]])
  assert.deepEqual(result.hourly.map(({ requests }) => requests), [1])
  assert.deepEqual(result.sessions.map(({ sessionId, requests }) => [sessionId, requests]), [['dsh-parent', 1]])
  assert.deepEqual(result.daily.map(({ date }) => date), ['2026-11-08', '2026-11-09'])
})

test('date selection narrows totals and rankings but keeps the range trend intact', async () => {
  const sessions = [{
    header: { id: 'dsh-session', cwd: '/work/trend' },
    events: [
      dshEvent('yesterday', Date.parse('2026-11-08T10:00:00.000Z'), { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }),
      dshEvent('today', Date.parse('2026-11-09T10:00:00.000Z'), { inputTokens: 2, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    ],
  }]
  const result = await statistics(persistence(sessions)).get({
    range: '7d',
    timeZone: 'UTC',
    date: '2026-11-08',
  })
  assert.equal(result.totals.requests, 1)
  assert.equal(result.filters.date, '2026-11-08')
  assert.deepEqual(result.byHarness.map(({ requests }) => requests), [1])
  assert.deepEqual(result.sessions.map(({ requests }) => requests), [1])
  assert.deepEqual(result.daily.map(({ date, requests }) => [date, requests]), [
    ['2026-11-08', 1],
    ['2026-11-09', 1],
  ])
  assert.equal((await statistics(persistence(sessions)).get({
    range: 'today',
    timeZone: 'UTC',
    date: '2026-11-01',
  })).filters.date, null)
})

test('reports source read progress without subtracting directory-list failures', async () => {
  const result = await statistics(persistence(), {
    CODEX_HOME: '/dev/null',
    CLAUDE_CONFIG_DIR: '/dev/null',
  }).get({ range: 'all', timeZone: 'UTC' })
  assert.deepEqual(result.reading, { sources: 0, read: 0, complete: false })
  assert.equal(result.failures.length, 2)
})

test('exports the daily series as escaped CSV', async () => {
  const result = await statistics(persistence([{
    header: { id: 'dsh-session', cwd: '/work/app' },
    events: [dshEvent('one', NOW, { inputTokens: 2, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 })],
  }])).get({ range: 'today', timeZone: 'UTC' })
  assert.equal(usageStatisticsCsv(result), [
    'Date,Harness,Requests,Input tokens,Output tokens,Cached input tokens,Cache write tokens',
    '2026-11-09,deepseek,1,2,1,0,0',
    '',
  ].join('\r\n'))
})

async function claudeSource(name = 'session') {
  const directory = path.join(home, '.claude', 'projects', 'app')
  await mkdir(directory, { recursive: true })
  const file = path.join(directory, `${name}.jsonl`)
  const row = id => `${JSON.stringify({
    type: 'assistant', timestamp: NOW, sessionId: name,
    message: { id, model: 'claude-test', usage: { input_tokens: 10, output_tokens: 2 } },
  })}\n`
  await writeFile(file, row(name))
  return { file, row }
}

test('refresh reuses native parses but notices appends, replacement, deletion and new sources', async () => {
  const { file, row } = await claudeSource()
  const stats = statistics(persistence())
  assert.equal((await stats.get()).totals.requests, 1)
  assert.deepEqual(stats.cached.value.work, { parsed: 1, reused: 0 })
  const parsed = stats.nativeSources.get(file).entries
  await stats.get({}, { refresh: true })
  assert.deepEqual(stats.cached.value.work, { parsed: 0, reused: 1 })
  assert.equal(stats.nativeSources.get(file).entries, parsed)
  await appendFile(file, row('second'))
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 2)
  assert.deepEqual(stats.cached.value.work, { parsed: 1, reused: 0 })
  await writeFile(`${file}.replacement`, row('replacement'))
  await rename(`${file}.replacement`, file)
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 1)
  await claudeSource('new')
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 2)
  await rm(file)
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 1)
  assert.equal(stats.nativeSources.has(file), false)
})

test('disk cache survives restart, ignores corrupt data and never masks a changed unreadable source', async () => {
  const { file } = await claudeSource()
  const options = { sessionPersistence: persistence(), environment: { HOME: home }, directory: path.join(home, 'cache'), now: () => NOW }
  const first = new UsageStatistics(options)
  const expected = await first.get({ timeZone: 'UTC' })
  const restarted = new UsageStatistics(options)
  assert.deepEqual((await restarted.get({ timeZone: 'UTC' })).totals, expected.totals)
  assert.deepEqual(restarted.cached.value.work, { parsed: 0, reused: 1 })
  await rm(file)
  await mkdir(file)
  const failed = await restarted.get({}, { refresh: true })
  assert.equal(failed.totals.requests, 0)
  assert.equal(restarted.nativeSources.has(file), false)
  await rm(file, { recursive: true })
  await claudeSource()
  await writeFile(first.cacheFile, '{broken')
  const rebuilt = new UsageStatistics(options)
  assert.equal((await rebuilt.get()).totals.requests, 1)
  assert.deepEqual(rebuilt.cached.value.work, { parsed: 1, reused: 0 })
  assert.equal(JSON.parse(await readFile(first.cacheFile, 'utf8')).version, 2)
})

test('native source read failures discard cached success and recover on the next refresh', async () => {
  const directory = path.join(home, '.codex', 'sessions')
  await mkdir(directory, { recursive: true })
  const file = path.join(directory, `rollout-${THREAD}.jsonl.zst`)
  const rows = [
    { type: 'session_meta', payload: { id: THREAD } },
    { type: 'token_usage_record', timestamp: NOW, payload: { response_id: 'one', usage: { input_tokens: 1, output_tokens: 2 } } },
  ].map(JSON.stringify).join('\n')
  const bytes = zstdCompressSync(Buffer.from(rows))
  await writeFile(file, bytes)
  const stats = statistics(persistence())
  assert.equal((await stats.get()).totals.requests, 1)
  await writeFile(file, bytes.subarray(0, bytes.length - 2))
  const failed = await stats.get({}, { refresh: true })
  assert.equal(failed.totals.requests, 0)
  assert.deepEqual(failed.reading, { sources: 1, read: 0, complete: false })
  assert.equal(stats.nativeSources.has(file), false)
  await writeFile(file, bytes)
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 1)
})

test('DSH revisions reuse only stable reads within the same persistence instance', async () => {
  const sessions = [{
    header: { id: 'dsh', cwd: '/work' },
    events: [dshEvent('one', NOW, { inputTokens: 1, outputTokens: 1 })],
  }]
  const store = persistence(sessions)
  let revision = '1'
  store.list = async () => sessions.map(({ header }) => ({ header, revision }))
  store.stat = async id => ({ header: sessions.find(value => value.header.id === id)?.header, revision })
  const stats = statistics(store)
  await stats.get()
  await stats.get({}, { refresh: true })
  assert.equal(store.opened.length, 1)
  sessions[0].events.push(dshEvent('two', NOW, { inputTokens: 2, outputTokens: 1 }))
  revision = '2'
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 2)
  assert.equal(store.opened.length, 2)
  const second = statistics(store)
  await second.get()
  assert.equal(store.opened.length, 3)
  sessions.length = 0
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 0)
  assert.equal(stats.dshSources.size, 0)
})

test('unversioned DSH storage stays fresh and concurrent requests share one collection', async () => {
  const sessions = [{ header: { id: 'one' }, events: [] }]
  const store = persistence(sessions)
  const stats = statistics(store)
  await Promise.all([stats.get(), stats.get({ harness: 'deepseek' }), stats.get({}, { refresh: true })])
  assert.equal(store.opened.length, 1)
  sessions[0].events.push(dshEvent('new', NOW, { inputTokens: 1, outputTokens: 1 }))
  assert.equal((await stats.get({}, { refresh: true })).totals.requests, 1)
  assert.equal(store.opened.length, 2)
})

test('timezone indexes are reused across filters, bounded and replaced with refreshed data', async () => {
  const sessions = [{ header: { id: 'one' }, events: [dshEvent('one', NOW, { inputTokens: 1, outputTokens: 1 })] }]
  const stats = statistics(persistence(sessions))
  await stats.get({ timeZone: 'UTC' })
  const snapshot = stats.cached.value
  const indexed = stats.indexes.get(snapshot).get('UTC')
  await stats.get({ timeZone: 'UTC', harness: 'deepseek' })
  assert.equal(stats.indexes.get(snapshot).get('UTC'), indexed)
  await stats.get({ timeZone: 'Asia/Taipei' })
  await stats.get({ timeZone: 'America/New_York' })
  assert.equal(stats.indexes.get(snapshot).size, 2)
  sessions[0].events.push(dshEvent('two', NOW, { inputTokens: 1, outputTokens: 1 }))
  assert.equal((await stats.get({ timeZone: 'UTC' }, { refresh: true })).totals.requests, 2)
  assert.notEqual(stats.indexes.get(stats.cached.value).get('UTC'), indexed)
})

test('streamed JSONL preserves UTF-8, CRLF, malformed tails and concatenated zstd frames', async () => {
  const file = path.join(home, 'rows.jsonl')
  const value = { text: `${'x'.repeat(65520)}中文😀`, type: 'user' }
  const bytes = Buffer.from(`${JSON.stringify(value)}\r\n{}\n[1]\nbroken\n{"end":true}`)
  await writeFile(file, bytes)
  const read = async source => Array.fromAsync(jsonRecords(source))
  const expected = [value, {}, { end: true }]
  assert.deepEqual(await read(file), expected)
  const split = bytes.indexOf(Buffer.from('中文')) + 1
  const skip = Buffer.alloc(11)
  skip.writeUInt32LE(0x184d2a50)
  skip.writeUInt32LE(3, 4)
  await writeFile(`${file}.zst`, Buffer.concat([
    zstdCompressSync(bytes.subarray(0, split)), skip, zstdCompressSync(bytes.subarray(split)),
  ]))
  assert.deepEqual(await read(`${file}.zst`), expected)
})

test('a source changed mid-stream is rejected rather than cached under an old stamp', async () => {
  const file = path.join(home, 'rows.jsonl')
  await writeFile(file, '{"one":1}\n{"two":2}\n')
  const stamp = await sourceStamp(file)
  const rows = jsonRecords(file, stamp)
  assert.deepEqual((await rows.next()).value, { one: 1 })
  await appendFile(file, '{"three":3}\n')
  await assert.rejects(Array.fromAsync(rows), { code: 'SOURCE_CHANGED' })
  await assert.rejects(Array.fromAsync(jsonRecords(file, stamp)), { code: 'SOURCE_CHANGED' })
})

test('streams native usage past 256 MiB and caches the complete result', async () => {
  const directory = path.join(home, '.codex', 'sessions')
  await mkdir(directory, { recursive: true })
  const file = path.join(directory, `rollout-${THREAD}.jsonl`)
  const handle = await open(file, 'w')
  try {
    await handle.write(`${JSON.stringify({ type: 'session_meta', payload: { id: THREAD } })}\n`)
    const padding = `${' '.repeat(1024 * 1024 - 3)}{}\n`
    for (let i = 0; i < 257; i++) await handle.write(padding)
    await handle.write(JSON.stringify({ type: 'token_usage_record', timestamp: NOW,
      payload: { response_id: 'after-large-history', usage: { input_tokens: 10, output_tokens: 2 } } }))
  } finally { await handle.close() }
  const collector = statistics(persistence())
  const result = await collector.get()
  assert.equal(result.reading.complete, true)
  assert.deepEqual(result.failures, [])
  assert.equal(result.totals.requests, 1)
  assert.equal(result.totals.totalTokens, 12)
  assert.equal((await collector.get({ refresh: true })).totals.totalTokens, 12)
  await assert.rejects(sourceStamp(directory), /regular file/)
})

test('Codex response/legacy matching preserves optional bucket semantics and the time window', async () => {
  const directory = path.join(home, '.codex', 'sessions')
  await mkdir(directory, { recursive: true })
  const usage = { input_tokens: 10, output_tokens: 2 }
  const row = (type, payload, time = NOW - 100_000) => JSON.stringify({ type, timestamp: time, payload })
  let cumulativeInput = 0, cumulativeOutput = 0
  const legacy = (time, last = usage) => {
    cumulativeInput += last.input_tokens
    cumulativeOutput += last.output_tokens
    return row('event_msg', {
      type: 'token_count', info: { last_token_usage: last,
        total_token_usage: { input_tokens: cumulativeInput, output_tokens: cumulativeOutput } },
    }, time)
  }
  await writeFile(path.join(directory, `rollout-${THREAD}.jsonl`), [
    row('session_meta', { id: THREAD }),
    row('turn_context', { model: 'test' }),
    row('token_usage_record', { response_id: 'one', usage: { ...usage, cached_input_tokens: 5 } }),
    legacy(NOW - 100_000, { ...usage, cached_input_tokens: 4 }), // Explicit conflict.
    legacy(NOW - 40_000), // Exact 60s boundary, missing optional counts still matches.
    legacy(NOW - 39_999), // Outside the matching window.
  ].join('\n'))
  const result = await statistics(persistence()).get()
  assert.equal(result.totals.requests, 3)
  assert.equal(result.totals.inputTokens, 30)
})

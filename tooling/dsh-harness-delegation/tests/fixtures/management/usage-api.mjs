/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { apply } from '../../../management.js'

// Real management route/collector; all native history and DSH persistence are isolated test inputs.
export async function createUsageApi(output) {
  await mkdir(output, { recursive: true })
  const directory = await mkdtemp(join(output, 'usage-owner-'))
  const saved = { CODEX_HOME: process.env.CODEX_HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR }
  process.env.CODEX_HOME = join(directory, 'codex')
  process.env.CLAUDE_CONFIG_DIR = join(directory, 'claude')
  const now = Date.now(), timestamp = new Date(now).toISOString()
  const routes = new Map(), cleanups = [], pending = new Set(), audit = []
  const calls = { list: 0, open: 0, close: 0 }
  const event = (id, usage, provider = 'fixture-provider') => ({
    type: 'assistant/message', surfaceOp: 'append', time: now,
    data: { message: { id, source: { kind: 'model', provider, model: 'fixture-model' } }, ...(usage ? { usage } : {}) },
  })
  const known = { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 }
  const histories = [
    { header: { id: 'fixture-parent', cwd: '/fixture/project', title: 'Isolated DeepSeek parent' },
      events: [event('known', known), event('unmetered'), event('partial', { inputTokens: 5, outputTokens: 1 }),
        event('qwen-mirror', known, 'qwen-code'), event('kimi-mirror', known, 'kimi-code')] },
    { header: { id: 'fixture-overflow', cwd: '/fixture/project', title: 'Synthetic overflow boundary' },
      events: [event('huge-1', { ...known, inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 0 }),
        event('huge-2', { ...known, inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 0 })] },
    { header: { id: 'fixture-unreadable', cwd: '/fixture/project', title: 'Isolated unreadable source' } },
  ]
  let failing = true, gate = null
  const persistence = {
    async list() { calls.list++; if (gate) await gate; return histories.map(({ header }) => ({ header })) },
    async open(id, mode) {
      if (mode !== 'read') throw Error('Usage fixture only permits read mode')
      calls.open++
      if (id === 'fixture-unreadable' && failing) throw Error('private-fixture-path-not-for-ui')
      const history = histories.find(row => row.header.id === id)
      return { header: history.header, read: async () => ({ events: history.events ?? [] }), close: async () => { calls.close++ } }
    },
  }
  const source = async (path, rows) => {
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, `${rows.map(row => JSON.stringify(row)).join('\n')}\n`)
  }
  const nativeId = '00000000-0000-4000-8000-000000000001'
  await source(join(process.env.CODEX_HOME, 'sessions', `rollout-${nativeId}.jsonl`), [
    { type: 'session_meta', timestamp, payload: { id: nativeId, cwd: '/fixture/project', model_provider: 'fixture-provider' } },
    { type: 'turn_context', timestamp, payload: { model: 'fixture-model' } },
    { type: 'token_usage_record', timestamp, payload: { response_id: 'fixture-response', session_id: nativeId,
      usage: { input_tokens: 20, output_tokens: 3, cached_input_tokens: 0, cache_creation_input_tokens: 0 } } },
  ])
  await source(join(process.env.CLAUDE_CONFIG_DIR, 'projects', 'fixture', 'history.jsonl'), [
    { type: 'assistant', timestamp, sessionId: nativeId, cwd: '/fixture/project',
      message: { id: 'fixture-claude', model: 'fixture-model',
        usage: { input_tokens: 30, output_tokens: 4, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } },
  ])
  apply({
    sessionPersistence: persistence,
    get: key => key === 'localHarnessRuntime' ? { generation: 'fixture', controller: {}, config: { directory } } : undefined,
    effect(fn) { cleanups.push(fn()) },
    connection: { requestRejection() {}, admit: () => ({ peer: { principal: { kind: 'owner' } } }),
      fetch: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } } },
  })
  return {
    directory, calls, audit,
    setFailure(value) { failing = value },
    delayReads(promise) { gate = promise },
    fetch(request) {
      const url = new URL(request.url)
      audit.push({ method: request.method, path: url.pathname, query: url.search })
      const route = routes.get(url.pathname)
      const task = Promise.resolve(route ? route.fetch(request) : Response.json({ error: { code: 'fixture-unavailable' } }, { status: 503 }))
      pending.add(task)
      task.finally(() => pending.delete(task)).catch(() => {})
      return task
    },
    async settled() { while (pending.size) await Promise.allSettled([...pending]) },
    async close() {
      await Promise.all(cleanups.map(cleanup => cleanup?.()))
      await Promise.allSettled([...pending])
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
      await rm(directory, { recursive: true, force: true })
    },
  }
}

// Display-only money fixture; never passed into the production collector as a price provider.
export function withCostFixture(data, status = 'partial') {
  const sources = [
    { source: 'Isolated receipt fixture', kind: 'reported', currency: 'USD' },
    { source: 'Isolated tariff fixture', kind: 'estimated', currency: status === 'mixed-currency' ? 'EUR' : 'USD',
      provider: 'fixture-provider', model: 'fixture-model', unitTokens: 1000000,
      effectiveFromMs: Date.parse('2026-01-01T00:00:00Z'), effectiveToMs: Date.parse('2027-01-01T00:00:00Z') },
  ]
  const amount = status === 'complete' ? 0 : status === 'overflow' ? null : 0.00000000125
  const cost = { status, complete: ['complete', 'mixed-currency'].includes(status), sourceComplete: true,
    amount: status === 'complete' ? amount : null, currency: status === 'complete' ? 'USD' : null,
    knownRequests: 2, unknownRequests: status === 'partial' ? 1 : 0, reportedRequests: 1, estimatedRequests: 1,
    byCurrency: [{ currency: 'USD', amount, requests: status === 'mixed-currency' ? 1 : 2 },
      ...(status === 'mixed-currency' ? [{ currency: 'EUR', amount: 2.5, requests: 1 }] : [])],
    sources, sourcesTruncated: false }
  const enrich = row => {
    const unknownRequests = status === 'partial' ? Math.min(1, row.requests) : 0
    const knownRequests = row.requests - unknownRequests
    const reportedRequests = Math.min(1, knownRequests), estimatedRequests = knownRequests - reportedRequests
    return { ...row, unmeteredRequests: row.unmeteredRequests ?? 0, partialInputRequests: row.partialInputRequests ?? 0,
      tokenCountsComplete: row.tokenCountsComplete ?? true, cacheCountsComplete: row.cacheCountsComplete ?? true,
      cost: { ...cost, knownRequests, unknownRequests, reportedRequests, estimatedRequests,
        byCurrency: cost.byCurrency.map((currency, index) => ({ ...currency,
          requests: cost.byCurrency.length === 1 ? knownRequests : index === 0 ? reportedRequests : estimatedRequests })) } }
  }
  return { ...data, contractVersion: '2.1.0',
    reading: { ...data.reading, read: data.reading.sources, complete: true }, failures: [],
    coverage: { scope: 'local-history', harnesses: ['deepseek', 'codex', 'claude'],
      excludedMirrorHarnesses: ['codex', 'claude', 'qwen-code', 'kimi-code'] },
    capabilities: { formats: ['json', 'csv', 'cost-csv'], pricing: { available: false, reason: 'source-unconfigured' } },
    pricing: { configured: true, failures: 0, automaticExternalSource: false },
    totals: enrich(data.totals), ...Object.fromEntries(['daily', 'hourly', 'byHarness', 'byModel', 'byProject', 'sessions']
      .map(key => [key, data[key].map(enrich)])) }
}

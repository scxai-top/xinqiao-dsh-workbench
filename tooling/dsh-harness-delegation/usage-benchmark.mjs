import assert from 'node:assert/strict'
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { UsageStatistics } from './usage-statistics.mjs'

// Synthetic histories only; never reads the invoking user's native CLI homes.
const output = path.resolve(process.argv[2])
const root = await mkdtemp(path.join(path.dirname(output), 'usage-benchmark-'))
const directory = path.join(root, '.claude/projects/fixture')
await mkdir(directory, { recursive: true })
const at = Date.parse('2026-11-14T12:00:00Z')
const row = (file, index) => `${JSON.stringify({ type: 'assistant', timestamp: at,
  sessionId: `s-${file}`, cwd: '/fixture', message: { id: `request-${file}-${index}`, model: 'fixture',
    usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 } } })}\n`
for (let file = 0; file < 200; file++) {
  await writeFile(path.join(directory, `${file}.jsonl`), Array.from({ length: 20 }, (_, i) => row(file, i)).join(''))
}
const stats = new UsageStatistics({ sessionPersistence: { list: async () => [], open: async () => { throw Error('No DSH fixture'); } },
  environment: { HOME: root }, now: () => at })
const stages = []
const measure = async (name, query = {}, options = {}) => {
  const before = process.memoryUsage(), start = performance.now()
  const value = await stats.get({ range: 'all', timeZone: 'UTC', ...query }, options)
  stages.push({ name, elapsedMs: performance.now() - start, memoryBefore: before,
    memoryAfter: process.memoryUsage(), requests: value.totals.requests, work: stats.cached.value.work })
  return value
}
try {
  assert.equal((await measure('cold')).totals.requests, 4000)
  await measure('hot-refresh', {}, { refresh: true })
  await measure('filter', { model: 'fixture', project: '/fixture' })
  await appendFile(path.join(directory, '0.jsonl'), row(0, 20))
  assert.equal((await measure('one-file-increment', {}, { refresh: true })).totals.requests, 4001)
  const report = { sample: { files: 200, initialRequests: 4000, appendedRequests: 1 }, node: process.version,
    memory: 'process.memoryUsage bytes; point-in-time rss/heap, not peak or another process', stages }
  await writeFile(output, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally { await stats.close?.(); await rm(root, { recursive: true, force: true }) }

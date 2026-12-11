// Controlled native-protocol peer. Never invokes Codex or a model.
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'

let reads = 0
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const request = JSON.parse(line)
  if (request.id === undefined) continue
  const fixture = JSON.parse(await readFile(process.env.DSH_IMPORT_FIXTURE, 'utf8'))
  if (fixture.hold === request.method) continue
  if (fixture.rawReply) { process.stdout.write(fixture.rawReply); continue }
  if (fixture.stderrBytes && request.method === 'initialize') process.stderr.write('x'.repeat(fixture.stderrBytes))
  let result
  if (request.method === 'initialize') result = { userAgent: 'controlled-codex-history-peer' }
  else if (request.method === 'thread/list') {
    const start = Number(request.params.cursor ?? 0)
    if (fixture.listPages) result = fixture.listPages[start]
    else {
      const rows = fixture.threads.filter(row => !request.params.cwd || request.params.cwd.includes(row.cwd))
      const count = fixture.pageSize ?? request.params.limit
      result = { data: rows.slice(start, start + count), nextCursor:
        fixture.loopCursor ? 'loop' : start + count < rows.length ? String(start + count) : null }
    }
  } else if (request.method === 'thread/read' || request.method === 'thread/resume') {
    const thread = fixture.threads.find(row => row.id === request.params.threadId)
    if (!thread) {
      process.stdout.write(`${JSON.stringify({ id: request.id, error: { code: -32001, message: 'not found' } })}\n`)
      continue
    }
    reads++
    result = { thread: fixture.changeOnRead && reads > 1 ? { ...thread, name: 'Changed during read' } : thread,
      model: 'gpt-fixture', modelProvider: 'openai' }
  } else {
    process.stdout.write(`${JSON.stringify({ id: request.id, error: { code: -32601, message: 'unsupported' } })}\n`)
    continue
  }
  const wire = `${JSON.stringify({ id: request.id, result })}\n`
  // Split frames to exercise incremental transport parsing.
  process.stdout.write(wire.slice(0, 7))
  process.stdout.write(wire.slice(7))
}

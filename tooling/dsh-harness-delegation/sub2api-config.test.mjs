import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSub2apiConfigStore, DEFAULT_SUB2API_RESOURCE } from './sub2api-config.js'

test('Sub2API config store defaults safely and changes with an optimistic revision', async t => {
 const directory = await mkdtemp(join(tmpdir(), 'dsh-sub2api-config-'))
 t.after(() => rm(directory, { recursive: true, force: true }))
 const store = createSub2apiConfigStore(directory)
 const first = await store.read()
 assert.deepEqual(first.settings, { resourceUrl: DEFAULT_SUB2API_RESOURCE, clientName: 'DSH Sub2API account' })
 assert.match(first.revision, /^[a-f0-9]{64}$/)
 const next = await store.change(first.revision, { resourceUrl: 'https://relay.example.com/api/v1/mcp' })
 assert.equal(next.settings.resourceUrl, 'https://relay.example.com/api/v1/mcp')
 assert.equal((await store.read()).settings.resourceUrl, 'https://relay.example.com/api/v1/mcp')
 await assert.rejects(store.change(first.revision, { clientName: 'stale' }), { managementCode: 'conflict' })
 const raw = await readFile(join(directory, 'preferences', 'sub2api.json'), 'utf8')
 assert.doesNotMatch(raw, /token|secret/i)
})

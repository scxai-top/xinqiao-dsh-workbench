import test from 'node:test'
import assert from 'node:assert/strict'
import { sessionImportSources } from './harness-session-import.mjs'

test('sources come only from actual registered capabilities, retaining legacy Claude', () => {
  const capability = { listCandidates() {}, resolveCandidate() {} }
  const adapters = new Map([
    ['claude', { id: 'claude', name: 'Claude Code', sessionImport: capability }],
    ['codex', { id: 'codex', name: 'Codex', sessionImport: { ...capability, available: false } }],
    ['kimi-code', { id: 'kimi-code', sessionImport: { listCandidates() {} } }],
    ['qwen-code', { id: 'qwen-code' }],
  ])
  assert.deepEqual(sessionImportSources(adapters), { harnesses: [{ harnessId: 'claude', name: 'Claude Code' }] })
  adapters.get('codex').sessionImport.available = true
  assert.deepEqual(sessionImportSources(adapters).harnesses.map(row => row.harnessId), ['claude', 'codex'])
})

test('duplicate and invalid source identity fail instead of combining sources', () => {
  const adapter = { id: 'codex', sessionImport: { listCandidates() {}, resolveCandidate() {} } }
  assert.throws(() => sessionImportSources([adapter, adapter]), /duplicate/)
  assert.throws(() => sessionImportSources([{ ...adapter, id: '../path' }]), /Invalid/)
})

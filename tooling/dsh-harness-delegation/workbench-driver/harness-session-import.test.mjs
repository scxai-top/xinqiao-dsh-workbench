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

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

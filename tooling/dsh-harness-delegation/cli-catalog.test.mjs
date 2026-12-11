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
import { CLI_CATALOG, publicCli, executionTargets, normalizeCliConfig, withCliArgv, mergeCliConfig } from './cli-catalog.js'
import { resolveConfig } from './host-helpers.js'

test('zero, two and four directory projections expose serializable facts without trusted launch commands',()=>{
 for(const count of [0,2,4]){
  const data=CLI_CATALOG.slice(0,count).map(publicCli)
  assert.equal(new Set(data.map(row=>row.id)).size,count)
  const json=JSON.stringify(data)
  assert.deepEqual(JSON.parse(json),data)
  assert.doesNotMatch(json,/versionPattern|minimumVersion|legacyKey|packageName|"argv"/)
 }
 assert.deepEqual(CLI_CATALOG.slice(0,2).map(row=>[row.id,row.presetId]),[['codex','local-harness/codex'],['claude','local-harness/claude']])
 const gemini=CLI_CATALOG.find(row=>row.id==='gemini-cli')
 assert.deepEqual([gemini.name,gemini.command,gemini.adapter,gemini.verificationStatus],['Gemini CLI','gemini','generic-stdio','pending'])
 assert.equal(publicCli(gemini).verificationStatus,'pending')
 for(const row of CLI_CATALOG.filter(row=>row.implemented)) {
  assert.equal(row.implemented,true)
  assert.equal(row.capabilities.directChat,true)
  if(publicCli(row).iconDataUrl)assert.match(publicCli(row).iconDataUrl,/^data:image\/(?:svg\+xml,|png;base64,)/)
 }
 const catalogOnly=['deepseek-harness']
 assert.deepEqual(CLI_CATALOG.filter(row=>!row.implemented).map(row=>row.id),catalogOnly)
 for(const row of CLI_CATALOG.filter(row=>!row.implemented)) {
  assert.equal(row.capabilities.directChat,false)
  assert.equal(publicCli(row).installation.kind,'manual')
  assert.match(publicCli(row).iconDataUrl,/^data:image\/(?:svg\+xml,|png;base64,)/)
 }
 for(const row of CLI_CATALOG.filter(row=>row.adapter==='generic-stdio')) {
  assert.equal(row.capabilities.tools,false)
  assert.equal(row.capabilities.approvals,false)
  assert.equal(row.capabilities.questions,false)
 }
 assert.deepEqual(executionTargets({argv:['codex'],claudeArgv:['claude']}),['codex','claude'])
 assert.deepEqual(executionTargets({cli:{codex:{argv:['codex'],enabled:false},'qwen-code':{argv:['qwen']}}}),['qwen-code'])
 assert.deepEqual(executionTargets({cli:{'qwen-code':{argv:['qwen'],enabled:false},'kimi-code':{argv:['kimi']}}}),['kimi-code'])
})
test('ConfigEditor layers preserve per-CLI inherited fields and explicit current legacy choices',()=>{
 const inherited={argv:['codex'],claudeArgv:['claude'],cli:{claude:{argv:['/inherited/claude'],enabled:false},'qwen-code':{enabled:false,custom:'keep'}}}
 const raw={maxListItems:50,argv:['/current/codex','--tail'],cli:{'qwen-code':{extra:'keep'}}}
 const merged=mergeCliConfig(inherited,raw)
 assert.deepEqual(merged.cli.claude,inherited.cli.claude)
 assert.deepEqual(merged.cli['qwen-code'],{enabled:false,custom:'keep',extra:'keep'})
 assert.deepEqual(merged.cli.codex.argv,raw.argv)
 assert.equal(raw.cli.claude,undefined)
})

test('configuration migration preserves old launcher choice, unknown fields and canonical per-ID selection',()=>{
 const old={argv:['custom-codex','--existing'],claudeArgv:['custom-claude'],unknown:{keep:true},
  cli:{'future-cli':{argv:['future'],custom:3},claude:{unknown:'preserved'}}}
 const saved=structuredClone(old)
 const migrated=normalizeCliConfig(old)
 assert.deepEqual(old,saved)
 assert.deepEqual(migrated.cli.codex.argv,old.argv)
 assert.deepEqual(migrated.cli.claude,{unknown:'preserved',argv:old.claudeArgv})
 const edited=withCliArgv(migrated,'claude',['new-claude'])
 assert.deepEqual(edited.cli['future-cli'],old.cli['future-cli'])
 assert.equal(edited.cli.claude.unknown,'preserved')
 assert.deepEqual(edited.unknown,old.unknown)
 assert.deepEqual(edited.claudeArgv,['new-claude'])
 assert.deepEqual(normalizeCliConfig({...old,cli:{codex:{argv:['canonical']}}}).argv,['canonical'])
 assert.throws(()=>normalizeCliConfig({...old,cli:null}),TypeError)
})

test('every implemented CLI is shipped with exactly one matching DSH child conversation preset', async () => {
 const {readFile}=await import('node:fs/promises')
 const patch=await readFile(new URL('./cordis.patch.yml',import.meta.url),'utf8')
 const presets=[...patch.matchAll(/^\s+id: (local-harness\/[^\s]+)$/gmu)].map(match=>match[1])
 assert.equal(new Set(presets).size,presets.length,'duplicate preset IDs')
 assert.deepEqual(presets.sort(),CLI_CATALOG.filter(row=>row.implemented).map(row=>row.presetId).sort())
})

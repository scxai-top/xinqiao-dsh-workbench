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
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Readable} from 'node:stream'
import {brotliCompressSync} from 'node:zlib'
import {CLI_CATALOG,withCliArgv} from './cli-catalog.js'
import {createConnectionManager,publicConnection} from './connection-manager.js'

for(const layout of ['hoisted','isolated'])test(`Grok CLI optional binary installs without lifecycle scripts in pnpm ${layout} layout`,async t=>{
 const home=await mkdtemp(join(tmpdir(),'grok environment '));t.after(()=>rm(home,{recursive:true,force:true}))
 const bytes=Buffer.from('fixture Grok native binary'),calls=[],urls=[]
 const config={directory:join(home,'plugin'),cli:{grok:{argv:['grok']}}}
 const subprocess={
  async resolveExecutable(path){if(path===process.execPath||path.startsWith(config.directory))return path;throw Error('missing')},
  spawn(spec){
   calls.push(spec);let output='';let work=Promise.resolve()
   if(spec.argv.includes('add')){
    const publicRoot=join(spec.cwd,'node_modules/@xai-official/grok'),root=layout==='isolated'?join(spec.cwd,'node_modules/.pnpm/grok@1.2.3/node_modules/@xai-official/grok'):publicRoot,optional=layout==='isolated'?join(spec.cwd,'node_modules/.pnpm/grok-native@1.2.3/node_modules/@xai-official/grok-darwin-arm64'):join(spec.cwd,'node_modules/@xai-official/grok-darwin-arm64')
    work=(async()=>{
     await mkdir(join(root,'bin'),{recursive:true});await mkdir(join(optional,'bin'),{recursive:true})
     if(layout==='isolated'){await mkdir(join(spec.cwd,'node_modules/@xai-official'),{recursive:true});await symlink(root,publicRoot,process.platform==='win32'?'junction':'dir');await symlink(optional,join(root,'../grok-darwin-arm64'),process.platform==='win32'?'junction':'dir')}
     await writeFile(join(root,'package.json'),JSON.stringify({name:'@xai-official/grok',version:'1.2.3',bin:{grok:'bin/grok'}}))
     await writeFile(join(root,'bin/grok'),'#!/usr/bin/env node\n')
     await writeFile(join(optional,'package.json'),JSON.stringify({name:'@xai-official/grok-darwin-arm64',version:'1.2.3'}))
     await writeFile(join(optional,'bin/grok.br'),brotliCompressSync(bytes))
    })()
   }else if(spec.argv[0]===process.execPath)output='v24.0.0'
   else output='grok 1.2.3'
   return {stdout:Readable.from([output]),done:work.then(()=>({exitCode:0})),terminate(){},waitForExit:async()=>{await work;return true}}
  },
 }
 const manager=createConnectionManager({home,env:{PATH:''},platform:'darwin',arch:'arm64',execPath:process.execPath,subprocess,
  profileContext:{packageManager:{command:process.execPath,args:['/fixture/pnpm.mjs'],env:{}}},
  fetch:async url=>{urls.push(url);return Response.json({name:'@xai-official/grok',version:'1.2.3'})}})
 const before=publicConnection(await manager.detect('grok',config))
 assert.equal(before.catalog.name,'Grok CLI');assert.equal(before.actions.install.available,true)
 const installed=await manager.install('grok',config)
 assert.deepEqual(await readFile(installed.argv[0]),bytes)
 assert.match(installed.argv[0],/candidate-[^/]+\/managed-bin\/grok$/)
 const install=calls.find(call=>call.argv.includes('add'))
 assert.ok(install.argv.includes('@xai-official/grok@1.2.3'))
 assert.ok(install.argv.includes('--ignore-scripts'));assert.ok(!install.argv.includes('-g'))
 assert.equal(install.shell,undefined)
 const selected=withCliArgv(config,'grok',installed.argv),view=await manager.detect('grok',selected)
 assert.equal(view.status,'configured');assert.equal(view.installationKind,'managed');assert.equal(view.authentication,'not-checked')
 assert.deepEqual(config.cli.grok.argv,['grok'])
 assert.ok(urls.every(url=>url.startsWith('https://registry.npmjs.org/')))
})

test('download recipes distinguish automatic packages from manual desktop and Python environments',()=>{
 for(const id of ['codex','claude','grok','gemini-cli','qwen-code','kimi-code','pi','omp','opencode','codebuddy','copilot','qoder','qoder-cn','kiro-cli','cursor-cli','devin','antigravity']){
  const row=CLI_CATALOG.find(row=>row.id===id)
  assert.equal(row.implemented,true,id)
  assert.ok(['npm','native','binary'].includes(row.installation.kind),id)
 }
 for(const id of ['hermes','workbuddy','zcode'])assert.equal(CLI_CATALOG.find(row=>row.id===id).installation.kind,'manual')
})

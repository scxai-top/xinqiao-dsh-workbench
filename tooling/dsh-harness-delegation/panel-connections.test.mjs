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
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConnectionManager, publicConnection } from './connection-manager.js'
import { withCliArgv } from './cli-catalog.js'

async function fixture(t,id) {
 const home=await mkdtemp(join(tmpdir(),'panel-install-'))
 t.after(()=>rm(home,{recursive:true,force:true}))
 const calls=[],urls=[],bytes=Buffer.from('offline native executable'),phases=[]
 const f={home,calls,urls,phases,latest:'2.6.2',failed:false,badChecksum:false,wrongVersion:false,gate:null}
 const config={directory:join(home,'profile/data/plugin'),cli:{[id]:{argv:[`/missing/${id}`]}}}
 const subprocess={
  async resolveExecutable(value) {if(value===process.execPath||value.startsWith(config.directory))return value;throw Error('missing')},
  spawn(spec) {
   calls.push(spec)
   let output='',work=Promise.resolve(),exitCode=0
   if(spec.argv.includes('add')) {
    const entry=join(spec.cwd,'node_modules/@qwen-code/qwen-code/cli-entry.js')
    work=mkdir(join(spec.cwd,'node_modules/@qwen-code/qwen-code'),{recursive:true}).then(()=>writeFile(entry,'fixture'))
    if(f.failed)exitCode=1
   }else if(spec.argv.length===2&&spec.argv[0]===process.execPath)output='v24.21.0'
   else output=f.wrongVersion?'0.1.0':spec.argv.includes(f.oldPath)?'2.0.0':f.latest
   return {stdout:Readable.from([output]),done:work.then(()=>({exitCode})),terminate(){},waitForExit:async()=>{await work;return true}}
  },
 }
 const fetch=async url=>{
  urls.push(url)
  if(f.gate)await f.gate
  if(f.failed&&id==='kimi-code')return new Response('unavailable',{status:503})
  if(url.endsWith('/manifest.json'))return Response.json({platforms:{'darwin-arm64':{filename:'kimi-darwin-arm64',
   checksum:f.badChecksum?'0'.repeat(64):createHash('sha256').update(bytes).digest('hex')}}})
  if(url.includes('/binaries/'))return new Response(bytes)
  if(url.includes('registry.npmjs.org'))return Response.json({name:'@qwen-code/qwen-code',version:f.latest})
  return new Response(f.latest)
 }
 f.manager=createConnectionManager({subprocess,home,env:{PATH:''},execPath:process.execPath,platform:'darwin',arch:'arm64',
  profileContext:{packageManager:{command:process.execPath,args:['/fixture/pnpm.mjs'],env:{}}},fetch})
 f.config=config
 f.install=()=>f.manager.install(id,config,{onProgress:phase=>phases.push(phase)})
 return f
}
for(const id of ['kimi-code','qwen-code']) {
 test(`${id} installs current official version in private staging and rediscovers managed configuration`,async t=>{
  const f=await fixture(t,id)
  const missing=await f.manager.inspect(id,f.config)
  assert.equal(missing.canInstall,true)
  assert.equal(missing.versionState,'unchecked');assert.equal(missing.latestVersion,null)
  const next=await f.install()
  assert.ok(next.argv.some(arg=>arg.includes('/candidate-')))
  assert.deepEqual(f.phases,['checking','downloading','verifying'])
  assert.deepEqual(f.config.cli[id].argv,[`/missing/${id}`])
  const selected=withCliArgv(f.config,id,next.argv)
  const current=await f.manager.detect(id,selected)
  assert.equal(current.installationKind,'managed')
  assert.equal(current.status,'configured')
  assert.equal(current.version,'2.6.2')
  assert.equal(current.latestVersion,'2.6.2');assert.equal(current.versionState,'checked')
  assert.equal(current.authentication,'not-checked');assert.equal(current.canInstall,false)
  assert.equal(publicConnection(current).actions.install.available,false)
  const downloads=f.urls.length,installs=f.calls.filter(call=>call.argv.includes('add')).length
  await f.manager.install(id,selected)
  assert.equal(f.urls.length,downloads)
  assert.equal(f.calls.filter(call=>call.argv.includes('add')).length,installs)
  if(id==='qwen-code') {
   const install=f.calls.find(call=>call.argv.includes('add'))
   assert.ok(install.argv.includes('@qwen-code/qwen-code@2.6.2'))
   assert.ok(install.argv.includes('--ignore-scripts'));assert.ok(!install.argv.includes('-g'))
  }else {
   assert.equal(f.calls.some(call=>call.argv.includes('bash')),false)
   assert.ok(f.urls.some(url=>url==='https://code.kimi.com/kimi-code/binaries/2.6.2/manifest.json'))
  }
 })
 test(`${id} refuses duplicate install, releases failure lock and retries`,async t=>{
  const f=await fixture(t,id)
  let release
  f.gate=new Promise(done=>{release=done})
  const first=f.install()
  await assert.rejects(f.install(),{managementCode:'busy'})
  f.failed=true;release()
  await assert.rejects(first)
  f.gate=null;f.failed=false
  assert.equal((await f.install()).version,'2.6.2')
 })
 test(`${id} real version check, no downgrade, newer staged update and failed update preserve old argv`,async t=>{
  const f=await fixture(t,id),first=await f.install()
  const selected=withCliArgv(f.config,id,[...first.argv,'--old'])
  const oldFile=first.argv.at(-1),oldBytes=await readFile(oldFile)
  f.oldPath=oldFile
  f.latest='1.9.0'
  let state=await f.manager.checkUpdates(id,selected)
  assert.equal(state.version,'2.0.0');assert.equal(state.updateAvailable,false);assert.equal(state.canUpdate,false)
  const downloads=f.urls.filter(url=>url.includes('/binaries/')).length,installs=f.calls.filter(call=>call.argv.includes('add')).length
  await f.manager.update(id,selected)
  assert.equal(f.urls.filter(url=>url.includes('/binaries/')).length,downloads)
  assert.equal(f.calls.filter(call=>call.argv.includes('add')).length,installs)
  f.latest='2.1.0-rc.2'
  state=await f.manager.checkUpdates(id,selected)
  assert.equal(state.updateAvailable,true);assert.equal(state.canUpdate,true)
  f.failed=true
  await assert.rejects(f.manager.update(id,selected))
  assert.deepEqual(await readFile(oldFile),oldBytes)
  assert.deepEqual(selected.cli[id].argv,[...first.argv,'--old'])
  f.failed=false
  const updated=await f.manager.update(id,selected)
  assert.equal(updated.version,'2.1.0-rc.2')
  assert.notDeepEqual(updated.argv,selected.cli[id].argv)
  assert.equal(updated.argv.at(-1),'--old','owner tail survives native/npm update')
  assert.deepEqual(await readFile(oldFile),oldBytes)
 })
}
test('native checksum or --version mismatch never yields a configured installation and staging is cleaned',async t=>{
 for(const field of ['badChecksum','wrongVersion']) {
  const f=await fixture(t,'kimi-code')
  f[field]=true
  await assert.rejects(f.install(),{managementCode:field==='badChecksum'?'checksum-mismatch':'install-version-mismatch'})
  assert.deepEqual(await readdir(join(f.config.directory,'tools/kimi-code')),[])
  assert.deepEqual(f.config.cli['kimi-code'].argv,['/missing/kimi-code'])
 }
})
test('external CLI may check official latest but cannot auto-update or reinstall',async t=>{
 const f=await fixture(t,'qwen-code')
 const config=withCliArgv(f.config,'qwen-code',[process.execPath,'/external/qwen.js'])
 const state=await f.manager.checkUpdates('qwen-code',config)
 assert.equal(state.installationKind,'external');assert.equal(state.canUpdate,false);assert.equal(state.canInstall,false)
 assert.equal(state.updateDiagnostic,'external-installation')
 await assert.rejects(f.manager.update('qwen-code',config),{managementCode:'external-installation'})
 assert.deepEqual((await f.manager.install('qwen-code',config)).argv,config.cli['qwen-code'].argv)
 assert.equal(f.calls.some(call=>call.argv.includes('add')),false)
})
test('existing Codex/Claude versions never offer or perform a first installation even without authentication',async()=>{
 for(const [id,output] of [['codex','codex-cli 0.166.0'],['claude','2.1.310 (Claude Code)']]) {
  const argv=[`/chosen/${id}`],calls=[]
  const manager=createConnectionManager({home:'/fixture',env:{},platform:'darwin',arch:'arm64',
   fetch:async()=>{throw Error('must not download or check registry for existing install')},
   subprocess:{
    resolveExecutable:async value=>{if(value===argv[0])return value;throw Error('missing')},
    spawn(spec){calls.push(spec.argv);return {stdout:Readable.from([output]),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}},
   }})
  const config={directory:'/fixture/state',cli:{[id]:{argv}}}
  const state=await manager.detect(id,config)
  assert.equal(state.status,'configured');assert.equal(state.canInstall,false);assert.equal(state.authentication,'not-checked')
  assert.deepEqual((await manager.install(id,config)).argv,argv)
  assert.ok(calls.every(call=>call.at(-1)==='--version'))
 }
})

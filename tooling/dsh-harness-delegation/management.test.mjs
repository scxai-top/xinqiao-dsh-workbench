/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test, { after, mock } from 'node:test'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, copyFile, writeFile, rm, mkdir, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PassThrough, Readable } from 'node:stream'
import { apply, inject } from './management.js'
import { resolveConfig } from './host-helpers.js'
import {mergeCliConfig,CLI_CATALOG,CLI_CONTRACT_VERSION} from './cli-catalog.js'
import { apply as applyRemoteFeature } from './packages/dsh-feature-remote-connections/index.js'
import { createLocalHarnessFeatureHost } from './feature-host.js'

const catalogIds=CLI_CATALOG.map(({id})=>id)
const defaults={directory:join(tmpdir(),'dsh-private-fixture'),argv:['node','secret-script','--token=SECRET'],promptOrder:100,graceMs:1000,rpcTimeoutMs:30000,maxFrameBytes:1048576,stderrMaxBytes:65536,maxTaskChars:10000,maxResultChars:10000,maxOutputChars:100000,maxListItems:50,maxWaitMs:1000,toolTimeoutMs:5000}
const fixtureDirectories=[]
after(()=>Promise.all(fixtureDirectories.map(directory=>rm(directory,{recursive:true,force:true}))))
mock.method(globalThis,'fetch',async url=>{
 const name=decodeURIComponent(new URL(url).pathname.slice(1,-7))
 return new Response(JSON.stringify({name,version:name==='@anthropic-ai/claude-code'?'2.1.310':'0.166.0'}))
})
// Only external Connection/ConfigEditor boundaries are replaced; registered fetch is real.
function fixture() {
 const state={raw:structuredClone(defaults),inherited:{},reads:0,edits:0,released:0,admission:{peer:{principal:{kind:'owner'}}},lookups:[],importCalls:[]}
 state.raw.directory=join(tmpdir(),`dsh-panel-fixture-${randomUUID()}`)
 fixtureDirectories.push(state.raw.directory)
 state.usageReads=0
 state.sessionPersistence={async list(){state.usageReads++;return []},async open(){throw new Error('no sessions')}}
 state.entry={options:{id:'local-dsh-harness-delegation',name:'@local/dsh-harness-delegation',config:state.raw}}
 const controller={closing:false,async beginReconfiguration(){if(state.busy)throw Object.assign(new Error('SECRET'),{code:state.busy});await state.onLease?.();const release=()=>{state.released++};release.guard=()=>{if(controller.closing||state.lostLease)throw Object.assign(new Error('SECRET'),{code:'closing'})};return release}}
 state.runtime={generation:'generation-one',config:structuredClone(state.raw),controller}
 state.workbench={async listSessionImports(input){state.importCalls.push(['list',input]);return {candidates:[],total:0}},async importSession(input){state.importCalls.push(['import',input]);return {sessionId:'dsh-claude-import-11111111-1111-4111-8111-111111111111',harnessId:'claude',title:'Imported',cwd:'/workspace',imported:false}}}
 state.cleanups=[]
 state.featureHost=createLocalHarnessFeatureHost({storageDirectory:state.raw.directory,reservedRoutes:{exact:[],prefixes:[]}})
 const ctx={sessionPersistence:state.sessionPersistence,effect:fn=>{const cleanup=fn();state.cleanups.push(cleanup);return cleanup},get:key=>{state.lookups.push(key);return key==='localHarnessRuntime'?state.runtime:key==='localHarnessWorkbench'?state.workbench:key==='localHarnessFeatureHost'?state.featureHost:undefined},connection:{requestRejection:()=>state.trustRejection,admit:()=>state.admission,fetch:{register:route=>{if(route.path==='/api/local-harness-settings')state.route=route;if(route.path==='/api/local-harness-connections')state.connections=route;if(route.path==='/api/local-harness-remote-connections')state.remoteConnections=route;if(route.path==='/api/local-harness-session-import')state.importRoute=route;if(route.path==='/api/local-harness-session-import-sources')state.importSources=route;if(route.path==='/api/local-harness-usage-statistics')state.usageRoute=route;return async()=>{}}}},configEditor:{
   entries:()=>[state.entry],
   configuration:()=>{state.reads++;return [{entry:state.entry,inherited:state.inherited,override:{}}]},
   async edit(entry,change) {
    state.edits++;assert.equal(entry,state.entry)
    await state.beforeCallback?.()
    const next=change(state.raw,state.inherited)
    state.raw=next;entry.options.config=next
    await state.settle?.()
    if(state.failure)throw new Error('SECRET')
    // Official ConfigEditor replaces the complete raw config, without merging inherited.
    if(!state.disappear&&!state.unreconciled)state.runtime={controller,generation:state.edits===1?'generation-two':`generation-${state.edits+1}`,
     config:resolveConfig(next,{profileDirectory:ctx.get('profileContext')?.dir})}
   },
  }}
 const register=ctx.connection.fetch.register
 ctx.connection.fetch.register=route=>{
  if(route.path==='/api/local-harness-preferences')state.preferencesRoute=route
  if(route.path==='/api/local-harness-sub2api/status')state.sub2apiStatus=route
  return register(route)
 }
 state.ctx=ctx
 apply(ctx)
 state.request=async(method='GET',body)=>state.route.fetch(new Request('http://localhost/api/local-harness-settings',{method,...(body===undefined?{}:{body:JSON.stringify(body)})}))
 state.remoteRequest=async(method='GET',body,address='')=>state.remoteConnections.fetch(new Request(`http://localhost/api/local-harness-remote-connections${address}`,{method,...(body===undefined?{}:{body:JSON.stringify(body)})}))
 state.importRequest=async(method='GET',address='',body)=>state.importRoute.fetch(new Request(`http://localhost/api/local-harness-session-import${address}`,{method,...(body===undefined?{}:{body:JSON.stringify(body)})}))
 state.usageRequest=async(method='GET',address='')=>state.usageRoute.fetch(new Request(`http://localhost/api/local-harness-usage-statistics${address}`,{method}))
 state.get=async()=>{const r=await state.request();assert.equal(r.status,200);return r.json()}
 state.post=async(changes,extra={})=>state.request('POST',{expectedRevision:(await state.get()).revision,changes,confirmReload:true,...extra})
 state.preferencesRequest=(method='GET',body,query='')=>state.preferencesRoute.fetch(new Request(`http://localhost/api/local-harness-preferences${query}`,{method,...(body===undefined?{}:{body:JSON.stringify(body)})}))
 state.preferencePost=async body=>state.preferencesRequest('POST',{expectedRevision:(await (await state.preferencesRequest()).json()).revision,confirmReload:true,...body})
 return state
}

test('first-run defaults remain saveable and effective after guarded reload',async()=>{
 const f=fixture();const profile=join(tmpdir(),'DSH profile with spaces')
 delete f.raw.directory;delete f.raw.argv
 f.runtime.config=resolveConfig(f.raw,{profileDirectory:profile})
 f.ctx.get=key=>key==='profileContext'?{dir:profile}:key==='localHarnessRuntime'?f.runtime:undefined
 f.settle=()=>{f.inherited={directory:join(profile,'data','local-dsh-harness-delegation'),argv:['codex']}}
 const response=await f.post({maxListItems:21,executable:'codex-custom'})
 assert.equal(response.status,200);assert.equal((await response.json()).status,'applied')
 assert.deepEqual(f.runtime.config.argv,['codex-custom']);assert.equal(f.runtime.config.directory,join(profile,'data','local-dsh-harness-delegation'));assert.equal(f.raw.directory,undefined)
})

test('connection actions reject unauthenticated, arbitrary and stale writes before executable checks',async()=>{
 const f=fixture();assert.ok(f.connections,'connection management route registered')
 f.ctx.subprocess={resolveExecutable:()=>{throw Error('must not inspect')},spawn:()=>{throw Error('must not spawn')}}
 const request=body=>f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',body:JSON.stringify(body)}))
 const revision=(await f.get()).revision
 for(const body of [{action:'configure',harness:'shell',expectedRevision:revision},{action:'configure',harness:'codex',expectedRevision:revision,argv:['evil']},{action:'configure',harness:'codex',expectedRevision:'0'.repeat(64)}])assert.ok([400,409].includes((await request(body)).status))
 f.admission={peer:{principal:{kind:'api'}}};assert.equal((await request({action:'install',harness:'codex',expectedRevision:revision})).status,403);assert.equal(f.edits,0)
})

function connectionFixture(){
 const f=fixture();f.probes=0
 f.ctx.subprocess={resolveExecutable:async value=>value==='claude'||value==='C:/fixture/claude.exe'?'C:/fixture/claude.exe':value==='node'||value===process.execPath?process.execPath:Promise.reject(Error('missing')),
  spawn({argv}){f.probes++;assert.equal(argv.at(-1),'--version');const stdout=Readable.from([argv[0].includes('claude')?'2.1.310 (Claude Code)\n':`codex-cli ${f.codexVersion??'0.166.0'}\n`]);return {stdout,done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}
 f.setup=async(extra={})=>f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',body:JSON.stringify({action:'configure',harness:'claude',expectedRevision:(await f.get()).revision,...extra})}))
 f.setupCodex=async(extra={})=>f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',body:JSON.stringify({action:'configure',harness:'codex',expectedRevision:(await f.get()).revision,...extra})}))
 return f
}
test('connection directory is cached per launcher; absent CLIs cannot configure before installation',async()=>{
 const f=connectionFixture()
 const get=address=>f.connections.fetch(new Request(`http://localhost/api/local-harness-connections${address??''}`))
 const first=await (await get()).json()
 assert.deepEqual(first.items.map(row=>row.id),catalogIds)
 assert.equal(first.contractVersion,CLI_CONTRACT_VERSION)
 const probes=f.probes
 await get();assert.equal(f.probes,probes)
 await get('?refresh=1&harness=codex');assert.equal(f.probes,probes+1)
 assert.equal(first.items.find(row=>row.id==='qwen-code').catalog.installation.kind,'npm')
 const response=await f.setup({harness:'qwen-code'})
 assert.equal(response.status,503)
 assert.equal(f.edits,0)
})

test('connection configuration refuses a Codex CLI below the app-server compatibility floor',async()=>{
 const f=connectionFixture();f.codexVersion='0.1.0'
 const response=await f.setupCodex()
 assert.equal(response.status,503)
 assert.deepEqual(await response.json(),{error:{code:'unsupported-version'}})
 assert.equal(f.edits,0)
})
test('one-click configuration persists the detected command, waits for reload and rechecks the version',async()=>{
 const f=connectionFixture();let settled=false;f.settle=async()=>{settled=true}
 const response=await f.setup();assert.equal(response.status,200);const result=await response.json()
 assert.equal(result.item.status,'configured');assert.equal(result.item.version,'2.1.310');assert.equal(result.generation,'generation-two');assert.equal(settled,true)
 assert.deepEqual(f.raw.claudeArgv,['C:/fixture/claude.exe']);assert.deepEqual(f.raw.argv,defaults.argv);assert.equal(f.edits,1);assert.equal(f.released,1);assert.ok(f.probes>=2);assert.doesNotMatch(JSON.stringify(result),/SECRET|argv/)
 const repeat=await f.setup();assert.equal(repeat.status,200);assert.equal(f.edits,1)
})
test('connection setup refuses busy work and stale or ineffective reloads without false success',async()=>{
 const busy=connectionFixture();busy.busy='busy';assert.equal((await busy.setup()).status,409);assert.equal(busy.probes,0);assert.equal(busy.edits,0)
 const stale=connectionFixture();stale.beforeCallback=()=>{stale.raw.maxListItems=77};assert.equal((await stale.setup()).status,409);assert.equal(stale.raw.claudeArgv,undefined)
 const failed=connectionFixture();failed.unreconciled=true;const result=await (await failed.setup()).json();assert.equal(result.error.code,'unknown');assert.equal(failed.released,1)
})

test('connection setup rejects a target replaced while the editor callback is queued',async()=>{
 for(const field of ['id','name']){
  const f=connectionFixture();f.beforeCallback=()=>{f.entry.options[field]='other-plugin'}
  const response=await f.setup()
  assert.equal(response.status,409)
  assert.equal(f.raw.claudeArgv,undefined)
  assert.equal(f.released,1)
 }
})

async function remoteRouteFixture(t, spawn = () => ({
 stdout:Readable.from(['DSH_REMOTE_DIAG_V1\nLinux\nv24.2.1\ncodex-cli 0.166.0\n2.1.259 (Claude Code)\nDSH_REMOTE_DIAG_END\n']),
 stderr:Readable.from([]),stdin:new PassThrough(),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true,
})) {
 const f=fixture()
 const directory=await mkdtemp(join(tmpdir(),'dsh remote management '))
 f.featureHost=createLocalHarnessFeatureHost({storageDirectory:directory})
 t.after(async()=>{await f.featureHost.close();await rm(directory,{recursive:true,force:true})})
 f.runtime.config.directory=directory
 f.raw.directory=directory
 f.entry.options.config=f.raw
 f.ctx.subprocess={async resolveExecutable(name){assert.equal(name,'ssh');return '/usr/bin/ssh'},spawn}
 applyRemoteFeature(f.ctx)
 return f
}

test('remote connection management is owner-only and stores only validated metadata',async t=>{
 const f=await remoteRouteFixture(t)
 assert.equal(f.remoteConnections.path,'/api/local-harness-remote-connections')
 assert.deepEqual(f.remoteConnections.methods,['GET','POST'])
 f.trustRejection=401
 assert.equal((await f.remoteRequest()).status,401)
 f.trustRejection=undefined
 f.admission={peer:{principal:{kind:'api'}}}
 assert.equal((await f.remoteRequest()).status,403)
 f.admission={peer:{principal:{kind:'owner'}}}
 const initial=await f.remoteRequest();assert.equal(initial.status,200)
 const empty=await initial.json();assert.deepEqual(empty.items,[]);assert.equal(empty.operation,null)
 for(const draft of [
  {name:'bad',host:'-oProxyCommand=evil',port:null,identityPath:null},
  {name:'bad',host:'user@host;touch /tmp/pwned',port:null,identityPath:null},
  {name:'bad',host:'host',port:65536,identityPath:null},
 ]) {
  const response=await f.remoteRequest('POST',{action:'save',expectedRevision:empty.revision,draft})
  assert.equal(response.status,400)
 }
 const savedResponse=await f.remoteRequest('POST',{action:'save',expectedRevision:empty.revision,draft:{
  name:'Office',host:'developer@build.example',port:2222,identityPath:'~/.ssh/build',
 }})
 assert.equal(savedResponse.status,200)
 const saved=await savedResponse.json()
 assert.equal(saved.items[0].host,'developer@build.example')
 assert.doesNotMatch(JSON.stringify(saved),/privateKey|credential|SECRET/)
 assert.equal((await f.remoteRequest('POST',{action:'save',expectedRevision:saved.revision,id:saved.items[0].id,draft:{
  name:'Office',host:'other.example',port:null,identityPath:null,privateKey:'SECRET',
 }})).status,400)
})

test('remote probe returns bounded results and refuses stale retries',async t=>{
 const calls=[]
 const f=await remoteRouteFixture(t,spec=>{
  calls.push(spec)
  return {stdout:Readable.from(['noise\nDSH_REMOTE_DIAG_V1\nDarwin\nv24.1.0\ncodex-cli 0.166.0\n2.1.259 (Claude Code)\nDSH_REMOTE_DIAG_END\n']),
   stderr:Readable.from([]),stdin:new PassThrough(),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}
 })
 const first=await f.remoteRequest()
 const empty=await first.json()
 const savedResponse=await f.remoteRequest('POST',{action:'save',expectedRevision:empty.revision,draft:{
  name:'Studio',host:'studio',port:null,identityPath:null,
 }})
 const saved=await savedResponse.json()
 const probe=await f.remoteRequest('POST',{action:'probe',expectedRevision:saved.revision,id:saved.items[0].id})
 assert.equal(probe.status,200)
 const result=await probe.json()
 assert.equal(result.items[0].status,'ready')
 assert.equal(result.items[0].remote.harnesses.codex.version,'0.166.0')
 assert.equal(calls.length,1)
 assert.equal(calls[0].argv.at(-2),'studio')
 assert.equal(calls[0].argv.at(-1),'sh -s')
 assert.equal(calls[0].signal instanceof AbortSignal,true)
 const stale=await f.remoteRequest('POST',{action:'probe',expectedRevision:saved.revision,id:saved.items[0].id})
 assert.equal(stale.status,409)
 assert.doesNotMatch(await stale.text(),/noise|stderr|private/)
})

test('concurrent connection writes are rejected while the first reload is pending',async()=>{
 const f=connectionFixture();let release,entered;const pending=new Promise(resolve=>{entered=resolve});f.settle=()=>{entered();return new Promise(resolve=>{release=resolve})}
 const first=f.setup();await pending;const second=await f.setup();assert.equal(second.status,409);assert.equal(f.edits,1);release();assert.equal((await first).status,200)
})
// Real route implementation; only the external account/Connection boundaries are fixtures.
function informationFixture(implementation=apply,featureHost={ownership(){return {featureId:'remote-connections',state:'active',inactiveOwners:[]}}}) {
 const state={routes:new Map(),effects:[],cleaned:[],accountReads:0,lookups:[],admissions:0,admission:{peer:{principal:{kind:'owner'}}},featureHost}
 const ctx={
  effect(fn){state.effects.push(fn())},
  get(key){state.lookups.push(key);if(state.lookupFailure)throw new Error('SECRET lookup');if(key==='localHarnessFeatureRuntime'||key==='localHarnessFeatureHost')return state.featureHost;assert.equal(key,'deepseekAccount');return state.account},
  sessionPersistence:{async list(){state.usageReads=(state.usageReads??0)+1;return []},async open(){throw new Error('no sessions')}},
  connection:{requestRejection:()=>state.trustRejection,admit:()=>{state.admissions++;return state.admission},fetch:{register(route){assert.equal(state.routes.has(route.path),false,`duplicate route: ${route.path}`);state.routes.set(route.path,route);return ()=>{state.routes.delete(route.path);state.cleaned.push(route.path)}}}},
  get configEditor(){throw new Error('information must not read settings')},
 }
 state.account=new Proxy({async getState(){state.accountReads++;if(state.accountFailure)throw new Error('SECRET credential');return state.view}}, {get(target,key){assert.equal(key,'getState','no profile, balance, token, identity, sign-in or watch reads');return target[key]}})
 state.view={status:'signed-out',links:{usageUrl:'SECRET usage',topUpUrl:'SECRET topup'},attempt:null}
 implementation(ctx)
 state.ctx=ctx
 state.request=async(method='GET',query='')=>{const route=state.routes.get('/api/local-harness-information');assert.ok(route,'independent information route registered');return route.fetch(new Request(`http://localhost/api/local-harness-information${query}`,{method}))}
 state.accountRequest=async(method='GET',query='',headers={})=>{const route=state.routes.get('/api/local-harness-account-details');assert.ok(route,'independent account details route registered');return route.fetch(new Request(`http://localhost/api/local-harness-account-details${query}`,{method,headers}))}
 return state
}
const capabilities={configuration:true,sessionRecords:true,remoteConnections:true,remoteWorkbench:false,sessionImport:true,usageStatistics:true,accountDetails:true,accountSignIn:false}
async function expectedInformation(dsh,remoteConnections={featureId:'remote-connections',state:'active',inactiveOwners:[]}) {
 const own=JSON.parse(await readFile(new URL('./package.json',import.meta.url),'utf8'))
 return {plugin:{name:'@local/dsh-harness-delegation',version:own.version,runtimeCompatibility:own.engines.dsh,...(own.dshAttribution?{attribution:own.dshAttribution}:{} )},accounts:{dsh,codex:{status:'not-checked'}},capabilities:{...capabilities,remoteConnections:remoteConnections.state==='active'},remoteConnections}
}
test('information strictly projects local account metadata and actual own package metadata',async()=>{
 const f=informationFixture();const route=f.routes.get('/api/local-harness-information');assert.ok(route);assert.deepEqual(route.methods,['GET']);assert.deepEqual(inject,['connection','configEditor','subprocess','localHarnessWorkbench','sessionPersistence'])
 for(const status of ['signed-out','credential-stored'])for(const loginPhase of [null,'initializing','waiting-browser','exchanging','committing','succeeded','cancelled','expired','failed']){
  f.view={status,links:{usageUrl:'SECRET usage',topUpUrl:'SECRET topup'},attempt:loginPhase===null?null:{id:'SECRET attempt',phase:loginPhase,authorizeUrl:'SECRET authorize',expiresAt:123,errorCode:'storage'},token:'SECRET token',profile:{id:'SECRET identity'},deviceId:'SECRET device',extra:'SECRET extra'}
  const response=await f.request();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.deepEqual(await response.json(),await expectedInformation({status,loginPhase}))
 }
 assert.equal(f.accountReads,18)
})
test('management applies without a feature host and reports inactive remote connections',async()=>{
 const f=informationFixture();f.featureHost=undefined
 const response=await f.request()
 assert.equal(response.status,200)
 const body=await response.json()
 assert.deepEqual(body.remoteConnections,{featureId:'remote-connections',state:'inactive',inactiveOwners:[]})
 assert.equal(body.capabilities.remoteConnections,false)
})
test('information projects remote-connections ownership into a safe three-state DTO',async()=>{
 // Keep the preview.38 DTO cases to exercise the same projection on rollback.
 const cases=[
  [{featureId:'remote-connections',state:'active',activeOwner:'suite-bridge',inactiveOwners:[]},{featureId:'remote-connections',state:'active',inactiveOwners:[]}],
  [{featureId:'remote-connections',state:'inactive',activeOwner:undefined,inactiveOwners:['feature-package']},{featureId:'remote-connections',state:'inactive',inactiveOwners:['feature-package']}],
  [{featureId:'remote-connections',state:'inactive',activeOwner:undefined,inactiveOwners:[]},{featureId:'remote-connections',state:'inactive',inactiveOwners:[]}],
 ]
 for(const [ownership,expected] of cases){
  const f=informationFixture();f.featureHost={ownership(){return ownership}}
  const body=await (await f.request()).json();assert.deepEqual(body.remoteConnections,expected)
 }
 for(const featureHost of [undefined,{ownership(){throw new Error('feature host unavailable')}}]){
  const f=informationFixture();f.featureHost=featureHost
  const body=await (await f.request()).json();assert.deepEqual(body.remoteConnections,{featureId:'remote-connections',state:'inactive',inactiveOwners:[]})
 }
})

test('management reports suite-only remote connections inactive, then active only while the independent package is applied',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'dsh-remote-owner-'))
 const host=createLocalHarnessFeatureHost({storageDirectory:directory})
 t.after(async()=>{await host.close();await rm(directory,{recursive:true,force:true})})
 const f=informationFixture(apply,host)
 f.ctx.subprocess={resolveExecutable(){assert.fail('GET must not resolve SSH')},spawn(){assert.fail('GET must not spawn SSH')}}
 const path='/api/local-harness-remote-connections'
 const assertInformation=async state=>{
  const response=await f.request()
  assert.equal(response.status,200)
  assert.deepEqual(await response.json(),await expectedInformation({status:'signed-out',loginPhase:null},
   {featureId:'remote-connections',state,inactiveOwners:[]}))
 }
 const assertInactive=async()=>{
  await assertInformation('inactive')
  assert.deepEqual(host.list(),[])
  assert.deepEqual(host.ownership('remote-connections'),{featureId:'remote-connections',expectedOwner:'feature-package',activeOwner:undefined,inactiveOwners:[],state:'inactive'})
  assert.equal(f.routes.has(path),false)
  assert.deepEqual(await readdir(directory),[])
 }
 await assertInactive()

 const firstFeatureEffect=f.effects.length
 applyRemoteFeature(f.ctx)
 assert.deepEqual(host.ownership('remote-connections'),{featureId:'remote-connections',expectedOwner:'feature-package',activeOwner:'feature-package',inactiveOwners:[],state:'active'})
 await assertInformation('active')
 const route=f.routes.get(path)
 assert.ok(route)
 const response=await route.fetch(new Request(`http://localhost${path}`))
 assert.equal(response.status,200)
 const state=await response.json()
 assert.deepEqual(state.items,[])
 assert.equal(state.operation,null)

 for(const cleanup of f.effects.slice(firstFeatureEffect).reverse())await cleanup()
 await assertInactive()
})
test('information authenticates trust and owner before optional service lookup',async()=>{
 for(const rejection of [401,403]){const f=informationFixture();f.trustRejection=rejection;assert.equal((await f.request()).status,rejection);assert.equal(f.admissions,0);assert.deepEqual(f.lookups,[]);assert.equal(f.accountReads,0)}
 for(const admission of [{rejection:401},{rejection:403},{peer:{principal:{kind:'api'}}}]){const f=informationFixture();f.admission=admission;const r=await f.request();assert.ok([401,403].includes(r.status));assert.deepEqual(await r.json(),{error:{code:'unavailable'}});assert.deepEqual(f.lookups,[]);assert.equal(f.accountReads,0)}
})
test('information rejects unsupported methods and query addressing without account reads',async()=>{
 for(const [method,query,status] of [['POST','',405],['PUT','',405],['DELETE','',405],['PATCH','',405],['HEAD','',405],['OPTIONS','',405],['GET','?profile=1',400],['GET','?token=SECRET',400]]){const f=informationFixture();const r=await f.request(method,query);assert.equal(r.status,status);assert.deepEqual(await r.json(),{error:{code:'invalid'}});assert.deepEqual(f.lookups,[]);assert.equal(f.accountReads,0)}
})
test('information missing or failing optional account is unavailable, not signed out or healthy Codex',async()=>{
 for(const mutate of [f=>{f.account=undefined},f=>{f.account={}},f=>{f.accountFailure=true},f=>{f.lookupFailure=true},f=>{f.view=null},f=>{f.view={status:'SECRET unknown',attempt:{phase:'failed'}}}]){const f=informationFixture();mutate(f);const r=await f.request();assert.equal(r.status,200);const expected=await expectedInformation({status:'unavailable',loginPhase:null},f.lookupFailure?{featureId:'remote-connections',state:'inactive',inactiveOwners:[]}:undefined);assert.deepEqual(await r.json(),expected)}
})
test('information sanitizes unknown and malformed login phases without exposing attempt data',async()=>{
 for(const attempt of [{id:'SECRET',phase:'SECRET unknown'},{phase:42},'SECRET',{},undefined]){const f=informationFixture();f.view={status:'credential-stored',links:{usageUrl:'SECRET',topUpUrl:'SECRET'},attempt};const r=await f.request();assert.equal(r.status,200);assert.deepEqual(await r.json(),await expectedInformation({status:'credential-stored',loginPhase:null}))}
})
test('Sub2API status keeps the concrete lifecycle error in its safe DTO',async()=>{
 const f=fixture()
 assert.ok(f.sub2apiStatus)
 await f.cleanups[0]()
 const response=await f.sub2apiStatus.fetch(new Request('http://localhost/api/local-harness-sub2api/status'))
 assert.equal(response.status,503)
 assert.deepEqual((await response.json()).error,{code:'closed'})
})

test('all route registrations are effect-owned and disposed independently',()=>{
 const f=informationFixture()
 const paths=['/api/local-harness-account-details','/api/local-harness-connections','/api/local-harness-general','/api/local-harness-information','/api/local-harness-loaded-sessions','/api/local-harness-plugin-updates','/api/local-harness-preferences','/api/local-harness-session-import','/api/local-harness-session-import-sources','/api/local-harness-settings','/api/local-harness-usage-statistics','/api/local-harness-sub2api-config']
 paths.push(...['status','connect','refresh','disconnect'].map(action=>'/api/local-harness-sub2api/'+action));paths.sort()
 assert.equal(f.effects.length,17);assert.deepEqual([...f.routes.keys()].sort(),paths)
 for(const cleanup of f.effects){assert.equal(typeof cleanup,'function');cleanup()}
 assert.deepEqual(f.cleaned.sort(),paths)
})
test('usage statistics route authenticates before reading, validates filters, and exports CSV',async()=>{
 const f=fixture();assert.equal(f.usageRoute.path,'/api/local-harness-usage-statistics');assert.deepEqual(f.usageRoute.methods,['GET'])
 for(const rejection of [401,403]){f.trustRejection=rejection;assert.equal((await f.usageRequest()).status,rejection);assert.equal(f.usageReads,0)}
 f.trustRejection=undefined
 for(const admission of [{rejection:401},{rejection:403},{peer:{principal:{kind:'api'}}}]){f.admission=admission;assert.ok([401,403].includes((await f.usageRequest()).status));assert.equal(f.usageReads,0)}
 f.admission={peer:{principal:{kind:'owner'}}}
 assert.equal((await f.usageRequest('POST')).status,405)
 for(const query of ['?unknown=1','?range=all&range=30d','?range=forever','?timeZone=bad%2Fzone','?format=xml','?refresh=true'])assert.equal((await f.usageRequest('GET',query)).status,400)
 assert.equal(f.usageReads,0)
 const directory=await mkdtemp(join(tmpdir(),'usage route isolated '))
 const previous={codex:process.env.CODEX_HOME,claude:process.env.CLAUDE_CONFIG_DIR}
 process.env.CODEX_HOME=join(directory,'codex')
 process.env.CLAUDE_CONFIG_DIR=join(directory,'claude')
 try{
  const response=await f.usageRequest('GET','?range=all&timeZone=UTC')
  assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store')
  const result=await response.json();assert.equal(result.range,'all');assert.deepEqual(result.reading,{sources:0,read:0,complete:true});assert.equal(f.usageReads,1)
  const csv=await f.usageRequest('GET','?range=all&timeZone=UTC&format=csv')
  assert.equal(csv.status,200);assert.match(csv.headers.get('content-type'),/text\/csv/);assert.match(csv.headers.get('content-disposition'),/dsh-usage-statistics\.csv/)
  assert.match(await csv.text(),/^Date,Harness,Requests/)
 }finally{
  if(previous.codex===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=previous.codex
  if(previous.claude===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=previous.claude
  await rm(directory,{recursive:true,force:true})
 }
})
test('Session import route authenticates owner before workbench access and rejects unsupported methods',async()=>{
 const f=fixture();f.lookups.length=0
 for(const rejection of [401,403]){
  f.trustRejection=rejection
  assert.equal((await f.importRequest()).status,rejection)
  assert.deepEqual(f.lookups,[])
 }
 f.trustRejection=undefined
 for(const admission of [{rejection:401},{rejection:403},{peer:{principal:{kind:'api'}}}]){
  f.admission=admission
  assert.ok([401,403].includes((await f.importRequest()).status))
  assert.deepEqual(f.lookups,[])
 }
 f.admission={peer:{principal:{kind:'owner'}}}
 assert.equal((await f.importRequest('PUT')).status,405)
 assert.deepEqual(f.lookups,[])
})
test('Session import listing validates bounded paging and projects only safe candidate metadata',async()=>{
 const f=fixture()
 f.workbench.listSessionImports=async input=>{
  f.importCalls.push(['list',input])
  return {total:1,candidates:[{
   nativeSessionId:'11111111-1111-4111-8111-111111111111',title:'Claude task',cwd:'/workspace',updatedAt:123,running:false,
   transcriptPath:'/Users/private/.claude/projects/private.jsonl',token:'SECRET',
  }]}
 }
 const response=await f.importRequest('GET','?query=claude&offset=50')
 assert.equal(response.status,200)
 assert.ok(f.importCalls[0][1].signal instanceof AbortSignal)
 assert.deepEqual(f.importCalls.map(([action,{signal,...input}])=>[action,input]),[['list',{harnessId:'claude',query:'claude',offset:50,limit:50}]])
 const data=await response.json()
 assert.deepEqual(data,{harnessId:'claude',total:1,candidates:[{
  nativeSessionId:'11111111-1111-4111-8111-111111111111',title:'Claude task',cwd:'/workspace',updatedAt:123,running:false,
 }]})
 assert.doesNotMatch(JSON.stringify(data),/transcriptPath|SECRET|\.jsonl/)
 for(const query of ['?unknown=1','?offset=01','?offset=1&offset=2','?query='+encodeURIComponent('x'.repeat(257))]){
  const invalid=await f.importRequest('GET',query)
  assert.equal(invalid.status,400)
 }
 assert.equal(f.importCalls.length,1)
 f.workbench.listSessionImports=async()=>({total:1,candidates:[{
  nativeSessionId:'11111111-1111-4111-8111-111111111111',title:'bad',cwd:'/workspace',updatedAt:1,running:null,transcriptPath:'SECRET',
 }]})
 const malformed=await f.importRequest()
 assert.equal(malformed.status,200)
 assert.doesNotMatch(await malformed.text(),/SECRET/)
})
test('Session import writes only the selected UUID and sanitizes known and unknown outcomes',async()=>{
 const f=fixture(),nativeSessionId='22222222-2222-4222-8222-222222222222'
 const response=await f.importRequest('POST','',{harnessId:'claude',nativeSessionId})
 assert.equal(response.status,200)
 assert.ok(f.importCalls[0][1].signal instanceof AbortSignal)
 assert.deepEqual(f.importCalls.map(([action,{signal,...input}])=>[action,input]),[['import',{harnessId:'claude',nativeSessionId}]])
 assert.deepEqual(await response.json(),{
  harnessId:'claude',sessionId:'dsh-claude-import-11111111-1111-4111-8111-111111111111',
  title:'Imported',cwd:'/workspace',imported:false,
 })
 for(const body of [
  {harnessId:'unbound',nativeSessionId},
  {harnessId:'claude',nativeSessionId,locator:'/untrusted'},
  {harnessId:'claude',nativeSessionId:'invalid'},
 ]){
  assert.equal((await f.importRequest('POST','',body)).status,400)
 }
 f.workbench.importSession=async()=>{throw Object.assign(new Error('SECRET'),{
  code:'local-harness/session-import-uncertain',
  details:{sessionId:'dsh-claude-import-33333333-3333-4333-8333-333333333333'},
 })}
 const uncertain=await f.importRequest('POST','',{nativeSessionId})
 assert.equal(uncertain.status,409)
 assert.deepEqual(await uncertain.json(),{error:{
  code:'session-import-uncertain',sessionId:'dsh-claude-import-33333333-3333-4333-8333-333333333333',
 }})
 f.workbench.importSession=async()=>{throw new Error('SECRET')}
 const unknown=await f.importRequest('POST','',{nativeSessionId})
 assert.equal(unknown.status,503)
 const unknownBody=await unknown.json()
 assert.deepEqual(unknownBody,{error:{code:'unavailable'}})
 assert.doesNotMatch(JSON.stringify(unknownBody),/SECRET/)
})

test('import catalog and Codex opaque requests expose only bound sources and safe DTOs',async()=>{
 const f=fixture()
 f.workbench.sessionImportSources=()=>({harnesses:[{harnessId:'codex',name:'Codex',argv:['SECRET']}]})
 const sources=()=>f.importSources.fetch(new Request('http://localhost/api/local-harness-session-import-sources'))
 f.admission={peer:{principal:{kind:'api'}}}
 assert.equal((await sources()).status,403)
 f.admission={peer:{principal:{kind:'owner'}}}
 assert.deepEqual(await (await sources()).json(),{harnesses:[{harnessId:'codex',name:'Codex'}]})
 f.workbench.listSessionImports=async input=>{
  assert.equal(input.harnessId,'codex');assert.equal(input.limit,1)
  assert.ok(input.signal instanceof AbortSignal)
  return {candidates:[{nativeSessionId:'opaque_thread.1',title:null,cwd:'/workspace',updatedAt:1,running:null,
   revision:'SECRET',nativeRef:{secret:true}}],total:7}
 }
 assert.deepEqual(await (await f.importRequest('GET','?harnessId=codex&limit=1')).json(),{
  harnessId:'codex',candidates:[{nativeSessionId:'opaque_thread.1',title:null,cwd:'/workspace',updatedAt:1,running:null}],total:7,
 })
 f.workbench.importSession=async input=>{
  assert.equal(input.nativeSessionId,'opaque_thread.1')
  return {harnessId:'codex',sessionId:'dsh-codex-import-test',cwd:'/workspace',title:null,imported:false,selection:'SECRET'}
 }
 assert.deepEqual(await (await f.importRequest('POST','',{harnessId:'codex',nativeSessionId:'opaque_thread.1'})).json(),{
  harnessId:'codex',sessionId:'dsh-codex-import-test',cwd:'/workspace',title:null,imported:false,
 })
 for(const nativeSessionId of ['..','../a','-flag','x/y','a\n','x'.repeat(201)]) {
  assert.equal((await f.importRequest('POST','',{harnessId:'codex',nativeSessionId})).status,400)
 }
 for(const address of ['?harnessId=codex&harnessId=claude','?harnessId=kimi-code','?limit=101','?limit=01']) {
  assert.equal((await f.importRequest('GET',address)).status,400)
 }
})

test('remote feature GET observes a pending probe and a second probe is rejected',async t=>{
 let launched
 const started=new Promise(resolve=>{launched=resolve})
 const f=await remoteRouteFixture(t,({signal})=>{
  const stdout=new PassThrough()
  const done=new Promise(resolve=>signal.addEventListener('abort',()=>{stdout.end();resolve({exitCode:null})},{once:true}))
  launched()
  return {stdin:new PassThrough(),stdout,stderr:Readable.from([]),done,terminate(){},waitForExit:async()=>true}
 })
 const empty=await (await f.remoteRequest()).json()
 const saved=await (await f.remoteRequest('POST',{action:'save',expectedRevision:empty.revision,
  draft:{name:'A',host:'fixture.example',port:null,identityPath:null}})).json()
 const body={action:'probe',expectedRevision:saved.revision,id:saved.items[0].id}
 const abort=new AbortController()
 const pending=f.remoteConnections.fetch(new Request('http://localhost/api/local-harness-remote-connections',
  {method:'POST',body:JSON.stringify(body),signal:abort.signal}))
 try {
  await Promise.race([started,pending.then(()=>assert.fail('probe completed before spawn'))])
  const during=await f.remoteRequest()
  assert.equal(during.status,200)
  assert.equal((await during.json()).operation,'probe')
  const second=await f.remoteRequest('POST',body)
  assert.equal(second.status,409)
  assert.deepEqual(await second.json(),{error:{code:'busy'}})
 } finally {
  abort.abort()
  assert.equal((await pending).status,499)
 }
})

test('remote management propagates request cancellation and disposal without publishing success',async t=>{
 const stdout=new PassThrough(),stdin=new PassThrough()
 let finish,launched,terminated=0
 const started=new Promise(resolve=>{launched=resolve})
 const done=new Promise(resolve=>{finish=resolve})
 const f=await remoteRouteFixture(t,({signal})=>{
  const terminate=()=>{terminated++;stdout.end();finish({exitCode:null,signal:'SIGTERM'})}
  signal.addEventListener('abort',terminate,{once:true})
  launched()
  return {stdin,stdout,stderr:new PassThrough(),done,terminate,waitForExit:async()=>true}
 })
 const initial=await (await f.remoteRequest()).json()
 assert.equal(initial.capabilities.remoteWorkbench,false)
 const saved=await (await f.remoteRequest('POST',{action:'save',expectedRevision:initial.revision,
  draft:{name:'Offline',host:'fixture.invalid',port:null,identityPath:null}})).json()
 const abort=new AbortController()
 const request=new Request('http://localhost/api/local-harness-remote-connections',{method:'POST',signal:abort.signal,
  body:JSON.stringify({action:'probe',expectedRevision:saved.revision,id:saved.items[0].id})})
 const pending=f.remoteConnections.fetch(request)
 await started
 abort.abort()
 const result=await pending
 assert.equal(result.status,499)
 assert.deepEqual(await result.json(),{error:{code:'cancelled'}})
 assert.ok(terminated>0)
 const after=await (await f.remoteRequest()).json()
 assert.equal(after.items[0].lastCheckedAt,null)
 await f.featureHost.close()
 assert.equal((await f.remoteRequest()).status,503)
})
function accountDetailsFixture() {
 const f=informationFixture()
 f.view={status:'credential-stored',attempt:{phase:'waiting-browser'},token:'SECRET token'}
 f.account={
  async getState(){f.accountReads++;return f.view},
  async getProfile(client){f.profileCalls=(f.profileCalls??[]).concat([client]);if(f.profileFailure)throw Error('SECRET profile');return f.profileResult??{status:'ready',value:{name:'User',contact:'u***@example.com',id:'SECRET identity',avatarUrl:'SECRET image'}}},
  async getBalance(client){f.balanceCalls=(f.balanceCalls??[]).concat([client]);if(f.balanceFailure)throw Error('SECRET balance');return f.balanceResult??{status:'ready',value:[{currency:'CNY',balance:'0.00000000000000001',id:'SECRET wallet'},{currency:'USD',balance:'12.5000'}],bonusWallets:[{currency:'CNY',balance:'0'}],token:'SECRET token'}},
 }
 return f
}
test('account details stay owner-only and reject unsupported addressing before service lookup',async()=>{
 for(const rejection of [401,403]){const f=accountDetailsFixture();f.trustRejection=rejection;assert.equal((await f.accountRequest()).status,rejection);assert.equal(f.admissions,0);assert.deepEqual(f.lookups,[])}
 for(const admission of [{rejection:401},{rejection:403},{peer:{principal:{kind:'api'}}}]){const f=accountDetailsFixture();f.admission=admission;const r=await f.accountRequest();assert.ok([401,403].includes(r.status));assert.deepEqual(f.lookups,[]);assert.equal(f.accountReads,0)}
 for(const [method,query,status] of [['POST','',405],['GET','?profile=1',400],['GET','?token=SECRET',400]]){const f=accountDetailsFixture();const r=await f.accountRequest(method,query);assert.equal(r.status,status);assert.deepEqual(f.lookups,[]);assert.equal(f.accountReads,0)}
})
test('account details use DSH locale and timezone metadata and project only profile and precise wallet values',async()=>{
 const prior=process.env.DSH_CLIENT_VERSION
 process.env.DSH_CLIENT_VERSION='0.2.2-rc.1'
 try{
  const f=accountDetailsFixture()
  const r=await f.accountRequest('GET','',{'x-dsh-account-locale':'zh-Hans-CN','x-dsh-account-timezone-offset':'28800'})
  assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store')
  const expectedClient={version:'0.2.2-rc.1',locale:'zh-Hans-CN',timezoneOffsetSeconds:28800}
  assert.deepEqual(f.profileCalls,[expectedClient]);assert.deepEqual(f.balanceCalls,[expectedClient])
  const data=await r.json()
  assert.deepEqual(data,{
   status:'credential-stored',loginPhase:'waiting-browser',
   profile:{status:'ready',name:'User',contact:'u***@example.com'},
   balance:{status:'ready',wallets:[{currency:'CNY',balance:'0.00000000000000001'},{currency:'USD',balance:'12.5000'}],bonusWallets:[{currency:'CNY',balance:'0'}]},
  })
  assert.doesNotMatch(JSON.stringify(data),/SECRET|avatarUrl|token/)
 }finally{if(prior===undefined)delete process.env.DSH_CLIENT_VERSION;else process.env.DSH_CLIENT_VERSION=prior}
})
test('account profile and balance failures stay independent and malformed values never become zero',async()=>{
 const prior=process.env.DSH_CLIENT_VERSION
 process.env.DSH_CLIENT_VERSION='0.2.2-rc.1'
 try{
  for(const [mutate,profileStatus,balanceStatus] of [
   [f=>{f.profileFailure=true},'failed','ready'],
   [f=>{f.balanceFailure=true},'ready','failed'],
   [f=>{f.profileResult={status:'ready',value:{name:42,contact:null}}},'unavailable','ready'],
   [f=>{f.balanceResult={status:'ready',value:[{currency:'CNY',balance:'SECRET'}],bonusWallets:[]} },'ready','unavailable'],
  ]){
   const f=accountDetailsFixture();mutate(f)
   const r=await f.accountRequest('GET','',{'x-dsh-account-locale':'en','x-dsh-account-timezone-offset':'0'})
   assert.equal(r.status,200);const data=await r.json()
   assert.equal(data.profile.status,profileStatus);assert.equal(data.balance.status,balanceStatus)
   if(data.profile.status!=='ready')assert.equal(data.profile.name,undefined)
   if(data.balance.status!=='ready')assert.equal(data.balance.wallets,undefined)
   assert.doesNotMatch(JSON.stringify(data),/SECRET/)
  }
 }finally{if(prior===undefined)delete process.env.DSH_CLIENT_VERSION;else process.env.DSH_CLIENT_VERSION=prior}
})
test('account details fail closed on invalid request metadata and skip platform calls when signed out',async()=>{
 const prior=process.env.DSH_CLIENT_VERSION
 process.env.DSH_CLIENT_VERSION='0.2.2-rc.1'
 try{
  for(const headers of [{},{'x-dsh-account-locale':'bad_locale','x-dsh-account-timezone-offset':'0'},{'x-dsh-account-locale':'en','x-dsh-account-timezone-offset':'50460'},{'x-dsh-account-locale':'en','x-dsh-account-timezone-offset':'+60'}]){
   const f=accountDetailsFixture();const r=await f.accountRequest('GET','',headers);assert.equal(r.status,200);const data=await r.json()
   assert.equal(data.status,'credential-stored');assert.equal(data.profile.status,'unavailable');assert.equal(data.balance.status,'unavailable')
   assert.equal(f.profileCalls,undefined);assert.equal(f.balanceCalls,undefined)
  }
  const f=accountDetailsFixture();f.view={status:'signed-out',attempt:{phase:'cancelled'}}
  const r=await f.accountRequest('GET','',{'x-dsh-account-locale':'en','x-dsh-account-timezone-offset':'0'})
  assert.deepEqual(await r.json(),{status:'signed-out',loginPhase:'cancelled',profile:null,balance:null})
  assert.equal(f.profileCalls,undefined);assert.equal(f.balanceCalls,undefined)
 }finally{if(prior===undefined)delete process.env.DSH_CLIENT_VERSION;else process.env.DSH_CLIENT_VERSION=prior}
})
test('information package failure is generic 503 and module import does not read package',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'local-harness-information-'))
 try{
  await copyFile(new URL('./management.js',import.meta.url),join(directory,'management.mjs'))
  await copyFile(new URL('./host-helpers.js',import.meta.url),join(directory,'host-helpers.js'))
  await copyFile(new URL('./connection-manager.js',import.meta.url),join(directory,'connection-manager.js'))
  await copyFile(new URL('./installation-version.js',import.meta.url),join(directory,'installation-version.js'))
  await copyFile(new URL('./installation-sources.js',import.meta.url),join(directory,'installation-sources.js'))
  await copyFile(new URL('./cli-display-store.js',import.meta.url),join(directory,'cli-display-store.js'))
  await copyFile(new URL('./general-settings.js',import.meta.url),join(directory,'general-settings.js'))
  await copyFile(new URL('./plugin-updates.js',import.meta.url),join(directory,'plugin-updates.js'))
  await copyFile(new URL('./sub2api-mcp.js',import.meta.url),join(directory,'sub2api-mcp.js'))
  await copyFile(new URL('./sub2api-config.js',import.meta.url),join(directory,'sub2api-config.js'))
  await copyFile(new URL('./sub2api-keychain.js',import.meta.url),join(directory,'sub2api-keychain.js'))
  for(const file of ['platform-runtime.js','windows-secure-storage.js','github-updates.js','profile-plugin-installer.js','plugin-update-worker.mjs','cli-binary-installation.js','cli-npm-installation.js'])await copyFile(new URL('./'+file,import.meta.url),join(directory,file))
  await mkdir(join(directory,'workbench-host'))
  await copyFile(new URL('./workbench-host/idle-release.js',import.meta.url),join(directory,'workbench-host/idle-release.js'))
  await copyFile(new URL('./cli-preferences.js',import.meta.url),join(directory,'cli-preferences.js'))
  await copyFile(new URL('./cli-catalog.js',import.meta.url),join(directory,'cli-catalog.js'))
  await copyFile(new URL('./cli-protocols.js',import.meta.url),join(directory,'cli-protocols.js'))
  await copyFile(new URL('./cli-brands.json',import.meta.url),join(directory,'cli-brands.json'))
  await copyFile(new URL('./remote-connections.mjs',import.meta.url),join(directory,'remote-connections.mjs'))
  await copyFile(new URL('./session-import-id.mjs',import.meta.url),join(directory,'session-import-id.mjs'))
  await copyFile(new URL('./usage-statistics.mjs',import.meta.url),join(directory,'usage-statistics.mjs'))
  await copyFile(new URL('./usage-source-io.mjs',import.meta.url),join(directory,'usage-source-io.mjs'))
  await copyFile(new URL('./usage-costs.mjs',import.meta.url),join(directory,'usage-costs.mjs'))
  await copyFile(new URL('./usage-lifetime.mjs',import.meta.url),join(directory,'usage-lifetime.mjs'))
  await writeFile(join(directory,'package.json'),JSON.stringify({type:'module'}))
  const {apply:isolatedApply}=await import(pathToFileURL(join(directory,'management.mjs')).href)
  for(const content of [null,'SECRET malformed',JSON.stringify({version:'1.2.3',engines:{}})]){
   if(content===null)await rm(join(directory,'package.json'));else await writeFile(join(directory,'package.json'),content)
   const f=informationFixture(isolatedApply);const r=await f.request();assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:{code:'unavailable'}});assert.equal(f.accountReads,0)
  }
 }finally{await rm(directory,{recursive:true,force:true})}
})
test('independent owner route authenticates before any configuration reads',async()=>{
 assert.deepEqual(inject,['connection','configEditor','subprocess','localHarnessWorkbench','sessionPersistence']);const f=fixture();assert.equal(f.route.path,'/api/local-harness-settings');assert.deepEqual(f.route.methods,['GET','POST']);
 for(const admission of [{rejection:401},{rejection:403},{peer:{principal:{kind:'api'}}}]){f.admission=admission;for(const method of ['GET','POST']){assert.ok([401,403].includes((await f.request(method,method==='POST'?{invalid:true}:undefined)).status));assert.equal(f.reads,0);assert.equal(f.edits,0)}}
})
test('GET redacts raw and argv tail while revision includes secrets and generation',async()=>{
 const f=fixture(),a=await f.get();assert.match(a.revision,/^[a-f0-9]{64}$/);assert.equal(a.configuration.executable,'node');assert.equal(a.reloadImpact,'closes-idle-handles');assert.deepEqual(Object.keys(a.configuration).sort(),['executable','graceMs','rpcTimeoutMs','maxFrameBytes','stderrMaxBytes','maxTaskChars','maxResultChars','maxOutputChars','maxListItems','maxWaitMs','toolTimeoutMs'].sort());assert.ok(!JSON.stringify(a).includes('SECRET'));
 f.raw.argv[2]='other-secret';assert.notEqual((await f.get()).revision,a.revision);const b=await f.get();f.runtime.generation='new';assert.notEqual((await f.get()).revision,b.revision);const c=await f.get();f.inherited.privateToken='SECRET';assert.notEqual((await f.get()).revision,c.revision)
})
test('POST preserves argv tail and unedited raw fields and awaits settled fresh generation',async()=>{
 const f=fixture();let settled=false;f.settle=async()=>{await Promise.resolve();settled=true};f.raw.extra={secret:'SECRET'};const r=await f.post({executable:'node-new',maxListItems:70});assert.equal(r.status,200);const result=await r.json();assert.equal(result.status,'applied');assert.ok(settled);assert.equal(result.generation,'generation-two');assert.deepEqual(f.raw.argv,['node-new','secret-script','--token=SECRET']);assert.deepEqual(f.raw.extra,{secret:'SECRET'});assert.equal(f.raw.maxListItems,70);assert.equal(f.released,1);assert.ok(!JSON.stringify(result).includes('SECRET'))
})
test('invalid or arbitrary addressing payloads cannot enter ConfigEditor',async()=>{
 for(const [changes,extra] of [[{directory:'D:\\other'},{}],[{argv:['evil']},{}],[{maxListItems:0},{}],[{maxListItems:1.5},{}],[{maxFrameBytes:2**40},{}],[{executable:''},{}],[{executable:'node\n--evil'},{}],[{maxWaitMs:6000},{}],[{maxListItems:20},{entryId:'other'}],[{maxListItems:20},{path:'D:\\other'}],[{maxListItems:20},{confirmReload:false}],[{},{}]]){const f=fixture();const r=await f.post(changes,extra);assert.equal(r.status,400);assert.equal(f.edits,0)}
})
test('stale revision never edits and callback race revalidates full raw and generation',async()=>{
 const stale=fixture();assert.equal((await stale.post({maxListItems:20},{expectedRevision:'0'.repeat(64)})).status,409);assert.equal(stale.edits,0);
 for(const mutate of [f=>{f.raw.argv[2]='changed'},f=>{f.inherited.privateToken='changed'},f=>{f.runtime={...f.runtime,generation:'changed'}},f=>{f.runtime.controller.closing=true},f=>{f.lostLease=true}]){const f=fixture();f.beforeCallback=()=>mutate(f);const r=await f.post({maxListItems:20});assert.ok([409,503].includes(r.status));assert.equal(f.raw.maxListItems,50);assert.equal(f.released,1)}
})
test('unavailable or wrong fixed target never edits',async()=>{
 for(const mutate of [f=>{f.runtime=undefined},f=>{f.entry.options.id='arbitrary'},f=>{f.entry.options.name='other-package'}]){const f=fixture();mutate(f);assert.equal((await f.request()).status,503);assert.equal(f.edits,0)}
})
test('busy and unsettled reservations fail closed without editing',async()=>{
 for(const code of ['busy','unknown-outcome','reconfiguring','closing']){const f=fixture();f.busy=code;const r=await f.post({maxListItems:20});assert.ok([409,503].includes(r.status));assert.equal(f.edits,0);assert.ok(!(await r.text()).includes('SECRET'))}
})
test('edit rejection and missing fresh runtime return unknown and release original lease',async()=>{
 for(const fail of [f=>{f.failure=true},f=>{f.disappear=true;f.settle=()=>{f.runtime=undefined}}]){const f=fixture();fail(f);const r=await f.post({maxListItems:20});assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:{code:'unknown'}});assert.equal(f.released,1)}
})
test('bounded UTF8 body reader rejects oversized stream and never calls text',async()=>{
 const f=fixture();let cancelled=false;const body=new ReadableStream({start(c){c.enqueue(new Uint8Array(65537))},cancel(){cancelled=true}});const r=await f.route.fetch({method:'POST',url:'http://localhost/api/local-harness-settings',headers:new Headers(),body,text(){throw new Error('unbounded text')}});assert.equal(r.status,400);assert.ok(cancelled);assert.equal(f.edits,0)
})
test('inherited values participate in validation and executable tail fallback',async()=>{
 const f=fixture();f.inherited=structuredClone(defaults);f.raw={maxListItems:50};f.entry.options.config=f.raw;const r=await f.post({executable:'other-node'});assert.equal(r.status,200);assert.deepEqual(f.raw.argv,['other-node','secret-script','--token=SECRET']);assert.deepEqual(f.raw.cli.codex.argv,f.raw.argv);assert.equal(f.raw.maxListItems,50);assert.equal(f.released,1)
})
function inheritedCliFixture() {
 const f=fixture()
 f.inherited={...structuredClone(defaults),directory:f.raw.directory,claudeArgv:['claude'],
  cli:{codex:{argv:['node','/inherited/codex.cjs','--keep-tail'],customInherited:'codex'},
   claude:{argv:['/inherited/claude','--keep-claude'],enabled:false,customInherited:'claude'},
   'qwen-code':{enabled:false,custom:'keep'},'future-cli':{enabled:false,unknownInherited:1}}}
 f.raw={maxListItems:50,unknownRaw:{keep:true},cli:{codex:{customCurrent:'keep'},'future-cli':{unknownCurrent:2}}}
 f.entry.options.config=f.raw
 f.runtime.config=resolveConfig(mergeCliConfig(f.inherited,f.raw))
 return f
}
function preservedCliConfig(f) {
 assert.deepEqual(f.raw.cli.claude,f.inherited.cli.claude)
 assert.deepEqual(f.raw.cli['qwen-code'],{enabled:false,custom:'keep'})
 assert.deepEqual(f.raw.cli['future-cli'],{enabled:false,unknownInherited:1,unknownCurrent:2})
 assert.equal(f.raw.cli.codex.customInherited,'codex')
 assert.equal(f.raw.cli.codex.customCurrent,'keep')
 assert.deepEqual(f.raw.unknownRaw,{keep:true})
 assert.equal(f.raw.maxListItems,50)
}
test('settings executable API preserves inherited/current CLI entries, unknown fields and selected tail',async()=>{
 const f=inheritedCliFixture()
 const response=await f.post({executable:'/new/node'})
 assert.equal(response.status,200)
 assert.deepEqual(f.raw.argv,['/new/node','/inherited/codex.cjs','--keep-tail'])
 assert.deepEqual(f.raw.cli.codex.argv,f.raw.argv)
 preservedCliConfig(f)
})
test('configure/install/update API writes preserve inherited/current CLI configuration through ConfigEditor',async t=>{
 for(const action of ['configure','install','update']) {
  const f=inheritedCliFixture()
  const directory=await mkdtemp(join(tmpdir(),`management-${action}-`))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  const entry=join(directory,'tools/codex/node_modules/@openai/codex/bin/codex.js')
  f.inherited.directory=directory
  f.inherited.cli.codex.argv=action==='configure'?['codex']:action==='install'?['/missing/codex']: [process.execPath,'--no-warnings',entry,'--keep-tail']
  f.inherited.cli.codex.entryIndex=action==='update'?2:0
  if(action==='update') {
   await mkdir(join(directory,'tools/codex/node_modules/@openai/codex/bin'),{recursive:true})
   await writeFile(entry,'original')
   await writeFile(join(directory,'tools/codex/package.json'),JSON.stringify({name:'dsh-managed-codex',private:true}))
  }
  f.runtime.config=resolveConfig(mergeCliConfig(f.inherited,f.raw))
  let installs=0
  const previousGet=f.ctx.get
  f.ctx.get=key=>key==='profileContext'?{packageManager:{command:process.execPath,args:['/fixture/pnpm.mjs'],env:{}}}:previousGet(key)
  f.ctx.subprocess={
   resolveExecutable:async value=>{
    if(value===process.execPath)return value
    if(action==='configure'&&(value==='codex'||value==='/found/codex'))return '/found/codex'
    throw Error('not found')
   },
   spawn(spec) {
    let work=Promise.resolve(),output=''
    if(spec.argv.includes('add')) {
     installs++
     const target=join(spec.cwd,'node_modules/@openai/codex/bin/codex.js')
     work=mkdir(join(spec.cwd,'node_modules/@openai/codex/bin'),{recursive:true}).then(()=>writeFile(target,'new'))
    }else {
     assert.equal(spec.argv.at(-1),'--version')
     output=spec.argv.length===2&&spec.argv[0]===process.execPath?'v24.21.0':
      action==='update'&&spec.argv[2]===entry?'codex-cli 0.166.0-rc.2':'codex-cli 0.166.0'
    }
    return {stdout:Readable.from([output]),done:work.then(()=>({exitCode:spec.argv[0]==='codex'?1:0})),terminate(){},waitForExit:async()=>{await work;return true}}
   },
  }
  const response=await f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',body:JSON.stringify({
   action,harness:'codex',expectedRevision:(await f.get()).revision,
  })}))
  assert.equal(response.status,200,`${action}: ${await response.clone().text()}`)
  assert.equal((await response.json()).item.status,'configured')
  preservedCliConfig(f)
  assert.deepEqual(f.raw.cli.codex.argv,f.raw.argv)
  assert.equal(f.edits,1)
  assert.equal(installs,action==='configure'?0:1)
  if(action==='update') {
   assert.equal(f.raw.argv.at(-1),'--keep-tail')
   assert.equal(f.raw.argv[1],'--no-warnings')
   assert.ok(f.raw.argv[2].includes('/candidate-'))
   assert.equal(f.raw.cli.codex.entryIndex,2)
   assert.equal(await readFile(entry,'utf8'),'original')
  }
  if(action==='install')assert.equal(f.raw.cli.codex.entryIndex,1)
 }
})
test('owner launch API distinguishes launcher from CLI entry and preserves each unedited argv argument',async()=>{
 for(const [changes,expected] of [
  [{executable:'/new/node'},['/new/node','/inherited/codex.cjs','--keep-tail']],
  [{cliEntry:'/new/codex.cjs'},['node','/new/codex.cjs','--keep-tail']],
  [{argv:['/new/node','--no-warnings','/new/codex.cjs','--tail'],entryIndex:2},['/new/node','--no-warnings','/new/codex.cjs','--tail']],
 ]) {
  const f=inheritedCliFixture()
  f.ctx.subprocess={resolveExecutable(){throw Error('preference reads never probe')},spawn(){throw Error('must not spawn')}}
  const before=await (await f.preferencesRequest()).json()
  assert.deepEqual(before.launchSettings[0],{id:'codex',argv:['node','/inherited/codex.cjs','--keep-tail'],
   launcherExecutable:'node',cliEntry:'/inherited/codex.cjs',entryIndex:1,mode:'explicit'})
  assert.equal(before.contractVersion,CLI_CONTRACT_VERSION)
  const response=await f.preferencePost({action:'set-launch',harness:'codex',changes})
  assert.equal(response.status,200,await response.clone().text())
  const result=await response.json()
  assert.equal(result.status,'applied')
  assert.deepEqual(result.launchSettings[0].argv,expected)
  assert.equal(result.launchSettings[0].entryIndex,changes.entryIndex??1)
  preservedCliConfig(f)
 }
})
test('per-ID path save/reset covers every catalog ID without admitting candidate adapters',async()=>{
 for(const id of ['codex','claude','qwen-code','kimi-code'])for(const action of ['set-launch','reset-launch']) {
  const f=inheritedCliFixture()
  if(action==='reset-launch') {
   f.raw.cli={...f.raw.cli,[id]:{...f.raw.cli[id],argv:['/old/cli'],entryIndex:0}}
   f.runtime.config=resolveConfig(mergeCliConfig(f.inherited,f.raw))
  }
  const response=await f.preferencePost({action,harness:id,...(action==='set-launch'?{changes:{executable:'/custom/cli'}}:{})})
  assert.equal(response.status,200,`${id} ${action}: ${await response.clone().text()}`)
  const row=(await response.json()).launchSettings.find(row=>row.id===id)
  assert.equal(row.mode,action==='reset-launch'?'automatic':'explicit')
  assert.equal(row.launcherExecutable,action==='set-launch'?'/custom/cli':{codex:'codex',claude:'claude','qwen-code':'qwen','kimi-code':'kimi'}[id])
  if(id==='qwen-code')assert.equal(f.raw.cli[id].enabled,false)
  if(id==='claude')assert.equal(f.raw.cli[id].enabled,false)
  if(id!=='codex')assert.deepEqual(f.raw.cli.codex.argv,f.inherited.cli.codex.argv)
 }
})
test('Main/More move is Host-confirmed, persistent across route instances, and shared with connections',async()=>{
 const f=connectionFixture()
 f.inherited.cliDisplay={custom:'keep',entries:[{id:'future-cli',section:'more',unknown:'keep'}]}
 f.runtime.config.cliDisplay=f.inherited.cliDisplay
 const before=await (await f.preferencesRequest()).json()
 const response=await f.preferencePost({action:'move',harness:'kimi-code',section:'main',beforeHarness:'codex'})
 assert.equal(response.status,200,await response.clone().text())
 const result=await response.json()
 assert.notEqual(result.revision,before.revision)
 assert.deepEqual(result.display.entries.map(row=>row.id),['future-cli','kimi-code',...catalogIds.filter(id=>id!=='kimi-code')])
 const persisted=JSON.parse(await readFile(join(f.raw.directory,'preferences/cli-display.json'),'utf8')).display
 assert.deepEqual(persisted.entries[0],{id:'future-cli',section:'more',unknown:'keep'})
 assert.equal(persisted.custom,'keep')
 apply(f.ctx)
 const other=await (await f.preferencesRequest()).json()
 assert.deepEqual(other.display,result.display)
 const list=await (await f.connections.fetch(new Request('http://localhost/api/local-harness-connections'))).json()
 assert.deepEqual(list.display.entries,result.display.entries)
 assert.deepEqual(list.display.items,[{id:'kimi-code',section:'main'},{id:'codex',section:'main'},
  {id:'claude',section:'main'},...catalogIds.filter(id=>!['kimi-code','codex','claude'].includes(id)).map(id=>({id,section:'more'}))])
 assert.equal((await f.preferencesRequest('POST',{action:'move',harness:'claude',section:'more',beforeHarness:null,expectedRevision:before.revision,confirmReload:true})).status,409)
 assert.equal(f.edits,0)
 assert.equal(f.released,0)
 assert.equal(f.runtime.generation,before.generation)
})
test('reset-order restores catalog defaults independently of ConfigEditor',async()=>{
 const f=fixture()
 f.raw.cliDisplay={entries:[{id:'claude',section:'more'},{id:'codex',section:'main'}],unknown:1}
 f.runtime.config.cliDisplay=f.raw.cliDisplay
 const response=await f.preferencePost({action:'reset-order'})
 assert.equal(response.status,200)
 assert.deepEqual((await response.json()).display.entries,catalogIds.map(id=>({id,section:'auto'})))
 assert.deepEqual(f.raw.cliDisplay,{entries:[{id:'claude',section:'more'},{id:'codex',section:'main'}],unknown:1})
 assert.deepEqual(JSON.parse(await readFile(join(f.raw.directory,'preferences/cli-display.json'),'utf8')).display,{entries:[],unknown:1})
 assert.equal(f.edits,0);assert.equal(f.released,0)
})
test('preference endpoints authenticate owner, validate input and never treat DeepSeek as external CLI',async()=>{
 const f=fixture()
 for(const admission of [{rejection:401},{peer:{principal:{kind:'api'}}}]) {
  f.admission=admission
  for(const method of ['GET','POST'])assert.ok([401,403].includes((await f.preferencesRequest(method,method==='POST'?{}:undefined)).status))
  assert.equal(f.reads,0);assert.equal(f.edits,0)
 }
 f.admission={peer:{principal:{kind:'owner'}}}
 for(const body of [
  {action:'set-launch',harness:'native',changes:{argv:['evil']}},
  {action:'set-launch',harness:'codex',changes:{argv:['node'],entryIndex:2}},
  {action:'set-launch',harness:'codex',changes:{executable:'node\n--evil'}},
  {action:'set-launch',harness:'codex',changes:{executable:'node',cliEntry:'script'}},
  {action:'move',harness:'codex',section:'main',beforeHarness:'codex'},
  {action:'move',harness:'codex',section:'auto',beforeHarness:null},
  {action:'move',harness:'codex',section:'more',beforeHarness:'native'},
  {action:'reset-order',entries:[]},
  {action:'reset-order',confirmReload:'false'},
 ])assert.equal((await f.preferencePost(body)).status,400,JSON.stringify(body))
 assert.equal((await f.preferencesRequest('PUT')).status,405)
 assert.equal((await f.preferencesRequest('GET',undefined,'?path=evil')).status,400)
 assert.equal(f.edits,0)
})
test('preference writes fail closed on lease/callback races and unknown reloads',async()=>{
 for(const [mutate,code] of [
  [f=>{f.busy='busy'},'busy'],
  [f=>{f.beforeCallback=()=>{f.inherited.cli['qwen-code'].custom='changed'}},'conflict'],
  [f=>{f.beforeCallback=()=>{f.entry.options.name='other'}},'conflict'],
  [f=>{f.unreconciled=true},'unknown'],
  [f=>{f.failure=true},'unknown'],
 ]) {
  const f=inheritedCliFixture();mutate(f)
  const response=await f.preferencePost({action:'set-launch',harness:'codex',changes:{cliEntry:'/new/cli.cjs'}})
  assert.equal((await response.json()).error.code,code)
  assert.equal(f.released,code==='busy'?0:1)
 }
 const f=inheritedCliFixture();let unblock,entered
 const pending=new Promise(resolve=>{entered=resolve})
 f.settle=()=>{entered();return new Promise(resolve=>{unblock=resolve})}
 const first=f.preferencePost({action:'set-launch',harness:'codex',changes:{cliEntry:'/new/cli.cjs'}})
 await pending
 assert.equal((await f.preferencePost({action:'reset-order',confirmReload:false})).status,200)
 unblock()
 assert.equal((await first).status,200)
})
test('a launcher with an unknown CLI-entry position requires an explicit complete argv before entry editing',async()=>{
 const f=inheritedCliFixture()
 f.inherited.cli.codex.argv=['node','--no-warnings','/old/codex.cjs','--tail']
 f.runtime.config=resolveConfig(mergeCliConfig(f.inherited,f.raw))
 const view=await (await f.preferencesRequest()).json()
 assert.equal(view.launchSettings[0].cliEntry,null)
 assert.equal((await f.preferencePost({action:'set-launch',harness:'codex',changes:{cliEntry:'/new/codex.cjs'}})).status,400)
 assert.equal(f.edits,0)
 const save=await f.preferencePost({action:'set-launch',harness:'codex',
  changes:{argv:['node','--no-warnings','/old/codex.cjs','--tail'],entryIndex:2}})
 assert.equal(save.status,200)
 const update=await f.preferencePost({action:'set-launch',harness:'codex',changes:{cliEntry:'/new/codex.cjs'}})
 assert.equal(update.status,200)
 assert.deepEqual((await update.json()).launchSettings[0].argv,['node','--no-warnings','/new/codex.cjs','--tail'])
})
test('update API treats equal or newer managed versions as no-op without editing or downloading',async t=>{
 for(const version of ['0.166.0','0.200.0','0.166.0+local']) {
  const f=fixture()
  const directory=await mkdtemp(join(tmpdir(),'management-update-noop-'))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  const entry=join(directory,'tools/codex/node_modules/@openai/codex/bin/codex.js')
  await mkdir(join(directory,'tools/codex/node_modules/@openai/codex/bin'),{recursive:true})
  await writeFile(entry,'selected')
  await writeFile(join(directory,'tools/codex/package.json'),JSON.stringify({name:'dsh-managed-codex',private:true}))
  f.raw.directory=directory;f.raw.argv=[process.execPath,entry,'--tail']
  f.runtime.config=resolveConfig(f.raw)
  f.ctx.subprocess={resolveExecutable:async value=>{if(value===process.execPath)return value;throw Error('missing')},
   spawn(spec) {
    assert.equal(spec.argv.at(-1),'--version')
    assert.equal(spec.argv.includes('add'),false)
    return {stdout:Readable.from([`codex-cli ${version}`]),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}
   }}
  const before=await f.get(),argv=[...f.raw.argv]
  const response=await f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',
   body:JSON.stringify({action:'update',harness:'codex',expectedRevision:before.revision})}))
  assert.equal(response.status,200)
  const result=await response.json()
  assert.equal(result.item.canUpdate,false);assert.equal(result.item.version,version)
  assert.equal(result.revision,before.revision);assert.equal(result.generation,before.generation)
  assert.equal(f.edits,0);assert.deepEqual(f.raw.argv,argv)
 }
})
test('lease lost before ConfigEditor prevents any edit',async()=>{
 const f=fixture();f.onLease=()=>{f.lostLease=true};const r=await f.post({maxListItems:20});assert.equal(r.status,503);assert.equal(f.edits,0);assert.equal(f.released,1)
})
test('POST remains pending throughout reconcile and target disposal',async()=>{
 const f=fixture();let enter,settle;const entered=new Promise(resolve=>{enter=resolve});const barrier=new Promise(resolve=>{settle=resolve});f.settle=async()=>{f.runtime=undefined;enter();await barrier};let done=false;const pending=f.post({maxListItems:20}).then(r=>{done=true;return r});await entered;assert.equal(done,false);assert.equal(f.released,0);assert.equal((await f.request()).status,503);settle();const r=await pending;assert.equal(r.status,200);assert.equal((await r.json()).generation,'generation-two');assert.equal(f.released,1)
})
test('Connection trust rejects cross-origin requests before configuration access',async()=>{
 const f=fixture();f.trustRejection=403;const r=await f.request('POST',{invalid:true});assert.equal(r.status,403);assert.equal(f.reads,0);assert.equal(f.edits,0)
})
test('fulfilled edit without effective requested values is unknown, not applied',async()=>{
 const f=fixture();f.unreconciled=true;const r=await f.post({maxListItems:20});assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:{code:'unknown'}});assert.equal(f.released,1)
})
test('malformed JSON, query addressing and oversized declared content are rejected',async()=>{
 const f=fixture();for(const request of [new Request('http://localhost/api/local-harness-settings',{method:'POST',body:'{' }),new Request('http://localhost/api/local-harness-settings?entry=other'),new Request('http://localhost/api/local-harness-settings',{method:'POST',body:'{}',headers:{'content-length':'65537'}})])assert.equal((await f.route.fetch(request)).status,400);assert.equal(f.edits,0)
})

test('display actions work while execution is busy, preserve runtime and migrate unknown fields without editor writes',async()=>{
 const f=connectionFixture(),service=f.runtime,raw=structuredClone(f.raw)
 f.busy='busy'
 f.onLease=()=>{throw Error('display must not acquire a native handle barrier')}
 const before=await (await f.preferencesRequest()).json()
 assert.deepEqual(before.actions.move,{confirmReload:false,reloadImpact:'none'})
 assert.deepEqual(before.actions['set-launch'],{confirmReload:true,reloadImpact:'closes-idle-handles'})
 const response=await f.preferencesRequest('POST',{action:'move',harness:'claude',section:'more',beforeHarness:null,expectedRevision:before.revision})
 assert.equal(response.status,200)
 const saved=await response.json()
 assert.equal(saved.generation,before.generation);assert.notEqual(saved.revision,before.revision)
 assert.equal(f.runtime,service);assert.deepEqual(f.raw,raw);assert.equal(f.edits,0);assert.equal(f.released,0)
 assert.equal((await f.preferencesRequest('POST',{action:'reset-order',expectedRevision:before.revision})).status,409)
 apply(f.ctx)
 assert.deepEqual((await (await f.preferencesRequest()).json()).display,saved.display)
 assert.equal((await f.preferencesRequest('POST',{action:'set-launch',harness:'codex',changes:{executable:'/new/node'},
  confirmReload:true,expectedRevision:saved.revision})).status,409)
 assert.equal(f.runtime,service)
})

test('Kimi/Qwen installation API publishes progress, failure/retry and verified config without touching another CLI',async t=>{
 for(const id of ['kimi-code','qwen-code']) {
  const f=fixture()
  let failed=true,unblock,entered
  const enteredPromise=new Promise(done=>{entered=done})
  const gate=new Promise(done=>{unblock=done})
  const bytes=Buffer.from('native fixture')
  t.mock.method(globalThis,'fetch',async url=>{
   if(url.includes('/latest')){entered();await gate}
   if(url.includes('/manifest.json'))return Response.json({platforms:{'darwin-arm64':{filename:'kimi',
    checksum:createHash('sha256').update(bytes).digest('hex')}}})
   if(url.includes('/binaries/'))return new Response(bytes)
   return url.includes('registry.npmjs.org')?Response.json({name:'@qwen-code/qwen-code',version:'2.6.2'}):new Response('2.6.2')
  })
  const get=f.ctx.get
  f.ctx.get=key=>key==='profileContext'?{packageManager:{command:process.execPath,args:['/fixture/pnpm.mjs'],env:{}}}:get(key)
  f.ctx.subprocess={
   resolveExecutable:async value=>{if(value===process.execPath||value.startsWith(f.raw.directory+'/tools/'))return value;throw Error('missing')},
   spawn(spec) {
    let work=Promise.resolve(),output='',exitCode=0
    if(spec.argv.includes('add')) {
     const entry=join(spec.cwd,'node_modules/@qwen-code/qwen-code/cli-entry.js')
     work=mkdir(join(spec.cwd,'node_modules/@qwen-code/qwen-code'),{recursive:true}).then(()=>writeFile(entry,'fixture'))
     if(failed)exitCode=1
    }else if(spec.argv.length===2&&spec.argv[0]===process.execPath)output='v24.21.0'
    else {output='2.6.2';if(failed)exitCode=1}
    return {stdout:Readable.from([output]),done:work.then(()=>({exitCode})),terminate(){},waitForExit:async()=>{await work;return true}}
   },
  }
  const post=async()=>f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',
   body:JSON.stringify({action:'install',harness:id,expectedRevision:(await f.get()).revision})}))
  const first=post()
  await enteredPromise
  const during=await (await f.connections.fetch(new Request('http://localhost/api/local-harness-connections'))).json()
  assert.equal(during.operation.harness,id);assert.equal(during.operation.phase,'checking')
  assert.equal((await post()).status,409)
  unblock()
  assert.equal((await first).status,503)
  const failure=await (await f.connections.fetch(new Request('http://localhost/api/local-harness-connections'))).json()
  assert.equal(failure.operation,null);assert.equal(failure.lastOperation.status,'failed')
  assert.equal(f.edits,0)
  failed=false
  const result=await post()
  assert.equal(result.status,200,await result.clone().text())
  const applied=await result.json()
  assert.equal(applied.item.status,'configured');assert.equal(applied.item.version,'2.6.2')
  assert.equal(applied.item.installationKind,'managed');assert.equal(applied.item.canInstall,false)
  assert.equal(applied.item.authentication,'not-checked')
  assert.deepEqual(f.raw.argv,defaults.argv);assert.equal(f.edits,1)
  const state=await (await f.connections.fetch(new Request('http://localhost/api/local-harness-connections'))).json()
  assert.equal(state.lastOperation.status,'succeeded');assert.equal(state.operation,null)
 }
})

test('version check runs without reload while busy and failure clears latest instead of claiming up to date',async t=>{
 const f=connectionFixture();f.busy='busy'
 let failed=false
 t.mock.method(globalThis,'fetch',async()=>{if(failed)throw Error('SECRET');return Response.json({name:'@openai/codex',version:'0.200.0'})})
 const post=async()=>f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',
  body:JSON.stringify({action:'check-updates',harness:'codex',expectedRevision:(await f.get()).revision})}))
 const response=await post()
 assert.equal(response.status,200)
 const state=(await response.json()).item
 assert.equal(state.latestVersion,'0.200.0');assert.equal(state.updateAvailable,true)
 assert.equal(state.canUpdate,false);assert.equal(state.updateDiagnostic,'external-installation')
 assert.equal(state.versionState,'checked');assert.equal(f.edits,0);assert.equal(f.released,0)
 failed=true
 assert.equal((await post()).status,503)
 const list=await (await f.connections.fetch(new Request('http://localhost/api/local-harness-connections'))).json()
 const item=list.items.find(item=>item.id==='codex')
 assert.equal(item.versionState,'failed');assert.equal(item.latestVersion,null);assert.equal(item.canUpdate,false)
 assert.equal(item.updateDiagnostic,'version-check-failed');assert.doesNotMatch(JSON.stringify(list),/SECRET/)
})
test('version check cannot label a replaced runtime or launcher with the captured result',async t=>{
 const f=connectionFixture()
 let enter,unblock
 const entered=new Promise(done=>{enter=done}),gate=new Promise(done=>{unblock=done})
 t.mock.method(globalThis,'fetch',async()=>{enter();await gate;return Response.json({name:'@openai/codex',version:'0.200.0'})})
 const revision=(await f.get()).revision
 const pending=f.connections.fetch(new Request('http://localhost/api/local-harness-connections',{method:'POST',
  body:JSON.stringify({action:'check-updates',harness:'codex',expectedRevision:revision})}))
 await entered
 f.runtime.generation='replacement'
 unblock()
 const response=await pending
 assert.equal(response.status,409)
 assert.deepEqual(await response.json(),{error:{code:'conflict'}})
 assert.equal(f.edits,0);assert.equal(f.released,0)
})

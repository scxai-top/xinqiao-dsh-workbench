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
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HarnessSessions, FileSessionRepository } from './runtime.mjs'
import { FileOperationJournal } from './controller.js'

import { installConsole } from './console-host.js'
const config = { argv:['node','SECRET-ARGV'], directory:'SECRET-DIRECTORY', graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:2,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70,extra:'SECRET-CONFIG' }
async function fixture(t, count=0, overrides={}) {
 const directory=await mkdtemp(join(tmpdir(),'delegation-console-'))
 t.after(async()=>{assert.ok(directory.startsWith(join(tmpdir(),'delegation-console-')));await rm(directory,{recursive:true,force:true})})
 const repository=new FileSessionRepository(join(directory,'native'))
 const journal=new FileOperationJournal(join(directory,'journal'))
 const core=new HarnessSessions(repository,()=>{throw new Error('Must not create')})
 for(let i=0;i<count;i++) await repository.reserve({hostId:`host-${i}`,backendId:'codex',requestId:`SECRET-REQUEST-${i}`,cwd:directory,permission:'read-only',nativeRef:'SECRET-NATIVE',state:i===1?'running':'ready',events:[{sequence:1,type:'SECRET-EVENT',data:'SECRET-EVENT-TEXT'}],lastOutcome:{status:'completed',text:'SECRET-OUTPUT'},source:{provider:'SECRET-PROVIDER',model:'SECRET-MODEL'}})
 await journal.transaction(data=>{data.sessions.push({hostId:'host-0',parentId:'parent-0',extra:'SECRET-MAPPING'});data.turns.push({hostId:'host-0',parentId:'parent-0',requestId:'SECRET-TURN-ID',text:'SECRET-PROMPT',state:'reserved'});return null})
 let route, active=false, resolutions=0, admission={peer:{principal:{kind:'owner'}}}
 const effects=[]
 const ctx={effect:callback=>{effects.push(callback())},connection:{admit:request=>{assert.ok(request.headers instanceof Headers);return admission},fetch:{register:value=>{assert.equal(active,false);route=value;active=true;return async()=>{active=false}}}},subprocess:{resolveExecutable:async executable=>{assert.equal(executable,'node');resolutions++;return executable},spawn:()=>{throw new Error('Must not spawn')}}}
 installConsole(ctx,{repository,journal,core,config:{...config,...overrides}})
 t.after(async()=>{for(const cleanup of effects.reverse())await cleanup?.()})
 return {ctx,repository,journal,core,directory,get route(){return route},get active(){return active},get resolutions(){return resolutions},setAdmission:value=>{admission=value},dispose:async()=>{for(const cleanup of effects.splice(0).reverse())await cleanup?.()},request:(query='',method='GET')=>route.fetch(new Request(`http://localhost/api/local-harness-console${query}`,{method}))}
}

test('Claude connection detection is independent and never leaks arguments or claims login',async t=>{
 const f=await fixture(t,0,{claudeArgv:['claude','SECRET-CLAUDE']})
 f.ctx.subprocess.resolveExecutable=async executable=>{if(executable==='claude')throw Error('SECRET-ERROR');return executable}
 const result=await (await f.request()).json()
 assert.deepEqual(result.backends.map(({id,configured,available})=>({id,configured,available})),[{id:'codex',configured:true,available:true},{id:'claude',configured:true,available:false}])
 assert.doesNotMatch(JSON.stringify(result),/SECRET/)
})

test('registers an exact GET fetch route and removes it with the owning effect',async t=>{
 const f=await fixture(t)
 assert.equal(f.route.path,'/api/local-harness-console');assert.deepEqual(f.route.methods,['GET']);assert.equal(f.route.requestBody,'buffered');assert.equal(typeof f.route.fetch,'function')
 assert.equal(f.active,true);await f.dispose();assert.equal(f.active,false)
})
test('returns only projected metadata and explicit configuration without task content',async t=>{
 const f=await fixture(t,3);const response=await f.request();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store')
 const result=await response.json()
 assert.deepEqual(result.configuration,{executable:'node',approvalPolicy:'never',graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:2,maxWaitMs:60000,toolTimeoutMs:120000})
 assert.equal(result.backend.id,'codex');assert.equal(result.backend.available,true);assert.match(result.backend.detail,/authentication.*not checked/i)
 assert.deepEqual(result.sessions,{items:[{hostId:'host-0',backendId:'codex',state:'ready',cwd:f.directory,permission:'read-only',parentId:'parent-0',attached:false},{hostId:'host-1',backendId:'codex',state:'running',cwd:f.directory,permission:'read-only',parentId:null,attached:false}],total:3,nextOffset:2})
 assert.doesNotMatch(JSON.stringify(result),/SECRET/);assert.equal(f.resolutions,1)
})
test('projects live attachment from the existing core without creating or executing sessions',async t=>{
 const f=await fixture(t,1)
 const unregister=f.core.register({id:'codex',inspect:async()=>{throw new Error('Must only resolve launcher')},create:async()=>{throw new Error('Must not create')},resume:async()=>({nativeRef:'SECRET-NATIVE',execute:async()=>{throw new Error('Must not execute')},cancel:async()=>{throw new Error('Must not cancel')},close:async()=>{}})})
 t.after(unregister)
 await f.core.restore('host-0')
 const result=await (await f.request()).json()
 assert.equal(result.sessions.items[0].attached,true)
})
test('pages records by stable host identity rather than reservation order',async t=>{
 const f=await fixture(t)
 for(const hostId of ['z-last','a-first'])await f.repository.reserve({hostId,backendId:'codex',requestId:hostId,cwd:f.directory,permission:'read-only',nativeRef:null,state:'ready',events:[],lastOutcome:null})
 const result=await (await f.request('?limit=1')).json()
 assert.equal(result.sessions.items[0].hostId,'a-first');assert.equal(result.sessions.nextOffset,1)
})
test('honors offset and limit, including terminal and empty pages',async t=>{
 const f=await fixture(t,3)
 const page=await (await f.request('?offset=1&limit=1')).json();assert.equal(page.sessions.items[0].hostId,'host-1');assert.equal(page.sessions.nextOffset,2)
 const last=await (await f.request('?offset=2')).json();assert.equal(last.sessions.items.length,1);assert.equal(last.sessions.nextOffset,null)
 const empty=await (await f.request('?offset=99')).json();assert.deepEqual(empty.sessions,{items:[],total:3,nextOffset:null})
})
test('rejects malformed, duplicate, unknown, and out of bound pagination before inspecting',async t=>{
 const f=await fixture(t)
 for(const query of ['?offset=-1','?offset=1.5','?offset=9007199254740992','?offset=','?offset=1e2','?limit=0','?limit=3','?limit=-1','?limit=','?limit=1&limit=2','?offset=0&offset=1','?other=1','?summary=','?summary=0','?summary=true','?summary=1&summary=1'])assert.equal((await f.request(query)).status,400,query)
 assert.equal(f.resolutions,0)
})
test('denies missing credentials and non-owner peers before any repository reads',async t=>{
 const f=await fixture(t);f.repository.list=async()=>{throw new Error('Repository must not be read')}
 for(const [admission,status] of [[{rejection:401},401],[{rejection:403},403],[{peer:{principal:{kind:'guest'}}},403]]){f.setAdmission(admission);const response=await f.request();assert.equal(response.status,status);assert.doesNotMatch(await response.text(),/Repository/)}
 assert.equal(f.resolutions,0)
})
test('rejects mutation requests without inspecting or reading records',async t=>{
 const f=await fixture(t);const response=await f.request('','POST');assert.equal(response.status,405);assert.equal(response.headers.get('allow'),'GET');assert.equal(f.resolutions,0)
})
test('reports only executable resolution failure, never exception details or authentication success',async t=>{
 const f=await fixture(t);f.ctx.subprocess.resolveExecutable=async()=>{throw new Error('SECRET-EXECUTABLE-ERROR')}
 const response=await f.request();assert.equal(response.status,200);const result=await response.json();assert.equal(result.backend.available,false);assert.doesNotMatch(JSON.stringify(result),/SECRET/);assert.match(result.backend.detail,/not checked/i)
})
test('rejects an oversized complete JSON response without emitting partial session data',async t=>{
 const f=await fixture(t)
 await f.repository.reserve({hostId:'huge',backendId:'codex',requestId:'huge',cwd:'x'.repeat(10000),permission:'read-only',nativeRef:null,state:'ready',events:[],lastOutcome:null})
 const response=await f.request()
 assert.equal(response.status,500);assert.deepEqual(await response.json(),{error:'Console data unavailable'})
})
test('repository and journal failures return generic failures rather than healthy empty data',async t=>{
 for(const source of ['repository','journal']){
  const f=await fixture(t);f[source][source==='repository'?'list':'read']=async()=>{throw new Error('SECRET-DATA-ERROR')}
  const response=await f.request();assert.equal(response.status,500);assert.deepEqual(await response.json(),{error:'Console data unavailable'})
 }
})

test('owner console uses current visible task metadata and preserves admission and paging',async t=>{
 const f=await fixture(t,2)
 const calls=[]
 f.repository.list=async()=>{throw Error('Legacy repository must not be read')}
 f.journal.read=async()=>{throw Error('Legacy journal must not be read')}
 f.ctx.get=key=>{
  assert.equal(key,'localHarnessVisibleController')
  return {async inspectSessions(options){calls.push(options);return {items:[{hostId:'child',backendId:'claude',state:'completed',taskName:'Fix parser',parentId:'parent',cwd:'/work',permission:'inherit-dsh',attached:false,readable:true}],total:3,nextOffset:2,source:'delegations'}}}
 }
 const response=await f.request('?offset=1&limit=1')
 assert.equal(response.status,200)
 const result=await response.json()
 assert.equal(result.sessions.source,'delegations')
 assert.equal(result.sessions.items[0].hostId,'child')
 assert.deepEqual(calls,[{offset:1,limit:1}])
 f.setAdmission({peer:{principal:{kind:'guest'}}})
 assert.equal((await f.request()).status,403)
 assert.equal(calls.length,1)
})

test('overview summary uses visible counts without reading legacy storage and remains owner-only',async t=>{
 const f=await fixture(t,2)
 const calls=[]
 f.repository.list=async()=>{throw Error('Legacy repository must not be read')}
 f.journal.read=async()=>{throw Error('Legacy journal must not be read')}
 f.ctx.get=()=>({async inspectSessions(options){
  calls.push(options)
  return {items:[],total:35,nextOffset:null,source:'delegations'}
 }})
 const response=await f.request('?summary=1')
 assert.equal(response.status,200)
 assert.deepEqual((await response.json()).sessions,{items:[],total:35,nextOffset:null,source:'delegations'})
 assert.deepEqual(calls,[{offset:0,limit:2,summary:true}])
 f.setAdmission({peer:{principal:{kind:'guest'}}})
 assert.equal((await f.request('?summary=1')).status,403)
 assert.equal(calls.length,1)
})

test('legacy overview summary counts records without reading operation journal or attachment state',async t=>{
 const f=await fixture(t,3)
 f.journal.read=async()=>{throw Error('Journal must not be read')}
 f.core.isAttached=()=>{throw Error('Attachment state must not be inspected')}
 const response=await f.request('?summary=1')
 assert.equal(response.status,200)
 assert.deepEqual((await response.json()).sessions,{items:[],total:3,nextOffset:null})
})

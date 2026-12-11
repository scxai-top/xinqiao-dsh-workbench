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
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClaudeBackend } from './claude-backend.js'
import { HarnessSessions,FileSessionRepository } from './runtime.mjs'
import { DelegationController,FileOperationJournal } from './controller.js'

async function fixture(t,options={}) {
 const directory=await mkdtemp(join(tmpdir(),'dsh-claude-test-'));t.after(()=>rm(directory,{recursive:true,force:true}))
 let spawns=0,alive=0;const commands=[]
 const backend=createClaudeBackend({environment:{HOME:directory,PATH:process.env.PATH},maxFrameBytes:4096,maxTextChars:2048,turnTimeoutMs:3000,inspect:async()=>({available:true,detail:'fixture'}),
  spawn({argv,cwd}) {
   spawns++;alive++;commands.push({argv,cwd})
   const child=spawn(process.execPath,[fileURLToPath(new URL('./tests/claude-fixture.mjs',import.meta.url)),...argv],{cwd,stdio:['pipe','pipe','ignore'],windowsHide:true})
   const done=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(exitCode,signal)=>{alive--;resolve({exitCode,signal})})})
   return {stdin:child.stdin,stdout:child.stdout,done,terminate:()=>child.kill(),waitForExit:async()=>{await done;return true}}
  },...options})
 return {directory,backend,spawns:()=>spawns,alive:()=>alive,commands}
}

test('Claude native identity persists across turns and a new controller, with inherited DSH permission',async t=>{
 const f=await fixture(t);let core=new HarnessSessions(new FileSessionRepository(join(f.directory,'records')),()=>crypto.randomUUID())
 let unregister=core.register(f.backend)
 let controller=new DelegationController({core,journal:new FileOperationJournal(join(f.directory,'journal'))})
 const parent={sessionId:'parent',cwd:f.directory,permission:'workspace-write'}
 const child=await controller.create(parent,{requestId:'create',harness:'claude'})
 assert.equal(child.backendId,'claude');assert.equal(child.permission,'workspace-write');assert.equal(f.spawns(),0)
 const turn=async(id,text)=>{await controller.send(parent,child.hostId,{requestId:id,text});return controller.wait(parent,child.hostId,id,{timeoutMs:5000})}
 assert.equal((await turn('one','BLUE-17')).operation.outcome.text,'BLUE-17')
 assert.equal((await turn('two','remember')).operation.outcome.text,'BLUE-17|remember')
 await unregister()
 core=new HarnessSessions(new FileSessionRepository(join(f.directory,'records')),()=>{throw Error('must not create')});unregister=core.register(f.backend)
 controller=new DelegationController({core,journal:new FileOperationJournal(join(f.directory,'journal'))})
 const restored=await turn('three','again');assert.equal(restored.nativeRef,child.nativeRef)
 assert.equal(restored.operation.outcome.text,'BLUE-17|remember|again')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--permission-mode')+1],'acceptEdits')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--tools')+1],'Read,Write,Edit,Glob,Grep')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--input-format')+1],'text')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--permission-prompts')+1],'none')
 assert.equal(f.commands[0].argv.includes('--permission-prompt-tool'),false)
 assert.equal(f.commands[0].argv.includes('--safe-mode'),false)
 assert.equal(f.commands[0].argv.includes('--restricted'),false)
 const settings=JSON.parse(f.commands[0].argv[f.commands[0].argv.indexOf('--settings')+1])
 assert.equal(settings.disableAllHooks,true)
 assert.ok(settings.permissions.deny.includes('Bash'))
 await unregister();assert.equal(f.spawns(),3);assert.equal(f.alive(),0)
})

test('Claude CLI maps DSH read-only mode to read tools and never authorizes edits',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 await session.execute({text:'read'},async()=>{})
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--permission-mode')+1],'dontAsk')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--tools')+1],'Read,Glob,Grep')
 await session.close()
})

test('Claude CLI forwards reasoning, tool use and tool result events with native identity',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'workspace-write'})
 const events=[]
 const result=await session.execute({text:'protocol-events'},event=>events.push(event))
 assert.equal(result.status,'completed')
 assert.deepEqual(events.filter(event=>event.type==='claude/reasoning').map(event=>event.data.delta),['Inspecting the request.'])
 assert.deepEqual(events.filter(event=>event.type==='claude/tool-start').map(event=>event.data),[{
  sessionId:session.nativeRef,callId:'tool-1',name:'Read',arguments:{file_path:'README.md'},
 }])
 assert.deepEqual(events.filter(event=>event.type==='claude/tool-result').map(event=>event.data),[{
  sessionId:session.nativeRef,callId:'tool-1',toolName:'Read',output:'Project readme\nsecond line',isError:false,
  nativeResult:{type:'update',filePath:'README.md',structuredPatch:[]},
 }])
 await session.close()
})

test('Claude stream-json bridges native AskUserQuestion answers into the same pending call',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 let observed,signal
 const result=await session.execute({text:'ask-question',onInteraction:async(request,nativeSignal)=>{
  observed=request;signal=nativeSignal
  return {answers:{'question-1':['Alpha']}}
 }},async()=>{})
 assert.equal(result.status,'completed')
 assert.equal(observed.kind,'questions')
 assert.equal(observed.requestId,'native-control')
 assert.equal(observed.toolName,'AskUserQuestion')
 assert.equal(observed.questions[0].question,'Choose a path?')
 assert.equal(observed.questions[0].multiple,false)
 assert.deepEqual(observed.questions[0].options,[{label:'Alpha',description:'First option'},{label:'Beta',description:'Second option'}])
 assert.equal(signal.aborted,false)
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--permission-prompt-tool')+1],'stdio')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--input-format')+1],'stream-json')
 assert.equal(f.commands[0].argv[f.commands[0].argv.indexOf('--permission-mode')+1],'dontAsk')
 await session.close()
})

test('Claude stream-json bridges tool approval and validates typed decisions',async t=>{
 for(const [prompt,decision] of [['approve-tool','allow'],['deny-tool','deny']]) {
  const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'workspace-write'})
  const seen=[]
  const result=await session.execute({text:prompt,onInteraction:async request=>{
   seen.push(request)
   return {decision}
  }},async()=>{})
  assert.equal(result.status,'completed')
  assert.equal(seen[0].kind,'approval')
  assert.equal(seen[0].title,'Edit')
  assert.equal(seen[0].callId,'edit-tool')
  await session.close()
 }
})

test('Claude successive native question requests preserve answer IDs, multi-selection and custom text',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 const requests=[]
 const result=await session.execute({text:'question-roundtrips',onInteraction:async request=>{
  requests.push(request)
  return request.requestId==='question-first'
   ?{answers:{'question-1':['Alpha','Beta'],'question-2':['Custom value']}}
   :{answers:{'question-1':['Beta']}}
 }},async()=>{})
 assert.equal(result.status,'completed')
 assert.deepEqual(requests.map(request=>request.requestId),['question-first','question-second'])
 assert.equal(requests[0].questions[0].multiple,true)
 assert.equal(requests[0].questions[1].allowOther,true)
 await session.close()
})

test('Claude cancelled questions cannot deliver a late UI answer into the next native request',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 let finishOld,oldSignal
 const requests=[]
 const result=await session.execute({text:'cancel-then-question',onInteraction:async(request,signal)=>{
  requests.push(request.requestId)
  if(request.requestId==='question-old') {
   oldSignal=signal
   return new Promise(resolve=>{finishOld=resolve})
  }
  assert.equal(oldSignal.aborted,true)
  finishOld({answers:{'question-1':['Alpha']}})
  return {answers:{'question-1':['Beta']}}
 }},async()=>{})
 assert.equal(result.status,'completed')
 assert.deepEqual(requests,['question-old','question-current'])
 await session.close()
})

test('Claude rejects wrong response types and tools outside the inherited DSH scope',async t=>{
 for(const prompt of ['invalid-answer','forbidden-tool']) {
  const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'workspace-write'})
  let calls=0
  const result=await session.execute({text:prompt,onInteraction:async()=>{
   calls++
   return prompt==='invalid-answer'?{answers:{}}:{decision:'allow'}
  }},async()=>{})
  assert.equal(result.status,'completed')
  assert.equal(calls,prompt==='invalid-answer'?1:0)
  await session.close()
 }
})

test('Claude secret questions are denied without passing secret input to the DSH callback',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 let called=false
 const result=await session.execute({text:'secret-question',onInteraction:async()=>{
  called=true
  return {answers:{'question-1':['not-secret-safe']}}
 }},async()=>{})
 assert.equal(result.status,'completed')
 assert.equal(called,false)
 await session.close()
})

test('Claude native cancellation, turn cancellation and terminal completion revoke pending UI answers',async t=>{
 for(const prompt of ['cancel-native','finish-pending','cancel-host']) {
  const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'workspace-write'})
  let nativeSignal
  const pendingAnswer=new Promise(()=>{})
  const task=session.execute({text:prompt,onInteraction:async(_request,signal)=>{
   nativeSignal=signal
   return pendingAnswer
  }},async()=>{})
  while(!nativeSignal)await new Promise(resolve=>setTimeout(resolve,5))
  if(prompt==='cancel-host')await session.cancel()
  const result=await task
  assert.equal(nativeSignal.aborted,true)
  if(prompt==='cancel-host')assert.equal(result.status,'cancelled')
  else assert.equal(result.status,'completed')
  await session.close()
 }
})

test('Claude rejects replayed native control request IDs and aborts the original request',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'workspace-write'})
 let nativeSignal,called=0
 await assert.rejects(session.execute({text:'duplicate-request',onInteraction:async(_request,signal)=>{
  nativeSignal=signal;called++;return new Promise(()=>{})
 }},async()=>{}),/repeated Claude control request/)
 assert.equal(called,1)
 assert.equal(nativeSignal.aborted,true)
 await session.close()
})

test('Claude non-text tool result blocks fail closed without emitting an empty success',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 const events=[]
 await assert.rejects(session.execute({text:'unsupported-tool-media'},event=>events.push(event)),/unsupported non-text tool result/)
 assert.equal(events.some(event=>event.type==='claude/tool-result'&&event.data.callId==='tool-media'),false)
 await session.close()
})

test('Claude malformed, missing and mismatched protocol results never become success',async t=>{
 for(const text of ['missing','wrong-id','oversized','oversized-delta']){
  const f=await fixture(t), session=await f.backend.create({cwd:f.directory,permission:'read-only'})
  await assert.rejects(session.execute({text},async()=>{}));await session.close();assert.equal(f.alive(),0)
 }
})

test('Claude explicit failure settles as failed; cancellation and timeout await process exit',async t=>{
 const f=await fixture(t),session=await f.backend.create({cwd:f.directory,permission:'read-only'})
 const failed=await session.execute({text:'fail'},async()=>{})
 assert.equal(failed.status,'failed');assert.equal(failed.text,'Claude Code reported an execution failure.')
 const authentication=await session.execute({text:'auth-fail'},async()=>{})
 assert.equal(authentication.status,'failed');assert.match(authentication.text,/could not authenticate/)
 const task=session.execute({text:'hang'},async()=>{});await session.cancel();assert.equal((await task).status,'cancelled');assert.equal(f.alive(),0)
 await session.close();await assert.rejects(session.execute({text:'again'},async()=>{}),/closed/)
 const g=await fixture(t,{turnTimeoutMs:50}),limited=await g.backend.create({cwd:g.directory,permission:'read-only'})
 await assert.rejects(limited.execute({text:'hang'},async()=>{}),/timeout/);await limited.close();assert.equal(g.alive(),0)
})

test('guarded Claude uses the native shell launcher and live DSH policy for exact Bash approval',async t=>{
 let policy,closed=0
 const prepared=[]
 const f=await fixture(t,{createShell:async()=>({
  path:'/private/plugin/dsh-bash',
  prepare:async current=>{prepared.push(current);return {enforcement:'full'}},
  close:async()=>{closed++},
 })})
 policy={mode:'workspace-write',workspaceRoot:f.directory,sessionId:'trusted'}
 const session=await f.backend.create({cwd:f.directory,permission:'workspace-write',policyFor:()=>policy})
 let approvals=0
 const result=await session.execute({text:'bash-once',onInteraction:async request=>{
  approvals++;assert.equal(request.callId,'bash-tool')
  policy={...policy,mode:'read-only'}
  return {decision:'allow'}
 }},()=>{})
 assert.equal(result.status,'completed')
 assert.equal(approvals,1)
 assert.deepEqual(prepared.map(p=>p.mode),['workspace-write','read-only'])
 assert.equal(closed,1)
 const argv=f.commands[0].argv
 assert.ok(argv.includes('--restricted'));assert.ok(argv.includes('--safe-mode'))
 assert.equal(argv[argv.indexOf('--system-prompt-snapshot')+1],'off')
 assert.equal(argv.some(arg=>arg.includes('ANTHROPIC_AUTH_TOKEN')),false)
 await session.close()
})

test('guarded Claude denial and unsupported background inputs do not prepare an execution grant',async t=>{
 for(const text of ['bash-deny','bash-background']) {
  const policies=[]
  const f=await fixture(t,{createShell:async()=>({path:'/plugin/dsh-bash',
   prepare:async policy=>{policies.push(policy);return {enforcement:'full'}},close:async()=>{}})})
  let approvals=0
  const session=await f.backend.create({cwd:f.directory,permission:'workspace-write',
   policyFor:()=>({mode:'workspace-write',workspaceRoot:f.directory})})
  assert.equal((await session.execute({text,onInteraction:()=>{approvals++;return {decision:'deny'}}},()=>{})).status,'completed')
  assert.equal(policies.length,1)
  assert.equal(approvals,text==='bash-deny'?1:0)
  await session.close()
 }
})

test('missing confinement and cancellation during async shell preparation never start a native process',async t=>{
 const f=await fixture(t)
 const session=await f.backend.create({cwd:f.directory,permission:'workspace-write',
  policyFor:()=>({mode:'workspace-write',workspaceRoot:f.directory})})
 await assert.rejects(session.execute({text:'no launch'},()=>{}),/confined shell launcher/)
 assert.equal(f.spawns(),0)
 let release,started,closed=0
 const begun=new Promise(resolve=>{started=resolve})
 const g=await fixture(t,{createShell:async()=>{started();await new Promise(resolve=>{release=resolve});return {
  path:'/plugin/dsh-bash',prepare:async()=>{throw Error('must not prepare')},close:async()=>{closed++},
 }}})
 const cancelled=await g.backend.create({cwd:g.directory,permission:'workspace-write',
  policyFor:()=>({mode:'workspace-write',workspaceRoot:g.directory})})
 const task=cancelled.execute({text:'cancel before spawn'},()=>{})
 await begun
 const stop=cancelled.cancel()
 release()
 await stop
 assert.equal((await task).status,'cancelled')
 assert.equal(g.spawns(),0)
 assert.equal(closed,1)
 await cancelled.close();await session.close()
})

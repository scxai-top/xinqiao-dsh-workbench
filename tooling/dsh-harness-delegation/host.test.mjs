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
import { resolveParent, validateConfig, resolveConfig, summarizeResult } from './host-helpers.js'
import { apply } from './index.js'
import { CLI_CATALOG } from './cli-catalog.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { createGeneralSettingsStore } from './general-settings.js'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { formatDelegationMentionLink } from './delegation-mention.js'
import { PassThrough, Writable } from 'node:stream'

const skillRegistry = (onRegister = () => {}) => ({ register(skill) { onRegister(skill); return () => {} } })
const startHost = (ctx, config) => {
 ctx.localHarnessWorkbench ??= {}
 ctx.localHarnessWorkbench.configureIdleRelease ??= () => {}
 ctx.localHarnessWorkbench.describe ??= async () => ({harnesses:CLI_CATALOG.map(row=>({id:row.id,available:row.implemented,presets:[{id:row.presetId,available:true}]}))})
 return apply(ctx, config)
}

test('fresh install resolves profile-private state while explicit legacy configuration wins',()=>{
 const limits={graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70}
 const profile=join(tmpdir(),'DSH 测试 profile')
 const config=resolveConfig(limits,{profileDirectory:profile})
 assert.equal(config.directory,join(profile,'data','local-dsh-harness-delegation'))
 assert.deepEqual(config.argv,['codex'])
 assert.equal(config.claudeArgv,undefined)
 assert.notEqual(resolveConfig(limits,{profileDirectory:join(profile,'other')}).directory,config.directory)
 const legacy={...limits,directory:join(tmpdir(),'legacy'),argv:['custom-codex'],claudeArgv:['custom-claude']}
 const migrated=resolveConfig(legacy,{profileDirectory:profile})
 assert.deepEqual(migrated.argv,legacy.argv)
 assert.deepEqual(migrated.cli.claude.argv,legacy.claudeArgv)
 assert.equal(legacy.cli,undefined)
 assert.throws(()=>resolveConfig(limits),/profile/)
 assert.throws(()=>resolveConfig({...limits,directory:'relative'},{profileDirectory:profile}),/absolute/)
 assert.throws(()=>resolveConfig({...limits,argv:[]},{profileDirectory:profile}),/argv/)
})

test('first-run host exposes management and the feature Host without a CLI or model invocation',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'dsh fresh '));const cleanup=[];let runtime;let featureHost;let tool;const routes=[]
 const ctx={get:key=>key==='profileContext'?{dir:directory}:undefined,provide:(name,value)=>{if(name==='localHarnessFeatureHost')featureHost=value;else runtime=value},connection:{fetch:{register:route=>{routes.push(route.path);return()=>{}}}},effect:fn=>cleanup.push(fn()),tools:{register:value=>{tool=value;return()=>{}}},skills:skillRegistry(),systemPrompt:{section:()=>()=>{}},subprocess:{spawn:()=>{throw Error('must not spawn')},resolveExecutable:async()=>{throw Error('not installed')}},on:()=>()=>{}}
 try{
  await startHost(ctx,{graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70})
  assert.equal(runtime.config.directory,join(directory,'data','local-dsh-harness-delegation'));assert.equal(featureHost.contractVersion,'1.1.0');assert.deepEqual(featureHost.list().map(feature=>feature.id),['remote-connections']);assert.ok(routes.includes('/api/local-harness-console'));assert.ok(routes.includes('/api/local-harness-remote-connections'));assert.equal(tool.name,'harness_session')
 }finally{for(const fn of cleanup.reverse())await fn?.();await rm(directory,{recursive:true,force:true})}
})
test('Codex discovery and execution share the configured Host launcher/environment and trusted scope',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'dsh trusted import ')),cleanup=[],specs=[]
 let runtime
 const argv=['/trusted/node','/trusted/codex-entry','--retained-tail']
 const ctx={get:key=>key==='profileContext'?{packageManager:{command:argv[0],env:{ELECTRON_RUN_AS_NODE:'1'}}}:undefined,
  provide:(_name,value)=>{runtime=value},effect:fn=>cleanup.push(fn()),on:()=>()=>{},
  connection:{fetch:{register:()=>()=>{}}},tools:{register:()=>()=>{}},skills:skillRegistry(),systemPrompt:{section:()=>()=>{}},
  sandboxPolicy:{resolve:()=>({mode:'read-only',workspaceRoot:directory})},workspaceRegistry:{list:()=>[{path:directory}]},
  subprocess:{resolveExecutable:async command=>command,spawn(spec){
   specs.push(spec)
   const stdout=new PassThrough()
   let finish
   const done=new Promise(resolve=>{finish=resolve})
   const stdin=new Writable({write(chunk,_encoding,next){
    const message=JSON.parse(String(chunk))
    if(message.id!==undefined){
     assert.ok(['initialize','thread/list','model/list'].includes(message.method))
     const result=message.method==='initialize'?{}:{data:[],nextCursor:null}
     stdout.write(JSON.stringify({id:message.id,result})+'\n')
    }
    next()
   }})
   return {stdin,stdout,done,terminate(){stdout.end();finish({exitCode:0})},waitForExit:async()=>true}
  }},
 }
 try{
  await startHost(ctx,{directory,argv,promptOrder:70,graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,
   stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000})
  assert.equal(specs.length,0)
  assert.equal(runtime.codexSessionImport.available,true)
  assert.deepEqual(await runtime.codexSessionImport.listCandidates({limit:1}),{ok:true,value:{candidates:[],total:0}})
  assert.deepEqual(await runtime.codexBackend.listModels({cwd:directory}),[])
  assert.equal(specs.length,2)
  for(const spec of specs){
   assert.deepEqual(spec.argv,[...argv,'app-server','--stdio'])
   assert.deepEqual(spec.env,{ELECTRON_RUN_AS_NODE:'1'})
   assert.equal(spec.cwd,directory)
  }
 }finally{for(const close of cleanup.reverse())await close?.();await rm(directory,{recursive:true,force:true})}
})
test('Host boot applies persisted idle settings before runtime publication; unload disables scheduling',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'dsh general boot ')),cleanup=[],calls=[]
 const limits={directory,graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70}
 const store=createGeneralSettingsStore(directory)
 await store.change((await store.read()).revision,{idleRelease:{enabled:true,timeoutMinutes:5}})
 const ctx={get:()=>undefined,provide:()=>{calls.push('published')},connection:{fetch:{register:()=>()=>{}}},
  effect:fn=>cleanup.push(fn()),tools:{register:()=>()=>{}},skills:skillRegistry(),systemPrompt:{section:()=>()=>{}},
  subprocess:{spawn:()=>{throw Error('must not spawn')},resolveExecutable:async()=>{throw Error('missing')}},
  localHarnessWorkbench:{configureIdleRelease:value=>calls.push(value)},on:()=>()=>{}}
 try {
  await apply(ctx,limits)
  assert.deepEqual(calls.slice(0,2),[{enabled:true,timeoutMinutes:5},'published'])
 }finally{for(const dispose of cleanup.reverse())await dispose?.();await rm(directory,{recursive:true,force:true})}
 assert.deepEqual(calls.at(-1),{enabled:false,timeoutMinutes:5})
})

test('Host pre-step rewrites the final native decision and does not rewrite CLI children', async () => {
 const directory=await mkdtemp(join(tmpdir(),'delegation-pre-step-'))
 const cleanup=[];const events=[];let preStep;let downstream=false;const identityCalls=[]
 const config={directory,argv:['codex'],graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70}
 const ctx={
  provide:()=>{},
  connection:{fetch:{register:()=>()=>{}}},
  effect:fn=>cleanup.push(fn()),
  tools:{register:()=>()=>{}},
  skills:skillRegistry(),
  systemPrompt:{section:()=>()=>{}},
  subprocess:{spawn:()=>{throw Error('unexpected spawn')},resolveExecutable:async value=>value},
  localHarnessWorkbench:{async identity(sessionId){identityCalls.push(sessionId);assert.equal(downstream,true);return {harnessId:sessionId==='parent'?'native':'claude'}}},
  on(name,handler,options){events.push({name,handler,options});if(name==='agent/pre-step')preStep=handler;return()=>{}},
 }
 try {
  await startHost(ctx,config)
  assert.equal(events.filter(event=>event.name==='agent/pre-step').length,1)
  assert.equal(events[0].options.prepend,true)
  const carrier=formatDelegationMentionLink({harnessId:'codex',label:'Codex'})
  const original={id:'message-1',source:{kind:'user'},content:[{type:'text',text:`${carrier} inspect the project`}]}
  const injected={id:'context-1',source:{kind:'user'},content:[{type:'text',text:'downstream context'}]}
  const decision=await preStep({agent:{session:{id:'parent'}},signal:new AbortController().signal},async()=>{
   downstream=true
   return {kind:'enter',messages:[injected,original],startsRequestSeries:true}
  })
  assert.deepEqual(identityCalls,['parent'])
  assert.equal(decision.startsRequestSeries,true)
  assert.equal(decision.messages[0],injected)
  assert.match(decision.messages[1].content[0].text,/@Codex inspect the project/u)
  assert.doesNotMatch(decision.messages[1].content[0].text,/\[dsh delegation\]/u)
  assert.equal(decision.messages[1].content[0].text.includes('dsh-harness://'),false)
  downstream=false
  const child={kind:'enter',messages:[original]}
  assert.equal(await preStep({agent:{session:{id:'child'}},signal:new AbortController().signal},async()=>{downstream=true;return child}),child)
  assert.deepEqual(identityCalls,['parent','child'])
 } finally {for(const dispose of cleanup.reverse())await dispose?.();await rm(directory,{recursive:true,force:true})}
})

test('native permission is capped and workspace escape is rejected', async () => {
 const agent={session:{id:'parent'}}
 const ctx={workingDirectory:{ensure:async()=>process.cwd()},sandboxPolicy:{resolve:()=>({mode:'read-only',workspaceRoot:process.cwd()})}}
 assert.deepEqual(await resolveParent(ctx,{agent}),{sessionId:'parent',cwd:process.cwd(),permission:'read-only'})
 ctx.sandboxPolicy.resolve=()=>({mode:'danger-full-access',workspaceRoot:process.cwd()})
 assert.equal((await resolveParent(ctx,{agent})).permission,'workspace-write')
 ctx.sandboxPolicy.resolve=()=>({mode:'workspace-write',workspaceRoot:process.cwd()+'/nested'})
 await assert.rejects(resolveParent(ctx,{agent}),/outside/)
 await assert.rejects(resolveParent(ctx,{}),/DSH Agent/)
})
test('configuration requires explicit execution bounds and argv',()=>{
 assert.throws(()=>validateConfig({}),/directory/)
 const config={directory:process.cwd(),argv:['node','codex.js'],graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000}
 assert.equal(validateConfig(config).maxWaitMs,60000)
 assert.throws(()=>validateConfig({...config,maxWaitMs:0}),/maxWaitMs/)
 assert.throws(()=>validateConfig({...config,claudeArgv:[]}),/claudeArgv/)
})

test('configured Claude delegation inherits the DSH permission without starting at registration or create',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'delegation-claude-host-'))
 const cleanup=[];let tool;let runtime;let prompt;let registeredSkill
 const config={directory,argv:['codex'],claudeArgv:['claude'],graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70}
 const ctx={provide:(name,value)=>{runtime=value},connection:{fetch:{register:()=>()=>{}}},effect:fn=>cleanup.push(fn()),tools:{register:value=>{tool=value;return()=>{}}},skills:skillRegistry(value=>{registeredSkill=value}),systemPrompt:{section:value=>{prompt=value;return()=>{}}},subprocess:{spawn:()=>{throw Error('unexpected spawn')},resolveExecutable:async value=>value},workingDirectory:{ensure:async()=>directory},sandboxPolicy:{resolve:()=>({mode:'workspace-write',workspaceRoot:directory})},on:()=>()=>{}}
 try {
  await startHost(ctx,config);assert.ok(tool.parameters.properties.harness.enum.includes('claude'));assert.match(prompt.text,/claude/)
  assert.equal(registeredSkill.name,'harness-delegation');assert.deepEqual(registeredSkill.invocation,{modelInvocable:true,userInvocable:true})
  assert.match(registeredSkill.content,/self-contained execution brief/);assert.match(registeredSkill.content,/operation outcome is completed/)
  const exec={agent:{session:{id:'parent'}}}
  const child=JSON.parse(await tool.execute({action:'create',harness:'claude',request_id:'one'},exec))
  assert.equal(child.backendId,'claude');assert.equal(child.permission,'workspace-write');assert.equal(child.session_id,child.hostId);assert.notEqual(child.session_id,child.nativeRef);assert.equal((await runtime.repository.list()).length,1)
  await assert.rejects(tool.execute({action:'create',harness:'codex',request_id:'one'},exec),/request-conflict/)
 }finally{for(const fn of cleanup.reverse())await fn?.();await rm(directory,{recursive:true,force:true})}
})
test('/claude and /codex run in visible Sessions with the DSH cancellation signal',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'delegation-visible-command-'))
 const cleanup=[];const services=new Map();const sessions=new Map();const agents=new Map();const calls=[];const commands=new Map();const handlers=new Map();let tool;let registeredSkill;let preStep;let promptContext;let idleWaits=0
 for(const id of ['parent','parent-running','parent-delegate','parent-codex'])sessions.set(id,{header:{id,cwd:directory,agentPreset:'standard'},events:[]})
 const config={directory,argv:['codex'],claudeArgv:['claude'],graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70}
 const ctx={
  provide:(name,value)=>{services.set(name,value);cleanup.push(()=>services.delete(name))},
  connection:{fetch:{register:()=>()=>{}}},
  effect:callback=>cleanup.push(callback()),
  tools:{register:value=>{tool=value;return()=>{tool=undefined}}},
  skills:skillRegistry(value=>{registeredSkill=value}),
  commands:{register:value=>{commands.set(value.name,value);return()=>commands.delete(value.name)}},
  sessionController:{
   async create({sessionId,cwd,agentPreset}){sessions.set(sessionId,{header:{id:sessionId,cwd,agentPreset},events:[]});agents.set(sessionId,{status:'idle',whenIdle:async()=>{idleWaits++}});calls.push({kind:'create',sessionId,cwd,agentPreset});return{sessionId,agentPreset}},
   async prompt({sessionId,requestId,content,mode},signal){if(typeof signal?.throwIfAborted!=='function')throw new TypeError('DSH prompt requires an AbortSignal');signal.throwIfAborted();calls.push({kind:'prompt',sessionId,requestId,content,mode,signal});const stored=sessions.get(sessionId);stored.events=[
    {seq:0,type:'turn/start',data:{turn:1}},
    {seq:1,type:'user/message',data:{source:{kind:'user',rpcId:requestId},message:{content}}},
   ];if(content[0]?.text==='Slow task'){agents.get(sessionId).status='running';return{accepted:true}}
   stored.events.push(
    {seq:2,type:'assistant/message',data:{turn:1,message:{content:[{type:'text',text:'Claude model reply'}]}}},
    {seq:3,type:'turn/end',data:{turn:1,reason:{kind:'completed'}}},
   );return{accepted:true}},
   async cancel(){},
  },
  sessionPersistence:{async open(sessionId){const stored=sessions.get(sessionId);if(!stored)throw new Error('session/not-found');return{header:stored.header,async read(){return{header:stored.header,events:[...stored.events]}},async close(){}}}},
  agents:{get:sessionId=>agents.get(sessionId)},
  systemPrompt:{section:()=>()=>{},context:value=>{promptContext=value;return()=>{}}},
  subprocess:{spawn:()=>{throw Error('the slash command must not launch a subprocess')},resolveExecutable:async value=>value},
  workingDirectory:{ensure:async()=>directory},
  sandboxPolicy:{resolve:()=>({mode:'workspace-write',workspaceRoot:directory})},
  localHarnessWorkbench:{identity:async()=>({harnessId:'native'})},
  on:(name,handler)=>{if(name==='agent/pre-step')preStep=handler;const list=handlers.get(name)??[];list.push(handler);handlers.set(name,list);return()=>{const current=handlers.get(name)??[];handlers.set(name,current.filter(item=>item!==handler))}},
 }
 try{
  await startHost(ctx,config)
  assert.equal(registeredSkill.name,'harness-delegation')
  assert.ok(commands.has('claude'));assert.ok(commands.has('codex'));assert.deepEqual(commands.get('claude').input,{hint:'<task>'})
  const claudeSignal=new AbortController().signal
  const result=await commands.get('claude').handler({agent:{session:{id:'parent'}},rawInput:'  Tell me which model you are.  ',signal:claudeSignal})
  assert.deepEqual(result,{kind:'success',text:'Claude model reply'})
  const running=await commands.get('claude').handler({agent:{session:{id:'parent-running'}},rawInput:'Slow task',signal:new AbortController().signal})
  assert.equal(running.kind,'success')
  assert.match(running.text,/still running/u)
  assert.doesNotMatch(running.text,/completed/u)
  const create=calls.find(call=>call.kind==='create');const prompt=calls.find(call=>call.kind==='prompt')
  assert.equal(create.agentPreset,'local-harness/claude');assert.equal(create.cwd,directory);assert.match(create.sessionId,/^dsh-claude-/)
  assert.equal(prompt.sessionId,create.sessionId);assert.equal(prompt.mode,'followup');assert.deepEqual(prompt.content,[{type:'text',text:'Tell me which model you are.'}])
  assert.equal(prompt.signal,claudeSignal)
  assert.equal(calls.filter(call=>call.kind==='prompt'&&call.sessionId==='parent').length,0)
  const visible=await services.get('localHarnessVisibleController').list({sessionId:'parent'})
  assert.equal(visible.length,1);assert.equal(visible[0].hostId,create.sessionId);assert.equal(visible[0].visibleSession,true);assert.equal(visible[0].backendId,'claude')
  const delegatedSignal=new AbortController().signal
  const attachment={attachmentId:'sha256:delegated-file',name:'requirements.txt',bytes:512}
  const carrier=formatDelegationMentionLink({harnessId:'claude',label:'Claude Code'})
  const delegateAgent={session:{id:'parent-delegate'}}
  const prepared=await preStep({agent:delegateAgent,signal:delegatedSignal},async()=>({kind:'enter',messages:[{
   source:{kind:'user'},content:[{type:'file',attachment},{type:'text',text:`Implement this request ${carrier}`}],
  }]}))
  const token=promptContext.text({agent:delegateAgent}).match(/context_id: "([^"]+)"/u)?.[1]
  assert.ok(token)
  const emit = async (session, event) => {
   for (const handler of handlers.get('session/event') ?? []) await handler(session, event)
  }
  await emit({id:'child-session'}, {type:'turn/end', data:{turn:1}})
  await assert.rejects(
   tool.execute({action:'delegate',harness:'claude',request_id:'child-end-still-required',text:'Clarified execution brief'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /delegation-context-required/,
  )
  const callsBeforeMissingContext=calls.length
  await assert.rejects(
   tool.execute({action:'delegate',harness:'claude',request_id:'missing-context',text:'Clarified execution brief'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /delegation-context-required/,
  )
  assert.equal(calls.length,callsBeforeMissingContext)
  assert.deepEqual(await services.get('localHarnessVisibleController').list({sessionId:'parent-delegate'}),[])
  const watchesAfterMissingContext=JSON.parse(await tool.execute({action:'watches'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}))
  assert.deepEqual(watchesAfterMissingContext.watches,[])
  const unsupportedPrepared=await preStep({agent:delegateAgent,signal:delegatedSignal},async()=>({kind:'enter',messages:[{
   source:{kind:'user'},content:[{type:'image',image:{mimeType:'image/png'}},{type:'text',text:`Review this ${carrier}`}],
  }]}))
  assert.equal(unsupportedPrepared.kind,'enter')
  const callsBeforeUnsupported=calls.length
  await assert.rejects(
   tool.execute({action:'delegate',harness:'claude',request_id:'unsupported-context',text:'Review the image'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /delegation-context-required/,
  )
  assert.equal(calls.length,callsBeforeUnsupported)
  assert.deepEqual(await services.get('localHarnessVisibleController').list({sessionId:'parent-delegate'}),[])
  const unsupportedToken=promptContext.text({agent:delegateAgent}).match(/context_id: "([^"]+)"/u)?.[1]
  assert.ok(unsupportedToken)
  await assert.rejects(
   tool.execute({action:'delegate',harness:'claude',request_id:'unsupported-context-bound',context_id:unsupportedToken,text:'Review the image'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /delegation-attachment-unsupported/,
  )
  assert.deepEqual(await services.get('localHarnessVisibleController').list({sessionId:'parent-delegate'}),[])
  const createdOnly=JSON.parse(await tool.execute({action:'create',harness:'claude',request_id:'create-only-required'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}))
  assert.equal(createdOnly.visibleSession,true)
  const delegated=JSON.parse(await tool.execute({action:'delegate',harness:'claude',request_id:'skill-delegation-1',context_id:token,text:'Clarified execution brief',wait_ms:1000},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}))
  assert.equal(delegated.visibleSession,true);assert.equal(delegated.backendId,'claude');assert.equal(delegated.text,'Claude model reply')
  assert.equal(delegated.operation.outcome.status,'completed')
  const delegatedCreate=calls.filter(call=>call.kind==='create').at(-1)
  const delegatedPrompt=calls.filter(call=>call.kind==='prompt').at(-1)
  assert.equal(delegatedCreate.agentPreset,'local-harness/claude');assert.equal(delegatedPrompt.sessionId,delegated.session_id)
  const callsBeforeGuardedSend=calls.length
  const watchesBeforeGuardedSend=JSON.parse(await tool.execute({action:'watches'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal})).watches
  await assert.rejects(
   tool.execute({action:'send',session_id:delegated.session_id,request_id:'guarded-send',text:'Must be blocked'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /delegation-context-required/,
  )
  assert.equal(calls.length,callsBeforeGuardedSend)
  assert.deepEqual(JSON.parse(await tool.execute({action:'watches'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal})).watches,watchesBeforeGuardedSend)
  await emit({id:'child-session'}, {type:'turn/end', data:{turn:2}})
  await assert.rejects(
   tool.execute({action:'send',session_id:delegated.session_id,request_id:'child-end-still-required-2',text:'Must remain blocked'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /delegation-context-required/,
  )
  await emit({id:'parent-delegate'}, {type:'turn/end', data:{turn:3}})
  const afterParentEnd=JSON.parse(await tool.execute({action:'send',session_id:delegated.session_id,request_id:'after-parent-end',text:'Allowed after end'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}))
  assert.equal(afterParentEnd.visibleSession,true)
  await assert.rejects(
   tool.execute({action:'send',session_id:delegated.session_id,request_id:'old-context',context_id:token,text:'Old context'},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),
   /context_id is valid only for a selected delegation/,
  )
  assert.deepEqual(delegatedPrompt.content,[{type:'text',text:'Clarified execution brief'},{type:'file',attachment}]);assert.equal(delegatedPrompt.signal,delegatedSignal)
  await assert.rejects(tool.execute({action:'respond',session_id:delegated.session_id,request_id:'approval',request_sequence:1,response:{decision:'accept'}},{agent:{session:{id:'parent-delegate'}},signal:delegatedSignal}),/Interactive responses are unsupported for visible Harness Sessions/)
  const codexSignal=new AbortController().signal
  const codexResult=await commands.get('codex').handler({agent:{session:{id:'parent-codex'}},rawInput:'Check this project',signal:codexSignal})
  assert.deepEqual(codexResult,{kind:'success',text:'Claude model reply'})
  const codexCreate=calls.filter(call=>call.kind==='create').at(-1)
  assert.equal(codexCreate.agentPreset,'local-harness/codex')
  assert.equal(calls.filter(call=>call.kind==='prompt').at(-1).signal,codexSignal)
  const codexVisible=await services.get('localHarnessVisibleController').list({sessionId:'parent-codex'})
  assert.equal(codexVisible.length,1);assert.equal(codexVisible[0].visibleSession,true);assert.equal(codexVisible[0].backendId,'codex')
  const toolSignal=new AbortController().signal
  const createdBeforeFollowup=calls.filter(call=>call.kind==='create').length
  const followup=JSON.parse(await tool.execute({action:'send',session_id:codexCreate.sessionId,request_id:'tool-followup',text:'Second turn'}, {agent:{session:{id:'parent-codex'}},signal:toolSignal}))
  const followupPrompt=calls.filter(call=>call.kind==='prompt').at(-1)
  assert.equal(followupPrompt.signal,toolSignal)
  assert.equal(followupPrompt.sessionId,codexCreate.sessionId)
  assert.equal(followupPrompt.mode,'followup')
  assert.equal(followupPrompt.requestId,'tool-followup')
  assert.equal(followup.session_id,codexCreate.sessionId)
  const followedRead=JSON.parse(await tool.execute({action:'read',session_id:codexCreate.sessionId,request_id:'tool-followup'},{agent:{session:{id:'parent-codex'}},signal:toolSignal}))
  assert.equal(followedRead.operation.outcome.status,'completed')
  assert.equal(calls.filter(call=>call.kind==='create').length,createdBeforeFollowup)
  const before=idleWaits
  const zero=JSON.parse(await tool.execute({action:'delegate',harness:'codex',request_id:'zero-wait',text:'Slow task',wait_ms:0},{agent:{session:{id:'parent-delegate'}},signal:toolSignal,callId:'zero-call'}))
  assert.equal(idleWaits,before)
  assert.equal(zero.terminalConfirmed,false)
  assert.equal(zero.followup.delivery,'background')
  const defaultWait=JSON.parse(await tool.execute({action:'delegate',harness:'codex',request_id:'default-wait',text:'Slow task'},{agent:{session:{id:'parent-delegate'}},signal:toolSignal,callId:'default-call'}))
  assert.equal(idleWaits,before+1)
  assert.equal(defaultWait.followup.delivery,'background')
  const watches=JSON.parse(await tool.execute({action:'watches'},{agent:{session:{id:'parent-delegate'}},signal:toolSignal}))
  assert.equal(watches.total,4)
  assert.ok(watches.watches.every(item=>item.session_id!==create.sessionId))
  const watched=JSON.parse(await tool.execute({action:'watch',session_id:zero.session_id,request_id:'zero-wait',timeout_ms:1000},{agent:{session:{id:'parent-delegate'}},signal:toolSignal}))
  assert.equal(watched.id,zero.followup.id)
 }finally{for(const dispose of cleanup.reverse())await dispose?.();await rm(directory,{recursive:true,force:true})}
})
test('bounded results preserve pagination metadata without cutting JSON',()=>{
 const result=summarizeResult({id:'one',text:'abcdefghij'},3,2)
 assert.deepEqual(result,{id:'one',text:'cde',textOffset:2,nextTextOffset:5,totalTextChars:10})
})
test('Host registers current DSH tool and prompt without spawning or authenticating',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'delegation-host-'))
 const cleanup=[];let tool;let prompt;let spawns=0;let registeredSkill
 const config={directory,argv:['node','codex.js'],graceMs:1000,rpcTimeoutMs:10000,maxFrameBytes:100000,stderrMaxBytes:4096,maxTaskChars:10000,maxResultChars:2000,maxOutputChars:10000,maxListItems:20,maxWaitMs:60000,toolTimeoutMs:120000,promptOrder:70}
 const services=new Map()
 const ctx={provide:(name,value)=>{services.set(name,value);cleanup.push(()=>services.delete(name))},connection:{fetch:{register:()=>()=>{}}},effect:callback=>{cleanup.push(callback())},tools:{register:value=>{tool=value;return()=>{tool=undefined}}},skills:skillRegistry(value=>{registeredSkill=value}),systemPrompt:{section:value=>{prompt=value;return()=>{prompt=undefined}}},subprocess:{spawn:()=>{spawns++;throw new Error('Must not spawn')},resolveExecutable:async value=>value},workingDirectory:{ensure:async()=>directory},sandboxPolicy:{resolve:()=>({mode:'read-only',workspaceRoot:directory})},on:()=>()=>{}}
 try {
  await startHost(ctx,config)
  assert.deepEqual(services.get('localHarnessRuntime').config,resolveConfig(config))
  assert.equal(typeof services.get('localHarnessRuntime').generation,'string')
  assert.equal(typeof services.get('localHarnessRuntime').controller.beginReconfiguration,'function')
  assert.equal(tool.name,'harness_session');assert.match(prompt.text,/codex/);assert.equal(registeredSkill.name,'harness-delegation')
  const exec={agent:{session:{id:'parent'}},signal:new AbortController().signal}
  assert.deepEqual(JSON.parse(await tool.execute({action:'list'},exec)),{items:[],nextOffset:null,total:0})
  await assert.rejects(tool.execute({action:'create',request_id:'one',harness:'claude'},exec),{code:'CLI_NOT_CONFIGURED'})
  await assert.rejects(tool.execute({action:'delegate',request_id:'no-visible-session',harness:'codex',text:'Task'},exec),/Visible DSH Session creation is unavailable/)
  await assert.rejects(tool.execute({action:'create',request_id:'one',parentId:'forged'},exec),/Unknown argument/)
  ctx.workingDirectory.ensure=async()=>{throw new Error('cwd removed')}
  assert.deepEqual(JSON.parse(await tool.execute({action:'list'},exec)),{items:[],nextOffset:null,total:0})
  await assert.rejects(tool.execute({action:'cancel',session_id:'not-owned'},exec),error=>error.message!=='cwd removed')
  assert.equal(spawns,0)
 }finally{
  for(const dispose of cleanup.reverse())await dispose?.()
  assert.equal(tool,undefined);assert.equal(prompt,undefined)
  assert.ok(directory.startsWith(join(tmpdir(),'delegation-host-')))
  await rm(directory,{recursive:true,force:true})
 }
})

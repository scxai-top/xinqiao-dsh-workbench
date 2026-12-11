/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** DeepSeek Suite runtime: the DSH Agent remains the initiator; native threads remain external. */
import { resolveCliLaunch, resolveWindowsBash } from './platform-runtime.js'
import { randomUUID } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { homedir } from 'node:os'
import { HarnessSessions, FileSessionRepository, createCodexBackend, managedCodexPort } from './runtime.mjs'
import { DelegationController, FileOperationJournal } from './controller.js'
import { resolveConfig, resolveParent, summarizeResult } from './host-helpers.js'
import { installConsole } from './console-host.js'
import { createClaudeBackend } from './claude-backend.js'
import { createClaudeShellLauncher } from './claude-shell.js'
import { launcherEnvironment } from './connection-manager.js'
import { createVisibleHarnessController } from './visible-controller.js'
import { createDelegationContextStore, createDelegationPromptContext, createDelegationPreStep } from './delegation-mention.js'
import { createDelegationGuidance } from './delegation-guidance.js'
import { openDelegationWatchStore } from './delegation-watch-store.js'
import { createDelegationWatchService } from './delegation-watch.js'
import { createDshNotificationBridge } from './dsh-notification-bridge.js'
import { executionTargets, cliName } from './cli-catalog.js'
import { assertConfiguredDelegationTarget, assertLiveDelegationTarget } from './delegation-targets.js'
import { createGeneralSettingsStore } from './general-settings.js'
import { bindCodexSessionImport } from './workbench-driver/codex-import-binding.mjs'
import { createLocalHarnessFeatureRuntime } from './feature-runtime.js'
import { CORE_ROUTE_RESERVATIONS, CORE_STORAGE_RESERVATIONS } from './core-reservations.js'
import { createPluginRegistry } from './plugin-system/registry.js'
import { createPluginManager } from './plugin-system/manager.js'
import { registerPluginManagementRoute } from './plugin-system/http.js'
import { createHttpsPluginMarketplaceProvider, createPluginMarketplace } from './plugin-system/marketplace.js'
import { apply as applyRemoteConnectionsFeature } from './packages/dsh-feature-remote-connections/index.js'

export const name='native-harness-delegation'
export const inject=['tools','systemPrompt','workingDirectory','sandboxPolicy','sandbox','subprocess','connection','commands','sessionController','sessionPersistence','agents','localHarnessWorkbench','skills','storageDomain','workspaceRegistry']
export async function apply(ctx, input) {
 if(process.platform==='darwin'&&process.arch!=='arm64')throw new Error('This macOS candidate requires an Apple Silicon DSH host running natively (arm64); Intel/Rosetta is not supported')
 const config=resolveConfig(input,{profileDirectory:input?.directory===undefined?ctx.get?.('profileContext')?.dir:undefined})
 if(!Number.isFinite(config.promptOrder))throw new Error('promptOrder must be finite')
 const general=await createGeneralSettingsStore(config.directory).read()
 ctx.localHarnessWorkbench.configureIdleRelease(general.settings.idleRelease)
 ctx.effect(()=>()=>ctx.localHarnessWorkbench.configureIdleRelease({...general.settings.idleRelease,enabled:false}))
 const featureRuntime=createLocalHarnessFeatureRuntime({storageDirectory:config.directory,reservedRoutes:CORE_ROUTE_RESERVATIONS})
 // The legacy key remains available for installed feature packages from older previews.
 ctx.provide('localHarnessFeatureRuntime',featureRuntime)
 ctx.provide('localHarnessFeatureHost',featureRuntime)
 ctx.effect(()=>()=>featureRuntime.close())
 const pluginRegistry=createPluginRegistry({reservedRoutes:CORE_ROUTE_RESERVATIONS,reservedStorageNamespaces:CORE_STORAGE_RESERVATIONS.filter(path=>path!=='remote-connections')})
 const pluginManager=createPluginManager({storageFile:join(config.directory,'plugins','state.json'),archiveDirectory:join(config.directory,'plugins','archives')})
 await pluginManager.load()
 const marketplaceProvider=ctx.get?.('localHarnessPluginMarketplaceProvider') ?? (()=>{
  const catalogUrl=process.env.DSH_PLUGIN_MARKETPLACE_CATALOG_URL?.trim()
  if(!catalogUrl)return undefined
  try{
   const origin=new URL(catalogUrl).origin
   const configuredOrigins=process.env.DSH_PLUGIN_MARKETPLACE_ALLOWED_ORIGINS?.split(',').map(value=>value.trim()).filter(Boolean)
   return createHttpsPluginMarketplaceProvider({catalogUrl,allowedOrigins:configuredOrigins?.length?configuredOrigins:[origin]})
  }catch(error){ctx.logger?.warn?.('Plugin marketplace source is invalid: %s',error?.code??error?.message??'unknown');return undefined}
 })()
 const marketplace=createPluginMarketplace({directory:join(config.directory,'plugins','marketplace'),manager:pluginManager,provider:marketplaceProvider})
 await marketplace.load()
 ctx.provide('localHarnessPluginRegistry', pluginRegistry)
 // Keep Remote Connections modular in source while loading it inside the single
 // desktop Suite entry. The feature keeps its own route, storage and lifecycle.
 applyRemoteConnectionsFeature(ctx,{owner:'feature-package',featureRuntime,pluginRegistry})
 ctx.provide('localHarnessPluginMarketplace',marketplace)
 ctx.effect(()=>registerPluginManagementRoute(ctx,{getRuntime:()=>({pluginManager,pluginRegistry}),getMarketplace:()=>marketplace}))
 const repository=new FileSessionRepository(join(config.directory,'native'))
 const core=new HarnessSessions(repository,()=>randomUUID())
 const controller=new DelegationController({core,journal:new FileOperationJournal(join(config.directory,'delegations'))})
 const launch=async(id,argv)=>resolveCliLaunch({argv,command:id,packageName:id==='codex'?'@openai/codex':'@anthropic-ai/claude-code',subprocess:ctx.subprocess,profileContext:ctx.get?.('profileContext')})
 const spawnCodex=async({cwd,signal})=>{const resolved=await launch('codex',config.argv);return ctx.subprocess.spawn({argv:[...resolved.argv,'app-server','--stdio'],env:{...launcherEnvironment(resolved.argv,ctx.get?.('profileContext')),...resolved.env},cwd,signal,graceMs:config.graceMs,stdio:{stdin:'pipe',stdout:'pipe',stderr:{maxBytes:config.stderrMaxBytes}}})}
 const codexSessionImport=bindCodexSessionImport({
  spawn:spawnCodex,codexHome:process.env.CODEX_HOME??join(homedir(),'.codex'),
  timeoutMs:config.rpcTimeoutMs,maxFrameBytes:config.maxFrameBytes,
  scope:()=>{
   // Agentless discovery has no invented Session. The public policy supplies
   // its fallback cwd; the Workspace registry supplies additional read scopes.
   const cwd=ctx.sandboxPolicy.resolve().workspaceRoot
   const allowedRoots=[cwd,...ctx.workspaceRegistry.list().map(workspace=>workspace.path)]
   if(allowedRoots.some(root=>typeof root!=='string'||!isAbsolute(root)))throw Error('Invalid trusted import workspace')
   return {cwd,allowedRoots:[...new Set(allowedRoots)]}
  },
 })
 ctx.effect(()=>()=>codexSessionImport.close())
 const codexBackend=createCodexBackend({
  approvalPolicy:'never',rpcTimeoutMs:config.rpcTimeoutMs,maxFrameBytes:config.maxFrameBytes,
  inspect:async()=>{await launch('codex',config.argv);return {available:true,detail:'Executable resolved; authentication and model execution are not checked'}},
  spawn:async input=>managedCodexPort(await spawnCodex(input)),
 })
 const claudeBackend=config.claudeArgv?createClaudeBackend({
  maxFrameBytes:config.maxFrameBytes,maxTextChars:config.maxOutputChars,turnTimeoutMs:config.toolTimeoutMs,
  environment:process.env,
  createShell:async({signal})=>createClaudeShellLauncher({directory:join(config.directory,'claude-shell'),signal,windowsSandbox:config.windowsSandbox,warn:message=>ctx.logger?.warn?.(message),
   ...(process.platform==='win32'?{bash:await resolveWindowsBash({resolveExecutable:value=>ctx.subprocess.resolveExecutable(value)})}:{}),
   confine:(argv,policy,signal)=>ctx.sandbox.confine(argv,policy,signal)}),
  inspect:async()=>{await launch('claude',config.claudeArgv);return {available:true,detail:'Launcher resolved; authentication not checked'}},
  spawn:async({argv,cwd,env,signal,confineProcess})=>{const resolved=await launch('claude',config.claudeArgv);const command=[...resolved.argv,...argv];return ctx.subprocess.spawn({argv:confineProcess?await confineProcess(command,signal):command,env:{...launcherEnvironment(resolved.argv,ctx.get?.('profileContext')),...resolved.env,...env},cwd,signal,graceMs:config.graceMs,stdio:{stdin:'pipe',stdout:'pipe',stderr:{maxBytes:config.stderrMaxBytes}}})},
 }):undefined
 ctx.provide('localHarnessRuntime',{generation:randomUUID(),config,controller,repository,journal:controller.journal,core,codexBackend,codexSessionImport,pluginManager,pluginRegistry,marketplace,...(claudeBackend?{claudeBackend}:{})})
 installConsole(ctx,{repository,journal:controller.journal,core,config})
 const unregister=core.register(codexBackend)
 const unregisterClaude=claudeBackend?core.register(claudeBackend):null
 const harnesses=executionTargets(config)
 const delegationContexts=createDelegationContextStore()
 const delegationPrompt=createDelegationPromptContext()
 const visibleController=createVisibleHarnessController({
  sessionController:ctx.sessionController,
  sessionPersistence:ctx.sessionPersistence,
  agents:ctx.agents,
  workspaceRegistry:ctx.workspaceRegistry,
  storageFile:join(config.directory,'visible-sessions.json'),
  harnesses,
  assertTargetAvailable: harness => assertLiveDelegationTarget(config,harness,ctx.localHarnessWorkbench,ctx.subprocess),
 })
 if(visibleController) ctx.provide('localHarnessVisibleController',visibleController)
 const diagnose=error=>ctx.logger?.warn?.('Delegation background tracking: %s',error?.code??error?.message??'unknown')
 const watchReady=visibleController ? openDelegationWatchStore({
  storageDomain:ctx.storageDomain,file:join(config.directory,'delegation-watches.json'),
 }).then(store=>createDelegationWatchService({
  store,
  readTask:watch=>visibleController.read({sessionId:watch.parentId},watch.childId,{requestId:watch.requestId}),
  bridge:createDshNotificationBridge({
   sessionController:ctx.sessionController,sessionPersistence:ctx.sessionPersistence,agents:ctx.agents,
   readIdentity:sessionId=>ctx.localHarnessWorkbench.identity(sessionId),
   isArchived:sessionId=>ctx.workspaceRegistry?.archivedSessionIds?.includes(sessionId)??false,
  }),
  diagnose,
 })) : Promise.resolve(undefined)
 watchReady.catch(diagnose)
 const guidance=createDelegationGuidance(harnesses)
 ctx.skills.register({name:'harness-delegation',description:guidance.skillDescription,content:guidance.skillContent,source:'runtime',invocation:{modelInvocable:true,userInvocable:true}})
 ctx.on('agent/pre-step', createDelegationPreStep({
  readIdentity: sessionId => ctx.localHarnessWorkbench.identity(sessionId),
  allowedHarnesses: harnesses,
  registerContext: context => delegationContexts.register(context),
  readNotificationPrompt: visibleController ? async(sessionId,messages)=>{
   if(!messages?.some(message=>message.source?.kind==='user'&&message.source.rpcId?.startsWith('dsh-delegation-notice-')))return ''
   try{return await(await watchReady).notificationPrompt(sessionId,messages)}catch(error){diagnose(error);return ''}
  } : undefined,
  writePrompt: (agent, text, position) => delegationPrompt.write(agent, text, position),
 }), { prepend: true })
 if(typeof ctx.systemPrompt.context==='function') ctx.effect(()=>ctx.systemPrompt.context({
  name:'native-harness-delegation:selection',order:config.promptOrder,required:true,interpolate:false,
  text:context=>delegationPrompt.text(context),
 }))
 ctx.on('session/event',(session,event)=>{
  if(event.type==='turn/end'){delegationPrompt.end(session,event.data.turn);delegationContexts.end(session.id)}
  if(event.type==='turn/end'||event.type==='user/message')void watchReady.then(service=>service?.wake()).catch(diagnose)
 })
 // Keep slash commands as a compatibility path; the composer Harness picker is the primary UX.
 if(visibleController&&ctx.commands?.register) for(const harness of harnesses) ctx.effect(()=>ctx.commands.register({
  name:harness,
  description:`Create a visible ${cliName(harness)} conversation and send the task directly.`,
  input:{hint:'<task>'},
  definitionId:`local-dsh-harness-delegation/${harness}`,
  async handler({agent,rawInput,signal}) {
   const text=String(rawInput??'').trim()
   if(!text) return {kind:'error',text:`Usage: /${harness} <task>`}
   const parent=await resolveParent(ctx,{agent,signal})
   const requestId=`command-${randomUUID()}`
   const label=cliName(harness)
   let created
   try {
    created=await visibleController.create(parent,{requestId,harness,cwd:parent.cwd})
    const sent=await visibleController.send(parent,created.hostId,{requestId,text,signal})
    const result=await visibleController.read(parent,created.hostId,{requestId,waitMs:Math.min(config.maxWaitMs,10000),signal})
    const outcome=result.operation?.outcome??result.lastOutcome
    if(result.state==='failed'||outcome?.status==='failed') return {kind:'error',text:`${label} request failed in session ${created.hostId}: ${result.error??'the Harness turn failed'}`}
    if(result.operation?.state==='cancelled'||outcome?.status==='cancelled') return {kind:'error',text:`${label} request was cancelled in session ${created.hostId}.`}
    if(result.operation?.state==='unknown'||result.state==='unknown'||outcome?.status==='unknown') return {kind:'error',text:`${label} request outcome is unknown. Inspect session ${created.hostId} before retrying.`}
    if(outcome?.status==='completed') return {kind:'success',text:result.text??outcome.text??''}
    if(result.operation?.state==='reserved'||result.state==='running') return {kind:'success',text:`${label} request is still running in session ${created.hostId}.${result.text?`\n${result.text}`:''}`}
    if(result.text)return {kind:'error',text:`${label} returned text without a confirmed terminal outcome. Inspect session ${created.hostId} before reporting completion.`}
    return {kind:'success',text:`${label} session started: ${created.hostId}\nRequest accepted: ${sent.requestId}`}
   } catch(error) {
    const detail=error instanceof Error?error.message:String(error)
    return {kind:'error',text:`${label} request failed: ${detail}${created?`\nVisible session: ${created.hostId}. Check it before retrying.`:''}`}
   }
  },
 }))
 ctx.effect(()=>async()=>{await watchReady.then(service=>service?.close()).catch(diagnose);controller.stop();await controller.quiesceAdmissions();try{const outcomes=await Promise.allSettled([unregister(),unregisterClaude?.()]);const failed=outcomes.find(x=>x.status==='rejected');if(failed)throw failed.reason}finally{delegationContexts.clear();delegationPrompt.clear();await controller.drain()}})
 ctx.effect(()=>ctx.tools.register({
  name:'harness_session',
  description:guidance.toolDescription,
  parameters:{type:'object',additionalProperties:false,required:['action'],properties:{
   action:{type:'string',enum:['delegate','create','send','read','list','cancel','respond','watch','watches']},
   harness:{type:'string',enum:harnesses,description:'Choose the native backend on create; never silently substitute a different backend.'},
   session_id:{type:'string',description:'Use the session_id returned by create (hostId, not nativeRef); required for send, read, cancel.'},
   request_id:{type:'string',description:'Stable operation id. Required for create/send and for waiting on a particular send. Reuse the same id and exact text after an uncertain admission; never invent a replacement retry.'},
   context_id:{type:'string',description:'Copy the exact delegation context_id from the current delegation runtime context when present; it is bound to this parent Session, selected Harness, and user-attached files.'},
   text:{type:'string',maxLength:config.maxTaskChars,description:'Exact task or follow-up text; required for send.'},
   task_name:{type:'string',minLength:1,maxLength:80,description:'Short display title for delegate/create. Kept separate from the execution brief.'},
   model:{type:'string',description:'Optional model native to the selected CLI. Omission uses that CLI configuration; Codex model names do not apply to Claude.'},
   wait_ms:{type:'integer',minimum:0,maximum:config.maxWaitMs,description:'Bounded wait for delegate/read. Delegate defaults to at most 5 seconds; explicit 0 means no wait. Ending a wait does not cancel work.'},
   timeout_ms:{type:'integer',minimum:1,maximum:21600000,description:'Watch only: observation duration. Default 29 minutes; expiry does not cancel work.'},
   request_sequence:{type:'integer',minimum:1,description:'Exact event sequence of the pending native interaction returned by read; prevents stale or replayed responses.'},
   response:{type:'object',description:'Validated native response: approval uses {decision: accept|decline}; questions use {answers:{id:{answers:[...]} }}. An empty answers object cancels the question.'},
   offset:{type:'integer',minimum:0,description:'Character offset for result text, or list item offset. Continue using the returned next offset.'},
  }},
  output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},
  timeoutMs:config.toolTimeoutMs,
  async execute(args,exec) {
   if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('Expected operation object')
   const allowed=new Set(['action','harness','session_id','request_id','context_id','text','task_name','model','wait_ms','timeout_ms','request_sequence','response','offset'])
   if(Object.keys(args).some(key=>!allowed.has(key)))throw new Error('Unknown argument')
   if(args.harness!==undefined)assertConfiguredDelegationTarget(config,args.harness)
   for(const key of ['session_id','request_id','context_id','model'])if(args[key]!==undefined&&(typeof args[key]!=='string'||!args[key].trim()))throw new Error(`${key} must be nonempty text`)
   if(args.context_id!==undefined&&args.action!=='delegate')throw new Error('context_id is valid only for a selected delegation')
   if(args.task_name!==undefined&&(!['delegate','create'].includes(args.action)||typeof args.task_name!=='string'||!args.task_name.trim()||args.task_name.length>80||/[\r\n\u0000-\u001f]/u.test(args.task_name)))throw new Error('task_name requires create/delegate and 1 to 80 characters on one line')
   if(args.timeout_ms!==undefined&&(args.action!=='watch'||!Number.isSafeInteger(args.timeout_ms)||args.timeout_ms<1||args.timeout_ms>21600000))throw new Error('timeout_ms is valid only for a bounded watch')
   const offset=args.offset??0;const waitMs=args.wait_ms??0
   if(!Number.isSafeInteger(offset)||offset<0)throw new Error('offset must be a nonnegative integer')
   if(!Number.isSafeInteger(waitMs)||waitMs<0||waitMs>config.maxWaitMs)throw new Error('wait_ms outside configured bound')
   if(!exec.agent?.session)throw new Error('This tool requires a live DSH Agent')
   exec.signal?.throwIfAborted()
   const parent=args.action==='delegate'||args.action==='create'||args.action==='send'||args.action==='respond'?await resolveParent(ctx,exec):{sessionId:exec.agent.session.id}
   let value
   if(args.action==='delegate') {
    if(!args.harness||!args.request_id||typeof args.text!=='string'||!args.text.trim()||args.text.length>config.maxTaskChars)throw new Error('delegate requires harness, request_id and bounded nonempty text')
    if(!visibleController)throw new Error('Visible DSH Session creation is unavailable; delegation was not sent')
    const delegationContext=delegationContexts.resolveForDelegation({
      parentId:parent.sessionId,harnessId:args.harness,contextId:args.context_id,
    })
    const created=await visibleController.create(parent,{requestId:`${args.request_id}:create`,harness:args.harness,cwd:parent.cwd,taskName:args.task_name})
    const service=await watchReady
    const watch=await service.prepare(parent,{childId:created.hostId,requestId:args.request_id,harnessId:args.harness,taskName:args.task_name,parentCallId:exec.callId})
    let followup
    let watchError
    try {
     await visibleController.send(parent,created.hostId,{requestId:args.request_id,text:args.text,attachments:delegationContext.attachments,signal:exec.signal})
     try {await service.activate(watch.id)} catch {watchError='Task admitted; automatic followup state requires inspection'}
     value=await visibleController.read(parent,created.hostId,{requestId:args.request_id,waitMs:args.wait_ms??Math.min(5000,config.maxWaitMs),signal:exec.signal})
     try {followup=await service.finishInitial(watch.id,value,exec.callId)} catch {watchError='Task admitted; automatic followup state requires inspection'}
    } catch(error) {
     await service.releaseInitial(watch.id).catch(diagnose)
     throw new Error(`Inspect existing session ${created.hostId}, request ${args.request_id}; do not replay the task: ${error.message}`,{cause:error})
    }
    value={...value,requestId:args.request_id,followup,...(watchError?{watchError}:{}),visibleSession:true}
   } else if(args.action==='create') {
    if(!args.request_id)throw new Error('create requires request_id')
    const requestedHarness=args.harness??'codex'
    value=visibleController
      ? await visibleController.create(parent,{requestId:args.request_id,harness:requestedHarness,cwd:parent.cwd,taskName:args.task_name})
      : await controller.create(parent,{requestId:args.request_id,harness:requestedHarness,...(args.model===undefined?{}:{model:args.model})})
    value={...value,session_id:value.hostId}
   } else if(args.action==='watches') {
    const service=await watchReady
    if(!service)throw new Error('Background followup is unavailable')
    const rows=(await service.watches(parent)).watches
    return JSON.stringify({watches:rows.slice(offset,offset+config.maxListItems),nextOffset:offset+config.maxListItems<rows.length?offset+config.maxListItems:null,total:rows.length})
   } else if(args.action==='list') {
    const rows=visibleController?await visibleController.list(parent):await controller.list(parent)
    // List is summaries only; outputs are retrieved with read, never duplicated into a large listing.
    const items=[];let next=offset
    while(next<rows.length&&items.length<config.maxListItems){const {lastOutcome,...row}=rows[next];const candidate={items:[...items,row],nextOffset:next+1<rows.length?next+1:null,total:rows.length};if(JSON.stringify(candidate).length>config.maxOutputChars)break;items.push(row);next++}
    if(next===offset&&next<rows.length)throw new Error('maxResultChars is too small for one session summary')
    return JSON.stringify({items,nextOffset:next<rows.length?next:null,total:rows.length})
   } else {
    if(!args.session_id)throw new Error('This operation requires session_id')
    if(!visibleController && args.harness!==undefined&&(await controller.owned(parent,args.session_id)).backendId!==args.harness)throw new Error('Harness does not match this native session')
    if(args.action==='send') {
     if(!args.request_id||typeof args.text!=='string'||!args.text.trim()||args.text.length>config.maxTaskChars)throw new Error('send requires request_id and bounded nonempty text')
     if(visibleController) {
      const target=await visibleController.read(parent,args.session_id)
      delegationContexts.resolveForDelegation({parentId:parent.sessionId,harnessId:target.backendId})
      const service=await watchReady
      const watch=await service.prepare(parent,{childId:args.session_id,requestId:args.request_id,harnessId:target.backendId,parentCallId:exec.callId})
      try {
       value=await visibleController.send(parent,args.session_id,{requestId:args.request_id,text:args.text,signal:exec.signal})
       try {
        await service.activate(watch.id)
        value={...value,followup:await service.finishInitial(watch.id)}
       } catch {
        await service.releaseInitial(watch.id).catch(diagnose)
        value={...value,watchError:'Task admitted; automatic followup state requires inspection'}
       }
      } catch(error) {
       await service.releaseInitial(watch.id).catch(diagnose)
       throw new Error(`Inspect existing session ${args.session_id}, request ${args.request_id}; do not replay the task: ${error.message}`,{cause:error})
      }
     } else {
      const target=await controller.owned(parent,args.session_id)
      delegationContexts.resolveForDelegation({parentId:parent.sessionId,harnessId:target.backendId})
      value=await controller.send(parent,args.session_id,{requestId:args.request_id,text:args.text})
     }
    } else if(args.action==='watch') {
     if(!visibleController||!args.request_id)throw new Error('watch requires a visible session_id and request_id')
     const target=await visibleController.read(parent,args.session_id,{requestId:args.request_id})
     value=await(await watchReady).watch(parent,{childId:args.session_id,requestId:args.request_id,harnessId:target.backendId,timeoutMs:args.timeout_ms})
    } else if(args.action==='read') {
     if(waitMs>0&&!args.request_id)throw new Error('Waiting requires request_id')
     value=visibleController
       ? await visibleController.read(parent,args.session_id,{requestId:args.request_id,waitMs,signal:exec.signal})
       : waitMs>0?await controller.wait(parent,args.session_id,args.request_id,{timeoutMs:waitMs,signal:exec.signal}):await controller.read(parent,args.session_id,{requestId:args.request_id})
     if(visibleController&&args.request_id&&value.terminalConfirmed) {
      try {await(await watchReady).noteRead(parent,args.session_id,args.request_id,value,exec.callId)}
      catch {value={...value,watchError:'Result was read; background notification reconciliation requires inspection'}}
     }
    } else if(args.action==='cancel')value=visibleController
      ? await visibleController.cancel(parent,args.session_id)
      : await controller.cancel(parent,args.session_id)
    else if(args.action==='respond') {
     if(!args.request_id||!Number.isSafeInteger(args.request_sequence)||args.request_sequence<1||!args.response||typeof args.response!=='object'||Array.isArray(args.response)) throw new Error('respond requires request_id, request_sequence and response')
     if(visibleController)throw new Error('Interactive responses are unsupported for visible Harness Sessions; inspect the child Session and resolve the request there')
     value=await controller.respond(parent,args.session_id,{requestId:args.request_id,requestSequence:args.request_sequence,response:args.response})
    }
    else throw new Error('Unsupported action')
   }
   if(value.operation?.outcome)value={...value,lastOutcome:null}
   const page=summarizeResult(value,config.maxResultChars,offset)
   const output=JSON.stringify(page)
   if(output.length>config.maxOutputChars)throw new Error('Result exceeds maxOutputChars; increase the configured output bound or reduce maxResultChars')
   return output
  },
 }))
 ctx.effect(()=>ctx.systemPrompt.section({name:'native-harness-delegation',order:config.promptOrder,text:guidance.sectionText}))
}

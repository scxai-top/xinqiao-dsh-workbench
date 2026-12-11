/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createGithubPluginUpdateProvider,githubToken } from './github-updates.js'
import { createProfilePluginInstaller } from './profile-plugin-installer.js'
/** Stable management owner: only the fixed execution entry is editable. */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { resolveConfig } from './host-helpers.js'
import { createConnectionManager, publicConnection } from './connection-manager.js'
import { UsageStatistics, usageStatisticsCsv, usageStatisticsCostCsv, validateUsageStatisticsQuery } from './usage-statistics.mjs'
import { validNativeImportId } from './session-import-id.mjs'
import { CLI_CATALOG, CLI_CONTRACT_VERSION, cliDefinition, configuredCliArgv, withCliArgv, mergeCliConfig } from './cli-catalog.js'
import { preferences, connectionDisplay, validatePreference, changedPreference } from './cli-preferences.js'
import { createCliDisplayStore } from './cli-display-store.js'
import { createGeneralSettingsStore } from './general-settings.js'
import { createPluginUpdates, officialPluginInstaller } from './plugin-updates.js'
import { createSub2apiMcp } from './sub2api-mcp.js'
import { createSub2apiKeychain } from './sub2api-keychain.js'
import { createSub2apiConfigStore, DEFAULT_SUB2API_RESOURCE, normalizeSub2apiConfig } from './sub2api-config.js'

export const name='local-harness-management'
export const inject=['connection','configEditor','subprocess','localHarnessWorkbench','sessionPersistence']
const targetId='local-dsh-harness-delegation'
const targetName='@local/dsh-harness-delegation'
// Explicit administration ceilings: avoid unbounded allocation, timeout overflow and huge pages.
const ceilings={graceMs:60000,rpcTimeoutMs:600000,maxFrameBytes:16777216,stderrMaxBytes:1048576,maxTaskChars:1048576,maxResultChars:1048576,maxOutputChars:4194304,maxListItems:1000,maxWaitMs:60000,toolTimeoutMs:900000}
const fail=code=>{throw Object.assign(new Error(code),{managementCode:code})}
const sub2apiRouteStatus=code=>code==='invalid'||code.startsWith('invalid-')?400:
 ['disconnect-required','busy','authorization-required','refresh-required','refresh-uncertain','revocation-pending'].includes(code)?409:
 code==='authorization-expired'?504:503
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const remoteConnectionsFeatureId='remote-connections'
const unavailableRemoteConnectionsOwnership=()=>({featureId:remoteConnectionsFeatureId,state:'inactive',inactiveOwners:[]})
function projectRemoteConnectionsOwnership(ctx) {
 try {
  const host=ctx.get('localHarnessFeatureRuntime') ?? ctx.get('localHarnessFeatureHost')
  if(!host||typeof host.ownership!=='function')return unavailableRemoteConnectionsOwnership()
  const ownership=host.ownership(remoteConnectionsFeatureId)
  if(!object(ownership)||ownership.featureId!==remoteConnectionsFeatureId||!['active','inactive'].includes(ownership.state)||!Array.isArray(ownership.inactiveOwners))return unavailableRemoteConnectionsOwnership()
  if(ownership.inactiveOwners.length>100||ownership.inactiveOwners.some(owner=>typeof owner!=='string'||!owner.trim()||owner.length>256))return unavailableRemoteConnectionsOwnership()
  return {featureId:remoteConnectionsFeatureId,state:ownership.state,inactiveOwners:[...ownership.inactiveOwners]}
 }catch{return unavailableRemoteConnectionsOwnership()}
}
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}})
function canonical(value) {
 if(Array.isArray(value))return value.map(canonical)
 if(object(value))return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]))
 return value
}
function revision(raw,inherited,generation) {
 return createHash('sha256').update(JSON.stringify(canonical({raw,inherited,generation}))).digest('hex')
}
function runtime(ctx) {
 const value=ctx.get('localHarnessRuntime')
 if(!value||typeof value.generation!=='string'||!value.generation||!value.controller||value.controller.closing)fail('unavailable')
 return value
}
function target(ctx) {
 const entries=ctx.configEditor.entries().filter(entry=>entry.options.id===targetId&&entry.options.name===targetName)
 if(entries.length!==1)fail('unavailable')
 const row=ctx.configEditor.configuration().find(row=>row.entry===entries[0])
 if(!row||!object(row.entry.options.config)||!object(row.inherited))fail('unavailable')
 return row
}
function snapshot(ctx) {
 const service=runtime(ctx),row=target(ctx)
 const config=service.config
 if(!config||!Array.isArray(config.argv)||typeof config.argv[0]!=='string')fail('unavailable')
 return {service,row,value:{revision:revision(row.entry.options.config,row.inherited,service.generation),generation:service.generation,configuration:{executable:config.argv[0],...Object.fromEntries(Object.keys(ceilings).map(key=>[key,config[key]]))},reloadImpact:'closes-idle-handles'}}
}
async function readBody(request) {
 const cap=65536
 const length=request.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>cap))fail('invalid')
 if(!request.body?.getReader)fail('invalid')
 const reader=request.body.getReader(),chunks=[]
 let size=0
 try {
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>cap){await reader.cancel();fail('invalid')}chunks.push(value)}
 }finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail('invalid')}
}
function validateBody(body) {
 if(!object(body)||Object.keys(body).some(key=>!['expectedRevision','changes','confirmReload'].includes(key))||body.confirmReload!==true||typeof body.expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedRevision)||!object(body.changes)||!Object.keys(body.changes).length)fail('invalid')
 for(const [key,value] of Object.entries(body.changes)) {
  if(key==='executable'){if(typeof value!=='string'||!value.trim()||value.length>4096||/[\0\r\n]/.test(value))fail('invalid')}
  else if(!Object.hasOwn(ceilings,key)||!Number.isSafeInteger(value)||value<=0||value>ceilings[key])fail('invalid')
 }
 return body
}
export function sub2apiLegacyDirectories(profileDirectory, dataDirectory) {
 return [...new Set([profileDirectory, dataDirectory].filter(value => typeof value === 'string' && value))]
}
function changed(current,inherited,changes,profileDirectory) {
 // Official editor writes a complete raw snapshot: preserve all current fields.
 // This can pin inherited bundle defaults; it is not a sparse-override API.
 const effective=mergeCliConfig(inherited,current)
 const next={...effective}
 for(const [key,value] of Object.entries(changes))if(key!=='executable')next[key]=value
 if(Object.hasOwn(changes,'executable')){
  const argv=configuredCliArgv(effective,'codex')??['codex']
  if(!Array.isArray(argv)||!argv.length)fail('invalid')
  Object.assign(next,withCliArgv(next,'codex',[changes.executable,...argv.slice(1)]))
 }
 try{resolveConfig({...inherited,...next},{profileDirectory})}catch{fail('invalid')}
 return next
}
function guard(ctx,captured,release) {
 release.guard()
 const fresh=runtime(ctx)
 if(fresh.generation!==captured.service.generation||fresh.controller!==captured.service.controller)fail('conflict')
}
const loginPhases=['initializing','waiting-browser','exchanging','committing','succeeded','cancelled','expired','failed']
async function accountInformation(ctx) {
 try {
  // Optional local metadata only: never resolve credentials or contact Platform.
  const account=ctx.get('deepseekAccount')
  if(account&&typeof account.getState==='function') {
   const view=await account.getState()
   if(view?.status==='signed-out'||view?.status==='credential-stored')return {status:view.status,loginPhase:loginPhases.includes(view.attempt?.phase)?view.attempt.phase:null}
  }
 }catch{}
 return {status:'unavailable',loginPhase:null}
}
function accountClientMetadata(request) {
 const version=process.env.DSH_CLIENT_VERSION?.trim()
 const locale=request.headers.get('x-dsh-account-locale')
 const offset=request.headers.get('x-dsh-account-timezone-offset')
 if(typeof version!=='string'||!version||version.length>128||/[\0\r\n]/.test(version)
  ||typeof locale!=='string'||locale.length>64||!/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(locale)
  ||typeof offset!=='string'||!/^-?\d+$/.test(offset))return null
 const timezoneOffsetSeconds=Number(offset)
 if(!Number.isSafeInteger(timezoneOffsetSeconds)||Math.abs(timezoneOffsetSeconds)>50400||timezoneOffsetSeconds%60!==0)return null
 return {version,locale,timezoneOffsetSeconds}
}
function importService(ctx) {
 const service=ctx.get('localHarnessWorkbench')
 if(!service||typeof service.listSessionImports!=='function'||typeof service.importSession!=='function')fail('unavailable')
 return service
}
function usageRequest(url) {
 const params=url.searchParams
 const allowed=new Set(['range','timeZone','harness','model','project','date','format','refresh'])
 if(url.search.length>8192||[...params.keys()].some(key=>!allowed.has(key))||
  [...params.keys()].some(key=>params.getAll(key).length!==1))fail('invalid')
 const format=params.get('format')??'json'
 if(!['json','csv','cost-csv'].includes(format)||(params.has('refresh')&&params.get('refresh')!=='1'))fail('invalid')
 const query={}
 for(const key of ['range','timeZone','harness','model','project','date']) {
  if(params.has(key))query[key]=params.get(key)
 }
 try{return {format,refresh:params.get('refresh')==='1',query:validateUsageStatisticsQuery(query)}}catch{fail('invalid')}
}
function importError(error) {
 const known=new Set(['session-import-invalid','session-import-unavailable','session-import-read-failed','session-import-stale','session-import-busy','session-import-changed','session-import-cancelled','session-import-uncertain','session-import-identity-mismatch','session-import-configuration-unavailable','session-import-permission-unavailable','durability-unavailable'])
 const raw=typeof error?.code==='string'?error.code.replace(/^local-harness\//,''):''
 const code=known.has(raw)?raw:'unavailable'
 const status=code==='session-import-invalid'?400:code==='session-import-cancelled'?499:['session-import-stale','session-import-busy','session-import-changed','session-import-uncertain'].includes(code)?409:503
 const sessionId=code==='session-import-uncertain'&&typeof error?.details?.sessionId==='string'&&/^dsh-(?:claude|codex)-import-[0-9a-f-]{36}$/i.test(error.details.sessionId)?error.details.sessionId:undefined
 return json({error:{code,...(sessionId?{sessionId}:{})}},status)
}
const nativeSessionId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function projectSessionImportCandidate(value,harnessId) {
 if(!object(value)||!validNativeImportId(harnessId,value.nativeSessionId)||
  !(value.title===null||typeof value.title==='string'&&value.title.length<=120)||
  typeof value.cwd!=='string'||value.cwd.length>4096||/[\0\r\n]/.test(value.cwd)||!isAbsolute(value.cwd)||
  !Number.isFinite(value.updatedAt)||!(value.running===null||typeof value.running==='boolean'))return null
 return {nativeSessionId:value.nativeSessionId,title:value.title,cwd:value.cwd,updatedAt:value.updatedAt,running:value.running}
}
function projectSessionImportResult(value,harnessId) {
 if(!object(value)||value.harnessId!==harnessId||typeof value.sessionId!=='string'||
  !value.sessionId.trim()||value.sessionId.length>256||
  !(value.title===null||typeof value.title==='string'&&value.title.length<=120)||
  typeof value.cwd!=='string'||value.cwd.length>4096||/[\0\r\n]/.test(value.cwd)||!isAbsolute(value.cwd)||
  typeof value.imported!=='boolean')return null
 return {harnessId,sessionId:value.sessionId,title:value.title,cwd:value.cwd,imported:value.imported}
}
function projectProfile(result) {
 if(result?.status==='failed')return {status:'failed'}
 const value=result?.status==='ready'?result.value:null
 if(!object(value)||!(value.name===null||typeof value.name==='string'&&value.name.length<=256)
  ||!(value.contact===null||typeof value.contact==='string'&&value.contact.length<=320))return {status:'unavailable'}
 return {status:'ready',name:value.name,contact:value.contact}
}
const decimalAmount=/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
function projectWallets(wallets) {
 if(!Array.isArray(wallets)||wallets.length>16)return null
 const result=[]
 for(const wallet of wallets) {
  if(!object(wallet)||!['CNY','USD'].includes(wallet.currency)||typeof wallet.balance!=='string'
   ||wallet.balance.length>128||!decimalAmount.test(wallet.balance))return null
  result.push({currency:wallet.currency,balance:wallet.balance})
 }
 return result
}
function projectBalance(result) {
 if(result?.status==='failed')return {status:'failed'}
 if(result?.status!=='ready')return {status:'unavailable'}
 const wallets=projectWallets(result.value),bonusWallets=projectWallets(result.bonusWallets)
 if(!wallets||!bonusWallets)return {status:'unavailable'}
 return {status:'ready',wallets,bonusWallets}
}
async function accountDetails(ctx,request) {
 const unavailable={status:'unavailable',loginPhase:null,profile:{status:'unavailable'},balance:{status:'unavailable'}}
 try {
  const account=ctx.get('deepseekAccount')
  if(!account||typeof account.getState!=='function')return unavailable
  const view=await account.getState()
  const loginPhase=loginPhases.includes(view?.attempt?.phase)?view.attempt.phase:null
  if(view?.status==='signed-out')return {status:'signed-out',loginPhase,profile:null,balance:null}
  if(view?.status!=='credential-stored')return unavailable
  const client=accountClientMetadata(request)
  if(!client||typeof account.getProfile!=='function'||typeof account.getBalance!=='function')return {
   status:'credential-stored',loginPhase,profile:{status:'unavailable'},balance:{status:'unavailable'},
  }
  const [profile,balance]=await Promise.allSettled([
   Promise.resolve().then(()=>account.getProfile(client)),
   Promise.resolve().then(()=>account.getBalance(client)),
  ])
  return {
   status:'credential-stored',
   loginPhase,
   profile:profile.status==='fulfilled'?projectProfile(profile.value):{status:'failed'},
   balance:balance.status==='fulfilled'?projectBalance(balance.value):{status:'failed'},
  }
 }catch{return unavailable}
}
export function apply(ctx) {
 let connectionOperation=null
 let lastConnectionOperation=null
 let usageStatistics
 let usageClosed=false
 let connectionManager
 let updates
 let updatesLoading
 let sub2api
 let sub2apiConfig
 let sub2apiConfigLoading
 const sub2apiDirectory=()=>runtime(ctx).config.directory
 const sub2apiKeychain=()=>{
  const dataDirectory=sub2apiDirectory()
  const profileDirectory=ctx.get('profileContext')?.dir
  return createSub2apiKeychain(profileDirectory || dataDirectory, {
   legacyProfileDirectories: sub2apiLegacyDirectories(profileDirectory, dataDirectory),
   secureDirectory:join(dataDirectory,'secure-storage'),
  })
 }
 const sub2apiConfigStore=()=>createSub2apiConfigStore(sub2apiDirectory(), {
  fallbackResource: process.env.DSH_SUB2API_MCP_URL?.trim() || DEFAULT_SUB2API_RESOURCE,
 })
 const readSub2apiConfig=async()=>{
  if(sub2apiConfig)return sub2apiConfig
  return sub2apiConfigLoading??=(sub2apiConfigStore().read().then(value=>{sub2apiConfig=value;return value}).finally(()=>{sub2apiConfigLoading=undefined}))
 }
 const sub2apiManager=async()=>{
  const config=await readSub2apiConfig()
  if(sub2api && sub2apiConfig?.revision===config.revision)return sub2api
  if(sub2api)await sub2api.close()
  sub2apiConfig=config
  return sub2api=createSub2apiMcp({
   store:sub2apiKeychain(),
   resourceUrl:config.settings.resourceUrl,
   clientName:config.settings.clientName,
  })
 }
 const generalStore=()=>createGeneralSettingsStore(runtime(ctx).config.directory)
 const generalView=record=>({contractVersion:'2.0.0',revision:record.revision,settings:record.settings,
  capabilities:{idleRelease:{available:true,scope:'owned-external-handles'},loadedSessions:{available:true},
   reasoningSoftWrap:{available:false,reason:'renderer-control-unavailable'}},reloadImpact:'none'})
 const updateManager=async()=>{
  if(updates)return updates
  return updatesLoading??=(async()=>{
   const own=JSON.parse(await readFile(new URL('./package.json',import.meta.url),'utf8'))
   const directory=join(runtime(ctx).config.directory,'plugin-updates')
   const injected=ctx.get('localHarnessPluginUpdateProvider')
   const provider=injected===null?undefined:injected??createGithubPluginUpdateProvider({token:({signal})=>githubToken({signal,resolveExecutable:value=>ctx.subprocess.resolveExecutable(value)})})
   const profileInstaller=createProfilePluginInstaller(ctx,{directory,currentVersion:own.version})
   const {installer,reason}=profileInstaller.installer?profileInstaller:officialPluginInstaller(ctx)
   updates=createPluginUpdates({directory,currentVersion:own.version,provider,installer,installerReason:reason})
   return updates
  })().finally(()=>{updatesLoading=undefined})
 }
 ctx.effect(()=>async()=>{
  usageClosed=true
 await Promise.all([updates?.dispose(),usageStatistics?.close(),sub2api?.close()])
 })
 for(const action of ['status','connect','refresh','disconnect'])ctx.effect(()=>ctx.connection.fetch.register({
  path:`/api/local-harness-sub2api/${action}`,methods:[action==='status'?'GET':'POST'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(request.method!==(action==='status'?'GET':'POST'))return json({error:{code:'invalid'}},405)
    if(new URL(request.url).search)fail('invalid')
    if(action!=='status'&&request.body!==null) {
     const body=await readBody(request)
     if(!object(body)||Object.keys(body).length)fail('invalid')
    }
    if(usageClosed)fail('closed')
    return json(await (await sub2apiManager())[action]())
   }catch(e){
    const code=e?.managementCode??e?.sub2apiCode??'unavailable'
    return json({error:{code}},sub2apiRouteStatus(code))
   }
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-sub2api-config',methods:['GET','POST'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(!['GET','POST'].includes(request.method)||new URL(request.url).search)fail('invalid')
    const current=await readSub2apiConfig()
    if(request.method==='GET')return json({contractVersion:'1.0.0',revision:current.revision,settings:current.settings})
    const body=await readBody(request)
    if(!object(body)||typeof body.expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedRevision)||!object(body.changes))fail('invalid')
    const live=await (sub2api ? sub2api.status() : Promise.resolve({state:'disconnected',hasAuthorization:false}))
    if(['connected','authorizing'].includes(live.state)||live.hasAuthorization)fail('disconnect-required')
    const nextSettings=normalizeSub2apiConfig({...current.settings,...body.changes},current.settings.resourceUrl)
    const next=await sub2apiConfigStore().change(body.expectedRevision,nextSettings)
    sub2apiConfig=next
    if(sub2api){await sub2api.close();sub2api=undefined}
    return json({status:'applied',contractVersion:'1.0.0',revision:next.revision,settings:next.settings})
   }catch(error){
    const code=error.managementCode??error.sub2apiCode??'unavailable'
    return json({error:{code}},code==='invalid'||code.startsWith('invalid-')?400:code==='disconnect-required'?409:code==='conflict'?409:503)
   }
  },
 }))
 // These APIs do not reconcile ConfigEditor or activate an Agent.
 for(const path of ['/api/local-harness-general','/api/local-harness-loaded-sessions','/api/local-harness-plugin-updates']) {
  ctx.effect(()=>ctx.connection.fetch.register({
   path,methods:path.endsWith('loaded-sessions')?['GET']:['GET','POST'],requestBody:'buffered',
   async fetch(request) {
    try {
     const rejection=ctx.connection.requestRejection(request)
     if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
     const admission=ctx.connection.admit(request)
     if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
     if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
     const url=new URL(request.url)
     if(path.endsWith('loaded-sessions')) {
      if(request.method!=='GET')return json({error:{code:'invalid'}},405)
      const params=url.searchParams
      if([...params.keys()].some(key=>!['offset','limit'].includes(key)||params.getAll(key).length!==1))fail('invalid')
      const offset=params.get('offset')??'0',limit=params.get('limit')??'50'
      if(!/^(?:0|[1-9]\d{0,6})$/.test(offset)||Number(offset)>1000000||
       !/^[1-9]\d{0,2}$/.test(limit)||Number(limit)>100)fail('invalid')
      const service=ctx.get('localHarnessWorkbench')
      if(typeof service?.loadedSessions!=='function')fail('unavailable')
      const items=service.loadedSessions()
      return json({items:items.slice(Number(offset),Number(offset)+Number(limit)),total:items.length,offset:Number(offset),limit:Number(limit)})
     }
     if(!['GET','POST'].includes(request.method))return json({error:{code:'invalid'}},405)
     if(url.search)fail('invalid')
     if(path.endsWith('general')) {
      const store=generalStore(),service=ctx.get('localHarnessWorkbench')
      if(typeof service?.configureIdleRelease!=='function'||typeof service?.loadedSessions!=='function')fail('unavailable')
      if(request.method==='GET')return json(generalView(await store.read()))
      const body=await readBody(request)
      if(!object(body)||Object.keys(body).some(key=>!['expectedRevision','changes'].includes(key))||
       typeof body.expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedRevision))fail('invalid')
      const record=await store.change(body.expectedRevision,body.changes)
      try{service.configureIdleRelease(record.settings.idleRelease)}catch{fail('unknown')}
      return json({status:'applied',...generalView(record)})
     }
     const manager=await updateManager()
     if(request.method==='GET')return json(manager.view())
     const body=await readBody(request)
     if(!object(body))fail('invalid')
     if(body.action==='cancel') {
      if(Object.keys(body).some(key=>!['action','operationId'].includes(key))||typeof body.operationId!=='string')fail('invalid')
      return json(manager.cancel(body.operationId),202)
     }
     if(Object.keys(body).some(key=>!['action','expectedRevision'].includes(key))||
      !['check','start'].includes(body.action)||typeof body.expectedRevision!=='string'||
      !/^[a-f0-9]{64}$/.test(body.expectedRevision))fail('invalid')
     return json(manager.start(body.action,body.expectedRevision),202)
    }catch(error) {
     const code=error.managementCode??'unavailable'
     return json({error:{code}},code==='invalid'?400:['conflict','busy','too-late','not-newer','restart-required','runtime-reload-required'].includes(code)?409:503)
    }
   },
  }))
 }
 const connections=()=>connectionManager??=createConnectionManager({subprocess:ctx.subprocess,profileContext:ctx.get('profileContext')})
 const panelSnapshot=async()=>{
  const captured=snapshot(ctx)
  captured.configRevision=captured.value.revision
  captured.displayStore=createCliDisplayStore(captured.service.config.directory)
  captured.display=await captured.displayStore.read(captured.service.config)
  if(captured.display.persisted)captured.value.revision=createHash('sha256').update(JSON.stringify([captured.configRevision,captured.display.revision])).digest('hex')
  return captured
 }
 const connectionView=async(captured,{refresh=false,harness}={})=>{
  const items=await Promise.all(CLI_CATALOG.map(async({id})=>publicConnection(await connections().inspect(id,captured.service.config,{refresh:refresh&&(!harness||harness===id)}))))
  return {contractVersion:CLI_CONTRACT_VERSION,revision:captured.value.revision,generation:captured.value.generation,operation:connectionOperation,
   lastOperation:lastConnectionOperation,items,display:connectionDisplay(captured.display.config,items)}
 }
 const preferenceView=captured=>({contractVersion:CLI_CONTRACT_VERSION,revision:captured.value.revision,generation:captured.value.generation,
  operation:connectionOperation,reloadImpact:captured.value.reloadImpact,
  actions:Object.fromEntries(['move','reset-order','set-launch','reset-launch'].map(action=>[action,
   {confirmReload:!['move','reset-order'].includes(action),reloadImpact:['move','reset-order'].includes(action)?'none':'closes-idle-handles'}])),
  ...preferences(captured.display.config)})
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-preferences',methods:['GET','POST'],requestBody:'buffered',
  async fetch(request) {
   let release,ownsOperation=false,editing=false,callbackFailure
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(!['GET','POST'].includes(request.method))return json({error:{code:'invalid'}},405)
    if(new URL(request.url).search)fail('invalid')
    const captured=await panelSnapshot()
    if(request.method==='GET')return json(preferenceView(captured))
    const body=validatePreference(await readBody(request))
    if(body.expectedRevision!==captured.value.revision)fail('conflict')
    if(['move','reset-order'].includes(body.action)) {
     let writing=false
     try {
      await captured.displayStore.change(captured.service.config,captured.display.revision,body,async()=>{
       const fresh=await panelSnapshot()
       if(fresh.value.revision!==body.expectedRevision)fail('conflict')
       writing=true
      })
      const fresh=await panelSnapshot()
      const expected=changedPreference(captured.display.config,{},body)
      if(JSON.stringify(preferences(fresh.display.config).display)!==JSON.stringify(preferences(expected).display))fail('unknown')
      return json({status:'applied',...preferenceView(fresh)})
     }catch(error){if(writing&&!error.managementCode)fail('unknown');throw error}
    }
    if(connectionOperation)fail('busy')
    const expected=changedPreference(captured.row.entry.options.config,captured.row.inherited,body)
    const expectedConfig=resolveConfig({...captured.row.inherited,...expected},{profileDirectory:ctx.get('profileContext')?.dir})
    connectionOperation={harness:body.harness??null,action:body.action};ownsOperation=true
    release=await captured.service.controller.beginReconfiguration()
    guard(ctx,captured,release)
    const changes=JSON.stringify(preferences(captured.service.config))!==JSON.stringify(preferences(expectedConfig))
    if(changes) {
     editing=true
     await ctx.configEditor.edit(captured.row.entry,(current,inherited)=>{
      try {
       guard(ctx,captured,release)
       if(captured.row.entry.options.id!==targetId||captured.row.entry.options.name!==targetName||
        revision(current,inherited,runtime(ctx).generation)!==captured.configRevision)fail('conflict')
       const next=changedPreference(current,inherited,body)
       resolveConfig({...inherited,...next},{profileDirectory:ctx.get('profileContext')?.dir})
       return next
      }catch(error){callbackFailure=error;throw error}
     })
    }
    const fresh=await panelSnapshot()
    if(JSON.stringify(preferences(fresh.service.config).launchSettings)!==JSON.stringify(preferences(expectedConfig).launchSettings)||
     changes&&fresh.service.generation===captured.service.generation)fail('unknown')
    connections().invalidate()
    return json({status:'applied',...preferenceView(fresh),operation:null})
   }catch(error) {
    let code=error.managementCode
    if(editing&&!callbackFailure)code='unknown'
    if(!code)code=['busy','reconfiguring','unknown-outcome'].includes(error.code)?'busy':'unavailable'
    return json({error:{code}},code==='invalid'?400:code==='conflict'||code==='busy'?409:503)
   }finally{if(typeof release==='function')release();if(ownsOperation)connectionOperation=null}
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-connections',methods:['GET','POST'],requestBody:'buffered',
  async fetch(request){
   let release,ownsOperation=false,editing=false,callbackFailure
   try{
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(!['GET','POST'].includes(request.method))return json({error:{code:'invalid'}},405)
    const params=new URL(request.url).searchParams
    if([...params.keys()].some(key=>!['refresh','harness'].includes(key))||[...params.keys()].some(key=>params.getAll(key).length!==1)||
     params.has('refresh')&&params.get('refresh')!=='1'||params.has('harness')&&!cliDefinition(params.get('harness')))fail('invalid')
    if(request.method==='GET')return json(await connectionView(await panelSnapshot(),{refresh:params.get('refresh')==='1',harness:params.get('harness')}))
    if(params.size)fail('invalid')
    const body=await readBody(request)
    if(!object(body)||Object.keys(body).some(k=>!['action','harness','expectedRevision'].includes(k))||!['configure','install','update','check-updates'].includes(body.action)||!cliDefinition(body.harness)?.implemented||typeof body.expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedRevision))fail('invalid')
    const captured=await panelSnapshot()
    if(body.expectedRevision!==captured.value.revision)fail('conflict')
    if(connectionOperation)fail('busy')
    connectionOperation={harness:body.harness,action:body.action,phase:'checking',startedAt:Date.now()};ownsOperation=true
    if(body.action!=='check-updates') {
     release=await captured.service.controller.beginReconfiguration()
     guard(ctx,captured,release)
    }
    const manager=connections()
    const detected=await manager[body.action==='configure'?'detect':body.action==='check-updates'?'checkUpdates':body.action](body.harness,captured.service.config,
     {onProgress:phase=>{connectionOperation={...connectionOperation,phase}}})
    if(body.action==='check-updates') {
     const fresh=await panelSnapshot()
     if(fresh.configRevision!==captured.configRevision)fail('conflict')
     lastConnectionOperation={...connectionOperation,status:'succeeded'}
     return json({status:'applied',revision:fresh.value.revision,generation:fresh.value.generation,item:publicConnection(detected)})
    }
    if(!detected.argv)fail(detected.diagnostic==='unsupported-version'?'unsupported-version':'not-found')
    guard(ctx,captured,release)
    const changes=JSON.stringify(configuredCliArgv(captured.service.config,body.harness))!==JSON.stringify(detected.argv)
    if(changes){
     connectionOperation={...connectionOperation,phase:'configuring'}
     editing=true
     await ctx.configEditor.edit(captured.row.entry,(current,inherited)=>{
      try{
       guard(ctx,captured,release)
       if(captured.row.entry.options.id!==targetId||captured.row.entry.options.name!==targetName||revision(current,inherited,runtime(ctx).generation)!==captured.configRevision)fail('conflict')
       const next=withCliArgv(mergeCliConfig(inherited,current),body.harness,detected.argv)
       delete next.cli[body.harness].entryIndex
       if(detected.launchEntryIndex!==null&&detected.launchEntryIndex!==undefined)next.cli[body.harness].entryIndex=detected.launchEntryIndex
       resolveConfig({...inherited,...next},{profileDirectory:ctx.get('profileContext')?.dir});return next
      }catch(error){callbackFailure=error;throw error}
     })
    }
    const fresh=await panelSnapshot()
    if(JSON.stringify(configuredCliArgv(fresh.service.config,body.harness))!==JSON.stringify(detected.argv)||(changes&&fresh.service.generation===captured.service.generation))fail('unknown')
    manager.invalidate()
    const checked=await manager.detect(body.harness,fresh.service.config)
    if(checked.status!=='configured'||JSON.stringify(checked.argv)!==JSON.stringify(detected.argv))fail('unknown')
    lastConnectionOperation={...connectionOperation,status:'succeeded'}
    return json({status:'applied',revision:fresh.value.revision,generation:fresh.value.generation,item:publicConnection(checked)})
   }catch(error){
    let code=error.managementCode
    if(editing&&!callbackFailure)code='unknown'
    if(!code)code=['busy','reconfiguring','unknown-outcome'].includes(error.code)?'busy':'unavailable'
    if(ownsOperation)lastConnectionOperation={...connectionOperation,status:'failed',error:{code}}
    return json({error:{code}},code==='invalid'?400:code==='conflict'||code==='busy'?409:503)
   }finally{if(typeof release==='function')release();if(ownsOperation)connectionOperation=null}
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-information',methods:['GET'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(request.method!=='GET')return json({error:{code:'invalid'}},405)
    if(new URL(request.url).search)return json({error:{code:'invalid'}},400)
    // Read only our own package, lazily: safe to import even if packaging is broken.
    const own=JSON.parse(await readFile(new URL('./package.json',import.meta.url),'utf8'))
    if(typeof own.version!=='string'||!own.version.trim()||typeof own.engines?.dsh!=='string'||!own.engines.dsh.trim())return json({error:{code:'unavailable'}},503)
    const remoteConnections=projectRemoteConnectionsOwnership(ctx)
    return json({
     plugin:{name:targetName,version:own.version,runtimeCompatibility:own.engines.dsh,...(own.dshAttribution?{attribution:Object.fromEntries(['productName','englishName','copyrightHolder','developer','contactEmail','copyright','sourceUrl','license','summary','thirdPartyNotice','independentNotice'].filter(key=>typeof own.dshAttribution[key]==='string').map(key=>[key,own.dshAttribution[key]]))}:{}),...(own.localRelease?{releaseTarget:own.localRelease.target,acceptance:own.localRelease.acceptance}:{})},
     accounts:{dsh:await accountInformation(ctx),codex:{status:'not-checked'}},
     capabilities:{configuration:true,sessionRecords:true,remoteConnections:remoteConnections.state==='active',remoteWorkbench:false,sessionImport:true,usageStatistics:true,accountDetails:true,accountSignIn:false},
     remoteConnections,
    })
   }catch{return json({error:{code:'unavailable'}},503)}
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-usage-statistics',methods:['GET'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(request.method!=='GET')return json({error:{code:'invalid'}},405)
    const {format,refresh,query}=usageRequest(new URL(request.url))
    if(usageClosed)fail('closed')
    request.signal.throwIfAborted()
    const persistence=ctx.sessionPersistence
    if(!persistence||typeof persistence.list!=='function'||typeof persistence.open!=='function')fail('unavailable')
    usageStatistics??=new UsageStatistics({sessionPersistence:persistence,environment:process.env,
     directory:join(runtime(ctx).config.directory,'usage-statistics')})
    const result=await usageStatistics.get(query,{refresh,signal:request.signal})
    if(format==='csv'||format==='cost-csv')return new Response(
     format==='csv'?usageStatisticsCsv(result):usageStatisticsCostCsv(result),{
     headers:{
      'cache-control':'no-store',
      'content-type':'text/csv; charset=utf-8',
      'content-disposition':`attachment; filename="${format==='csv'?'dsh-usage-statistics':'dsh-usage-costs'}.csv"`,
     },
    })
    return json({...result,contractVersion:'2.1.0',
     coverage:{scope:'local-history',harnesses:['deepseek','codex','claude'],
      excludedMirrorHarnesses:['codex','claude','qwen-code','kimi-code']},
     capabilities:{formats:['json','csv','cost-csv'],pricing:{available:false,reason:'source-unconfigured'}}})
   }catch(error) {
    const code=error?.managementCode==='invalid'?'invalid':
     error?.managementCode==='closed'||error?.code==='USAGE_CLOSED'?'closed':
      request.signal.aborted?'cancelled':error?.name==='TimeoutError'?'timeout':'unavailable'
    return json({error:{code}},code==='invalid'?400:code==='cancelled'?499:code==='timeout'?504:503)
   }
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-session-import-sources',methods:['GET'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(request.method!=='GET')return json({error:{code:'invalid'}},405)
    if(new URL(request.url).search)return json({error:{code:'invalid'}},400)
    const service=importService(ctx)
    if(typeof service.sessionImportSources!=='function')fail('unavailable')
    const sources=await service.sessionImportSources()
    if(!Array.isArray(sources?.harnesses)||sources.harnesses.length>128||
       sources.harnesses.some(row=>!object(row)||!['codex','claude'].includes(row.harnessId)||
        typeof row.name!=='string'||!row.name.trim()||row.name.length>128)||
       new Set(sources.harnesses.map(row=>row.harnessId)).size!==sources.harnesses.length)fail('unavailable')
    return json({harnesses:sources.harnesses.map(({harnessId,name})=>({harnessId,name}))})
   } catch(error) { return importError(error) }
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-session-import',methods:['GET','POST'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(!['GET','POST'].includes(request.method))return json({error:{code:'invalid'}},405)
    const service=importService(ctx)
    if(request.method==='GET') {
     const url=new URL(request.url),params=url.searchParams
     if([...params.keys()].some(key=>!['harnessId','query','offset','limit'].includes(key))||
        [...params.keys()].some(key=>params.getAll(key).length!==1))return json({error:{code:'invalid'}},400)
     const query=params.get('query')??''
     const harnessId=params.get('harnessId')??'claude'
     const rawOffset=params.get('offset')??'0'
     const rawLimit=params.get('limit')??'50'
     if(!['codex','claude'].includes(harnessId)||query.length>256||query.includes('\0')||
        !/^(?:0|[1-9]\d{0,7})$/.test(rawOffset)||!/^[1-9]\d{0,2}$/.test(rawLimit)||Number(rawLimit)>100)return json({error:{code:'invalid'}},400)
     const page=await service.listSessionImports({harnessId,query,offset:Number(rawOffset),limit:Number(rawLimit),signal:request.signal})
     if(!page||!Array.isArray(page.candidates)||page.candidates.length>Number(rawLimit)||
      !Number.isSafeInteger(page.total)||page.total<page.candidates.length)fail('unavailable')
     const candidates=page.candidates.map(value=>projectSessionImportCandidate(value,harnessId))
     if(candidates.some(candidate=>candidate===null))fail('unavailable')
     return json({harnessId,candidates,total:page.total})
    }
    if(new URL(request.url).search)return json({error:{code:'invalid'}},400)
    const body=await readBody(request)
    if(!object(body)||Object.keys(body).some(key=>!['harnessId','nativeSessionId'].includes(key))||
       !['codex','claude'].includes(body.harnessId??'claude')||
       !validNativeImportId(body.harnessId??'claude',body.nativeSessionId))return json({error:{code:'invalid'}},400)
    const harnessId=body.harnessId??'claude'
    const result=await service.importSession({harnessId,nativeSessionId:body.nativeSessionId,signal:request.signal})
    const imported=projectSessionImportResult(result,harnessId)
    if(!imported)fail('unavailable')
    return json(imported)
   }catch(error){return importError(error)}
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-account-details',methods:['GET'],requestBody:'buffered',
  async fetch(request) {
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(request.method!=='GET')return json({error:{code:'invalid'}},405)
    if(new URL(request.url).search)return json({error:{code:'invalid'}},400)
    return json(await accountDetails(ctx,request))
   }catch{return json({error:{code:'unavailable'}},503)}
  },
 }))
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-settings',methods:['GET','POST'],requestBody:'buffered',
  async fetch(request) {
   let release,editing=false,callbackFailure
   try {
    const rejection=ctx.connection.requestRejection(request)
    if(rejection!==undefined)return json({error:{code:'unavailable'}},rejection)
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:{code:'unavailable'}},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:{code:'unavailable'}},403)
    if(request.method!=='GET'&&request.method!=='POST')return json({error:{code:'invalid'}},405)
    if(new URL(request.url).search)fail('invalid')
    if(request.method==='GET')return json(snapshot(ctx).value)
    const body=validateBody(await readBody(request)),captured=snapshot(ctx)
    if(body.expectedRevision!==captured.value.revision)fail('conflict')
    // Validate before taking a controller lease or entering ConfigEditor.
    changed(captured.row.entry.options.config,captured.row.inherited,body.changes,ctx.get('profileContext')?.dir)
    release=await captured.service.controller.beginReconfiguration()
    if(typeof release!=='function'||typeof release.guard!=='function')fail('unavailable')
    guard(ctx,captured,release)
    editing=true
    await ctx.configEditor.edit(captured.row.entry,(current,inherited)=>{
     try {
      guard(ctx,captured,release)
      if(captured.row.entry.options.id!==targetId||captured.row.entry.options.name!==targetName||revision(current,inherited,runtime(ctx).generation)!==body.expectedRevision)fail('conflict')
      return changed(current,inherited,body.changes,ctx.get('profileContext')?.dir)
     }catch(error){callbackFailure=error;throw error}
    })
    // edit resolves only after official reconciliation; never reuse the old service.
    try {
     const fresh=snapshot(ctx)
     if(Object.entries(body.changes).some(([key,value])=>fresh.value.configuration[key]!==value))fail('unknown')
     const changedEffective=Object.entries(body.changes).some(([key,value])=>captured.value.configuration[key]!==value)
     if(changedEffective&&fresh.service.generation===captured.service.generation)fail('unknown')
     return json({status:'applied',...fresh.value})
    }catch{fail('unknown')}
   }catch(error){
    let code=error.managementCode
    if(editing&&!callbackFailure)code='unknown'
    else if(!code){if(['busy','reconfiguring','unknown-outcome'].includes(error.code))code='busy';else code='unavailable'}
    return json({error:{code}},code==='invalid'?400:code==='conflict'||code==='busy'?409:503)
   }finally{if(typeof release==='function')release()}
  },
 }))
}

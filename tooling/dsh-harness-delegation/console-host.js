/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Read-only owner console on the existing authenticated Connection carrier. */
import { executionTargets, configuredCliArgv } from './cli-catalog.js'
const limitKeys = ['graceMs','rpcTimeoutMs','maxFrameBytes','stderrMaxBytes','maxTaskChars','maxResultChars','maxOutputChars','maxListItems','maxWaitMs','toolTimeoutMs']

function json(value, status=200, headers={}) {
 return Response.json(value,{status,headers:{'cache-control':'no-store',...headers}})
}
function pageNumber(params,key,fallback,minimum,maximum) {
 if(!params.has(key))return fallback
 const values=params.getAll(key)
 if(values.length!==1||!/^\d+$/.test(values[0]))return null
 const value=Number(values[0])
 return Number.isSafeInteger(value)&&value>=minimum&&value<=maximum?value:null
}

/**
 * Register an owner-only metadata projection; no session execution or state mutation.
 * @param ctx - Plugin Context with declared Connection and subprocess dependencies.
 * @param options - The existing core, its separately retained list-capable repository,
 * controller journal and validated effective configuration. Repository and journal are read only.
 * @returns Nothing; the registration is disposed by the Context effect.
 */
export function installConsole(ctx,{repository,journal,core,config}) {
 ctx.effect(()=>ctx.connection.fetch.register({
  path:'/api/local-harness-console',methods:['GET'],requestBody:'buffered',
  async fetch(request) {
   try {
    const admission=ctx.connection.admit(request)
    if('rejection' in admission)return json({error:'Console access denied'},admission.rejection)
    if(admission.peer.principal.kind!=='owner')return json({error:'Console access denied'},403)
    if(request.method!=='GET')return json({error:'Method not allowed'},405,{allow:'GET'})
    const params=new URL(request.url).searchParams
    const offset=pageNumber(params,'offset',0,0,Number.MAX_SAFE_INTEGER)
    const limit=pageNumber(params,'limit',config.maxListItems,1,config.maxListItems)
    const summary=params.has('summary')
    if(offset===null||limit===null||summary&&(params.getAll('summary').length!==1||params.get('summary')!=='1')||
     [...params.keys()].some(key=>key!=='offset'&&key!=='limit'&&key!=='summary'))return json({error:'Invalid console pagination'},400)
    let sessions
    const visible=ctx.get?.('localHarnessVisibleController')
    if(typeof visible?.inspectSessions==='function') {
     sessions=await visible.inspectSessions({offset,limit,...(summary?{summary:true}:{})})
    } else if(summary) {
     const records=await repository.list()
     sessions={items:[],total:records.length,nextOffset:null}
    } else {
     const [records,mapping]=await Promise.all([repository.list(),journal.read()])
     const sorted=[...records].sort((left,right)=>left.hostId<right.hostId?-1:left.hostId>right.hostId?1:0)
     const items=sorted.slice(offset,offset+limit).map(record=>({
      hostId:record.hostId,backendId:record.backendId,state:record.state,cwd:record.cwd,permission:record.permission,
      parentId:mapping.sessions.find(row=>row.hostId===record.hostId)?.parentId??null,
      attached:core.isAttached(record.hostId),
     }))
     sessions={items,total:records.length,nextOffset:offset+items.length<records.length?offset+items.length:null}
    }
    let available=true
    try {await ctx.subprocess.resolveExecutable(config.argv[0])}
    catch(error) { // Availability only concerns the configured first executable, never authentication.
     available=false
    }
    const result={
     backend:{id:'codex',available,detail:available?'Launcher executable resolved; script, authentication and model execution are not checked':'Launcher executable could not be resolved; script, authentication and model execution are not checked'},
     configuration:{executable:config.argv[0],approvalPolicy:'never',...Object.fromEntries(limitKeys.map(key=>[key,config[key]]))},
     sessions,
    }
    result.backends=await Promise.all([...new Set(['codex','claude',...executionTargets(config)])].map(async id=>{
     const argv=configuredCliArgv(config,id)
     let resolved=id==='codex'&&available
     if(argv&&id!=='codex')try{await ctx.subprocess.resolveExecutable(argv[0]);resolved=true}catch{}
     return {id,configured:Boolean(argv),available:resolved,mode:'inherit-dsh'}
    }))
    if(JSON.stringify(result).length>config.maxOutputChars)return json({error:'Console data unavailable'},500)
    return json(result)
   } catch(error) { // Neither storage nor authentication exception details belong in this response.
    return json({error:'Console data unavailable'},500)
   }
  },
 }))
}

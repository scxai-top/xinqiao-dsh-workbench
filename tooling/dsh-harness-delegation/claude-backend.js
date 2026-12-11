/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Native Claude sessions keep their identity; supported execution is confined per tool. */
import { randomUUID } from 'node:crypto'
import { ClaudeSessionImportIndex } from './workbench-driver/claude-session-import.mjs'
import { ClaudeUsageCapture } from './workbench-driver/native-usage.mjs'
import { claudeRestrictedEnvironment } from './claude-launch.js'
import { createClaudeExecution, validateClaudeBash } from './claude-execution.js'

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function failureMessage(event) {
 const text=typeof event.result==='string'?event.result:''
 if(/not logged in|authentication_failed|unauthori[sz]ed|api key/i.test(text))return 'Claude Code could not authenticate; check its local login or configured credentials.'
 return 'Claude Code reported an execution failure.'
}
function toolResultText(value) {
 if(typeof value==='string')return value
 if(!Array.isArray(value))throw Error('Claude returned an unsupported non-text tool result')
 return value.map(item=>{
  if(typeof item==='string')return item
  if(item?.type==='text'&&typeof item.text==='string')return item.text
  throw Error('Claude returned an unsupported non-text tool result')
 }).join('\n')
}
function interactionRequest(event,permission,execution) {
 const request=event.request
 if(!request||request.subtype!=='can_use_tool'||typeof request.tool_name!=='string'||
  !request.input||typeof request.input!=='object'||Array.isArray(request.input)||
  typeof request.tool_use_id!=='string'||!request.tool_use_id||request.tool_use_id.length>256)throw Error('Invalid Claude permission request')
 const base={requestId:event.request_id,toolName:request.tool_name,callId:request.tool_use_id}
 if(request.tool_name==='AskUserQuestion') {
  if(request.input.secret===true||request.input.isSecret===true||request.input.sensitive===true)throw Error('Secret Claude answers are unsupported')
  const values=request.input.questions
  if(!Array.isArray(values)||values.length<1||values.length>4)throw Error('Invalid Claude questions')
  const texts=new Set()
  const questions=values.map((question,index)=>{
   if(!question||typeof question.question!=='string'||!question.question.trim()||question.question.length>4000||
    texts.has(question.question)||typeof question.multiSelect!=='boolean'||
    !Array.isArray(question.options)||question.options.length<2||question.options.length>4)throw Error('Invalid Claude questions')
   if(question.secret===true||question.isSecret===true||question.type==='secret')throw Error('Secret Claude answers are unsupported')
   texts.add(question.question)
   const labels=new Set()
   const options=question.options.map(option=>{
    if(!option||typeof option.label!=='string'||!option.label.trim()||option.label.length>1000||
     labels.has(option.label)||(option.description!==undefined&&
     (typeof option.description!=='string'||option.description.length>4000)))throw Error('Invalid Claude question options')
    labels.add(option.label)
    return {label:option.label,...(typeof option.description==='string'?{description:option.description}:{})}
   })
   return {id:`question-${index+1}`,question:question.question,options,multiple:question.multiSelect,allowOther:true}
  })
  return {...base,kind:'questions',title:'Claude Code',questions}
 }
 const allowed=permission==='read-only'?['Read','Glob','Grep']:['Read','Write','Edit','Glob','Grep']
 if(execution)allowed.push('Bash')
 if(!allowed.includes(request.tool_name))throw Error('Claude requested a tool outside the DSH permission scope')
 if(request.tool_name==='Bash')validateClaudeBash(request.input)
 return {...base,kind:'approval',title:request.tool_name,detail:JSON.stringify(request.input).slice(0,4000)}
}
function deniedInteraction(callId,message) {
 return {
  behavior:'deny',
  message,
  ...(typeof callId==='string'&&callId&&callId.length<=256?{toolUseID:callId}:{}),
  decisionClassification:'user_reject',
 }
}
function interactionResult(request,response,input) {
 if(request.kind==='approval') {
  if(!response||!['allow','deny'].includes(response.decision)||Object.hasOwn(response,'answers'))throw Error('Invalid Claude approval response')
  return response.decision==='allow'
   ?{behavior:'allow',updatedInput:input,toolUseID:request.callId,decisionClassification:'user_temporary'}
   :deniedInteraction(request.callId,'User denied the Claude tool request')
 }
 const answers=response?.answers
 if(!answers||typeof answers!=='object'||Array.isArray(answers)||Object.hasOwn(response,'decision')||
  Object.keys(answers).length!==request.questions.length)throw Error('Claude question answers do not match the request')
 const nativeAnswers=request.questions.map(question=>{
  const values=Object.hasOwn(answers,question.id)?answers[question.id]:undefined
  if(!Array.isArray(values)||values.length<1||(!question.multiple&&values.length!==1)||
   new Set(values).size!==values.length||values.some(value=>typeof value!=='string'||!value.trim()||value.length>4000))throw Error('Invalid Claude question answer')
  return [question.question,values.join(', ')]
 })
 return {behavior:'allow',updatedInput:{...input,answers:Object.fromEntries(nativeAnswers)},toolUseID:request.callId,decisionClassification:'user_temporary'}
}
export function createClaudeBackend(options) {
 const {maxFrameBytes=8388608,maxTextChars=65536,turnTimeoutMs=120000}=options
 for(const limit of [maxFrameBytes,maxTextChars,turnTimeoutMs])if(!Number.isSafeInteger(limit)||limit<1)throw Error('Invalid Claude limit')
 const importIndex=new ClaudeSessionImportIndex(options.environment??process.env)
 const sessionImport={
  async listCandidates(){
   try{return {ok:true,value:(await importIndex.list()).map(source=>source.candidate)}}
   catch{return {ok:false,error:{code:'unavailable'}}}
  },
  async resolveCandidate(nativeSessionId){
   try{
    const source=await importIndex.resolve(nativeSessionId)
    return source?{ok:true,value:source}:{ok:false,error:{code:'sessionNotFound'}}
   }catch(error){return {ok:false,error:{code:error?.code==='SESSION_CHANGED'?'changed':'unavailable'}}}
  },
 }
 const open=(input,nativeRef,initialized=false)=>{
  if(!['read-only','workspace-write'].includes(input.permission))throw Error('Claude requires a supported DSH permission')
  if(!uuid.test(nativeRef))throw Error('Invalid Claude session identity')
  let active=null,closed=false
  const session={
   nativeRef,
   execute({text,model=input.model,onInteraction},emit) {
    if(closed)return Promise.reject(Error('Claude session closed'))
    if(active)return Promise.reject(Error('Claude session busy'))
    const turn={process:null,cancelled:false,promise:null,controller:new AbortController()}
    active=turn
    turn.promise=run(turn,text,model,emit,onInteraction).finally(()=>{active=null})
    return turn.promise
   },
   async cancel() { const turn=active;if(!turn)return;turn.cancelled=true;turn.controller.abort();turn.process?.terminate();await turn.promise.catch(()=>{}) },
   async close() { closed=true;await session.cancel() },
  }
  async function run(turn,text,model,emit,onInteraction) {
   let shell
   try {
    if(typeof input.policyFor==='function') {
     if(typeof options.createShell!=='function')throw Error('Claude requires the DSH confined shell launcher')
     shell=await options.createShell({cwd:input.cwd,signal:turn.controller.signal})
    }
    return await runNative(turn,text,model,emit,onInteraction,shell)
   }catch(error){if(turn.cancelled&&!turn.process)return {status:'cancelled',text:''};throw error}
   finally{if(!turn.process||turn.quiescent)await shell?.close()}
  }
  async function runNative(turn,text,model,emit,onInteraction,shell) {
   const interactive=typeof onInteraction==='function'
   const restricted=typeof input.policyFor==='function'
   const execution=restricted?createClaudeExecution({...input,prepareShell:(policy,signal)=>shell.prepare(policy,signal),environment:options.environment}):undefined
   let env
   if(restricted) {
    try {
     await shell.prepare(await execution.policy(turn.controller.signal),turn.controller.signal)
     env=await claudeRestrictedEnvironment(options.environment,turn.controller.signal)
     env.CLAUDE_CODE_SHELL=shell.path
     if(globalThis.process.platform==='win32'){env.CLAUDE_CODE_GIT_BASH_PATH=shell.path;env.SHELL=shell.path}
    }catch(error){if(turn.cancelled)return {status:'cancelled',text:''};throw error}
   }
   if(turn.cancelled)return {status:'cancelled',text:''}
   const tools=(input.permission==='read-only'?'Read,Glob,Grep':'Read,Write,Edit,Glob,Grep')+(execution&&interactive?',Bash':'')+(interactive?',AskUserQuestion':'')
   const permissionMode=input.permission==='read-only'?(execution?'manual':'dontAsk'):'acceptEdits'
   const argv=['--print','--verbose','--output-format','stream-json','--include-partial-messages','--input-format',interactive?'stream-json':'text',
    '--tools',tools,'--permission-mode',permissionMode,'--permission-prompts',interactive?'host':'none','--disable-slash-commands',
    '--strict-mcp-config','--mcp-config','{"mcpServers":{}}','--no-chrome',
    '--settings',JSON.stringify({disableAllHooks:true,permissions:{deny:[
      ...(!execution||!interactive?['Bash']:[]),'WebFetch','WebSearch','Task','NotebookEdit','EnterWorktree','ExitWorktree','CronCreate','CronDelete','CronList',
      'ListAgents','Monitor','PushNotification','ReportFindings','ScheduleWakeup','SendMessage','TaskStop','ToolSearch','Workflow','DesignSync'
    ],...(execution?{ask:['Bash','Write','Edit']}:{})},...(execution?{sandbox:{enabled:false},autoMemoryEnabled:false}:{})}),initialized?'--resume':'--session-id',nativeRef]
   // Native snapshots retain the first tool catalog, even after --tools changes.
   // Render the current enforced catalog on resume without rewriting history.
   if(restricted)argv.push('--restricted','--safe-mode','--setting-sources','','--system-prompt-snapshot','off')
   if(model!==undefined&&model!=='configured')argv.push('--model',model)
   if(interactive)argv.push('--permission-prompt-tool','stdio')
   let timer,stdinFailure,result,streamFailure
   const pending=new Map(),seenRequests=new Set(),initializationId=interactive?`dsh-init-${randomUUID()}`:null
   let inputSent=false
   const usage=new ClaudeUsageCapture(Date.now())
   let process
   try {process=await options.spawn({argv,cwd:input.cwd,...(env?{env}:{}),signal:turn.controller.signal,...(shell?.confineProcess?{confineProcess:shell.confineProcess}:{})})}
   catch(error){if(turn.cancelled)return {status:'cancelled',text:''};throw error}
   turn.process=process
   const done=Promise.resolve(process.done)
   void done.catch(error=>{streamFailure=error;process.stdout?.destroy(error)})
   const onStdinError=error=>{stdinFailure=error;process.stdout?.destroy(error)}
   try {
    if(!process.stdin||!process.stdout)throw Error('Claude requires piped streams')
    process.stdin.on('error',onStdinError)
    timer=setTimeout(()=>{streamFailure=Error('Claude turn timeout');turn.controller.abort();process.terminate();process.stdout.destroy(streamFailure)},turnTimeoutMs)
    if(turn.cancelled)process.terminate()
    else if(interactive)process.stdin.write(JSON.stringify({type:'control_request',request_id:initializationId,request:{subtype:'initialize',hooks:{}}})+'\n')
    else process.stdin.end(text)
    process.stdout.setEncoding('utf8')
    let buffer='',total=0,streamedTextChars=0
    const toolCalls=new Map(),completedToolCalls=new Map()
    const line=async raw=>{
     if(!raw.trim())return
     const event=JSON.parse(raw)
     if(!event||typeof event!=='object'||typeof event.type!=='string')throw Error('Invalid Claude event')
     if(event.session_id!==undefined&&event.session_id!==nativeRef)throw Error('Claude returned another session')
     if(event.type==='control_response') {
      if(!interactive||inputSent||event.response?.request_id!==initializationId||event.response?.subtype!=='success')throw Error('Invalid Claude initialization response')
      inputSent=true
      process.stdin.write(JSON.stringify({type:'user',session_id:nativeRef,parent_tool_use_id:null,message:{role:'user',content:text}})+'\n')
      return
     }
     if(event.type==='control_cancel_request') {
      const request=pending.get(event.request_id)
      if(request){pending.delete(event.request_id);request.abort()}
      return
     }
     if(event.type==='control_request') {
      if(!interactive||!inputSent||result||turn.controller.signal.aborted||
       typeof event.request_id!=='string'||!event.request_id||event.request_id.length>256||
       seenRequests.has(event.request_id)||seenRequests.size>=1000)throw Error('Invalid or repeated Claude control request')
      seenRequests.add(event.request_id)
      const controller=new AbortController()
      pending.set(event.request_id,controller)
      const onAbort=()=>controller.abort()
      turn.controller.signal.addEventListener('abort',onAbort,{once:true})
      // Keep reading stdout so native cancellation can revoke a request while the UI is open.
      void (async()=>{
       let response
       try {
        const request=interactionRequest(event,input.permission,execution)
        if(execution&&['Write','Edit'].includes(request.toolName))await execution.validateWrite(event.request.input,controller.signal)
        controller.signal.throwIfAborted()
        const cancelled=new Promise((_,reject)=>controller.signal.addEventListener('abort',()=>reject(Error('Claude interaction cancelled')),{once:true}))
        const answer=await Promise.race([Promise.resolve().then(()=>onInteraction(request,controller.signal)),cancelled])
        response=interactionResult(request,answer,event.request.input)
        if(execution&&response.behavior==='allow') {
         if(request.toolName==='Bash')response.updatedInput=await execution.bash(event.request.input,controller.signal)
         else if(['Write','Edit'].includes(request.toolName))await execution.validateWrite(event.request.input,controller.signal)
        }
       }catch {
        response=deniedInteraction(event.request?.tool_use_id,'Claude interaction was denied, cancelled, or unsupported')
       }
       if(pending.get(event.request_id)!==controller||controller.signal.aborted||result||turn.cancelled)return
       pending.delete(event.request_id)
       process.stdin.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:event.request_id,response}})+'\n')
      })().catch(error=>{stdinFailure=error;process.stdout.destroy(error)}).finally(()=>{
       turn.controller.signal.removeEventListener('abort',onAbort)
       if(pending.get(event.request_id)===controller)pending.delete(event.request_id)
      })
      return
     }
     if(interactive&&!inputSent&&event.type==='system'&&event.subtype==='ui_invalidate')return
     if(interactive&&!inputSent)throw Error('Claude produced output before initialization')
     usage.observe(event)
     if(event.type==='system'&&event.subtype==='init') {
      if(event.session_id!==nativeRef)throw Error('Claude init identity missing')
      initialized=true;await emit({type:'claude/init',data:{sessionId:nativeRef}})
     }
     if(event.type==='stream_event'&&event.event?.type==='content_block_delta'&&event.event.delta?.type==='text_delta') {
      const delta=event.event.delta.text
      if(typeof delta!=='string'||delta.length>maxTextChars)throw Error('Invalid Claude text delta')
      streamedTextChars+=delta.length
      if(streamedTextChars>maxTextChars)throw Error('Claude streamed text exceeds limit')
      await emit({type:'claude/delta',data:{sessionId:nativeRef,delta}})
     }
     if(event.type==='stream_event'&&event.event?.type==='content_block_delta'&&event.event.delta?.type==='thinking_delta') {
      const delta=event.event.delta.thinking
      if(typeof delta!=='string'||delta.length>maxTextChars)throw Error('Invalid Claude reasoning delta')
      streamedTextChars+=delta.length
      if(streamedTextChars>maxTextChars)throw Error('Claude streamed content exceeds limit')
      await emit({type:'claude/reasoning',data:{sessionId:nativeRef,delta}})
     }
     if(event.type==='assistant'&&event.parent_tool_use_id==null&&Array.isArray(event.message?.content)) {
      for(const block of event.message.content) {
       if(block?.type!=='tool_use')continue
       if(typeof block.id!=='string'||!block.id||typeof block.name!=='string'||!block.name)throw Error('Invalid Claude tool call')
       const args=block.input??{}
       const encoded=JSON.stringify(args)
       if(typeof encoded!=='string'||Buffer.byteLength(encoded)>maxFrameBytes)throw Error('Claude tool arguments exceed limit')
       const previous=toolCalls.get(block.id)??completedToolCalls.get(block.id)
       if(previous!==undefined) {
        if(previous.name!==block.name||previous.arguments!==encoded)throw Error('Claude repeated a tool call with different content')
        continue
       }
       toolCalls.set(block.id,{name:block.name,arguments:encoded})
       await emit({type:'claude/tool-start',data:{sessionId:nativeRef,callId:block.id,name:block.name,arguments:args}})
      }
     }
     if(event.type==='user'&&event.parent_tool_use_id==null&&Array.isArray(event.message?.content)) {
      for(const block of event.message.content) {
       if(block?.type!=='tool_result')continue
       if(typeof block.tool_use_id!=='string'||!block.tool_use_id)throw Error('Invalid Claude tool result')
       const tool=toolCalls.get(block.tool_use_id)
       if(!tool) {
        if(completedToolCalls.has(block.tool_use_id))continue
        throw Error('Claude returned a result for an unknown tool call')
       }
       const resultTextValue=toolResultText(block.content)
       await emit({type:'claude/tool-result',data:{
        sessionId:nativeRef,callId:block.tool_use_id,toolName:tool.name,
        output:resultTextValue,isError:block.is_error===true,nativeResult:event.tool_use_result??event.toolUseResult,
       }})
       completedToolCalls.set(block.tool_use_id,tool)
       toolCalls.delete(block.tool_use_id)
       if(completedToolCalls.size>1000)completedToolCalls.delete(completedToolCalls.keys().next().value)
      }
     }
     if(event.type==='result') {
      if(result||event.session_id!==nativeRef||typeof event.subtype!=='string'||typeof event.is_error!=='boolean')throw Error('Invalid Claude result')
      if(event.subtype==='success'&&!event.is_error) {
       if(typeof event.result!=='string'||event.result.length>maxTextChars)throw Error('Claude result exceeds limit')
       result={status:'completed',text:event.result,usage:usage.snapshot(event)}
      }else result={status:'failed',text:failureMessage(event)}
      initialized=true
      for(const controller of pending.values())controller.abort()
      pending.clear()
      if(interactive&&!process.stdin.destroyed)process.stdin.end()
      await emit({type:'claude/result',data:{sessionId:nativeRef,status:result.status}})
     }
    }
    try {
     for await(const chunk of process.stdout) {
      total+=Buffer.byteLength(chunk)
      if(total>maxFrameBytes*4)throw Error('Claude output exceeds limit')
      buffer+=chunk
      let end
      while((end=buffer.indexOf('\n'))>=0) {
       const raw=buffer.slice(0,end);buffer=buffer.slice(end+1)
       if(Buffer.byteLength(raw)>maxFrameBytes)throw Error('Claude frame exceeds limit')
       await line(raw)
      }
      if(Buffer.byteLength(buffer)>maxFrameBytes)throw Error('Claude frame exceeds limit')
     }
     if(buffer.trim())await line(buffer)
    }catch(error){if(!turn.cancelled)throw error}
    const exit=await done
    if(streamFailure)throw streamFailure
    if(turn.cancelled)return {status:'cancelled',text:''}
    if(stdinFailure)throw stdinFailure
    if(!result)throw Error('Claude exited without a terminal result')
    if(exit.exitCode!==0&&result.status==='completed')throw Error('Claude failed after reporting success')
    return result
   }finally {
    clearTimeout(timer)
    turn.controller.abort()
    for(const controller of pending.values())controller.abort()
    pending.clear()
    process.terminate()
    try {await done;if(!await process.waitForExit())throw Error('Claude process still running');turn.quiescent=true}
    finally {process.stdin?.off('error',onStdinError)}
   }
  }
  return session
 }
 return {
  id:'claude',inspect:()=>options.inspect(),
  sessionImport,
  create:input=>open(input,randomUUID()),
  resume:record=>open(record,record.nativeRef,record.initialized===true||record.events?.some(event=>event.type==='claude/init'||event.type==='claude/result')===true),
 }
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Read-only projections of actual DSH CLI execution. No prompts or second executor. */
const cap = (s,n=16000) => typeof s==='string'?s.slice(0,n):''
const textOf = content => Array.isArray(content)?content.filter(x=>x?.type==='text').map(x=>cap(x.text)).join('\n'):''

// Public DSH compact stream vocabulary. Only visible text is presented, never reasoning.
export function visibleStream(stream){
  const blocks=new Map()
  for(const record of Array.isArray(stream)?stream:[]){
    const chunk=record?.type==='chunk'?record.chunk:record
    if(record?.type==='text-chunks'){
      const previous=blocks.get(record.index);if(previous?.closed)continue
      blocks.set(record.index,{text:cap((previous?.text??'')+(record.texts??[]).filter(x=>typeof x==='string').join(''))})
    }else if(chunk?.type==='text-delta'){
      const previous=blocks.get(chunk.index);if(previous?.closed)continue
      blocks.set(chunk.index,{text:cap((previous?.text??'')+cap(chunk.text))})
    }else if(chunk?.type==='block-end'&&chunk.block?.type==='text'&&!blocks.get(chunk.index)?.closed){
      blocks.set(chunk.index,{text:cap(chunk.block.text),closed:true})
    }
  }
  return cap([...blocks.values()].map(x=>x.text).join('\n'))
}

export function projectExecution(snapshot,state,{task}={}){
  const events=(snapshot?.records??[]).map(x=>x.event).filter(Boolean).sort((a,b)=>a.seq-b.seq)
  const request=task?events.find(e=>e.type==='user/message'&&(e.data?.source?.rpcId??e.data?.message?.source?.rpcId)===task.requestId):undefined
  const requestTurn=request?[...events].reverse().find(e=>e.type==='turn/start'&&e.seq<=request.seq)?.data?.turn:undefined
  const turn=task?(task.evidence?.turn??requestTurn):events.findLast(e=>e.type==='turn/start')?.data?.turn
  const scoped=Number.isSafeInteger(turn)?events.filter(e=>e.data?.turn===turn||e.type==='approval/asked'&&request&&e.seq>=request.seq||e.type==='approval/decided'&&request&&e.seq>=request.seq):[]
  const calls=new Map(),activity=[]
  let latestText='',startedAt=null,endedAt=null
  for(const event of scoped){
    const d=event.data??{};let label,kind='event'
    if(event.type==='turn/start'){label='执行回合开始';startedAt=event.time;kind='start'}
    else if(event.type==='step/start'){label=`模型处理 · 第 ${d.step} 步`;kind='step'}
    else if(event.type==='tool/call'){const tool=cap(d.name,100);calls.set(d.callId,tool);label=`调用工具 · ${tool}`;kind='tool'}
    else if(event.type==='tool/result'){label=`${d.message?.isError?'工具失败':'工具返回'} · ${calls.get(d.message?.toolCallId)??'原生工具'}`;kind=d.message?.isError?'error':'tool-end';calls.delete(d.message?.toolCallId)}
    else if(event.type==='assistant/message'){latestText=textOf(d.message?.content)||visibleStream(d.stream);label=latestText?'产生可见输出':'模型响应已记录';kind='output'}
    else if(event.type==='approval/asked'){label='等待用户审批';kind='waiting'}
    else if(event.type==='approval/decided'){label='用户审批已回复';kind='event'}
    else if(event.type==='turn/end'){endedAt=event.time;label=d.reason?.kind==='completed'?'原生执行回合结束':d.reason?.kind==='aborted'?'执行已取消':'执行异常结束';kind=d.reason?.kind==='error'?'error':'end'}
    if(label)activity.push({seq:event.seq,at:event.time,label,kind})
  }
  const attempt=snapshot?.assistantStream?.activeAttempt
  const live=attempt&&attempt.turn===turn&&!task?.terminalConfirmed?visibleStream(attempt.stream):''
  const pending=Array.isArray(state?.pendingInput)?state.pendingInput:[]
  const waiting=pending.length>0
  // A stream or idle flag never proves success: only the original delegation ledger can.
  const phase=task?.terminalConfirmed?task.state:waiting?'waiting':state?.running?'running':task?.state??(state?.running?'running':'idle')
  return {phase,running:state?.running===true,waiting,turn,startedAt,endedAt,cursor:snapshot?.cursor,
    output:live||latestText||task?.result||'',partial:Boolean(live),outputTruncated:Boolean(task?.resultTruncated),
    activeTools:[...calls.values()].slice(0,5),steps:scoped.filter(e=>e.type==='step/start').length,
    activity:activity.slice(-30),historyTruncated:Boolean(snapshot?.hasMore),observedAt:Date.now()}
}

export function createExecutionReader(sessionController){
  const completed=new Map()
  async function readOne(sessionId,task,signal){
    if(!sessionId)return {phase:task?.state??'idle',output:'',activity:[],observedAt:Date.now()}
    const key=task?.terminalConfirmed?`${sessionId}:${task.requestId}:${task.evidence?.endSeq}`:null
    if(key&&completed.has(key))return completed.get(key)
    if(typeof sessionController?.follow!=='function'||typeof sessionController?.state!=='function')return {phase:'unavailable',output:task?.result??'',activity:[],error:'当前 DSH 不提供执行观察接口'}
    const timeout=AbortSignal.timeout(4000),lifetime=signal?AbortSignal.any([signal,timeout]):timeout
    let iterator
    try{
      iterator=sessionController.follow({address:{kind:'session',sessionId},maxMessages:20,assistantStream:true,activate:false},lifetime)[Symbol.asyncIterator]()
      const [opening,state]=await Promise.all([iterator.next(),sessionController.state({sessionId},lifetime)])
      if(opening.value?.type!=='snapshot')throw new Error('原生执行快照不可用')
      const result=projectExecution(opening.value,state,{task})
      if(key){completed.set(key,result);if(completed.size>128)completed.delete(completed.keys().next().value)}
      return result
    }catch(error){return {phase:'unavailable',output:task?.result??'',activity:[],error:cap(error.message,300),observedAt:Date.now()}}
    finally{await iterator?.return?.().catch(()=>{})}
  }
  return {async read(project,roundId,signal){
    const rounds=project.collaboration?.rounds??[],round=roundId?rounds.find(r=>r.id===roundId):rounds.at(-1)
    if(roundId&&!round)throw new Error('执行轮次不存在')
    const tasks=round?.tasks??[]
    const [lead,...workers]=await Promise.all([readOne(project.sessionId,undefined,signal),...tasks.map(async task=>({taskId:task.id,sessionId:task.sessionId,...await readOne(task.sessionId,task,signal)}))])
    return {projectId:project.id,roundId:round?.id??null,lead,workers,observedAt:Date.now(),source:'DSH 原生会话事件与可见输出；只读观察，不触发模型调用'}
  }}
}

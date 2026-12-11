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
import {visibleStream,projectExecution,createExecutionReader} from '../../tooling/dsh-harness-delegation/campus/execution.js'
const event=(seq,type,data,time=1700000000000+seq*1000)=>({type:'event',event:{seq,type,data,time}})
const task={requestId:'request-1',state:'running',terminalConfirmed:false}
const records=[event(1,'turn/start',{turn:1}),event(2,'user/message',{message:{source:{rpcId:'request-1'}}}),event(3,'step/start',{turn:1,step:1}),event(4,'tool/call',{turn:1,step:1,callId:'a',name:'read_file'}),event(5,'tool/result',{turn:1,message:{toolCallId:'a',isError:false}})]
test('live text projection omits reasoning and does not double block-end text',()=>{
 assert.equal(visibleStream([{type:'reasoning-chunks',index:0,texts:['private']},{type:'text-chunks',index:1,texts:['实际','输出']},{type:'chunk',chunk:{type:'block-end',index:1,block:{type:'text',text:'实际输出'}}}]),'实际输出')
 assert.equal(visibleStream([{type:'text-chunks',index:1,texts:['x'.repeat(20000)]}]).length,16000)
})
test('execution uses exact task turn, real tools and visible live output; never infers completed',()=>{
 const snapshot={cursor:7,records,assistantStream:{activeAttempt:{turn:1,stream:[{type:'text-chunks',index:1,texts:['正在输出真实内容']}]}}}
 const value=projectExecution(snapshot,{running:true,pendingInput:[]},{task})
 assert.equal(value.output,'正在输出真实内容');assert.equal(value.partial,true);assert.equal(value.phase,'running');assert.equal(value.steps,1);assert.equal(value.activity.filter(e=>e.kind==='tool').length,1)
 assert.equal(projectExecution({...snapshot,records:[...records,event(6,'turn/end',{turn:1,reason:{kind:'completed'}})]},{running:false,pendingInput:[]},{task}).phase,'running')
 assert.equal(projectExecution(snapshot,{running:true,pendingInput:[{id:'approval'}]},{task}).phase,'waiting')
 assert.equal(projectExecution({...snapshot,assistantStream:{activeAttempt:{turn:2,stream:[{type:'text-chunks',index:1,texts:['别的任务']}]}}},{running:true},{task}).output,'')
})
test('observation closes native stream and cannot request arbitrary session or activate it',async()=>{
 const seen=[];let closed=0
 const reader=createExecutionReader({follow(request){seen.push(request);return {async *[Symbol.asyncIterator](){try{yield {type:'snapshot',records,cursor:5}}finally{closed++}}}},async state(){return {running:true,pendingInput:[]}}})
 const p={id:'project',sessionId:'lead',collaboration:{rounds:[{id:'round',tasks:[{...task,id:'task',sessionId:'child'}]}]}}
 const result=await reader.read(p,'round')
 assert.equal(result.workers[0].taskId,'task');assert.equal(closed,2)
 assert(seen.every(r=>r.activate===false&&r.assistantStream===true));assert.deepEqual(seen.map(r=>r.address.sessionId),['lead','child'])
 await assert.rejects(reader.read(p,'not-owned'),/不存在/u)
})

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
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {CampusStore,projectView} from '../../tooling/dsh-harness-delegation/campus/store.js'
import {CampusCollaboration,collaborationView} from '../../tooling/dsh-harness-delegation/campus/collaboration.js'

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'campus-collab-'));t.after(()=>rm(directory,{recursive:true,force:true}))
  const store=new CampusStore(directory),p=await store.create({sessionId:'parent',requestId:'project',brief:{title:'校园资料',audience:'学生',problem:'资料分散',deliverable:'思路',constraints:'一天',success:'展示'}})
  const prompts=[],c=new CampusCollaboration(store,{tool:()=>({parameters:{properties:{harness:{enum:['codex','claude-code']}}}}),prompt:async(...a)=>{prompts.push(a);return {accepted:true}}})
  const args={request_id:'round1',revision:1,goal:'分析需求',tasks:[{role:'研究',harness:'codex',question:'需求是什么？'},{role:'质疑',harness:'claude-code',question:'有哪些反例？'}]}
  return {store,p,c,args,prompts}
}
const execution=(a)=>({name:'harness_session',arguments:a,agent:{session:{id:'parent'}}})
function response(t,overrides={}){return {backendId:t.harness,parentId:'parent',session_id:'child-'+t.id,terminalConfirmed:true,state:'settled',operation:{requestId:t.requestId,outcome:{status:'completed',turn:1,endSeq:12,text:'真实观点 '+t.role}},...overrides}}
const success=value=>({isError:false,value:JSON.stringify(value)})
async function finish(c,p,view){for(const t of view.rounds.at(-1).tasks){await c.before(execution(t.nextCall));await c.observe(execution(t.nextCall),success(response(t)))}}

test('plan is durable, idempotent, session-bound and does not dispatch',async t=>{
  const {store,p,c,args,prompts}=await fixture(t),v=await c.plan(p.id,args,'parent')
  assert.equal(v.rounds[0].tasks[0].state,'planned');assert.equal(prompts.length,0)
  assert.deepEqual(await c.plan(p.id,args,'parent'),v)
  await assert.rejects(c.plan(p.id,{...args,goal:'不同'},'parent'),/不同/u)
  await assert.rejects(c.plan(p.id,args,'other'),/不属于/u)
  assert.equal((await store.load(p.id)).collaboration.rounds.length,1)
  assert.equal(projectView(await store.load(p.id),true).collaboration.rounds[0].tasks[0].requestText,undefined)
})
test('native pipeline links exact real request; admission and terminal evidence differ',async t=>{
  const {store,p,c,args}=await fixture(t),v=await c.plan(p.id,args,'parent'),task=v.rounds[0].tasks[0],exec=execution(task.nextCall)
  await c.before(exec)
  await assert.rejects(c.before(exec),/不能重放/u)
  await c.observe(exec,success(response(task,{terminalConfirmed:false,executionStatus:'running',operation:{requestId:task.requestId}})))
  let saved=await store.load(p.id);assert.equal(saved.collaboration.rounds[0].tasks[0].state,'running')
  await c.observe(execution({action:'read',session_id:'child-'+task.id,request_id:task.requestId}),success(response(task,{operation:{requestId:'wrong',outcome:{status:'completed',turn:1,endSeq:12,text:'伪关联'}}})))
  saved=await store.load(p.id);assert.equal(saved.collaboration.rounds[0].tasks[0].result,undefined)
  await c.observe(execution({action:'read',session_id:'child-'+task.id,request_id:task.requestId}),success(response(task)))
  saved=await store.load(p.id);assert.equal(saved.collaboration.rounds[0].tasks[0].state,'completed');assert.match(saved.collaboration.rounds[0].tasks[0].result,/真实观点/u)
})
test('unknown admission is not replayed; native list then exact read recovers',async t=>{
  const {store,p,c,args}=await fixture(t),v=await c.plan(p.id,args,'parent'),task=v.rounds[0].tasks[0],exec=execution(task.nextCall)
  await c.before(exec);await c.observe(exec,{isError:true,error:{message:'transport lost'}})
  await assert.rejects(c.before(exec),/不能重放/u)
  await c.observe(execution({action:'list'}),success({items:[{backendId:task.harness,parentId:'parent',taskName:task.nextCall.task_name,session_id:'recovered'}]}))
  await c.observe(execution({action:'read',session_id:'recovered',request_id:task.requestId}),success(response(task,{session_id:'recovered'})))
  assert.equal((await store.load(p.id)).collaboration.rounds[0].tasks[0].state,'completed')
})
test('discussion forwards actual prior outputs; conclusions require evidence and explicit tradeoffs',async t=>{
  const {store,p,c,args}=await fixture(t),v=await c.plan(p.id,args,'parent')
  await assert.rejects(c.conclude(p.id,{revision:1,content:'已完成',decisions:[]},'parent'),/未完成/u)
  await finish(c,p,v)
  let tasks=(await store.load(p.id)).collaboration.rounds[0].tasks
  const round2=await c.plan(p.id,{request_id:'round2',revision:1,goal:'讨论分歧',tasks:[{role:'复核',harness:'codex',question:'比较各方观点',depends_on:tasks.map(t=>t.id)}]},'parent')
  assert.match(round2.rounds[1].tasks[0].nextCall.text,/真实观点/u)
  await finish(c,p,{rounds:[round2.rounds[1]]})
  tasks=(await store.load(p.id)).collaboration.rounds.flatMap(r=>r.tasks)
  await assert.rejects(c.conclude(p.id,{revision:1,content:'结论',decisions:[]},'parent'),/全部任务/u)
  const result=await c.conclude(p.id,{revision:1,content:'有分歧，先验证',decisions:tasks.map(t=>({task_id:t.id,choice:'defer',reason:'需学生验证'}))},'parent')
  assert.equal(result.conclusion.stale,false)
  await store.update(p.id,{problem:'新问题'},1,'parent')
  assert.equal(collaborationView(await store.load(p.id)).conclusion.stale,true)
  await assert.rejects(c.before(execution(v.rounds[0].tasks[0].nextCall)),/需求已变化/u)
})
test('owner button queues the native lead prompt once; no extra executor',async t=>{
  const {p,c,prompts}=await fixture(t)
  assert.equal((await c.start(p.id,{goal:'让团队分析'})).accepted,true)
  assert.equal((await c.start(p.id,{goal:'让团队分析'})).duplicate,true)
  assert.equal(prompts.length,1);assert.equal(prompts[0][0],'parent');assert.match(prompts[0][2],/harness_session/u)
})
test('fresh UI reads do not trust cached completion when original runtime cannot confirm',async t=>{
  const {store,p,c,args}=await fixture(t),v=await c.plan(p.id,args,'parent');await finish(c,p,v)
  const tasks=(await store.load(p.id)).collaboration.rounds[0].tasks
  await c.conclude(p.id,{revision:1,content:'结论',decisions:tasks.map(t=>({task_id:t.id,choice:'adopt',reason:'与需求一致'}))},'parent')
  await store.confirm(p.id,1)
  c.controller=()=>({read:async()=>{throw new Error('native record unavailable')}})
  const refreshed=await c.refresh(p.id,'parent')
  assert.equal(refreshed.collaboration.rounds[0].tasks[0].state,'unknown')
  assert.equal(refreshed.collaboration.rounds[0].tasks[0].terminalConfirmed,false)
  assert.equal(collaborationView(refreshed).conclusion.stale,true)
  await assert.rejects(store.report(p.id,{revision:1,content:'不能使用过期证据'},'parent'),/回收/u)
})

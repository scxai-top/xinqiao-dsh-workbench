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
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { CampusStore, confirmed, projectView } from '../../tooling/dsh-harness-delegation/campus/store.js'
import { extractDocument } from '../../tooling/dsh-harness-delegation/campus/documents.js'
import { apply, TOOL, ENDPOINT } from '../../tooling/dsh-harness-delegation/campus/index.js'

const brief={title:'校园资料整理',audience:'本校学生',problem:'资料分散难以检索',deliverable:'需求清单与思路稿',constraints:'一周，三人，不采集私人身份信息',success:'同学能找到所需材料，实际效果待试用'}
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'xq-native-'));t.after(()=>rm(dir,{recursive:true,force:true}));return new CampusStore(dir)}

test('native project create is session-bound and request idempotent',async t=>{
  const s=await fixture(t),p=await s.create({sessionId:'s1',brief,requestId:'r1'})
  assert.equal((await s.create({sessionId:'s1',brief,requestId:'r1'})).id,p.id)
  await assert.rejects(s.create({sessionId:'s1',brief:{...brief,title:'不同内容'},requestId:'r1'}),/不同初始需求/u)
  await assert.rejects(s.load(p.id,'s2'),/不属于/u)
  assert.deepEqual(await s.list('s2'),[])
})
test('student confirmation and revision gate reports and exports',async t=>{
  const s=await fixture(t),p=await s.create({sessionId:'s1',brief,requestId:'r1'})
  await assert.rejects(s.report(p.id,{content:'# 报告',revision:1},'s1'),/学生/u)
  await s.confirm(p.id,1)
  assert(confirmed(await s.load(p.id)))
  await s.report(p.id,{content:'# 思路\n事实仍待核验',revision:1},'s1')
  const changed=await s.update(p.id,{problem:'新的场景'},1,'s1')
  assert.equal(confirmed(changed),false)
  await assert.rejects(s.confirm(p.id,1),/过期/u)
  await assert.rejects(s.export(p.id,changed.reports[0].id,'s1'),/过期/u)
  await assert.rejects(s.update(p.id,brief,1,'s1'),/变化/u)
})
test('missing requirements cannot be confirmed',async t=>{
  const s=await fixture(t),p=await s.create({sessionId:'s1',brief:{title:'一点想法'},requestId:'r1'})
  await assert.rejects(s.confirm(p.id,1),/为谁解决问题/u)
})
test('file copies deduplicate, confine filenames and bound context',async t=>{
  const s=await fixture(t),p=await s.create({sessionId:'s1',brief,requestId:'r1'})
  const input={filename:'../../资料.md',base64:Buffer.from('校园资料'.repeat(1000)).toString('base64'),category:'参考资料'}
  const current=await s.upload(p.id,input)
  assert.equal(current.files[0].filename,'资料.md')
  assert.equal((await readFile(join(s.path(p.id),'files',current.files[0].id))).length,current.files[0].size)
  await assert.rejects(s.upload(p.id,input),/已导入/u)
  assert.equal(projectView(current,true).files[0].text.length,2000)
  assert(projectView(current,true).files[0].truncated)
  await assert.rejects(s.upload(p.id,{...input,filename:'script.exe',base64:'YQ=='}),/支持/u)
})
test('source rows remain unverified and unknown citations fail',async t=>{
  const s=await fixture(t),p=await s.create({sessionId:'s1',brief,requestId:'r1'})
  const x=await s.source(p.id,{title:'通知',url:'https://example.edu/notice',note:'待核验要求'},'s1')
  assert.equal(x.sources[0].status,'待学生核验')
  await assert.rejects(s.source(p.id,{title:'错误',url:'javascript:alert(1)',note:'说明'},'s1'))
  await s.confirm(p.id,1)
  await assert.rejects(s.report(p.id,{content:'虚构的引用 [S999]',revision:1},'s1'),/未登记/u)
})
test('real export contains editable Word, Markdown, process and original copies',async t=>{
  const s=await fixture(t),p=await s.create({sessionId:'s1',brief,requestId:'r1'})
  await s.upload(p.id,{filename:'原始.md',base64:Buffer.from('真实示例内容').toString('base64'),category:'需求附件'})
  await s.source(p.id,{title:'原始通知',url:'https://example.edu/notice',note:'待核验'},'s1')
  await s.confirm(p.id,1)
  const current=await s.report(p.id,{content:'# 方向比较\n- **方案一**：小范围验证 [S1]\n- 方案二：继续收集资料',revision:1},'s1')
  const output=await s.export(p.id,current.reports[0].id,'s1')
  assert.equal((await s.export(p.id,current.reports[0].id,'s1')).id,output.id)
  const archive=unzipSync(await s.download(p.id,output.id))
  assert(archive['02-思路报告.docx'])
  assert.match(strFromU8(archive['01-思路报告.md']),/DSH 当前模型草稿/u)
  assert(Object.keys(archive).some(k=>k.startsWith('资料副本/需求附件/')))
  assert(!Object.keys(archive).some(k=>k.includes('../')))
  const word=unzipSync(archive['02-思路报告.docx'])
  assert.match(strFromU8(word['word/document.xml']),/方向比较/u)
  assert.match((await extractDocument('报告.docx',Buffer.from(archive['02-思路报告.docx']))).text,/方向比较/u)
  assert.equal(JSON.parse(strFromU8(archive['03-需求与过程记录.json'])).confirmed.by,'student-owner-ui')
})
test('native DSH registers tools, prompt, skill and authenticated route; model cannot confirm',async t=>{
  const s=await fixture(t),registered=new Map(),routes=[],sections=[],skills=[]
  const agent={id:'live-parent',session:{id:'live-parent'}}
  const nativePrompts=[]
  const ctx={
    on(){return()=>{}},provide(){},effect(f){const dispose=f();if(typeof dispose==='function')t.after(dispose)},
    tools:{get:name=>name==='harness_session'?{parameters:{properties:{harness:{enum:['codex']}}}}:registered.get(name),register(tool){registered.set(tool.name,tool);return()=>registered.delete(tool.name)}},
    sessionController:{async prompt(request){nativePrompts.push(request);return {accepted:true}}},
    systemPrompt:{section(v){sections.push(v);return()=>{}}},skills:{register(v){skills.push(v);return()=>{}}},
    agents:{get:id=>id===agent.id?agent:undefined,rootOf:async a=>a,list:()=>[agent]},
    sandboxPolicy:{resolve:()=>({mode:'workspace-write'})},
    connection:{requestRejection:()=>undefined,admit:()=>({peer:{principal:{kind:'owner'}}}),fetch:{register(route){routes.push(route);return()=>{}}}},
    get(key){return this[key]},
  }
  await apply(ctx,{directory:s.directory})
  assert.equal(TOOL.parameters.properties.action.enum.includes('confirm'),false)
  assert.equal(routes[0].path,ENDPOINT);assert.equal(sections.length,1);assert.equal(skills[0].name,'campus-partner')
  const snapshot=await routes[0].fetch(new Request('http://localhost'+ENDPOINT))
  assert.equal((await snapshot.json()).sessions[0].id,agent.id)
  const tool=registered.get('campus_project')
  const p=JSON.parse(await tool.execute({action:'create',brief,request_id:'native-r'},{agent}))
  await assert.rejects(tool.execute({action:'confirm',project_id:p.id},{agent}),/无效/u)
  const response=await routes[0].fetch(new Request('http://localhost'+ENDPOINT,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'confirm',input:{projectId:p.id,revision:1}})}))
  assert.equal(response.status,201)
  assert.equal(JSON.parse(await tool.execute({action:'view',project_id:p.id},{agent})).isConfirmed,true)
  const liveGet=ctx.agents.get
  ctx.agents.get=()=>undefined
  const cold=await routes[0].fetch(new Request('http://localhost'+ENDPOINT,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'collaborate',input:{projectId:p.id,goal:'恢复主对话并调度'}})}))
  assert.equal(cold.status,202);assert.equal(nativePrompts[0].sessionId,agent.id)
  ctx.agents.get=liveGet
  ctx.connection.admit=()=>({peer:{principal:{kind:'guest'}}})
  assert.equal((await routes[0].fetch(new Request('http://localhost'+ENDPOINT))).status,403)
  ctx.sandboxPolicy.resolve=()=>({mode:'read-only'})
  await assert.rejects(tool.execute({action:'create',brief,request_id:'read-only'},{agent}),/只读/u)
})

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
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
import {GITHUB_PROJECT} from '../../tooling/dsh-harness-delegation/github-updates.js'
import {composeClient} from '../../scripts/compose-client.mjs'
const base=new URL('../../tooling/dsh-harness-delegation/',import.meta.url)
test('one package declares core plus campus, all modules and exact dependencies',async()=>{
 const m=JSON.parse(await readFile(new URL('package.json',base)))
 assert.equal(m.name,'@local/dsh-harness-delegation');assert.equal(m.version,'0.4.0-preview.2')
 assert.equal(m.exports['./campus'],'./campus/index.js')
 for(const name of ['campus/index.js','campus/execution.js','campus/collaboration.js','campus/store.js','campus/documents.js','campus/skills/campus-partner/SKILL.md','SUITE-COMPONENTS.json']){assert(m.files.includes(name));await readFile(new URL(name,base))}
 for(const name of ['docx','mammoth','fflate'])assert(m.bundledDependencies.includes(name))
 const patch=await readFile(new URL('cordis.patch.yml',base),'utf8')
 assert.equal((patch.match(/id: xinqiao-campus-partner/g)??[]).length,1)
 assert(!patch.includes("name: '@local/dsh-campus-partner'"));assert.equal(GITHUB_PROJECT,'scxai-top/xinqiao-dsh-workbench')
})
test('single browser entry registers command center and management without second plugin',async()=>{
 const generated=await composeClient();assert.equal(generated,await readFile(new URL('client.js',base),'utf8'))
 const modules={},browser={addEventListener(){},removeEventListener(){}}
 browser.__ModuleLoader__={load(v){modules[v.id]=v.factory(name=>name==='react'?{createElement:(...args)=>args}:modules[name]??{})}}
 vm.runInNewContext(await readFile(new URL('workbench-client/client.js',base),'utf8'),{window:browser})
 vm.runInNewContext(generated,{window:browser})
 const main=modules['@local/dsh-harness-delegation'];assert(main);assert(!modules['@local/dsh-campus-partner'])
 const entries=[],effects=[],ctx={effect(fn){effects.push(fn())},locale:{register(){return()=>{}},getLocale:()=>({active:'zh'}),bind:()=>x=>x},uiWorkspace:{openSession(){}},sessions:{},conversation:{},layout:{selectPanel(){}},get(k){return this[k]},slots:{inject(_name,fn){fn()},register(options){entries.push(options);return()=>{}}}}
 main.apply(ctx)
 assert(entries.some(v=>v.name==='main'&&v.key==='native-harness-console'))
 assert(entries.some(v=>v.name==='main'&&v.key==='xinqiao-campus-partner'))
 effects.filter(v=>typeof v==='function').forEach(fn=>fn())
})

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
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createCliDisplayStore } from './cli-display-store.js'

async function fixture(t) {
 const directory=await mkdtemp(join(tmpdir(),'display-only-'))
 t.after(()=>rm(directory,{recursive:true,force:true}))
 const config={directory,argv:['codex'],cliDisplay:{custom:'keep',entries:[{id:'future-cli',section:'auto',extra:'keep'}]}}
 return {directory,config,store:createCliDisplayStore(directory)}
}
const move={action:'move',harness:'claude',section:'more',beforeHarness:'codex'}
test('display migration preserves legacy config and unknown fields across independent Host readers',async t=>{
 const f=await fixture(t),original=structuredClone(f.config),before=await f.store.read(f.config)
 assert.equal(before.persisted,false)
 const after=await f.store.change(f.config,before.revision,move,()=>{})
 assert.equal(after.persisted,true);assert.notEqual(after.revision,before.revision)
 assert.equal(after.config.cliDisplay.custom,'keep')
 assert.deepEqual(after.config.cliDisplay.entries[0],{id:'future-cli',section:'auto',extra:'keep'})
 assert.deepEqual(f.config,original)
 const other=await createCliDisplayStore(f.directory).read({...f.config,cliDisplay:{entries:[]}})
 assert.deepEqual(other,after)
})
test('concurrent stale display writes serialize across store instances and cannot lose an update',async t=>{
 const f=await fixture(t),before=await f.store.read(f.config)
 const a=f.store.change(f.config,before.revision,move,()=>{})
 const b=createCliDisplayStore(f.directory).change(f.config,before.revision,{action:'reset-order'},()=>{})
 await a
 await assert.rejects(b,{managementCode:'conflict'})
 assert.equal((await f.store.read(f.config)).config.cliDisplay.entries.find(row=>row.id==='claude').section,'more')
})
test('failed authorization/revision guard leaves previous display intact and clears queued writer',async t=>{
 const f=await fixture(t),before=await f.store.read(f.config)
 await assert.rejects(f.store.change(f.config,before.revision,move,()=>{throw Object.assign(Error('stale'),{managementCode:'conflict'})}))
 assert.deepEqual(await f.store.read(f.config),before)
 await f.store.change(f.config,before.revision,move,()=>{})
 const old=await readFile(join(f.directory,'preferences/cli-display.json'),'utf8')
 const state=await f.store.read(f.config)
 await assert.rejects(f.store.change(f.config,state.revision,{action:'reset-order'},()=>{throw Error('guard failure')}))
 assert.equal(await readFile(join(f.directory,'preferences/cli-display.json'),'utf8'),old)
})
test('unreadable/corrupt/symlink preference state fails closed rather than replacing it',async t=>{
 for(const kind of ['malformed','permissions','symlink']) {
  const f=await fixture(t),folder=join(f.directory,'preferences'),path=join(folder,'cli-display.json')
  await mkdir(folder,{mode:0o700})
  if(kind==='symlink') {
   await writeFile(join(f.directory,'external'),'preserve')
   await symlink(join(f.directory,'external'),path)
  }else await writeFile(path,kind==='malformed'?'{':JSON.stringify({format:1,display:{entries:[]}}),{mode:kind==='permissions'?0o644:0o600})
  await assert.rejects(f.store.read(f.config),{managementCode:'store-invalid'})
  if(kind==='symlink')assert.equal(await readFile(join(f.directory,'external'),'utf8'),'preserve')
 }
})
test('oversized legacy unknown data is rejected before migration without truncation or config changes',async t=>{
 const f=await fixture(t)
 f.config.cliDisplay.unknown='x'.repeat(65536)
 const before=await f.store.read(f.config)
 await assert.rejects(f.store.change(f.config,before.revision,move,()=>{}),{managementCode:'invalid'})
 assert.deepEqual(await f.store.read(f.config),before)
})

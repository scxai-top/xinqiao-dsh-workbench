/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Offline package-layout fixtures only. Never fetches or executes a vendor CLI. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,realpath} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {CLI_CATALOG} from './cli-catalog.js'
import {prepareManagedNpm,npmManagedInvocation,bunPackage} from './cli-npm-installation.js'
const link=(target,path)=>symlink(target,path,process.platform==='win32'?'junction':'dir')
const version='1.2.3',bytes=Buffer.from('fixture native executable')
async function fixture(t,layout='isolated'){
 const directory=await realpath(await mkdtemp(join(tmpdir(),'cli layout 中文 ')))
 t.after(()=>rm(directory,{recursive:true,force:true}))
 const root=join(directory,'node_modules');await mkdir(root)
 async function pkg(name,metadata={}){
  const exposed=join(root,name),actual=layout==='isolated'?join(root,'.pnpm',name.replaceAll('/','+')+'@'+version,'node_modules',name):exposed
  await mkdir(actual,{recursive:true})
  if(exposed!==actual){await mkdir(dirname(exposed),{recursive:true});await link(actual,exposed)}
  await writeFile(join(actual,'package.json'),JSON.stringify({name,version,...metadata}))
  return actual
 }
 async function file(path,content){await mkdir(dirname(path),{recursive:true});await writeFile(path,content)}
 return {directory,root,pkg,file,layout}
}
for(const layout of ['hoisted','isolated'])for(const [platform,arch] of [['darwin','arm64'],['win32','x64'],['win32','arm64']]){
 for(const row of CLI_CATALOG.filter(row=>row.installation.kind==='npm'))test(`${row.id}: ${layout} npm entry on ${platform}/${arch} (offline)`,async t=>{
  const f=await fixture(t,layout),d={...row.installation,binName:row.installation.binName??row.command}
  const entry='dist/entry.js',main=await f.pkg(d.packageName,{bin:{[d.binName]:entry}})
  await f.file(join(main,entry),'#!/usr/bin/env node\n')
  if(['grok','opencode'].includes(row.id)){
   const platformName=row.id==='opencode'&&platform==='win32'?'windows':platform
   const name=row.id==='grok'?`@xai-official/grok-${platformName}-${arch}`:`opencode-${platformName}-${arch}${arch==='x64'?'-baseline':''}`
   // Main package exports package.json, native package deliberately hides it.
   const optional=await f.pkg(name,{exports:{'.':'./bin/native'}})
   if(layout==='isolated'){
    const sibling=join(dirname(main),...name.split('/').slice(-1));
    // Scoped Grok has a sibling; unscoped OpenCode needs its own node_modules.
    const dependency=row.id==='grok'?sibling:join(main,'node_modules',name)
    await mkdir(dirname(dependency),{recursive:true});await link(optional,dependency)
   }
   const bin=d.binName+(platform==='win32'?'.exe':'')
   await f.file(join(optional,'bin',bin),bytes)
   await prepareManagedNpm(d,f.root,{platform,arch})
   const argv=await npmManagedInvocation(d,f.root,process.execPath,{platform,arch})
   assert.deepEqual(argv,[join(f.directory,'managed-bin',bin)])
   assert.deepEqual(await readFile(argv[0]),bytes)
  }else{
   let runtime=process.execPath
   if(d.runtime==='bun'){
    const bun=await f.pkg(bunPackage(platform,arch));runtime=join(bun,'bin',platform==='win32'?'bun.exe':'bun');await f.file(runtime,bytes)
   }
   assert.deepEqual(await npmManagedInvocation(d,f.root,process.execPath,{platform,arch}),[runtime,join(main,entry)])
  }
 })
}

test('OpenCode x64 falls back from absent baseline to exact standard native package',async t=>{
 const f=await fixture(t),d={...CLI_CATALOG.find(row=>row.id==='opencode').installation}
 const main=await f.pkg(d.packageName,{bin:{opencode:'bin/opencode'}})
 const optional=await f.pkg('opencode-darwin-x64')
 await mkdir(join(main,'node_modules'),{recursive:true});await link(optional,join(main,'node_modules/opencode-darwin-x64'))
 await f.file(join(optional,'bin/opencode'),bytes)
 await prepareManagedNpm(d,f.root,{platform:'darwin',arch:'x64'})
 assert.deepEqual(await readFile(join(f.directory,'managed-bin/opencode')),bytes)
})
test('wrong native version and escaped optional package never prepare a managed executable',async t=>{
 for(const failure of ['version','outside']){
  const f=await fixture(t),d=CLI_CATALOG.find(row=>row.id==='opencode').installation
  const main=await f.pkg(d.packageName),name='opencode-darwin-arm64',outside=await realpath(await mkdtemp(join(tmpdir(),'external package ')))
  t.after(()=>rm(outside,{recursive:true,force:true}))
  const optional=failure==='outside'?outside:await f.pkg(name,{version:'9.9.9'})
  if(failure==='outside')await f.file(join(optional,'package.json'),JSON.stringify({name,version}))
  await f.file(join(optional,'bin/opencode'),bytes);await mkdir(join(main,'node_modules'),{recursive:true});await link(optional,join(main,'node_modules',name))
  await assert.rejects(prepareManagedNpm(d,f.root,{platform:'darwin',arch:'arm64'}),{managementCode:failure==='outside'?'platform-package-missing':'install-incomplete'})
 }
})
test('a plain bin string and extensionless node shebang work; an escaped bin is refused',async t=>{
 const f=await fixture(t),d=CLI_CATALOG.find(row=>row.id==='gemini-cli').installation
 const main=await f.pkg(d.packageName,{bin:'bin/gemini'})
 await f.file(join(main,'bin/gemini'),'#!/usr/bin/env node\n')
 assert.deepEqual(await npmManagedInvocation(d,f.root,process.execPath),[process.execPath,join(main,'bin/gemini')])
 await f.file(join(main,'package.json'),JSON.stringify({name:d.packageName,version,bin:'../../outside.js'}))
 await f.file(join(main,'../../outside.js'),'fixture')
 assert.equal(await npmManagedInvocation(d,f.root,process.execPath),null)
})
test('missing portable Bun does not silently switch Oh My Pi to Node',async t=>{
 const f=await fixture(t),d=CLI_CATALOG.find(row=>row.id==='omp').installation
 const main=await f.pkg(d.packageName,{bin:{omp:'index.js'}});await f.file(join(main,'index.js'),'fixture')
 assert.equal(await npmManagedInvocation(d,f.root,process.execPath),null)
})

for(const id of ['codex','claude','qwen-code','gemini-cli','pi','codebuddy','copilot','qoder','omp'])test(`${id}: managed bin keeps runtime flags and CLI arguments across package path changes`,async t=>{
 const {createConnectionManager}=await import('./connection-manager.js'),{Readable}=await import('node:stream')
 const f=await fixture(t),row=CLI_CATALOG.find(row=>row.id===id),candidate=join(f.directory,'tools',id,'candidate-local'),root=join(candidate,'node_modules'),entry=join(root,row.installation.packageName,'dist/new-entry.js')
 await mkdir(dirname(entry),{recursive:true});await writeFile(entry,'#!/usr/bin/env node\n')
 await writeFile(join(root,row.installation.packageName,'package.json'),JSON.stringify({name:row.installation.packageName,version:'9.0.0',bin:{[row.installation.binName??row.command]:'dist/new-entry.js'}}))
 await writeFile(join(candidate,'package.json'),JSON.stringify({name:`dsh-managed-${id}`,private:true}))
 let runtime=process.execPath
 if(id==='omp'){
  const bun=join(root,bunPackage('darwin','arm64'));await mkdir(join(bun,'bin'),{recursive:true});await writeFile(join(bun,'package.json'),JSON.stringify({name:bunPackage('darwin','arm64')}));runtime=join(bun,'bin/bun');await writeFile(runtime,bytes)
 }
 const argv=[runtime,'--trace-warnings',entry,'--fixture-option'],config={directory:f.directory,cli:{[id]:{argv,entryIndex:2}}}
 const subprocess={async resolveExecutable(value){if(value===runtime||value===process.execPath)return value;throw Error('missing')},spawn(){return {stdout:Readable.from([id==='codex'?'codex-cli 9.0.0':id==='claude'?'9.0.0 (Claude Code)':'9.0.0']),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}
 const manager=createConnectionManager({subprocess,home:f.directory,env:{PATH:''},execPath:process.execPath,platform:'darwin',arch:'arm64',profileContext:{packageManager:{command:process.execPath,args:[],env:{ELECTRON_RUN_AS_NODE:'1'}}},fetch:()=>assert.fail('offline audit must not request metadata')})
 const view=await manager.detect(id,config)
 assert.equal(view.status,'configured');assert.equal(view.installationKind,'managed');assert.deepEqual(view.argv,argv)
})

test('a native executable symlink cannot escape the verified platform package',{skip:process.platform==='win32'},async t=>{
 const f=await fixture(t,'hoisted'),d=CLI_CATALOG.find(row=>row.id==='opencode').installation
 await f.pkg(d.packageName)
 const optional=await f.pkg('opencode-darwin-arm64'),outside=join(f.directory,'outside-native')
 await f.file(outside,bytes);await mkdir(join(optional,'bin'))
 await symlink(outside,join(optional,'bin/opencode'),process.platform==='win32'?'file':undefined)
 await assert.rejects(prepareManagedNpm(d,f.root,{platform:'darwin',arch:'arm64'}),{managementCode:'install-incomplete'})
})
test('prepared native launcher cannot point outside its candidate directory',async t=>{
 const f=await fixture(t,'hoisted'),d=CLI_CATALOG.find(row=>row.id==='grok').installation
 await f.pkg(d.packageName)
 const outside=await realpath(await mkdtemp(join(tmpdir(),'outside native ')));t.after(()=>rm(outside,{recursive:true,force:true}))
 await f.file(join(outside,'grok'),bytes);await link(outside,join(f.directory,'managed-bin'))
 assert.equal(await npmManagedInvocation(d,f.root,process.execPath,{platform:'darwin',arch:'arm64'}),null)
})

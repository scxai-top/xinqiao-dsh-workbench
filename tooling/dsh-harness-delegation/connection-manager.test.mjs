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
import {spawn} from 'node:child_process'
import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createConnectionManager as createManager,launcherEnvironment} from './connection-manager.js'
import {Readable} from 'node:stream'
import { CLI_CATALOG } from './cli-catalog.js'
// Legacy compatibility cases pin their fixture target; dynamic official-source cases
// live in panel-connections.test.mjs and use the unmodified production catalog.
const createConnectionManager=options=>createManager({...options,
 catalog:(options.catalog??CLI_CATALOG).map(row=>({...row,installation:{...row.installation,latest:false}}))})

async function macFixture(t,{entry='pnpm.mjs',profileInstaller=false,nodeVersion='v24.21.0',installExit=0,omitInstalledFile=false}={}){
 const directory=(await mkdtemp(join(tmpdir(),'dsh mac 中文 '))).replaceAll('\\','/');t.after(()=>rm(directory,{recursive:true,force:true}))
 const root=directory+'/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies'
 const node=root+'/node/bin/node',pnpm=root+'/pnpm/bin/'+entry
 await mkdir(root+'/pnpm/bin',{recursive:true});await writeFile(pnpm,'fixture boundary')
 const calls=[],profile=profileInstaller?{command:'/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',args:['--expose-internals','/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs'],env:{ELECTRON_RUN_AS_NODE:'1',DSH_DESKTOP_NODE_EXECUTABLE:'/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',PATH:'/app/runtime/bin:/usr/bin'}}:undefined
 const exe=profile?.command??node;let installed=false
 const subprocess={resolveExecutable:async value=>{if(value===exe)return exe;throw Error('missing')},spawn(spec){calls.push(spec);let output='';let exitCode=0
  if(spec.argv.includes('add')){
   const target=spec.argv.includes('@anthropic-ai/claude-code@2.1.310')?'claude':'codex';installed=target
   const path=spec.cwd+'/node_modules/'+(target==='codex'?'@openai/codex/bin/codex.js':'@anthropic-ai/claude-code/cli-wrapper.cjs')
   const work=omitInstalledFile?Promise.resolve():mkdir(path.slice(0,path.lastIndexOf('/')),{recursive:true}).then(()=>writeFile(path,'fixture boundary'))
   return {stdout:Readable.from([]),done:work.then(()=>({exitCode:installExit})),terminate(){},waitForExit:async()=>{await work;return true}}
  }else if(spec.argv.length===2&&spec.argv[1]==='--version')output=nodeVersion
  else if(installed&&spec.argv.at(-1)==='--version')output=installed==='codex'?'codex-cli 0.166.0':'2.1.310 (Claude Code)'
  else exitCode=1
  return {stdout:Readable.from([output]),done:Promise.resolve({exitCode}),terminate(){},waitForExit:async()=>true}
 }}
 const manager=createConnectionManager({subprocess,home:directory,env:{PATH:''},platform:'darwin',arch:'arm64',execPath:'/unrelated/host',profileContext:profile?{packageManager:profile}:undefined})
 return {directory,node,pnpm,calls,profile,manager,config:{directory:directory+'/state',argv:['codex']}}
}

test('Apple Silicon first install uses bundled Node and either pnpm entry without a shell PATH',async t=>{
 for(const entry of ['pnpm.mjs','pnpm.cjs']){
  const f=await macFixture(t,{entry});const before=await f.manager.detect('codex',f.config)
  assert.equal(before.status,'missing');assert.equal(before.canInstall,true)
  const result=await f.manager.install('codex',f.config)
  assert.equal(result.version,'0.166.0');assert.equal(result.authentication,'not-checked');assert.equal(result.argv[0],f.node)
  const install=f.calls.find(x=>x.argv.includes('add'));assert.deepEqual(install.argv.slice(0,3),[f.node,f.pnpm,'add'])
  assert.ok(install.argv.includes('--ignore-scripts'));assert.ok(install.argv.includes('--ignore-workspace'));assert.ok(install.argv.includes('@openai/codex@0.166.0'));assert.ok(install.cwd.startsWith(f.directory+'/state/tools/codex/candidate-'));assert.equal(install.env.PATH,f.node.slice(0,f.node.lastIndexOf('/'))+':')
 }
})

test('public Electron package manager carries its environment through install and CLI validation',async t=>{
 const f=await macFixture(t,{profileInstaller:true});const found=await f.manager.install('claude',f.config)
 assert.equal(found.version,'2.1.310');assert.equal(found.argv[0],f.profile.command)
 const install=f.calls.find(x=>x.argv.includes('add'));assert.deepEqual(install.argv.slice(0,3),[f.profile.command,...f.profile.args]);assert.equal(install.env.ELECTRON_RUN_AS_NODE,'1');assert.equal(install.env.PATH,'/app/runtime/bin:/usr/bin')
 const probe=f.calls.find(x=>x.argv.some(a=>a.endsWith('/cli-wrapper.cjs')));assert.equal(probe.env.ELECTRON_RUN_AS_NODE,'1')
 assert.deepEqual(launcherEnvironment(found.argv,{packageManager:f.profile}),{ELECTRON_RUN_AS_NODE:'1'})
 assert.equal(launcherEnvironment(['/usr/bin/other'],{packageManager:f.profile}),undefined)
})

test('Claude installation refuses old Node before downloading packages',async t=>{
 const f=await macFixture(t,{nodeVersion:'v20.20.0'})
 await assert.rejects(f.manager.install('claude',f.config),/node-version/)
 assert.equal(f.calls.some(x=>x.argv.includes('add')),false)
})

test('Intel or Rosetta host cannot claim Apple Silicon setup support',async t=>{
 const f=await fixture(t);const manager=createConnectionManager({subprocess:subprocess(),home:f.directory,env:{},platform:'darwin',arch:'x64'})
 const view=await manager.detect('codex',f.config);assert.equal(view.canInstall,false);assert.equal(view.diagnostic,'unsupported-architecture')
 await assert.rejects(manager.install('codex',f.config),/unsupported-architecture/)
})

test('failed or incomplete installation cannot return a usable configured command',async t=>{
 for(const [options,error] of [[{installExit:1},/command-failed/],[{omitInstalledFile:true},/install-incomplete/]]){
  const f=await macFixture(t,options);await assert.rejects(f.manager.install('codex',f.config),error);assert.deepEqual(f.config.argv,['codex'])
 }
})

test('discovered JavaScript launcher uses Node explicitly even when the GUI lacks shebang PATH',async t=>{
 const f=await fixture(t);const base=subprocess();const launcher=f.script.replaceAll('\\','/')
 const boundary={...base,resolveExecutable:async value=>value==='codex'?launcher:base.resolveExecutable(value),spawn:spec=>spec.argv[0]==='codex'?{stdout:Readable.from([]),done:Promise.resolve({exitCode:127}),terminate(){},waitForExit:async()=>true}:base.spawn(spec)}
 const view=await createConnectionManager({subprocess:boundary,home:f.directory.replaceAll('\\','/'),env:{PATH:''},platform:'darwin',arch:'arm64',execPath:process.execPath.replaceAll('\\','/') ,profileContext:{packageManager:{command:process.execPath,args:[],env:{ELECTRON_RUN_AS_NODE:'1'}}}}).detect('codex',{directory:f.directory,argv:['codex']})
 assert.equal(view.status,'found');assert.equal(view.argv[0],process.execPath);assert.equal(view.version,'0.166.0')
})

test('GUI launch discovers Homebrew Codex without depending on PATH',async()=>{
 const calls=[];const subprocess={resolveExecutable:async value=>{calls.push(value);if(value==='/opt/homebrew/bin/codex')return value;throw Error('missing')},spawn({argv}){assert.deepEqual(argv,['/opt/homebrew/bin/codex','--version']);return {stdout:Readable.from(['codex-cli 0.166.0']),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}
 const view=await createConnectionManager({subprocess,home:'/Users/mac',env:{PATH:''},platform:'darwin',arch:'arm64',execPath:'/unrelated/host'}).detect('codex',{directory:'/Users/mac/.dsh/profiles/desktop/data/plugin',argv:['codex']})
 assert.equal(view.status,'found');assert.deepEqual(view.argv,['/opt/homebrew/bin/codex']);assert.ok(calls.includes('/opt/homebrew/bin/codex'))
})

test('an explicit launcher does not silently fall back to another installed CLI',async t=>{
 const f=await fixture(t)
 const calls=[]
 const subprocess={resolveExecutable:async value=>{calls.push(value);if(value==='/opt/homebrew/bin/codex')return value;throw Error('missing')},spawn({argv}){return {stdout:Readable.from(['codex-cli 0.166.0']),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}
 const manager=createConnectionManager({subprocess,home:f.directory,env:{PATH:''},platform:'darwin',arch:'arm64'})
 const view=await manager.detect('codex',{directory:f.directory,argv:['/missing/custom-codex']})
 assert.equal(view.status,'broken');assert.equal(view.diagnostic,'not-found');assert.equal(view.argv,null);assert.ok(!calls.includes('/opt/homebrew/bin/codex'))
})

test('GUI launch discovers Codex from an NVM version directory',async t=>{
 const home=await mkdtemp(join(tmpdir(),'dsh-nvm-'));t.after(()=>rm(home,{recursive:true,force:true}))
 const directory=home+'/state';await mkdir(home+'/.nvm/versions/node/v24.1.0/bin',{recursive:true})
 const launcher=home+'/.nvm/versions/node/v24.1.0/bin/codex'
 const calls=[]
 const subprocess={resolveExecutable:async value=>{calls.push(value);if(value===launcher)return value;throw Error('missing')},spawn({argv}){assert.deepEqual(argv,[launcher,'--version']);return {stdout:Readable.from(['codex-cli 0.166.0']),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}
 const manager=createConnectionManager({subprocess,home,env:{PATH:''},platform:'darwin',arch:'arm64',execPath:'/unrelated/host'})
 const view=await manager.detect('codex',{directory,argv:['codex']})
 assert.equal(view.status,'found');assert.deepEqual(view.argv,[launcher]);assert.ok(calls.includes(launcher))
})

function subprocess(){return {resolveExecutable:async value=>{if(value===process.execPath)return value;throw Error('missing')},spawn({argv,cwd}){const p=spawn(argv[0],argv.slice(1),{cwd,windowsHide:true,stdio:['ignore','pipe','ignore']});const done=new Promise((resolve,reject)=>{p.once('error',reject);p.once('close',(exitCode,signal)=>resolve({exitCode,signal}))});return {stdout:p.stdout,done,terminate:()=>p.kill(),waitForExit:async()=>{await done;return true}}}}}
async function fixture(t){const directory=await mkdtemp(join(tmpdir(),'dsh-connection-'));t.after(()=>rm(directory,{recursive:true,force:true}));const script=join(directory,'cli.cjs');await writeFile(script,"if(process.argv.at(-1)!=='--version')process.exit(2);console.log('codex-cli 0.166.0')");return {directory,script,config:{directory,argv:[process.execPath,script]},manager:createConnectionManager({subprocess:subprocess(),home:directory,env:{},platform:process.platform})}}

test('detect checks the whole command and parses a real version without invoking a model',async t=>{
 const f=await fixture(t);const found=await f.manager.detect('codex',f.config)
 assert.equal(found.status,'configured');assert.equal(found.version,'0.166.0');assert.deepEqual(found.argv,[process.execPath,f.script]);assert.equal(found.authentication,'not-checked')
 await writeFile(f.script,"console.log('not the expected CLI')")
 const broken=await f.manager.detect('codex',f.config);assert.notEqual(broken.status,'configured');assert.notEqual(broken.version,'0.166.0')
})
test('Codex validates its identity and minimum app-server compatible version',async t=>{
 const f=await fixture(t);f.config.argv=[process.execPath,f.script]
 await writeFile(f.script,"console.log('codex-cli 0.166.0')")
 assert.equal((await f.manager.detect('codex',f.config)).status,'configured')
 await writeFile(f.script,"console.log('codex-cli 0.1.0')")
 const old=await f.manager.detect('codex',f.config)
 assert.equal(old.status,'broken');assert.equal(old.diagnostic,'unsupported-version');assert.equal(old.version,null)
 await writeFile(f.script,"console.log('codex-cli 0.166.0-beta')")
 assert.equal((await f.manager.detect('codex',f.config)).status,'configured')
})
test('Claude validates its identity and minimum native feature version',async t=>{
 const f=await fixture(t);f.config.claudeArgv=[process.execPath,f.script]
 await writeFile(f.script,"console.log('2.1.310 (Claude Code)')")
 assert.equal((await f.manager.detect('claude',f.config)).status,'configured')
 await writeFile(f.script,"console.log('1.0.0 (Claude Code)')")
 assert.notEqual((await f.manager.detect('claude',f.config)).status,'configured')
})
test('unknown backend is rejected before any process or installation',async t=>{
 const f=await fixture(t);await assert.rejects(f.manager.detect('shell',f.config),/unsupported/);await assert.rejects(f.manager.install('shell',f.config),/unsupported/)
})

test('Qwen/Kimi discovery retains owner argv and installed CLIs never reinstall or claim authentication',async()=>{
 for(const [id,output] of [['qwen-code','0.14.0'],['kimi-code','kimi, version 1.13.0']]) {
  const calls=[],argv=['/trusted/node','/trusted/cli.mjs','--owner-tail']
  const manager=createConnectionManager({home:'/fixture',env:{},platform:'darwin',arch:'arm64',
   subprocess:{resolveExecutable:async value=>value,spawn(spec){calls.push(spec.argv);return {stdout:Readable.from([output]),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}})
  const config={directory:'/state',cli:{[id]:{argv,entryIndex:1}}}
  const value=await manager.inspect(id,config)
  assert.equal(value.status,'configured');assert.equal(value.authentication,'not-checked')
  assert.equal(value.canInstall,false);assert.equal(value.canUpdate,false)
  assert.deepEqual(value.argv,argv);assert.deepEqual(calls,[[...argv,'--version']])
  assert.deepEqual((await manager.install(id,config)).argv,argv)
  await assert.rejects(manager.update(id,config),/external-installation/)
  assert.ok(calls.every(call=>call.at(-1)==='--version'))
 }
})

test('cached inspection coalesces and refreshes on demand while unimplemented entries never spawn',async()=>{
 let probes=0
 const manager=createConnectionManager({home:'/fixture',env:{},platform:'darwin',arch:'arm64',
  catalog:(await import('./cli-catalog.js')).CLI_CATALOG.map(row=>['qwen-code','kimi-code'].includes(row.id)?{...row,implemented:false}:row),
  subprocess:{resolveExecutable:async value=>value,spawn(){probes++;return {stdout:Readable.from(['codex-cli 0.166.0']),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}}}})
 const config={directory:'/state',argv:['/chosen/codex']}
 await Promise.all([manager.inspect('codex',config),manager.inspect('codex',config)])
 assert.equal(probes,1)
 await manager.inspect('codex',config);assert.equal(probes,1)
 await manager.inspect('codex',config,{refresh:true});assert.equal(probes,2)
 for(const id of ['qwen-code','kimi-code']){
  const view=await manager.inspect(id,config)
  assert.equal(view.canInstall,false);assert.equal(view.diagnostic,'adapter-not-implemented')
 }
 assert.equal(probes,2)
 manager.invalidate();await manager.inspect('codex',config);assert.equal(probes,3)
})

test('updates refuse an external launcher before downloading anything',async t=>{
 const f=await fixture(t)
 const current=await f.manager.detect('codex',f.config)
 assert.equal(current.installationKind,'external');assert.equal(current.canUpdate,false)
 await assert.rejects(f.manager.update('codex',f.config),/external-installation/)
})

test('failed managed update stages separately and preserves the selected old installation',async t=>{
 const f=await macFixture(t,{installExit:1})
 const entry=f.config.directory+'/tools/codex/node_modules/@openai/codex/bin/codex.js'
 await mkdir(entry.slice(0,entry.lastIndexOf('/')),{recursive:true});await writeFile(entry,'old executable')
 await writeFile(f.config.directory+'/tools/codex/package.json',JSON.stringify({name:'dsh-managed-codex',private:true}))
 const config={...f.config,argv:[f.node,entry]}
 const catalog=CLI_CATALOG.map(row=>row.id==='codex'?{...row,installation:{...row.installation,version:'0.167.0'}}:row)
 const boundary={resolveExecutable:async value=>{if(value===f.node)return value;throw Error('missing')},
  spawn(spec){
   if(spec.argv.includes('add')){
    assert.ok(spec.cwd.includes('/candidate-'))
    assert.ok(spec.argv.includes('@openai/codex@0.167.0'))
    return {stdout:Readable.from([]),done:Promise.resolve({exitCode:1}),terminate(){},waitForExit:async()=>true}
   }
   return {stdout:Readable.from([spec.argv[1]===entry?'codex-cli 0.166.0':'v24.21.0']),done:Promise.resolve({exitCode:0}),terminate(){},waitForExit:async()=>true}
  }}
 const manager=createConnectionManager({subprocess:boundary,home:f.directory,env:{PATH:''},platform:'darwin',arch:'arm64',execPath:f.node,catalog})
 assert.equal((await manager.detect('codex',config)).canUpdate,true)
 await assert.rejects(manager.update('codex',config),/command-failed/)
 const {readFile,readdir}=await import('node:fs/promises')
 assert.equal(await readFile(entry,'utf8'),'old executable')
 assert.equal((await readdir(f.config.directory+'/tools/codex')).some(name=>name.startsWith('candidate-')),false)
 assert.deepEqual(config.argv,[f.node,entry])
})

test('successful managed update validates a separate version before the caller selects it',async t=>{
 const f=await macFixture(t)
 const entry=f.config.directory+'/tools/codex/node_modules/@openai/codex/bin/codex.js'
 await mkdir(entry.slice(0,entry.lastIndexOf('/')),{recursive:true});await writeFile(entry,'old executable')
 await writeFile(f.config.directory+'/tools/codex/package.json',JSON.stringify({name:'dsh-managed-codex',private:true}))
 const config={...f.config,argv:[f.node,entry]}
 const catalog=CLI_CATALOG.map(row=>row.id==='codex'?{...row,installation:{...row.installation,version:'0.167.0'}}:row)
 let installs=0
 const boundary={resolveExecutable:async value=>{if(value===f.node)return value;throw Error('missing')},
  spawn(spec){
   let work=Promise.resolve(),output=''
   if(spec.argv.includes('add')){
    installs++
    const target=spec.cwd+'/node_modules/@openai/codex/bin/codex.js'
    work=mkdir(target.slice(0,target.lastIndexOf('/')),{recursive:true}).then(()=>writeFile(target,'new executable'))
   }else output=spec.argv[1]===entry?'codex-cli 0.166.0':spec.argv[1]?.includes('/candidate-')?'codex-cli 0.167.0':'v24.21.0'
   return {stdout:Readable.from([output]),done:work.then(()=>({exitCode:0})),terminate(){},waitForExit:async()=>{await work;return true}}
  }}
 const manager=createConnectionManager({subprocess:boundary,home:f.directory,env:{PATH:''},platform:'darwin',arch:'arm64',execPath:f.node,catalog})
 const next=await manager.update('codex',config)
 assert.equal(next.version,'0.167.0');assert.ok(next.argv[1].includes('/candidate-'))
 assert.deepEqual(config.argv,[f.node,entry])
 const {readFile}=await import('node:fs/promises')
 assert.equal(await readFile(entry,'utf8'),'old executable')
 const selected={...config,argv:next.argv}
 const current=await manager.detect('codex',selected)
 assert.equal(current.status,'configured');assert.equal(current.installationKind,'managed');assert.equal(current.canUpdate,false)
 await manager.update('codex',selected)
 assert.equal(installs,1,'the pinned target does not reinstall an already selected matching version')
})
test('managed updates compare versions before staging or selecting any new argv',async t=>{
 const f=await macFixture(t)
 const entry=f.config.directory+'/tools/codex/node_modules/@openai/codex/bin/codex.js'
 await mkdir(entry.slice(0,entry.lastIndexOf('/')),{recursive:true});await writeFile(entry,'old executable')
 await writeFile(f.config.directory+'/tools/codex/package.json',JSON.stringify({name:'dsh-managed-codex',private:true}))
 const config={...f.config,argv:[f.node,entry,'--keep-tail']}
 for(const [current,target,upgrade] of [
  ['0.200.0','0.166.0',false],['0.166.0','0.166.0',false],
  ['0.166.0+local','0.166.0+target',false],
  ['0.167.0','0.167.0-rc.3',false],['0.167.0-rc.10','0.167.0-rc.2',false],
  ['0.166.0','0.167.0',true],['0.167.0-rc.2','0.167.0-rc.3',true],
  ['0.167.0-rc.3','0.167.0',true],['0.167.0-1','0.167.0-alpha',true],
  ['0.167.0-rc.2+local','0.167.0-rc.3+target',true],
 ]) {
  let installs=0
  const catalog=CLI_CATALOG.map(row=>row.id==='codex'?{...row,installation:{...row.installation,version:target}}:row)
  const boundary={resolveExecutable:async value=>{if(value===f.node)return value;throw Error('missing')},
   spawn(spec) {
    let work=Promise.resolve(),output=''
    if(spec.argv.includes('add')) {
     installs++
     assert.ok(spec.cwd.includes('/candidate-'))
     const next=spec.cwd+'/node_modules/@openai/codex/bin/codex.js'
     work=mkdir(next.slice(0,next.lastIndexOf('/')),{recursive:true}).then(()=>writeFile(next,'new executable'))
    }else output=spec.argv[1]===entry?`codex-cli ${current}`:spec.argv[1]?.includes('/candidate-')?`codex-cli ${target}`:'v24.21.0'
    return {stdout:Readable.from([output]),done:work.then(()=>({exitCode:0})),terminate(){},waitForExit:async()=>{await work;return true}}
   }}
  const manager=createConnectionManager({subprocess:boundary,home:f.directory,env:{PATH:''},platform:'darwin',arch:'arm64',execPath:f.node,catalog})
  assert.equal((await manager.detect('codex',config)).canUpdate,upgrade,`${current} -> ${target}`)
  const result=await manager.update('codex',config)
  assert.equal(installs,upgrade?1:0,`${current} -> ${target}`)
  assert.deepEqual(config.argv,[f.node,entry,'--keep-tail'])
  if(!upgrade)assert.deepEqual(result.argv,config.argv)
  else {assert.ok(result.argv[1].includes('/candidate-'));assert.equal(result.argv.at(-1),'--keep-tail')}
 }
 const {readFile}=await import('node:fs/promises')
 assert.equal(await readFile(entry,'utf8'),'old executable')
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Update the current desktop Profile through its installed official CLI. */
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import {readFileSync,existsSync} from 'node:fs'
import {mkdir,copyFile,writeFile,readFile,rename,rm} from 'node:fs/promises'
import {join,isAbsolute,dirname} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
const NAME='@local/dsh-harness-delegation'
export function createProfilePluginInstaller(ctx,{directory,currentVersion,spawnWorker=spawn,exists=existsSync}={}) {
 const profile=ctx.get('profileContext'),pm=profile?.packageManager
 if(!profile||!['dir','home','installAnchor'].every(key=>typeof profile[key]==='string'&&isAbsolute(profile[key]))||
  typeof profile.name!=='string'||!/^[-\w]+$/u.test(profile.name)||typeof pm?.command!=='string'||!isAbsolute(pm.command)||!Array.isArray(pm.args))return {reason:'installer-unavailable'}
 let cli
 try{cli=join(dirname(createRequire(profile.installAnchor).resolve('@deepseek-ai/dsh-desktop-host')),'cli.js')}catch{return {reason:'installer-unavailable'}}
 const pnpmIndex=pm.args.findIndex(arg=>typeof arg==='string'&&/pnpm\.[cm]js$/u.test(arg))
 const runtimeArgs=pnpmIndex>=0?pm.args.slice(0,pnpmIndex):[]
 if(pnpmIndex<0||runtimeArgs.some(x=>x!=='--expose-internals')||!cli||!exists(pm.command))return {reason:'installer-unavailable'}
 const statePath=join(directory,'desktop-install.json')
 const writeState=async state=>{await writeFile(statePath+'.tmp',JSON.stringify(state),{mode:0o600});await rename(statePath+'.tmp',statePath)}
 let release,leaseGeneration
 const status=()=>{
  try{const bytes=readFileSync(statePath,'utf8');if(bytes.length>16384)return null;const value=JSON.parse(bytes);return typeof value.version==='string'&&['starting','installing','restart-required','unknown','failed'].includes(value.application)?value:null}catch{return null}
 }
 const active=state=>{
  if(!state||!['starting','installing'].includes(state.application))return false
  try{if(!Number.isSafeInteger(state.workerPid)||state.workerPid<1)return Date.now()-state.updatedAt<15000;process.kill(state.workerPid,0);return true}catch(error){return error.code==='EPERM'}
 }
 const releaseLease=()=>{release?.();release=undefined}
 const inspect=()=>{
  const state=status();if(!state||state.version===currentVersion&&state.application==='restart-required')return null
  if(state.application==='restart-required')return {version:state.version,application:'restart-required',appliedAt:state.updatedAt}
  if(active(state))return {version:state.version,application:'installing'}
  if(['installing','starting','unknown'].includes(state.application))return {version:state.version,application:'unknown'}
  return null
 }
 const busy=()=>{
  const service=ctx.get('localHarnessWorkbench')
  if(typeof service?.loadedSessions!=='function')fail('installer-unavailable')
  if(service.loadedSessions().some(row=>row.state!=='idle'))fail('busy')
 }
 return {installer:{
  recovery:inspect,
  async prepare({signal}){
   signal.throwIfAborted();if(inspect())fail('unknown')
   busy();const runtime=ctx.get('localHarnessRuntime')
   if(typeof runtime?.controller?.beginReconfiguration!=='function')fail('installer-unavailable')
   try{release=await runtime.controller.beginReconfiguration()}catch(error){if(error.code==='unknown-outcome'||error.managementCode==='unknown-outcome')fail('unknown');throw error}
   leaseGeneration=runtime.generation
   try{signal.throwIfAborted();busy();release.guard?.()}catch(error){releaseLease();throw error}
  },
  async install(archive,{expected,release:metadata}){
   let launched=false,operation
   try{
    release?.guard?.();busy()
    if(!release||ctx.get('localHarnessRuntime')?.generation!==leaseGeneration||expected.name!==NAME||metadata?.version!==expected.version)fail('conflict')
    if(!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(expected.version))fail('release-invalid')
    const target=join(directory,'releases',expected.version);operation=join(target,randomUUID());await mkdir(operation,{recursive:true,mode:0o700})
    const retained=join(operation,'plugin.tgz');await copyFile(archive,retained)
    if(createHash('sha256').update(await readFile(retained)).digest('hex')!==metadata.sha256)fail('integrity')
    const worker=join(operation,'update-worker.mjs');await copyFile(new URL('./plugin-update-worker.mjs',import.meta.url),worker)
    const planPath=join(operation,'plan.json')
    // Only public runtime transport environment is serialized. GitHub auth is never sent to pnpm.
    const environment=Object.fromEntries(['ELECTRON_RUN_AS_NODE','DSH_DESKTOP_NODE_EXECUTABLE','PATH'].filter(key=>typeof pm.env?.[key]==='string').map(key=>[key,pm.env[key]]))
    const plan={format:1,name:NAME,version:expected.version,sha256:metadata.sha256,parentPid:process.pid,command:pm.command,runtimeArgs,cli,
     profileDir:profile.dir,profileName:profile.name,dshHome:profile.home,status:statePath,archive:retained,environment,electron:pm.env?.ELECTRON_RUN_AS_NODE==='1'}
    await writeFile(planPath,JSON.stringify(plan),{flag:'wx',mode:0o600})
    await writeState({version:expected.version,application:'starting',updatedAt:Date.now()})
    const workerEnv={...process.env,...environment}
    for(const key of ['DSH_GITHUB_TOKEN','GH_TOKEN','GITHUB_TOKEN'])delete workerEnv[key]
    const child=spawnWorker(pm.command,[...runtimeArgs,worker,planPath],{cwd:profile.dir,env:workerEnv,stdio:'ignore',windowsHide:true,detached:true})
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject)})
    launched=true;child.unref()
    // Worker owns state once spawned. No further writes race its atomic receipts.
    for(let attempts=0;attempts<1200;attempts++){
     const state=status()
     if(state?.version===expected.version&&state.application==='restart-required')return {application:'restart-required'}
     if(state?.application==='failed')return {application:'failed'}
     if(state?.application==='unknown')fail('unknown')
     if(['starting','installing'].includes(state?.application)&&!active(state))fail('unknown')
     await wait(250)
    }
    fail('unknown')
   }catch(error){if(!launched){
    releaseLease()
    // No worker can be writing when spawn failed. Leave a retryable receipt.
    if(status()?.application==='starting')await writeState({version:expected.version,application:'failed',updatedAt:Date.now()})
    if(operation)await rm(operation,{recursive:true,force:true})
    error.installNotStarted=true
   }throw error}
   // Keep admission fenced after a confirmed/unknown self replacement until restart.
  },
  async finish({installed,uncertain}={}){if(!installed&&!uncertain)releaseLease()},
 }}
}

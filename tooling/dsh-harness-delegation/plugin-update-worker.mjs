/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Standalone copied worker: survives unloading the plugin being replaced. */
import {readFile,writeFile,rename,mkdir,lstat,copyFile} from 'node:fs/promises'
import {dirname,join,isAbsolute,resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

export async function runUpdateWorker(planPath,{spawnProcess=spawn,timeoutMs=240000}={}) {
 const plan=JSON.parse(await readFile(planPath,'utf8'))
 const name='@local/dsh-harness-delegation'
 if(plan.format!==1||plan.name!==name||!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(plan.version)||!Number.isSafeInteger(plan.parentPid)||!/^[a-f0-9]{64}$/u.test(plan.sha256)||
  !['command','cli','archive','profileDir','dshHome','status'].every(key=>typeof plan[key]==='string'&&isAbsolute(plan[key]))||typeof plan.profileName!=='string'||!/^[-\w]+$/u.test(plan.profileName)||
  !Array.isArray(plan.runtimeArgs)||plan.runtimeArgs.some(x=>x!=='--expose-internals'))throw Error('Invalid trusted update plan')
 const status=async(application,extra={})=>{const state={version:plan.version,application,updatedAt:Date.now(),workerPid:process.pid,...extra};const tmp=plan.status+'.tmp';await writeFile(tmp,JSON.stringify(state),{mode:0o600});await rename(tmp,plan.status)}
 const manifestPath=join(plan.profileDir,'package.json'),lockPath=join(plan.profileDir,'pnpm-lock.yaml')
 let entered=false
 try{
  const stat=await lstat(plan.archive);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Archive changed')
  if(createHash('sha256').update(await readFile(plan.archive)).digest('hex')!==plan.sha256)throw Error('Archive changed')
  const before=JSON.parse(await readFile(manifestPath,'utf8'))
  if(!before.dependencies?.[name]||!before.dsh?.profile?.bundles?.includes(name))throw Error('Profile does not own the installed plugin')
  await status('installing')
  const backup=join(dirname(planPath),'metadata-before');await mkdir(backup,{recursive:true,mode:0o700})
  await copyFile(manifestPath,join(backup,'package.json'));try{await copyFile(lockPath,join(backup,'pnpm-lock.yaml'))}catch(error){if(error.code!=='ENOENT')throw error}
  entered=true
  const environment={...process.env,...plan.environment,DSH_HOME:plan.dshHome,ELECTRON_RUN_AS_NODE:plan.electron?'1':undefined}
  for(const key of ['DSH_GITHUB_TOKEN','GH_TOKEN','GITHUB_TOKEN'])delete environment[key]
  const child=spawnProcess(plan.command,[...plan.runtimeArgs,plan.cli,'plugin','--profile',plan.profileName,'add',plan.archive,'--offline','--ignore-scripts','--config.auto-install-peers=false'],
   {cwd:plan.profileDir,env:environment,stdio:['ignore','pipe','pipe'],windowsHide:true})
  let size=0,overflow=false;const drain=bytes=>{size+=bytes.byteLength;if(size>1024*1024){overflow=true;child.kill()}}
  child.stdout?.on('data',drain);child.stderr?.on('data',drain)
  let deadline,force
  const code=await new Promise((resolve,reject)=>{
   child.once('error',reject);child.once('close',resolve)
   deadline=setTimeout(()=>{child.kill();force=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Installer timeout'))},5000)},timeoutMs)
  }).finally(()=>{clearTimeout(deadline);clearTimeout(force)})
  const installed=JSON.parse(await readFile(join(plan.profileDir,'node_modules',name,'package.json'),'utf8'))
  if(code!==0||overflow||installed.name!==name||installed.version!==plan.version)throw Error('Installation requires reconciliation')
  await status('restart-required')
 }catch{
  // A failure after pnpm starts is never called rollback/success. Keep archive and evidence.
  await status(entered?'unknown':'failed',{code:entered?'unknown':'install-failed'})
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 runUpdateWorker(process.argv[2]).catch(()=>{process.exitCode=1})
}

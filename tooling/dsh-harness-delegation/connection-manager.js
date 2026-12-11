/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import {cliBinaryInstallations,cliReleaseVersion} from './cli-binary-installation.js'
import {npmManagedInvocation,prepareManagedNpm,bunPackage} from './cli-npm-installation.js'
import { resolveCliLaunch } from './platform-runtime.js'
/** Local CLI discovery and fixed-source installation. Never executes a model turn. */
import {stat,readdir,mkdir,writeFile,realpath,mkdtemp,rm,readFile,chmod} from 'node:fs/promises'
import {homedir} from 'node:os'
import {win32,posix} from 'node:path'
import { CLI_CATALOG, cliDefinition, configuredCliArgv, publicCli } from './cli-catalog.js'
import { installationVersion, newerInstallationVersion } from './installation-version.js'
import { launchSettings } from './cli-preferences.js'
import { installationSources } from './installation-sources.js'

// Codex app-server compatibility begins with the tested 0.166.x CLI line.
// Older CLIs can expose --version while speaking an incompatible protocol.
const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
const exists=async path=>{try{return (await stat(path)).isFile()}catch{return false}}
export function launcherEnvironment(argv,profileContext) {
 const manager=profileContext?.packageManager
 return manager?.command===argv?.[0]&&manager.env?.ELECTRON_RUN_AS_NODE==='1'?{ELECTRON_RUN_AS_NODE:'1'}:undefined
}

export function createConnectionManager({subprocess,home=homedir(),env=process.env,platform=process.platform,arch=process.arch,execPath=process.execPath,profileContext,catalog=CLI_CATALOG,cacheMs=30000,now=Date.now,fetch=globalThis.fetch}) {
 const {join,dirname,basename,delimiter,isAbsolute,relative}=platform==='win32'?win32:posix
 const dirs=async path=>{try{return (await readdir(path,{withFileTypes:true})).filter(x=>x.isDirectory()).sort((a,b)=>b.name.localeCompare(a.name,undefined,{numeric:true})).slice(0,32).map(x=>join(path,x.name))}catch{return []}}
 const supported=platform==='darwin'?arch==='arm64':platform==='win32'?['x64','arm64'].includes(arch):false
 const requireId=id=>{const row=cliDefinition(id,catalog);if(!row)fail('unsupported');return row}
 const nativeEntry=descriptor=>platform==='win32'?descriptor.entry+'.exe':descriptor.entry
 const configured=(config,id)=>configuredCliArgv(config,id,catalog)
 const launchIndex=(id,config,argv)=>launchSettings({cli:{[id]:{argv,
  ...(JSON.stringify(argv)===JSON.stringify(configured(config,id))&&config.cli?.[id]?.entryIndex!==undefined?{entryIndex:config.cli[id].entryIndex}:{})}}},id).entryIndex
 const cache=new Map(),pending=new Map()
 const versions=new Map(),installing=new Set()
 const sources=installationSources({fetch,platform,arch})
 const binaries=cliBinaryInstallations({fetch,platform,arch})
 const newer=(descriptor,current,latest)=>descriptor.versionScheme==='cursor-date'?cliReleaseVersion(descriptor,latest)!==cliReleaseVersion(descriptor,current):newerInstallationVersion(current,latest)
 async function resolve(command){try{return await subprocess.resolveExecutable(command)}catch{return null}}
 async function node(config) {
  const pm=profileContext?.packageManager
  if(pm?.env?.ELECTRON_RUN_AS_NODE==='1'&&typeof pm.command==='string'&&await resolve(pm.command))return pm.command
  const dshHome=profileContext?.home||(env.DSH_HOME&&isAbsolute(env.DSH_HOME)?env.DSH_HOME:join(home,'.dsh'))
  const candidates=[config.argv?.[0],execPath,join(dshHome,'dsh-runtimes/dsh-primary-runtime/dependencies/node/bin',platform==='win32'?'node.exe':'node'),'node',...(platform==='darwin'?['/opt/homebrew/bin/node','/usr/local/bin/node']:[])]
  for(const entry of pm?.args??[])if(typeof entry==='string'&&/pnpm\.[cm]js$/.test(entry))candidates.push(join(dirname(entry),'../../node/bin',platform==='win32'?'node.exe':'node'))
  for(const item of candidates)if(item&&/^node(?:\.exe)?$/i.test(basename(item))){const path=await resolve(item);if(path)return path}
  return null
 }
 async function run(argv,cwd,timeoutMs=10000,extraEnv) {
  if(!await resolve(argv[0]))fail('not-found')
  const row=catalog.find(row=>argv[0]===row.command||new RegExp('^'+row.command.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\.(?:cmd|bat|ps1)$','i').test(basename(argv[0])))
  const launch=await resolveCliLaunch({argv,command:row?.command,packageName:row?.installation?.packageName,subprocess,profileContext,platform,env,execPath})
  const handle=subprocess.spawn({argv:launch.argv,cwd,env:{...(extraEnv??launcherEnvironment(launch.argv,profileContext)),...launch.env},graceMs:1000,stdio:{stdin:'ignore',stdout:'pipe',stderr:{maxBytes:16384}}})
  const done=Promise.resolve(handle.done);void done.catch(error=>handle.stdout?.destroy(error))
  let timeout=false,timer,output=''
  try {
   if(!handle.stdout)fail('probe-failed')
   timer=setTimeout(()=>{timeout=true;handle.terminate();handle.stdout.destroy(Error('timeout'))},timeoutMs)
   handle.stdout.setEncoding('utf8')
   for await(const chunk of handle.stdout){output+=chunk;if(output.length>65536)fail('output-limit')}
   const result=await done
   if(timeout)fail('timeout')
   if(result.exitCode!==0)fail('command-failed')
   return output.trim()
  }catch(error){if(timeout)fail('timeout');throw error}
  finally{clearTimeout(timer);handle.terminate();try{await done}finally{if(!await handle.waitForExit())fail('cleanup-failed')}}
 }
 async function version(id,argv,cwd) {
  const output=await run([...argv,'--version'],cwd,10000,
   {HOME:home,USERPROFILE:home,...launcherEnvironment(argv,profileContext),KIMI_CODE_NO_AUTO_UPDATE:'1'})
  const descriptor=requireId(id).installation
  if(typeof descriptor.versionPattern!=='string')fail('unsupported')
  const match=new RegExp(descriptor.versionPattern,'i').exec(output)
  if(!match)fail('wrong-cli')
  try{cliReleaseVersion(descriptor,match[1])}catch{fail('wrong-cli')}
  const parts=match[1].match(/^(\d+)\.(\d+)\.(\d+)/),min=descriptor.minimumVersion
  if(!parts&&descriptor.versionScheme!=='cursor-date')fail('wrong-cli')
  for(let i=0;min&&i<3;i++){
   const compared=Number(parts[i+1])-min[i]
   if(compared>0)break
   if(compared<0)fail('unsupported-version')
  }
  return match[1]
 }
 async function pnpm(nodePath) {
  const pm=profileContext?.packageManager
  if(pm&&typeof pm.command==='string'&&Array.isArray(pm.args)&&pm.args.every(x=>typeof x==='string'&&!/[\0\r\n]/.test(x))&&pm.env&&typeof pm.env==='object'&&await resolve(pm.command))return {argv:[pm.command,...pm.args],env:{...pm.env}}
  if(!nodePath)return null
  for(const entry of ['pnpm.mjs','pnpm.cjs'])for(const path of [join(dirname(nodePath),'../../pnpm/bin',entry),join(dirname(nodePath),'node_modules/pnpm/bin',entry)])if(await exists(path))return {argv:[nodePath,path]}
  const found=await resolve('pnpm')
  if(found&&/\.exe$/i.test(found))return {argv:[found]}
  if(found){
   let target=found;try{target=await realpath(found)}catch{}
   if(/\.[cm]js$/.test(target))return {argv:[nodePath,target]}
   for(const entry of ['pnpm.mjs','pnpm.cjs'])for(const path of [join(dirname(found),'node_modules/pnpm/bin',entry),join(dirname(found),entry)])if(await exists(path))return {argv:[nodePath,path]}
  }
  return null
 }
 async function moduleInvocation(id,root,nodePath) {
  const row=requireId(id),descriptor=row.installation
  if(descriptor.kind!=='npm')return null
  if(descriptor.resolveBin)return npmManagedInvocation(descriptor,root,nodePath,{platform,arch})
  const entry=join(root,descriptor.packageName,descriptor.entry)
  if(nodePath&&await exists(entry))return [nodePath,entry]
  if(id!=='claude')return npmManagedInvocation({...descriptor,binName:row.command},root,nodePath,{platform,arch})
  // The official wrapper finds the optional native package without postinstall scripts.
  const wrapper=join(root,'@anthropic-ai/claude-code/cli-wrapper.cjs')
  if(nodePath&&await exists(wrapper))return [nodePath,wrapper]
  const executable=join(root,'@anthropic-ai/claude-code/bin',platform==='win32'?'claude.exe':'claude')
  return await exists(executable)?[executable]:npmManagedInvocation({...descriptor,binName:row.command},root,nodePath,{platform,arch})
 }
 async function candidates(id,config,nodePath) {
  const output=[],add=argv=>{if(argv&&!output.some(x=>JSON.stringify(x)===JSON.stringify(argv)))output.push(argv)}
  const selected=configured(config,id),commandName=requireId(id).command
  const explicit=selected&&!(selected.length===1&&selected[0]===commandName)
  add(selected)
  // A user-selected launcher is an identity boundary. If it is broken,
  // report it instead of silently switching to another installation.
  if(explicit)return output
  const local=env.LOCALAPPDATA||join(home,'AppData/Local'),roaming=env.APPDATA||join(home,'AppData/Roaming')
  const roots=[join(config.directory,'tools',id,'node_modules'),...(platform==='win32'?[join(roaming,'npm/node_modules')]:[join(home,'.npm-global/lib/node_modules'),'/opt/homebrew/lib/node_modules','/usr/local/lib/node_modules'])]
  const binDirs=[]
  const addVersionManagerBins=async()=>{
   if(platform==='win32')return
   const addVersions=async(root,layout='bin')=>{for(const version of await dirs(root))binDirs.push(layout==='installation/bin'?join(version,layout):join(version,layout))}
   const nvm=env.NVM_DIR||join(home,'.nvm')
   const fnm=env.FNM_DIR||join(home,'.local/share/fnm')
   const asdf=env.ASDF_DATA_DIR||join(home,'.asdf')
   const nodenv=env.NODENV_ROOT||join(home,'.nodenv')
   const mise=env.MISE_DATA_DIR||join(home,'.local/share/mise')
   await addVersions(join(nvm,'versions/node'))
   await addVersions(join(fnm,'node-versions'),'installation/bin')
   await addVersions(join(asdf,'installs/nodejs'))
   await addVersions(join(nodenv,'versions'))
   await addVersions(join(mise,'installs/node'))
   binDirs.push(join(env.VOLTA_HOME||join(home,'.volta'),'bin'),join(home,'.bun/bin'),join(home,'.local/bin'))
  }
  await addVersionManagerBins()
  for(const directory of binDirs) {
   const discovered=await resolve(join(directory,commandName))
   if(discovered)add([discovered])
  }
  const commands=[commandName,...(platform==='darwin'?[...(id==='kimi-code'?[join(home,'.kimi-code/bin',commandName)]:[]),join(home,'.local/bin',commandName),join(home,'.npm-global/bin',commandName),'/opt/homebrew/bin/'+commandName,'/usr/local/bin/'+commandName]:[])]
  for(const command of commands){const discovered=await resolve(command);if(!discovered)continue
   let target=discovered;try{target=await realpath(discovered)}catch{}
   if(platform!=='win32'&&/\.[cm]?js$/.test(target)&&nodePath)add([nodePath,target])
   else if(platform!=='win32'||!/\.(cmd|ps1|bat)$/i.test(discovered))add([discovered])
   roots.push(join(dirname(discovered),'node_modules'))
  }
  if(id==='claude'&&platform==='win32')for(const path of [join(home,'.local/bin/claude.exe'),join(home,'.local/bin/claude')])if(await exists(path))add([path])
  const globals=platform==='win32'?[join(local,'pnpm/global')]:[join(home,'Library/pnpm/global'),join(home,'.local/share/pnpm/global'),join(home,'.config/yarn/global')]
  for(const global of globals)for(const v of await dirs(global)){roots.push(join(v,'node_modules'));for(const child of await dirs(v))roots.push(join(child,'node_modules'))}
  for(const root of roots)add(await moduleInvocation(id,root,nodePath))
  return output
 }
 function versionFacts(id,current,managed) {
  const checked=versions.get(id),descriptor=requireId(id).installation
  const latestVersion=checked?.version??(!descriptor.latest?descriptor.version:null)??null
  const updateAvailable=Boolean(current&&latestVersion&&newer(descriptor,current,latestVersion))
  return {versionState:checked?.error?'failed':checked?'checked':'unchecked',latestVersion,updateAvailable,
   canUpdate:Boolean(managed&&updateAvailable&&!checked?.error),
   updateDiagnostic:checked?.error?'version-check-failed':current&&!managed?'external-installation':null}
 }
 async function detect(id,config) {
  const row=requireId(id)
  if(!row.implemented)return {id,status:'missing',version:null,argv:null,executable:null,authentication:'not-checked',canInstall:false,canCheckUpdates:false,canUpdate:false,installationKind:'none',diagnostic:'adapter-not-implemented',catalog:publicCli(row)}
  if(!supported)return {id,status:'missing',version:null,argv:null,executable:null,authentication:'not-checked',canInstall:false,diagnostic:'unsupported-architecture'}
  const nodePath=await node(config),installer=await pnpm(nodePath)
  let diagnostic='not-found'
  for(const argv of await candidates(id,config,nodePath)) {
   try {
    const found=await version(id,argv,home)
    const selected=JSON.stringify(argv)===JSON.stringify(configured(config,id))
    const managed=await isManaged(id,config,argv)
    return {id,managedDirectory:join(config.directory,'tools',id),status:selected?'configured':'found',version:found,argv,
     launchEntryIndex:launchIndex(id,config,argv),
     executable:argv[0],authentication:'not-checked',canInstall:false,canCheckUpdates:['npm','native','binary'].includes(row.installation.kind)&&binaries.supported(row.installation),...versionFacts(id,found,selected&&managed),
     installationKind:managed?'managed':'external',diagnostic:null,catalog:publicCli(row)}
   }catch(error){diagnostic=error.managementCode||'probe-failed'}
  }
  const command=configured(config,id),explicit=command&&!(command.length===1&&command[0]===row.command)
  return {id,managedDirectory:join(config.directory,'tools',id),status:explicit?'broken':'missing',version:null,argv:null,executable:null,authentication:'not-checked',
   canInstall:row.installation.kind==='native'||row.installation.kind==='binary'&&binaries.supported(row.installation)||row.installation.kind==='npm'&&Boolean(installer&&nodePath),
   canCheckUpdates:['npm','native','binary'].includes(row.installation.kind)&&binaries.supported(row.installation),...versionFacts(id,null,false),installationKind:'none',diagnostic,catalog:publicCli(row)}
 }
 async function isManaged(id,config,argv) {
  try {
   const samePath=async(a,b)=>a===b||await realpath(a)===await realpath(b)
   // entryIndex permits preserved runtime flags and CLI arguments. Compare the
   // trusted executable/entry, not argv length or each flag as a filesystem path.
   const sameInvocation=async expected=>Boolean(expected&&(expected.length===1?index===0&&await samePath(expected[0],argv[0]):
    index>0&&await samePath(expected[0],argv[0])&&await samePath(expected[1],argv[index])))
   const root=await realpath(join(config.directory,'tools',id))
   if(root!==join(await realpath(config.directory),'tools',id))return false
   // Match the actual package entry, never the external Node executable or an arbitrary script under tools/.
   const index=launchIndex(id,config,argv)
   if(index===null)return false
   const target=await realpath(argv[index])
   const path=relative(root,target)
   const descriptor=requireId(id).installation
   if(!path||path.startsWith('..')||isAbsolute(path))return false
   if(descriptor.kind==='binary'){
    const first=path.split(platform==='win32'?'\\':'/')[0]
    if(!first.startsWith('candidate-'))return false
    const installationRoot=join(root,first),marker=JSON.parse(await readFile(join(installationRoot,'package.json'),'utf8'))
    const expected=await binaries.entry(installationRoot,descriptor)
    return marker.name===`dsh-managed-${id}`&&marker.private===true&&await sameInvocation(expected)
   }
   if(descriptor.kind==='npm'){
    const first=path.split(platform==='win32'?'\\':'/')[0],installationRoot=first.startsWith('candidate-')?join(root,first):root
    const marker=JSON.parse(await readFile(join(installationRoot,'package.json'),'utf8'))
    const expected=await moduleInvocation(id,join(installationRoot,'node_modules'),argv.length>1?argv[0]:null)
    return marker.name===`dsh-managed-${id}`&&marker.private===true&&await sameInvocation(expected)
   }
   const suffix=nativeEntry(descriptor)
   if(!target.endsWith(join('/',suffix))||!await exists(target))return false
   const first=path.split(platform==='win32'?'\\':'/')[0]
   const installationRoot=first.startsWith('candidate-')?join(root,first):root
   if(await realpath(join(installationRoot,suffix))!==target)return false
   const marker=JSON.parse(await readFile(join(installationRoot,'package.json'),'utf8'))
   return marker.name===`dsh-managed-${id}`&&marker.private===true
  }catch{return false}
 }
 async function checkUpdates(id,config) {
  const descriptor=requireId(id).installation
  try {
   const version=descriptor.kind==='binary'?await binaries.latest(descriptor):descriptor.latest?await sources.latest(descriptor):installationVersion(descriptor.version)
   versions.set(id,{version});cache.clear()
  }catch{versions.set(id,{error:true});cache.clear();fail('version-check-failed')}
  return detect(id,config)
 }
 async function install(id,config,{update=false,onProgress=()=>{}}={}) {
  requireId(id)
  if(installing.has(id))fail('busy')
  installing.add(id)
  try{return await performInstall(id,config,{update,onProgress})}finally{installing.delete(id)}
 }
 async function performInstall(id,config,{update,onProgress}) {
  const row=requireId(id),descriptor=row.installation
  if(!row.implemented||!['npm','native','binary'].includes(descriptor.kind))fail('unsupported')
  if(!supported)fail('unsupported-architecture')
  if(!binaries.supported(descriptor))fail('unsupported-platform')
  onProgress('checking')
  const current=await detect(id,config)
  if(update) {
   if(current.status!=='configured'||current.installationKind!=='managed')fail('external-installation')
  } else if(current.argv)return current
  await checkUpdates(id,config)
  const targetVersion=versions.get(id).version
  if(update&&!newer(descriptor,current.version,targetVersion))return detect(id,config)
  const nodePath=await node(config),installer=await pnpm(nodePath)
  if(descriptor.kind==='npm') {
  if(!installer||!nodePath)fail('installer-unavailable')
  const nodeVersion=await run([nodePath,'--version'],home)
  const major=/^v(\d+)\./.exec(nodeVersion)
  if(!major||Number(major[1])<descriptor.minNode)fail('node-version')
  }
  const base=join(config.directory,'tools',id)
  await mkdir(base,{recursive:true})
  const directory=await mkdtemp(join(base,'candidate-'))
  try {
  try{await writeFile(join(directory,'package.json'),JSON.stringify({name:`dsh-managed-${id}`,private:true}),{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error}
  onProgress('downloading')
  let argv
  if(descriptor.kind==='binary'){
   argv=await binaries.install(descriptor,targetVersion,directory)
  }else if(descriptor.kind==='native') {
   await mkdir(join(directory,'bin'),{recursive:true})
   await sources.native(descriptor,targetVersion,join(directory,nativeEntry(descriptor)))
   argv=[join(directory,nativeEntry(descriptor))]
  }else{
  const extraPackages=[]
  if(descriptor.runtime==='bun'){
   const name=bunPackage(platform,arch),version=await sources.latest({kind:'npm',packageName:name})
   if(!/^1\./u.test(version)||!newerInstallationVersion('1.4.3',version))fail('unsupported-version')
   extraPackages.push(`${name}@${version}`)
  }
  await run([...installer.argv,'add','--dir',directory,'--prod','--ignore-scripts','--ignore-workspace','--reporter=silent','--registry=https://registry.npmjs.org',`${descriptor.packageName}@${targetVersion}`,...extraPackages],directory,600000,
   {PATH:`${dirname(nodePath)}${delimiter}${env.PATH||env.Path||''}`,...installer.env,CI:'true',COREPACK_ENABLE_PROJECT_SPEC:'0'})
  await prepareManagedNpm(descriptor,join(directory,'node_modules'),{platform,arch})
  argv=await moduleInvocation(id,join(directory,'node_modules'),nodePath)
  }
  if(!argv)fail('install-incomplete')
  let launchEntryIndex=argv.length===2?1:0
  if(update) {
   const index=launchSettings(config,id).entryIndex
   if(index>0&&argv.length===2) {
    argv=[argv[0],...current.argv.slice(1,index),argv[1],...current.argv.slice(index+1)]
    launchEntryIndex=index
   }else if(index===0)argv=[...argv,...current.argv.slice(1)]
  }
  onProgress('verifying')
  const found=await version(id,argv,directory)
  if(found!==targetVersion)fail('install-version-mismatch')
  cache.clear()
  return {id,managedDirectory:base,status:'found',version:found,argv,launchEntryIndex,executable:argv[0],authentication:'not-checked',canInstall:false,
   ...versionFacts(id,found,true),installationKind:'managed',diagnostic:null,catalog:publicCli(row)}
  } catch(error) {
   await rm(directory,{recursive:true,force:true})
   throw error
  }
 }
 async function inspect(id,config,{refresh=false}={}) {
  requireId(id)
  const key=JSON.stringify([id,config.directory,configured(config,id)])
  if(pending.has(key))return structuredClone(await pending.get(key))
  const previous=cache.get(key)
  if(!refresh&&previous&&now()-previous.at<cacheMs)return structuredClone(previous.value)
  const request=detect(id,config).then(value=>{cache.set(key,{at:now(),value});return value})
  pending.set(key,request)
  try{return structuredClone(await request)}finally{pending.delete(key)}
 }
 return {detect,inspect,install,checkUpdates,update:(id,config,options)=>install(id,config,{...options,update:true}),invalidate:()=>cache.clear()}
}

export function publicConnection(result){
 const {argv,launchEntryIndex,...view}=result
 return {...view,actions:{
  install:{available:Boolean(view.canInstall),reloadImpact:'closes-idle-handles'},
  update:{available:Boolean(view.canUpdate),reloadImpact:'closes-idle-handles'},
  configure:{available:view.status==='found',reloadImpact:'closes-idle-handles'},
  'check-updates':{available:view.canCheckUpdates??Boolean(view.catalog?.implemented),reloadImpact:'none'},
 }}
}

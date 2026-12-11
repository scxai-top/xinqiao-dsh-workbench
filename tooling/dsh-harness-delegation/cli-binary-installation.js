/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Managed CLI archives from fixed official manifests. No global installer scripts. */
import {createHash} from 'node:crypto'
import {open,mkdir,readFile,readdir,lstat,realpath,chmod,writeFile,rm} from 'node:fs/promises'
import {join,relative,isAbsolute} from 'node:path'
import {archiveTool,executeArchive} from './platform-runtime.js'
import {installationVersion} from './installation-version.js'
const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
const MAX_DOWNLOAD=400*1024*1024
const CURSOR_VERSION=/^\d{4}\.\d{2}\.\d{2}-[a-z0-9]+$/u
export function cliReleaseVersion(descriptor,value){
 if(descriptor.versionScheme==='cursor-date'){
  if(typeof value!=='string'||!CURSOR_VERSION.test(value)||value.length>128)fail('version-check-failed')
  return value
 }
 return installationVersion(value)
}
export function cliBinaryInstallations({fetch=globalThis.fetch,platform=process.platform,arch=process.arch,getArchiveTool=archiveTool}={}){
 const plans=new Map()
 const supported=descriptor=>!descriptor.installPlatforms||descriptor.installPlatforms.includes(`${platform}-${arch}`)
 const allowed=url=>{
  const u=new URL(url)
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return false
  return (u.hostname==='static.devin.ai'&&u.pathname.startsWith('/cli/'))||
   (u.hostname==='static.qoder.com.cn'&&u.pathname.startsWith('/qoder-cli-cn/'))||
   (u.hostname==='prod.download.cli.kiro.dev'&&u.pathname.startsWith('/stable/'))||
   (u.hostname==='cursor.com'&&u.pathname==='/install')||
   (u.hostname==='downloads.cursor.com'&&u.pathname.startsWith('/lab/'))||
   (u.hostname==='antigravity-cli-auto-updater-974169037036.us-central1.run.app'&&u.pathname.startsWith('/manifests/'))||
   (u.hostname==='storage.googleapis.com'&&u.pathname.startsWith('/antigravity-public/antigravity-cli/'))
 }
 async function request(url,metadata,consume){
  const code=metadata?'version-check-failed':'download-failed'
  try{
   for(let hop=0;hop<6;hop++){
    if(!allowed(url))fail(code)
    const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(metadata?20000:300000)})
    if([301,302,303,307,308].includes(response.status)){
     const location=response.headers.get('location');await response.body?.cancel()
     if(!location||hop===5)fail(code)
     url=new URL(location,url).href;continue
    }
    if(!response.ok||!response.body)fail(code)
    let size=0
    for await(const chunk of response.body){size+=chunk.byteLength;if(size>(metadata?2*1024*1024:MAX_DOWNLOAD))fail(code);await consume(chunk)}
    return
   }
  }catch(error){if(error.managementCode)throw error;fail(code)}
 }
 const text=async url=>{const chunks=[];await request(url,true,b=>chunks.push(Buffer.from(b)));return Buffer.concat(chunks).toString('utf8')}
 const json=async url=>JSON.parse(await text(url))
 async function latest(descriptor){
  if(!supported(descriptor))fail('unsupported-platform')
  const source=descriptor.binarySource;let plan
  try{
   if(source==='devin'){
    const m=await json('https://static.devin.ai/cli/current/manifest.json')
    const key=`${arch==='arm64'?'aarch64':'x86_64'}-${platform==='darwin'?'apple-darwin':'pc-windows'}`
    plan={version:m.version,...m.platforms?.[key]}
   }else if(source==='qoder-cn'){
    const m=await json('https://static.qoder.com.cn/qoder-cli-cn/channels/manifest.json')
    const matches=m.files?.filter(x=>x.os===(platform==='win32'?'windows':platform)&&x.arch===(arch==='x64'?'amd64':arch)&&x.variant!=='legacy')??[]
    if(matches.length!==1)fail('unsupported-platform')
    plan={version:m.latest,...matches[0]}
   }else if(source==='kiro'){
    const m=await json('https://prod.download.cli.kiro.dev/stable/latest/manifest.json')
    const p=m.packages?.find(x=>x.os==='macos'&&x.architecture==='universal'&&x.variant==='standalone'&&x.fileType==='tarGz')
    if(!p||platform!=='darwin')fail('unsupported-platform')
    plan={version:m.version,url:new URL(p.download,'https://prod.download.cli.kiro.dev/stable/').href,sha256:p.sha256}
   }else if(source==='antigravity'){
    plan=await json(`https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/${platform==='win32'?'windows':platform}_${arch==='x64'?'amd64':arch}.json`)
   }else if(source==='cursor'){
    const script=await text('https://cursor.com/install')
    const match=/https:\/\/downloads\.cursor\.com\/lab\/(\d{4}\.\d{2}\.\d{2}-[a-z0-9]+)\//u.exec(script)
    if(!match)fail('version-check-failed')
    plan={version:match[1],url:`https://downloads.cursor.com/lab/${match[1]}/${platform}/${arch}/agent-cli-package.tar.gz`}
   }else fail('unsupported')
   plan.version=cliReleaseVersion(descriptor,plan.version)
   if(!plan.url||!allowed(plan.url))fail('version-check-failed')
   if(source!=='cursor'&&!(/^[a-f0-9]{64}$/iu.test(plan.sha256??'')||/^[a-f0-9]{128}$/iu.test(plan.sha512??'')))fail('version-check-failed')
   plans.set(`${source}:${plan.version}`,Object.freeze(plan));return plan.version
  }catch(error){if(error.managementCode)throw error;fail('version-check-failed')}
 }
 const inside=(root,target)=>{const r=relative(root,target);return r!==''&&!r.startsWith('..')&&!isAbsolute(r)}
 async function entry(directory,descriptor){
  const metadata=JSON.parse(await readFile(join(directory,'dsh-binary.json'),'utf8'))
  if(metadata.source!==descriptor.binarySource||metadata.format!==1||typeof metadata.entry!=='string')return null
  cliReleaseVersion(descriptor,metadata.version)
  const base=await realpath(directory),file=await realpath(join(directory,metadata.entry))
  if(!inside(base,file)||!(await lstat(file)).isFile())return null
  return [file]
 }
 async function extract(file,directory){
  const tool=getArchiveTool({platform}),options={env:tool.env,timeout:60000,maxBuffer:16*1024*1024}
  // stdin avoids bsdtar interpreting a Windows drive as a remote host.
  const archive=platform==='win32'?'-':file
  if(platform==='win32')options.input=await readFile(file)
  const listing=(await executeArchive(tool.command,['-tf',archive],options)).stdout.split(/\r?\n/u).filter(Boolean)
  const verbose=(await executeArchive(tool.command,['-tvf',archive],options)).stdout.split(/\r?\n/u).filter(Boolean)
  const safe=name=>{
   if(name==='.'||name==='./')return true
   const p=name.replace(/^\.\//u,'').replace(/\/$/u,'')
   return (p==='.'||p.length>0&&p.length<1024&&!/^[\/\\]|[\\:\0\r\n]/u.test(p)&&!p.split('/').some(x=>x==='..'||x===''||platform==='win32'&&(/[. ]$/u.test(x)||/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/iu.test(x))))
  }
  if(!listing.length||listing.length>60000||new Set(listing).size!==listing.length||listing.some(x=>!safe(x))||verbose.length!==listing.length)fail('archive-invalid')
  for(const line of verbose){
   if(['-','d'].includes(line[0]))continue
   // Official .app/framework bundles may contain relative aliases. A parent hop,
   // absolute alias, hard link or special device is never extracted.
   const link=line[0]==='l'&&/ -> (.+)$/u.exec(line)
   if(!link||!safe(link[1])||link[1].split('/').includes('..'))fail('archive-invalid')
  }
  await executeArchive(tool.command,platform==='win32'?['-xf',archive]:['-xf',archive,'-C',directory],{...options,...(platform==='win32'?{cwd:directory}:{}),maxBuffer:1024*1024})
 }
 async function install(descriptor,version,directory){
  const plan=plans.get(`${descriptor.binarySource}:${version}`)
  if(!plan)fail('version-check-failed')
  const archive=join(directory,'download.archive'),file=await open(archive,'wx',0o600)
  const algorithm=plan.sha512?'sha512':'sha256',hash=createHash(algorithm)
  try{await request(plan.url,false,async chunk=>{hash.update(chunk);let offset=0;while(offset<chunk.byteLength)offset+=(await file.write(chunk,offset,chunk.byteLength-offset)).bytesWritten})}
  finally{await file.close()}
  const digest=hash.digest('hex'),expected=plan[algorithm]
  if(expected&&digest!==expected.toLowerCase())fail('checksum-mismatch')
  const payload=join(directory,'payload');await mkdir(payload,{mode:0o700})
  const plain=descriptor.binarySource==='antigravity'&&!/\.(?:tar\.gz|tgz|zip)$/iu.test(new URL(plan.url).pathname)
  if(plain){await writeFile(join(payload,platform==='win32'?'agy.exe':'agy'),await readFile(archive),{mode:0o700})}
  else await extract(archive,payload)
  const names=descriptor.binaryEntries.map(n=>platform==='win32'&&!n.endsWith('.exe')?n+'.exe':n)
  const matches=[];let count=0,total=0
  async function walk(path){
   for(const item of await readdir(path,{withFileTypes:true})){
    if(++count>60000)fail('archive-invalid')
    const full=join(path,item.name)
    if(item.isSymbolicLink()){if(!inside(payload,await realpath(full)))fail('archive-invalid');continue}
    if(item.isDirectory())await walk(full)
    else if(item.isFile()){
     total+=(await lstat(full)).size;if(total>2*1024*1024*1024)fail('archive-invalid')
     if(names.includes(item.name))matches.push(full)
    }else fail('archive-invalid')
   }
  }
  await walk(payload)
  const rank=file=>[relative(payload,file).split(/[\\/]/u).length,names.indexOf(file.split(/[\\/]/u).at(-1))]
  matches.sort((a,b)=>rank(a)[0]-rank(b)[0]||rank(a)[1]-rank(b)[1])
  if(!matches.length)fail('install-incomplete')
  if(matches.length>1&&JSON.stringify(rank(matches[0]))===JSON.stringify(rank(matches[1])))fail('archive-ambiguous')
  const target=matches[0];if(platform!=='win32')await chmod(target,0o700)
  await writeFile(join(directory,'dsh-binary.json'),JSON.stringify({format:1,source:descriptor.binarySource,version,entry:relative(directory,target),url:plan.url,algorithm,digest,upstreamVerified:Boolean(expected)}),{flag:'wx',mode:0o600})
  await rm(archive,{force:true})
  return [target]
 }
 return {supported,latest,install,entry}
}

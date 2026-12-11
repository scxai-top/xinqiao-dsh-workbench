/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Integration edition: update source changed to the dedicated suite repository, 2026-12-11.
/** Fixed first-party release source. GitHub credentials stay in the Host only. */
import { execFile } from 'node:child_process'
import { open } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { installationVersion } from './installation-version.js'
export const GITHUB_PROJECT='scxai-top/xinqiao-dsh-workbench'
export const GITHUB_REPOSITORY_URL=`https://github.com/${GITHUB_PROJECT}`
export const GITHUB_RELEASES_URL=`${GITHUB_REPOSITORY_URL}/releases/latest`
const API=`https://api.github.com/repos/${GITHUB_PROJECT}`
const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
const targetFor=(platform,arch)=>platform==='darwin'&&arch==='arm64'?'macos-arm64':platform==='win32'&&['x64','arm64'].includes(arch)?`windows-${arch}`:null

/** Only calls gh's credential command, never stores or sends its stdout to the UI. */
export async function githubToken({env=process.env,resolveExecutable,execute=execFile,signal}={}) {
 for(const key of ['DSH_GITHUB_TOKEN','GH_TOKEN','GITHUB_TOKEN']){
  if(env[key]){if(typeof env[key]!=='string'||/[\s\0]/u.test(env[key]))fail('github-auth-required');return env[key]}
 }
 const candidates=process.platform==='win32'?['gh.exe',...(env.ProgramFiles?[`${env.ProgramFiles}\\GitHub CLI\\gh.exe`]:[])]:['gh','/opt/homebrew/bin/gh','/usr/local/bin/gh']
 for(const command of candidates){
  let executable=command
  try{
   if(resolveExecutable)executable=await resolveExecutable(command)
   const token=await new Promise((resolve,reject)=>execute(executable,['auth','token','--hostname','github.com'],
    {encoding:'utf8',windowsHide:true,timeout:7000,maxBuffer:16384,signal,env},(error,stdout)=>error?reject(error):resolve(stdout.trim())))
   if(typeof token==='string'&&token.length>5&&token.length<16384&&!/[\s\0]/u.test(token))return token
  }catch{if(signal?.aborted)throw signal.reason}
 }
 fail('github-auth-required')
}

export function createGithubPluginUpdateProvider({fetch=globalThis.fetch,token=githubToken,platform=process.platform,arch=process.arch}={}) {
 const target=targetFor(platform,arch),known=new Map()
 if(!target)fail('unsupported-platform')
 const headers=()=>({'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'XinBridge-DSH-Updater'})
 async function request(url,{signal,binary=false,credential}={}){
  let current=url,auth=credential
  for(let hops=0;hops<5;hops++){
   const parsed=new URL(current)
   if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.port||parsed.hash)fail('release-invalid')
   const api=parsed.origin==='https://api.github.com'
   if(api&&!parsed.pathname.startsWith(`/repos/${GITHUB_PROJECT}/releases`))fail('release-invalid')
   if(!api&&!['release-assets.githubusercontent.com','objects.githubusercontent.com','github.com'].includes(parsed.hostname))fail('release-invalid')
   let response
   try{response=await fetch(current,{redirect:'manual',signal,headers:{...headers(),Accept:binary?'application/octet-stream':'application/vnd.github+json',...(api&&auth?{Authorization:`Bearer ${auth}`}:{})}})}catch(error){if(signal?.aborted)throw signal.reason;fail('github-network')}
   if([301,302,303,307,308].includes(response.status)){
    const location=response.headers.get('location');await response.body?.cancel()
    if(!location)fail('release-invalid')
    current=new URL(location,current).href
    // Never carry GitHub API authorization to a download CDN or another host.
    if(new URL(current).origin!=='https://api.github.com')auth=undefined
    continue
   }
   return response
  }
  fail('release-invalid')
 }
 async function readLimited(response,limit){
  if(!response.body)fail('release-invalid')
  let size=0;const chunks=[]
  for await(const chunk of response.body){size+=chunk.byteLength;if(size>limit)fail('release-invalid');chunks.push(Buffer.from(chunk))}
  return Buffer.concat(chunks)
 }
 function status(response){
  if([401,404].includes(response.status))fail('github-auth-required')
  if(response.status===403||response.status===429)fail('github-access-denied')
  if(!response.ok)fail('github-network')
 }
 return {
  source:{kind:'github',repository:GITHUB_PROJECT,url:GITHUB_REPOSITORY_URL,releasesUrl:GITHUB_RELEASES_URL},
  async check({signal}){
   // Public first; private repositories fall back to local gh login or an explicit Host environment token.
   let credential,response=await request(`${API}/releases/latest`,{signal})
   if([401,403,404].includes(response.status)){
    await response.body?.cancel();credential=await token({signal});response=await request(`${API}/releases/latest`,{signal,credential})
   }
   status(response)
   let data;try{data=JSON.parse((await readLimited(response,1024*1024)).toString('utf8'))}catch(error){if(error.managementCode)throw error;fail('release-invalid')}
   if(data.draft||data.prerelease||!Number.isSafeInteger(data.id)||data.id<1||typeof data.tag_name!=='string'||!data.tag_name.startsWith('v'))fail('release-invalid')
   let version;try{version=installationVersion(data.tag_name.slice(1))}catch{fail('release-invalid')}
   const filename=`local-dsh-harness-delegation-${version}-${target}.tgz`
   const assets=Array.isArray(data.assets)?data.assets.filter(x=>x.name===filename):[]
   if(assets.length!==1)fail('github-platform-missing')
   const asset=assets[0]
   if(!Number.isSafeInteger(asset.id)||asset.id<1||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>400*1024*1024||!/^sha256:[a-f0-9]{64}$/u.test(asset.digest))fail('release-invalid')
   const release=Object.freeze({name:'@local/dsh-harness-delegation',version,platform,arch,size:asset.size,sha256:asset.digest.slice(7),releaseNotes:typeof data.body==='string'?data.body.slice(0,100000):''})
   known.clear();known.set(`${version}:${release.sha256}`,{assetId:asset.id,releaseId:data.id,credential})
   return release
  },
  async download({release,destination,signal}){
   const matched=known.get(`${release.version}:${release.sha256}`)
   if(!matched)fail('release-invalid')
   let response=await request(`${API}/releases/assets/${matched.assetId}`,{signal,binary:true,credential:matched.credential})
   if([401,404].includes(response.status)&&!matched.credential){await response.body?.cancel();matched.credential=await token({signal});response=await request(`${API}/releases/assets/${matched.assetId}`,{signal,binary:true,credential:matched.credential})}
   status(response)
   if(!response.body)fail('integrity')
   const file=await open(destination,'wx',0o600),hash=createHash('sha256');let size=0
   try{for await(const bytes of response.body){signal.throwIfAborted();size+=bytes.byteLength;if(size>release.size)fail('integrity');hash.update(bytes);let offset=0;while(offset<bytes.byteLength)offset+=(await file.write(bytes,offset,bytes.byteLength-offset)).bytesWritten}
    if(size!==release.size||hash.digest('hex')!==release.sha256)fail('integrity')
   }finally{await file.close()}
  },
 }
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Windows CurrentUser DPAPI. Only encrypted bytes reach disk; secrets use stdin. */
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile, rename, rm, lstat } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
const failure=()=>Object.assign(Error('Secure storage unavailable'),{sub2apiCode:'secure-storage-unavailable'})
export const DPAPI_SCRIPT=String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
try {
 Add-Type -AssemblyName System.Security
 $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.UTF8Encoding]::new($false))
 $request=$reader.ReadToEnd()|ConvertFrom-Json
 $entropy=[Text.Encoding]::UTF8.GetBytes([string]$request.entropy)
 $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
 if($request.operation -eq 'protect') {
  $data=[Text.Encoding]::UTF8.GetBytes([string]$request.data)
  $result=[Security.Cryptography.ProtectedData]::Protect($data,$entropy,$scope)
  [Console]::Out.Write([Convert]::ToBase64String($result))
 } elseif($request.operation -eq 'unprotect') {
  $data=[Convert]::FromBase64String([string]$request.data)
  $result=[Security.Cryptography.ProtectedData]::Unprotect($data,$entropy,$scope)
  [Console]::Out.Write([Text.Encoding]::UTF8.GetString($result))
 } else { exit 1 }
} catch { exit 1 }
`
export async function runDpapi(request) {
 const root=process.env.SystemRoot||'C:\\Windows'
 return new Promise((resolve,reject)=>{
  const child=spawn(join(root,'System32','WindowsPowerShell','v1.0','powershell.exe'),
   ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(DPAPI_SCRIPT,'utf16le').toString('base64')],
   {stdio:['pipe','pipe','pipe'],windowsHide:true})
  let output='',failed=false
  const fail=()=>{failed=true;child.kill();reject(failure())}
  const timer=setTimeout(fail,60000)
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',bytes=>{output+=bytes.toString('utf8');if(output.length>262144)fail()})
  child.stderr.resume()
  child.once('error',()=>{clearTimeout(timer);fail()})
  child.once('close',code=>{clearTimeout(timer);if(failed||code!==0)reject(failure());else resolve(output)})
  child.stdin.on('error',()=>{})
  child.stdin.end(JSON.stringify(request))
 })
}
export function createWindowsSecureStorage(directory,account,{crypt=runDpapi}={}) {
 if(!isAbsolute(directory)||!/^[a-f0-9]{64}$/u.test(account))throw failure()
 const file=join(directory,`${account}.dpapi`),entropy=`dsh-harness-delegation/sub2api/${account}`
 const verify=async()=>{try{if(!(await lstat(directory)).isDirectory()||(await lstat(directory)).isSymbolicLink())throw failure()}catch(error){if(error.code!=='ENOENT')throw error}}
 return {
  async read(){
   try{
    await verify();const stat=await lstat(file)
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>131072)throw failure()
    const data=await readFile(file,'utf8')
    if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(data))throw failure()
    return JSON.parse(await crypt({operation:'unprotect',data,entropy}))
   }catch(error){if(error.code==='ENOENT')return null;throw failure()}
  },
  async write(value){
   let temporary
   try{
    const data=JSON.stringify(value)
    if(Buffer.byteLength(data)>65536)throw failure()
    const encrypted=await crypt({operation:'protect',data,entropy})
    if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(encrypted)||encrypted.length>131072)throw failure()
    await mkdir(directory,{recursive:true,mode:0o700});await verify()
    temporary=join(directory,`.${account}-${randomUUID()}.tmp`)
    await writeFile(temporary,encrypted,{flag:'wx',mode:0o600});await rename(temporary,file)
   }catch{throw failure()}finally{if(temporary)await rm(temporary,{force:true}).catch(()=>{})}
  },
  async clear(){try{await verify();await rm(file,{force:true})}catch{throw failure()}},
 }
}

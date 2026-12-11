/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Resolve managed npm launchers without enabling arbitrary lifecycle scripts. */
import {createRequire} from 'node:module'
import {createReadStream,createWriteStream} from 'node:fs'
import {open,readFile,realpath,stat,mkdir,copyFile,chmod} from 'node:fs/promises'
import {createBrotliDecompress} from 'node:zlib'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {join,dirname,relative,isAbsolute} from 'node:path'
const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
const exists=async file=>{try{return (await stat(file)).isFile()}catch{return false}}
export const bunPackage=(platform,arch)=>`@oven/bun-${platform==='win32'?'windows':platform}-${arch==='arm64'?'aarch64':'x64'}`
const inside=(base,target)=>{const r=relative(base,target);return r!==''&&!r.startsWith('..')&&!isAbsolute(r)}
// Some native packages hide package.json via exports. Resolve only exact package
// directories on Node's own search path, and never borrow a global installation.
async function optionalPackage(name,from,boundary){
 const require=createRequire(join(from,'package.json'))
 let locations=[]
 try{locations.push(dirname(require.resolve(name+'/package.json')))}catch{}
 locations.push(...(require.resolve.paths(name)??[]).map(path=>join(path,name)))
 for(const path of locations){
  try{
   const root=await realpath(path)
   if(!inside(boundary,root))continue
   const metadata=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
   if(metadata.name===name)return {root,metadata}
  }catch{}
 }
 return null
}
export async function npmManagedInvocation(descriptor,root,nodePath,{platform=process.platform,arch=process.arch}={}){
 try{
  const packageRoot=join(root,descriptor.packageName),metadata=JSON.parse(await readFile(join(packageRoot,'package.json'),'utf8'))
  if(metadata.name!==descriptor.packageName)return null
  const native=join(dirname(root),'managed-bin',descriptor.binName+(platform==='win32'?'.exe':''))
  if(['opencode-ai','@xai-official/grok'].includes(descriptor.packageName)&&await exists(native)){
   const target=await realpath(native),candidate=await realpath(dirname(root))
   return inside(candidate,target)?[native]:null
  }
  const bin=typeof metadata.bin==='string'?metadata.bin:metadata.bin?.[descriptor.binName]
  if(typeof bin!=='string'||/[\0\r\n]/u.test(bin)||isAbsolute(bin))return null
  const actual=await realpath(join(packageRoot,bin)),base=await realpath(packageRoot)
  if(!inside(base,actual)||!await exists(actual))return null
  const file=await open(actual,'r'),bytes=Buffer.alloc(256)
  try{await file.read(bytes,0,256,0)}finally{await file.close()}
  const script=/\.[cm]?js$/iu.test(actual)||/^#![^\n]*\b(?:node|bun)\b/u.test(bytes.toString('utf8'))
  if(script){
   let runtime=nodePath
   if(descriptor.runtime==='bun'){
    const bunRoot=await realpath(join(root,bunPackage(platform,arch)))
    const manifest=JSON.parse(await readFile(join(bunRoot,'package.json'),'utf8'))
    if(manifest.name!==bunPackage(platform,arch))return null
    runtime=await realpath(join(bunRoot,'bin',platform==='win32'?'bun.exe':'bun'))
    if(!inside(bunRoot,runtime)||!await exists(runtime))return null
    if(platform!=='win32')await chmod(runtime,0o700)
   }
   return runtime?[runtime,actual]:null
  }
  if(platform==='win32'&&!/\.exe$/iu.test(actual))return null
  if(platform!=='win32')await chmod(actual,0o700)
  return [actual]
 }catch{return null}
}
/** Copy optional native artifacts into this candidate, preserving user config and global binaries. */
export async function prepareManagedNpm(descriptor,root,{platform=process.platform,arch=process.arch}={}){
 if(!['opencode-ai','@xai-official/grok'].includes(descriptor.packageName))return
 // pnpm keeps optional dependencies beside the real package in its virtual store,
 // not beside the public node_modules symlink. Resolve from that actual package.
 const candidate=await realpath(dirname(root)),packageRoot=await realpath(join(root,descriptor.packageName))
 if(!inside(candidate,packageRoot))fail('install-incomplete')
 const platformName=descriptor.packageName==='opencode-ai'&&platform==='win32'?'windows':platform
 const packageName=descriptor.packageName==='opencode-ai'?`opencode-${platformName}-${arch}${arch==='x64'?'-baseline':''}`:`@xai-official/grok-${platformName}-${arch}`
 let optional=await optionalPackage(packageName,packageRoot,candidate),selectedPackage=packageName
 if(!optional){
  if(descriptor.packageName!=='opencode-ai'||arch!=='x64')fail('platform-package-missing')
  selectedPackage=`opencode-${platformName}-${arch}`
  optional=await optionalPackage(selectedPackage,packageRoot,candidate)
  if(!optional)fail('platform-package-missing')
 }
 const {metadata,root:source}=optional
 const parentMetadata=JSON.parse(await readFile(join(packageRoot,'package.json'),'utf8'))
 if(metadata.name!==selectedPackage||metadata.version!==parentMetadata.version)fail('install-incomplete')
 const bin=descriptor.binName+(platform==='win32'?'.exe':''),destination=join(dirname(root),'managed-bin',bin)
 await mkdir(dirname(destination),{mode:0o700})
 const native=join(source,'bin',bin)
 const checkedSource=async path=>{const actual=await realpath(path);if(!inside(source,actual))fail('install-incomplete');return actual}
 if(await exists(native))await copyFile(await checkedSource(native),destination)
 else if(descriptor.packageName==='@xai-official/grok'&&await exists(native+'.br')){
  let size=0
  await pipeline(createReadStream(await checkedSource(native+'.br')),createBrotliDecompress(),new Transform({transform(chunk,encoding,done){size+=chunk.length;done(size>400*1024*1024?Error('CLI binary too large'):null,chunk)}}),createWriteStream(destination,{flags:'wx',mode:0o700}))
 }else fail('install-incomplete')
 if(platform!=='win32')await chmod(destination,0o700)
}

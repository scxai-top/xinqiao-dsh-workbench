/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Fixed official sources only; never executes a downloaded installer script. */
import { createHash } from 'node:crypto'
import { open, chmod } from 'node:fs/promises'
import { installationVersion } from './installation-version.js'

const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
export function installationSources({fetch=globalThis.fetch,platform=process.platform,arch=process.arch}={}) {
 // The official installer endpoint redirects to this official CDN. Some network
 // proxies reset the origin connection before the redirect can be read.
 let kimiOrigin='https://code.kimi.com'
 async function request(url,code,limit,consume) {
  let response
  try {
   for(let redirects=0;redirects<=5;redirects++) {
    let target=new URL(url)
    if(target.origin==='https://code.kimi.com')target=new URL(target.pathname+target.search,kimiOrigin)
    if(target.protocol!=='https:'||target.username||target.password||target.port||
     !['registry.npmjs.org','code.kimi.com','cdn.kimi.com'].includes(target.hostname))fail(code)
    try {
     response=await fetch(target.href,{signal:AbortSignal.timeout(code==='version-check-failed'?15000:300000),redirect:'manual'})
    }catch(error) {
     if(target.origin!=='https://code.kimi.com'||redirects===5)throw error
     kimiOrigin='https://cdn.kimi.com'
     continue
    }
    if(![301,302,303,307,308].includes(response.status))break
    const location=response.headers.get('location')
    await response.body?.cancel()
    if(!location||redirects===5)fail(code)
    url=new URL(location,target).href
   }
   if(!response.ok||!response.body)fail(code)
   let size=0
   for await(const chunk of response.body) {
    size+=chunk.byteLength
    if(size>limit)fail(code)
    await consume(chunk)
   }
  }catch(error){if(error.managementCode)throw error;fail(code)}
 }
 async function text(url) {
  for(let attempt=0;attempt<2;attempt++) {
   const chunks=[]
   try {
    await request(url,'version-check-failed',1048576,chunk=>chunks.push(Buffer.from(chunk)))
    return Buffer.concat(chunks).toString('utf8')
   }catch(error){if(attempt===1)throw error}
  }
 }
 async function latest(descriptor) {
  try {
   if(descriptor.kind==='native')return installationVersion((await text(`${descriptor.base}/latest`)).trim())
   const metadata=JSON.parse(await text(`https://registry.npmjs.org/${encodeURIComponent(descriptor.packageName)}/latest`))
   if(metadata.name!==descriptor.packageName)fail('version-check-failed')
   return installationVersion(metadata.version)
  }catch{fail('version-check-failed')}
 }
 async function native(descriptor,version,destination) {
  let manifest
  try {manifest=JSON.parse(await text(`${descriptor.base}/binaries/${installationVersion(version)}/manifest.json`))}catch{fail('version-check-failed')}
  const item=manifest.platforms?.[`${platform}-${arch}`]
  if(!item||typeof item.filename!=='string'||!/^[A-Za-z0-9._-]+$/.test(item.filename)||
   item.filename==='.'||item.filename==='..'||!/^[a-f0-9]{64}$/.test(item.checksum))fail('unsupported-platform')
  const hash=createHash('sha256'),file=await open(destination,'wx',0o600)
  try {
   await request(`${descriptor.base}/binaries/${version}/${item.filename}`,'download-failed',400*1024*1024,async chunk=>{
    hash.update(chunk)
    // FileHandle.write may write fewer bytes than requested.
    let offset=0
    while(offset<chunk.byteLength)offset+=(await file.write(chunk,offset,chunk.byteLength-offset)).bytesWritten
   })
  }finally{await file.close()}
  if(hash.digest('hex')!==item.checksum)fail('checksum-mismatch')
  await chmod(destination,0o700)
 }
 return {latest,native}
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Display-only DeepSeek Runtime persistence. Does not reconcile the plugin or touch native handles. */
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { displayEntries, changedPreference } from './cli-preferences.js'

const tails=new Map()
const fail=code=>{throw Object.assign(Error(code),{managementCode:code})}
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const owned=info=>!info.isSymbolicLink()&&(info.mode&0o077)===0&&
 (typeof process.getuid!=='function'||info.uid===process.getuid())
export function createCliDisplayStore(directory) {
 const file=join(directory,'preferences','cli-display.json')
 async function read(config) {
  let info
  try{info=await lstat(file)}catch(error){if(error.code!=='ENOENT')fail('store-invalid')}
  let value=config.cliDisplay??{}
  if(info) {
   const parent=await lstat(dirname(file))
   if(!info.isFile()||!owned(info)||!parent.isDirectory()||!owned(parent)||info.size>65536)fail('store-invalid')
   try {
    const data=JSON.parse(await readFile(file,'utf8'))
    if(data.format!==1||!data.display||typeof data.display!=='object'||Array.isArray(data.display))fail('store-invalid')
    value=data.display
   }catch{fail('store-invalid')}
  }
  try{displayEntries({cliDisplay:value})}catch{fail('store-invalid')}
  return {config:{...config,cliDisplay:value},revision:digest(value),persisted:Boolean(info)}
 }
 async function change(config,expected,body,guard) {
  const previous=tails.get(file)??Promise.resolve()
  const task=previous.catch(()=>{}).then(async()=>{
   const before=await read(config)
   if(before.revision!==expected)fail('conflict')
   const next=changedPreference(before.config,{},body).cliDisplay
   const serialized=JSON.stringify({format:1,display:next})
   if(Buffer.byteLength(serialized)>65536)fail('invalid')
   await mkdir(dirname(file),{recursive:true,mode:0o700})
   const parent=await lstat(dirname(file))
   if(!parent.isDirectory()||!owned(parent))fail('store-invalid')
   const temporary=join(dirname(file),`.display-${randomUUID()}`)
   try {
    await writeFile(temporary,serialized,{flag:'wx',mode:0o600})
    await guard()
    // Another route instance may have queued a display write.
    if((await read(config)).revision!==expected)fail('conflict')
    await rename(temporary,file)
   }finally{await rm(temporary,{force:true})}
   try{return await read(config)}catch{fail('unknown')}
  })
  tails.set(file,task)
  try{return await task}finally{if(tails.get(file)===task)tails.delete(file)}
 }
 return {read,change}
}

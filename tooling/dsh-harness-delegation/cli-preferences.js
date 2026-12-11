/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Host-owned launch and display preferences shared by both clients. */
import { CLI_CATALOG, cliDefinition, configuredCliArgv, mergeCliConfig, withCliArgv } from './cli-catalog.js'
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const invalid=()=>{throw Object.assign(new TypeError('Invalid CLI preference'),{managementCode:'invalid'})}
const text=value=>typeof value==='string'&&Boolean(value.trim())&&value.length<=4096&&!/[\0\r\n]/.test(value)
export function launchSettings(config,id) {
 const row=cliDefinition(id)
 if(!row)invalid()
 const argv=[...(configuredCliArgv(config,id)??[row.command])]
 const explicit=config.cli?.[id]?.entryIndex
 const runtime=/^(?:node(?:\.exe)?|electron(?:\.exe)?|DeepSeek Harness)$/i.test(argv[0].split(/[\\/]/).at(-1))
 const entryIndex=explicit??(runtime?(/\.[cm]?js$/i.test(argv[1]??'')?1:null):0)
 if(entryIndex!==null&&(!Number.isSafeInteger(entryIndex)||entryIndex<0||entryIndex>=argv.length))invalid()
 return {id,argv,launcherExecutable:argv[0],cliEntry:entryIndex===null?null:argv[entryIndex],entryIndex,
  mode:argv.length===1&&argv[0]===row.command?'automatic':'explicit'}
}
export function displayEntries(config) {
 const entries=config.cliDisplay?.entries??[]
 if(!Array.isArray(entries)||entries.length>100)invalid()
 const seen=new Set()
 for(const entry of entries) {
  if(!object(entry)||typeof entry.id!=='string'||!/^[a-z][a-z0-9-]*$/.test(entry.id)||
   !['auto','main','more'].includes(entry.section)||seen.has(entry.id)||entry.id==='native')invalid()
  seen.add(entry.id)
 }
 return [...entries.map(entry=>({...entry})),...CLI_CATALOG.filter(row=>!seen.has(row.id)).map(({id})=>({id,section:'auto'}))]
}
export function preferences(config) {
 return {launchSettings:CLI_CATALOG.map(({id})=>launchSettings(config,id)),display:{entries:displayEntries(config)}}
}
export function connectionDisplay(config,items) {
 const states=new Map(items.map(item=>[item.id,item]))
 const entries=displayEntries(config)
 return {entries,items:entries.filter(entry=>states.has(entry.id)).map(({id,section})=>({id,
  section:section==='auto'?(states.get(id).status==='missing'?'more':'main'):section}))}
}
export function validatePreference(body) {
 if(!object(body)||typeof body.expectedRevision!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedRevision))invalid()
 const displayOnly=['move','reset-order'].includes(body.action)
 if(displayOnly?body.confirmReload!==undefined&&typeof body.confirmReload!=='boolean':body.confirmReload!==true)invalid()
 let keys=['action','expectedRevision','confirmReload']
 if(['set-launch','reset-launch','move'].includes(body.action)) {
  keys.push('harness')
  if(!cliDefinition(body.harness))invalid()
 }else if(body.action!=='reset-order')invalid()
 if(body.action==='set-launch') {
  keys.push('changes')
  const change=body.changes
  if(!object(change)||Object.keys(change).some(key=>!['argv','entryIndex','executable','cliEntry'].includes(key))||
   ['argv','executable','cliEntry'].filter(key=>Object.hasOwn(change,key)).length!==1)invalid()
  if(Object.hasOwn(change,'argv')) {
   if(!Array.isArray(change.argv)||!change.argv.length||change.argv.length>128||change.argv.some(value=>!text(value))||
    change.entryIndex!==undefined&&(!Number.isSafeInteger(change.entryIndex)||change.entryIndex<0||change.entryIndex>=change.argv.length))invalid()
  }else if(Object.hasOwn(change,'entryIndex')||!text(change.executable??change.cliEntry))invalid()
 }
 if(body.action==='move') {
  keys.push('section','beforeHarness')
  if(!['main','more'].includes(body.section)||!(body.beforeHarness===null||cliDefinition(body.beforeHarness))||body.beforeHarness===body.harness)invalid()
 }
 if(Object.keys(body).some(key=>!keys.includes(key)))invalid()
 return body
}
export function changedPreference(current,inherited,body) {
 const effective=mergeCliConfig(inherited,current)
 let next={...effective}
 if(body.action==='set-launch'||body.action==='reset-launch') {
  const view=launchSettings(effective,body.harness)
  const change=body.changes
  let argv,entryIndex
  if(body.action==='reset-launch')argv=[cliDefinition(body.harness).command]
  else if(change.argv) {argv=change.argv;entryIndex=change.entryIndex}
  else {
   argv=[...view.argv];entryIndex=view.entryIndex
   const index=Object.hasOwn(change,'executable')?0:entryIndex
   if(index===null)invalid()
   argv[index]=change.executable??change.cliEntry
  }
  next=withCliArgv(next,body.harness,argv)
  // A new complete argv or reset discards only the old entry-index hint.
  const entry={...next.cli[body.harness]}
  delete entry.entryIndex
  if(entryIndex!==undefined&&entryIndex!==null)entry.entryIndex=entryIndex
  next.cli={...next.cli,[body.harness]:entry}
 }else {
  let entries=[]
  if(body.action==='move') {
   entries=displayEntries(effective).filter(entry=>entry.id!==body.harness)
   const before=body.beforeHarness===null?-1:entries.findIndex(entry=>entry.id===body.beforeHarness)
   const moved={...displayEntries(effective).find(entry=>entry.id===body.harness),id:body.harness,section:body.section}
   if(before<0)entries.push(moved);else entries.splice(before,0,moved)
   if(entries.length>100)invalid()
  }
  next.cliDisplay={...inherited.cliDisplay,...current.cliDisplay,entries}
 }
 return next
}

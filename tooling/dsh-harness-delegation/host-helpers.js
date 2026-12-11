/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** DeepSeek Runtime-only policy and bounded-result helpers. */
import { isAbsolute, relative, join } from 'node:path'
import { normalizeCliConfig } from './cli-catalog.js'
export function resolveConfig(input,{profileDirectory}={}) {
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Expected plugin configuration')
 if(input.directory!==undefined&&input.argv!==undefined)return validateConfig(normalizeCliConfig(input))
 const config={...input}
 if(config.directory===undefined){
  if(typeof profileDirectory!=='string'||!isAbsolute(profileDirectory))throw new Error('An absolute current profile directory or explicit directory is required')
  config.directory=join(profileDirectory,'data','local-dsh-harness-delegation')
 }
 if(config.argv===undefined)config.argv=config.cli?.codex?.argv??['codex']
 return validateConfig(normalizeCliConfig(config))
}
export function validateConfig(config) {
 if(config.cli!==undefined) {
  if(!config.cli||typeof config.cli!=='object'||Array.isArray(config.cli))throw new Error('cli must be a configuration map')
  for(const [id,entry] of Object.entries(config.cli)) {
   if(!/^[a-z][a-z0-9-]*$/.test(id)||!entry||typeof entry!=='object'||Array.isArray(entry)||
    entry.enabled!==undefined&&typeof entry.enabled!=='boolean'||
    entry.argv!==undefined&&(!Array.isArray(entry.argv)||!entry.argv.length||entry.argv.some(x=>typeof x!=='string'||!x||/[\0\r\n]/.test(x))))throw new Error('Invalid CLI configuration or argv')
  }
 }
 if(config.cliDisplay!==undefined&&(!config.cliDisplay||typeof config.cliDisplay!=='object'||Array.isArray(config.cliDisplay)))throw new Error('Invalid CLI display preferences')
 for(const entry of Object.values(config.cli??{}))if(entry.entryIndex!==undefined&&
  (!Number.isSafeInteger(entry.entryIndex)||entry.entryIndex<0||!Array.isArray(entry.argv)||entry.entryIndex>=entry.argv.length))throw new Error('Invalid CLI entry index')
 if(config.windowsSandbox!==undefined&&!['strict','native-acl'].includes(config.windowsSandbox))throw new Error('windowsSandbox must be strict or native-acl')
 if(!config || typeof config.directory!=='string' || !isAbsolute(config.directory)) throw new Error('directory must be an absolute private state directory')
 if(!Array.isArray(config.argv)||config.argv.length===0||config.argv.some(x=>typeof x!=='string'||!x||/[\0\r\n]/.test(x))) throw new Error('argv must contain the configured Node/Codex executable and arguments')
 if(config.claudeArgv!==undefined&&(!Array.isArray(config.claudeArgv)||!config.claudeArgv.length||config.claudeArgv.some(x=>typeof x!=='string'||!x||/[\0\r\n]/.test(x))))throw new Error('claudeArgv must contain a Claude executable and optional launcher arguments')
 for(const key of ['graceMs','rpcTimeoutMs','maxFrameBytes','stderrMaxBytes','maxTaskChars','maxResultChars','maxOutputChars','maxListItems','maxWaitMs','toolTimeoutMs']) if(!Number.isSafeInteger(config[key])||config[key]<=0) throw new Error(`${key} must be a positive safe integer`)
 if(config.toolTimeoutMs<=config.maxWaitMs) throw new Error('toolTimeoutMs must exceed maxWaitMs')
 return config
}
export async function resolveParent(ctx,exec) {
 if(!exec.agent?.session) throw new Error('This tool requires a live DSH Agent')
 exec.signal?.throwIfAborted()
 const cwd=await ctx.workingDirectory.ensure(exec.agent,exec.signal)
 const policy=ctx.sandboxPolicy.resolve({session:exec.agent.session})
 if(policy.mode!=='read-only'&&policy.mode!=='workspace-write'&&policy.mode!=='danger-full-access') throw new Error('Unsupported DSH permission mode')
 if(policy.mode==='workspace-write') {
  const path=relative(policy.workspaceRoot,cwd)
  if(path==='..'||path.startsWith('../')||path.startsWith('..\\')||isAbsolute(path)) throw new Error('Current directory is outside the authorized workspace')
 }
 return {sessionId:exec.agent.session.id,cwd,permission:policy.mode==='read-only'?'read-only':'workspace-write'}
}
export function summarizeResult(value,maxChars,offset=0) {
 if(value===null||typeof value!=='object')return value
 if(Array.isArray(value))return value.map(item=>summarizeResult(item,maxChars,offset))
 const result=Object.fromEntries(Object.entries(value).map(([key,item])=>[key,key==='text'?item:summarizeResult(item,maxChars,offset)]))
 if(typeof result.text==='string') {
  const full=result.text
  result.text=full.slice(offset,offset+maxChars)
  result.textOffset=offset
  result.nextTextOffset=offset+maxChars<full.length?offset+maxChars:null
  result.totalTextChars=full.length
 }
 return result
}

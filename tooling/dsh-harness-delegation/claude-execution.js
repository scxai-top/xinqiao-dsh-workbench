/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { pathWithin, hasAcceptedConfinement } from './platform-runtime.js'
import { realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

const within = pathWithin
const quote = value => `'${value.replaceAll("'", "'\\''")}'`

export function normalizeClaudePolicy(policy, cwd, ceiling) {
 if (!policy || !['read-only','workspace-write','danger-full-access'].includes(policy.mode) ||
  typeof policy.workspaceRoot !== 'string' || !isAbsolute(policy.workspaceRoot) ||
  policy.workspaceRoot.includes('\0') || !within(resolve(policy.workspaceRoot), resolve(cwd)) ||
  (policy.additionalWritableRoots !== undefined && (!Array.isArray(policy.additionalWritableRoots) ||
   policy.additionalWritableRoots.some(root => typeof root !== 'string' || !isAbsolute(root) || root.includes('\0'))))) {
  throw Error('Claude requires a complete trusted DSH sandbox policy')
 }
 return {
  mode:ceiling === 'read-only' || policy.mode === 'read-only' ? 'read-only' : 'workspace-write',
  workspaceRoot:policy.workspaceRoot,
  ...(policy.additionalWritableRoots ? {additionalWritableRoots:[...policy.additionalWritableRoots]} : {}),
  ...(policy.sessionId ? {sessionId:policy.sessionId} : {}),
 }
}

export function validateClaudeBash(input) {
 const allowed = new Set(['command','description','timeout','run_in_background','dangerouslyDisableSandbox','restart'])
 if (!input || Object.keys(input).some(key => !allowed.has(key)) ||
  typeof input.command !== 'string' || !input.command.trim() || input.command.length > 65536 || input.command.includes('\0') ||
  (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 4000)) ||
  (input.timeout !== undefined && (!Number.isSafeInteger(input.timeout) || input.timeout < 1 || input.timeout > 120000)) ||
  (input.run_in_background !== undefined && input.run_in_background !== false) ||
  (input.dangerouslyDisableSandbox !== undefined && input.dangerouslyDisableSandbox !== false) ||
  (input.restart !== undefined && typeof input.restart !== 'boolean')) {
  throw Error('Unsupported Claude Bash input; background and unsandboxed execution are disabled')
 }
}

export function createClaudeExecution({ cwd, permission, policyFor, prepareShell, environment = process.env }) {
 if (typeof policyFor !== 'function' || typeof prepareShell !== 'function') throw Error('Claude execution requires the DSH sandbox')
 let workspace
 const policy = async signal => {
  signal?.throwIfAborted()
  const current = normalizeClaudePolicy(await policyFor(), cwd, permission)
  signal?.throwIfAborted()
  const root = await realpath(current.workspaceRoot)
  const directory = await realpath(cwd)
  if (!within(root, directory) || (workspace && workspace !== root)) throw Error('Claude workspace policy changed; reopen the session')
  workspace = root
  return current
 }
 return {
  policy,
  async validateWrite(input, signal) {
   const current = await policy(signal)
   if (current.mode !== 'workspace-write') throw Error('Claude file writes are disabled by the current DSH policy')
   if (typeof input?.file_path !== 'string' || !input.file_path || input.file_path.includes('\0')) throw Error('Invalid Claude file path')
   const target = resolve(cwd, input.file_path)
   let physical
   try { physical = await realpath(target) }
   catch (error) {
    if (error.code !== 'ENOENT') throw error
    // New nested paths resolve through their nearest existing parent.
    let parent = dirname(target), tail = target.slice(parent.length)
    for (;;) {
     try { physical = resolve(await realpath(parent), `.${tail}`); break }
     catch (error) {
      if (error.code !== 'ENOENT' || parent === dirname(parent)) throw error
      const next = dirname(parent); tail = parent.slice(next.length) + tail; parent = next
     }
    }
   }
   // Native restricted file tools are intentionally limited to cwd. Additional
   // DSH writable roots apply to confined Bash, not a second native file grant.
   if (!within(await realpath(cwd), physical)) throw Error('Claude file path is outside the restricted working directory')
   signal?.throwIfAborted()
  },
  async bash(input, signal) {
   validateClaudeBash(input)
   const current = await policy(signal)
   // No connection credentials or shell startup environment reach the command.
   const commandEnv={...environment}
   if(process.platform==='win32') {
    const unix=value=>value.replaceAll('\\','/').replace(/^([A-Za-z]):/,(_,drive)=>'/'+drive.toLowerCase())
    commandEnv.PATH=(environment.PATH||environment.Path||'').split(';').map(unix).join(':')
    commandEnv.HOME=unix(environment.HOME||environment.USERPROFILE||'')
    commandEnv.TMPDIR=unix(environment.TMPDIR||environment.TEMP||'')
   }
   const publicEnv = ['PATH','HOME','TMPDIR','LANG','TERM','SystemRoot'].flatMap(key =>
    typeof commandEnv[key] === 'string' && !/[\0\r\n]/.test(commandEnv[key]) ? [`${key}=${commandEnv[key]}`] : [])
   const original = ['/usr/bin/env','-i',...publicEnv,'/bin/bash','--noprofile','--norc','-c',input.command]
   const confined = await prepareShell(current, signal)
   signal?.throwIfAborted()
   if (!hasAcceptedConfinement(confined)) throw Error('DSH did not provide a fully enforced Claude command')
   // A pending approval cannot reuse a wrapper prepared for a wider policy.
   const latest = await policy(signal)
   if (JSON.stringify(latest) !== JSON.stringify(current)) throw Error('DSH policy changed while preparing the Claude command')
   // The native outer shell executes the DSH-returned argv in its private
   // launcher. Applying sandbox-exec again here is prohibited on macOS.
   return {...input, command:`exec ${original.map(quote).join(' ')}`}
  },
 }
}

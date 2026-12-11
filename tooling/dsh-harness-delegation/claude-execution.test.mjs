/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp,mkdir,rm,symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClaudeExecution,normalizeClaudePolicy,validateClaudeBash } from './claude-execution.js'

async function fixture(t) {
 const root=await mkdtemp(join(tmpdir(),'claude-execution-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const cwd=join(root,'workspace'),outside=join(root,'outside')
 await mkdir(cwd);await mkdir(outside);await symlink(outside,join(cwd,'escape'))
 let current={mode:'workspace-write',workspaceRoot:cwd,additionalWritableRoots:[outside],sessionId:'trusted'}
 const calls=[]
 const execution=createClaudeExecution({cwd,permission:'workspace-write',policyFor:()=>current,
  environment:{PATH:'/usr/bin:/bin',HOME:root,ANTHROPIC_AUTH_TOKEN:'synthetic-secret',BASH_ENV:'/unsafe'},
  prepareShell:async(policy,signal)=>{calls.push({policy,signal});return {enforcement:'full'}}})
 return {cwd,outside,calls,execution,set:policy=>{current=policy}}
}
test('every Bash gets the current complete policy and a quoted enforced argv without credentials',async t=>{
 const f=await fixture(t)
 const result=await f.execution.bash({command:'printf "%s" \'quoted\''})
 assert.equal(f.calls.length,1)
 assert.deepEqual(f.calls[0].policy.additionalWritableRoots,[f.outside])
 assert.equal(f.calls[0].policy.sessionId,'trusted')
 assert.match(result.command,/^exec '\/usr\/bin\/env' '-i'/)
 assert.equal(JSON.stringify(f.calls).includes('synthetic-secret'),false)
 assert.equal(result.command.includes('/unsafe'),false)
 f.set({mode:'read-only',workspaceRoot:f.cwd})
 await f.execution.bash({command:'node --test'})
 assert.equal(f.calls[1].policy.mode,'read-only')
 await assert.rejects(f.execution.validateWrite({file_path:'new.txt'}),/disabled/)
})
test('native file writes reject outside, symlink and missing nested paths escaping cwd',async t=>{
 const f=await fixture(t)
 await f.execution.validateWrite({file_path:'src/new.txt'})
 for(const file_path of [join(f.outside,'new.txt'),'escape/new.txt','../outside/nested/new.txt']) {
  await assert.rejects(f.execution.validateWrite({file_path}),/outside/)
 }
})
test('unsupported input and absent or partial sandbox never yield a naked command',async t=>{
 const f=await fixture(t)
 for(const input of [{command:'node --test',run_in_background:true},{command:'pwd',dangerouslyDisableSandbox:true},
  {command:'pwd',cwd:'/other'},{command:'pwd',restart:'true'},{command:'pwd',timeout:120001},{command:'\0'}]) {
  assert.throws(()=>validateClaudeBash(input),/Unsupported/)
 }
 assert.equal(f.calls.length,0)
 for(const result of [{argv:['/bin/bash'],enforcement:'partial'},undefined]) {
  const execution=createClaudeExecution({cwd:f.cwd,permission:'workspace-write',policyFor:()=>({mode:'workspace-write',workspaceRoot:f.cwd}),
   prepareShell:async()=>result})
  await assert.rejects(execution.bash({command:'pwd'}),/fully enforced/)
 }
 const unavailable=createClaudeExecution({cwd:f.cwd,permission:'workspace-write',policyFor:()=>({mode:'workspace-write',workspaceRoot:f.cwd}),
  prepareShell:async()=>{throw Error('runner unavailable')}})
 await assert.rejects(unavailable.bash({command:'pwd'}),/runner unavailable/)
})
test('policy narrowing during confinement, changed roots and cancellation reject stale wrappers',async t=>{
 const f=await fixture(t)
 let policy={mode:'workspace-write',workspaceRoot:f.cwd}
 const execution=createClaudeExecution({cwd:f.cwd,permission:'workspace-write',policyFor:()=>policy,
  prepareShell:async()=>{policy={...policy,mode:'read-only'};return {enforcement:'full'}}})
 await assert.rejects(execution.bash({command:'pwd'}),/policy changed/)
 const controller=new AbortController();controller.abort()
 await assert.rejects(f.execution.bash({command:'pwd'},controller.signal),{name:'AbortError'})
 assert.equal(f.calls.length,0)
 assert.throws(()=>normalizeClaudePolicy({mode:'workspace-write'},f.cwd,'workspace-write'),/complete trusted/)
 assert.equal(normalizeClaudePolicy({mode:'danger-full-access',workspaceRoot:f.cwd},f.cwd,'read-only').mode,'read-only')
})

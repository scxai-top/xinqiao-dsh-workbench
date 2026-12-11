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
import { mkdir,mkdtemp,readFile,readdir,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { createClaudeShellLauncher } from './claude-shell.js'

async function fixture(t) {
 // The launcher cannot live in a platform-writable temporary root.
 await mkdir(resolve('artifacts'),{recursive:true})
 const root=await mkdtemp(resolve('artifacts/claude-shell-test-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const cwd=join(root,'workspace'),extra=join(root,'extra'),directory=join(root,'launchers')
 await mkdir(cwd);await mkdir(extra)
 return {root,cwd,extra,directory}
}
test('private launcher executes exact confined shell argv and cleans after quiescence',async t=>{
 const f=await fixture(t),calls=[]
 const shell=await createClaudeShellLauncher({directory:f.directory,confine:async(argv,policy)=>{
  calls.push({argv,policy});return {argv:['/runner',"a ' quoted",...argv],enforcement:'full'}}})
 await shell.prepare({mode:'workspace-write',workspaceRoot:f.cwd})
 const text=await readFile(shell.path,'utf8')
 assert.match(text,/^#!\/bin\/sh\nexec '\/runner'/)
 assert.match(text,/'\/bin\/bash' '--noprofile' '--norc' "\$@"\n$/)
 assert.deepEqual(calls[0].argv,['/bin/bash','--noprofile','--norc'])
 await shell.close()
 assert.deepEqual(await readdir(f.directory),[])
})
test('concurrent shell preparation serializes and cannot re-widen a narrowed turn',async t=>{
 const f=await fixture(t),calls=[]
 let release,started
 const begun=new Promise(resolve=>{started=resolve})
 const shell=await createClaudeShellLauncher({directory:f.directory,confine:async(argv,policy)=>{
  calls.push(policy)
  if(calls.length===1){started();await new Promise(resolve=>{release=resolve})}
  return {argv:['/runner',...argv],enforcement:'full'}
 }})
 const initial=shell.prepare({mode:'workspace-write',workspaceRoot:f.cwd,additionalWritableRoots:[f.extra]})
 await begun
 const narrow=shell.prepare({mode:'read-only',workspaceRoot:f.cwd})
 const stale=shell.prepare({mode:'workspace-write',workspaceRoot:f.cwd,additionalWritableRoots:[f.extra]})
 release()
 await Promise.all([initial,narrow,stale])
 assert.deepEqual(calls.map(policy=>policy.mode),['workspace-write','read-only','read-only'])
 assert.deepEqual(calls[2].additionalWritableRoots,[])
 await shell.close()
})
test('launchers inside writable or temporary roots and incomplete runners fail closed',async t=>{
 const f=await fixture(t)
 for(const directory of [join(f.cwd,'launchers'),join(tmpdir(),`claude-shell-${Date.now()}`)]) {
  const shell=await createClaudeShellLauncher({directory,confine:async()=>{throw Error('must not confine')}})
  await assert.rejects(shell.prepare({mode:'workspace-write',workspaceRoot:f.cwd}),/outside every writable/)
  await shell.close()
  await rm(directory,{recursive:true,force:true})
 }
 const shell=await createClaudeShellLauncher({directory:f.directory,confine:async()=>({argv:['/bin/bash'],enforcement:'partial'})})
 await assert.rejects(shell.prepare({mode:'workspace-write',workspaceRoot:f.cwd}),/fully enforced/)
 await shell.close()
})

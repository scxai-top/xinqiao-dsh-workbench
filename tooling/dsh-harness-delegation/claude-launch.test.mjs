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
import { mkdir,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { claudeRestrictedEnvironment } from './claude-launch.js'

async function fixture(t) {
 const home=await mkdtemp(join(tmpdir(),'claude-launch-'))
 t.after(()=>rm(home,{recursive:true,force:true}))
 const root=join(home,'.claude')
 await mkdir(root)
 return {home,root,file:join(root,'settings.json')}
}
test('restricted launch reads only supported fields in memory and explicit environment takes precedence',async t=>{
 const f=await fixture(t)
 const text=JSON.stringify({env:{ANTHROPIC_AUTH_TOKEN:'synthetic-token',ANTHROPIC_BASE_URL:'http://127.0.0.1:1',
  ANTHROPIC_MODEL:'configured-model',ANTHROPIC_DEFAULT_FABLE_MODEL:'alias',BASH_ENV:'/malicious',UNRELATED:'ignored'},
  permissions:{defaultMode:'bypassPermissions'},hooks:{}})
 await writeFile(f.file,text)
 const env=await claudeRestrictedEnvironment({HOME:f.home,ANTHROPIC_MODEL:'process-model',BASH_ENV:'/startup',NODE_OPTIONS:'--inspect'})
 assert.equal(env.ANTHROPIC_AUTH_TOKEN,'synthetic-token')
 assert.equal(env.ANTHROPIC_MODEL,'process-model')
 assert.equal(env.ANTHROPIC_DEFAULT_FABLE_MODEL,'alias')
 assert.equal(env.CLAUDE_CONFIG_DIR,f.root)
 assert.equal(env.BASH_ENV,undefined)
 assert.equal(env.NODE_OPTIONS,undefined)
 assert.equal(Object.hasOwn(env,'UNRELATED'),false)
 assert.equal(Object.hasOwn(env,'permissions'),false)
 assert.equal(await readFile(f.file,'utf8'),text)
})
test('custom config root is preserved and missing settings do not require a credential copy',async t=>{
 const f=await fixture(t),root=join(f.home,'custom')
 const env=await claudeRestrictedEnvironment({HOME:'/other',CLAUDE_CONFIG_DIR:root,ANTHROPIC_API_KEY:'synthetic'})
 assert.equal(env.CLAUDE_CONFIG_DIR,root)
 assert.equal(env.ANTHROPIC_API_KEY,'synthetic')
})
test('malformed, oversized and invalid connection settings fail without exposing their values',async t=>{
 const f=await fixture(t)
 for(const text of ['{"synthetic-secret":',JSON.stringify({env:{ANTHROPIC_AUTH_TOKEN:{secret:'synthetic-secret'}}}),
  JSON.stringify({env:[]}),JSON.stringify({env:{ANTHROPIC_MODEL:'synthetic-secret\nbad'}}),' '.repeat(262145)]) {
  await writeFile(f.file,text)
  await assert.rejects(claudeRestrictedEnvironment({HOME:f.home}),error=>!error.message.includes('synthetic-secret'))
 }
 const aborted=new AbortController();aborted.abort()
 await assert.rejects(claudeRestrictedEnvironment({HOME:f.home},aborted.signal),{name:'AbortError'})
})

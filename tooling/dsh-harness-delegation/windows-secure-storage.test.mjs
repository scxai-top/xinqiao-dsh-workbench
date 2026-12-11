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
import { mkdtemp,rm,readFile,readdir,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createSub2apiKeychain } from './sub2api-keychain.js'
import { createWindowsSecureStorage,DPAPI_SCRIPT } from './windows-secure-storage.js'
const account='a'.repeat(64)
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'dpapi 中文 '));t.after(()=>rm(root,{recursive:true,force:true}));return root}
test('Windows credential routing uses scoped DPAPI ciphertext only, reads back and clears without plaintext files',async t=>{
 const directory=await fixture(t),memory=new Map(),calls=[],secret={token:'synthetic-only-测试'}
 const crypt=async request=>{calls.push(request);if(request.operation==='protect'){const cipher=createHash('sha256').update(request.data).digest('base64');memory.set(cipher,request.data);return cipher}return memory.get(request.data)}
 const store=createSub2apiKeychain(directory,{platform:'win32',secureDirectory:directory,crypt})
 assert.equal(await store.read(),null);await store.write(secret);assert.deepEqual(await store.read(),secret)
 const files=await readdir(directory);assert.equal(files.length,1);assert.match(files[0],/\.dpapi$/)
 assert.ok(!(await readFile(join(directory,files[0]),'utf8')).includes(secret.token))
 assert.match(calls[0].entropy,/dsh-harness-delegation\/sub2api\/[a-f0-9]{64}$/)
 await store.clear();assert.equal(await store.read(),null)
})
test('DPAPI errors/corrupt ciphertext never trigger plaintext fallback or expose secrets',async t=>{
 const directory=await fixture(t),store=createWindowsSecureStorage(directory,account,{crypt:async()=>{throw Error('synthetic-secret')}})
 await assert.rejects(store.write({token:'synthetic-secret'}),error=>error.sub2apiCode==='secure-storage-unavailable'&&!error.message.includes('synthetic-secret'))
 assert.deepEqual(await readdir(directory),[])
 await writeFile(join(directory,account+'.dpapi'),'not ciphertext!')
 await assert.rejects(store.read(),{sub2apiCode:'secure-storage-unavailable'})
 assert.match(DPAPI_SCRIPT,/DataProtectionScope\]::CurrentUser/);assert.match(DPAPI_SCRIPT,/OpenStandardInput/)
})
test('actual Windows DPAPI round-trip with synthetic data only', {skip:process.platform!=='win32',timeout:120000},async t=>{
 const directory=await fixture(t),store=createWindowsSecureStorage(directory,account),secret={token:'synthetic-dsh-test-中文'}
 await store.write(secret);assert.deepEqual(await store.read(),secret);await store.clear();assert.equal(await store.read(),null)
})

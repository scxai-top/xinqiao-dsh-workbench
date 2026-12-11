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
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {createGithubPluginUpdateProvider,githubToken,GITHUB_PROJECT} from './github-updates.js'
const bytes=Buffer.from('synthetic archive bytes'),sha=createHash('sha256').update(bytes).digest('hex')
const tag='v0.1.9-preview.56',base=`https://api.github.com/repos/${GITHUB_PROJECT}/releases`
const release=(target='windows-x64')=>({id:56,tag_name:tag,draft:false,prerelease:false,body:'Release notes',assets:[{id:777,name:`local-dsh-harness-delegation-0.1.9-preview.56-${target}.tgz`,size:bytes.length,digest:`sha256:${sha}`}]})
const signal=()=>new AbortController().signal

test('public GitHub source selects exact platform, no credential read until required, and downloaded bytes match digest',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'github source '));t.after(()=>rm(directory,{recursive:true,force:true}))
 for(const [platform,arch,target] of [['darwin','arm64','macos-arm64'],['win32','x64','windows-x64'],['win32','arm64','windows-arm64']]){
  let authReads=0;const calls=[]
  const provider=createGithubPluginUpdateProvider({platform,arch,token:async()=>{authReads++;throw Error('must not read')},fetch:async(url,options)=>{calls.push([url,options]);return url.endsWith('/latest')?Response.json(release(target)):new Response(bytes)}})
  const found=await provider.check({signal:signal()});assert.equal(found.version,'0.1.9-preview.56');assert.equal(found.platform,platform);assert.equal(authReads,0)
  const file=join(directory,target+'.tgz');await provider.download({release:found,destination:file,signal:signal()});assert.deepEqual(await readFile(file),bytes)
  assert.equal(calls[0][0],base+'/latest');assert.equal(calls[1][0],base+'/assets/777');assert.ok(!JSON.stringify(provider.source).includes('token'))
 }
})
test('private release uses local gh auth and never forwards token onto GitHub asset CDN redirects',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'private github '));t.after(()=>rm(directory,{recursive:true,force:true}));const calls=[]
 const provider=createGithubPluginUpdateProvider({platform:'win32',arch:'x64',token:async()=> 'synthetic-secret',fetch:async(url,options)=>{
  calls.push([url,options]);if(url.endsWith('/latest'))return options.headers.Authorization?Response.json(release()):new Response(null,{status:404})
  if(url===base+'/assets/777')return new Response(null,{status:302,headers:{location:'https://release-assets.githubusercontent.com/signed?test=1'}})
  assert.equal(options.headers.Authorization,undefined);return new Response(bytes)
 }})
 const found=await provider.check({signal:signal()});assert.equal(calls[1][1].headers.Authorization,'Bearer synthetic-secret')
 await provider.download({release:found,destination:join(directory,'archive.tgz'),signal:signal()})
 assert.equal(calls[2][1].headers.Authorization,'Bearer synthetic-secret');assert.equal(calls[3][1].headers.Authorization,undefined)
 assert.doesNotMatch(JSON.stringify(found),/secret|token|signed/)
})
test('missing auth, access denied, mismatched platform, draft, bad digest and unrelated tags are explicit failures',async()=>{
 assert.throws(()=>createGithubPluginUpdateProvider({platform:'linux',arch:'x64'}),{managementCode:'unsupported-platform'})
 const provider=createGithubPluginUpdateProvider({platform:'win32',arch:'x64',fetch:async()=>new Response(null,{status:404}),token:async()=>{throw Object.assign(Error('auth'),{managementCode:'github-auth-required'})}})
 await assert.rejects(provider.check({signal:signal()}),{managementCode:'github-auth-required'})
 for(const [data,code] of [[{...release(),draft:true},'release-invalid'],[{...release(),prerelease:true},'release-invalid'],[{...release(),tag_name:'organization-v1.0.0'},'release-invalid'],[release('macos-arm64'),'github-platform-missing'],[{...release(),assets:[{...release().assets[0],digest:'md5:invalid'}]},'release-invalid']]){
  const p=createGithubPluginUpdateProvider({platform:'win32',arch:'x64',fetch:async()=>Response.json(data)})
  await assert.rejects(p.check({signal:signal()}),{managementCode:code})
 }
 const denied=createGithubPluginUpdateProvider({platform:'win32',arch:'x64',fetch:async()=>new Response(null,{status:403}),token:async()=> 'secret'})
 await assert.rejects(denied.check({signal:signal()}),{managementCode:'github-access-denied'})
})
test('download rejects unapproved redirects, digest mismatch, and forged release identity before installation',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'github download '));t.after(()=>rm(directory,{recursive:true,force:true}))
 for(const type of ['redirect','corrupt']){
  const p=createGithubPluginUpdateProvider({platform:'win32',arch:'x64',fetch:async url=>url.endsWith('/latest')?Response.json(release()):type==='redirect'?new Response(null,{status:302,headers:{location:'https://evil.invalid/archive'}}):new Response(Buffer.alloc(bytes.length))})
  const found=await p.check({signal:signal()})
  await assert.rejects(p.download({release:found,destination:join(directory,type+'.tgz'),signal:signal()}),{managementCode:type==='redirect'?'release-invalid':'integrity'})
  await assert.rejects(p.download({release:{...found,sha256:'0'.repeat(64)},destination:join(directory,'forged.tgz'),signal:signal()}),{managementCode:'release-invalid'})
 }
})
test('gh credential lookup returns secrets only to caller, supports explicit environment, bounds failures and never runs a shell',async()=>{
 const calls=[]
 const execute=(command,args,options,callback)=>{calls.push({command,args,options});callback(null,'synthetic-only-token\n')}
 assert.equal(await githubToken({env:{},execute,resolveExecutable:async()=>'/trusted/gh'}),'synthetic-only-token')
 assert.deepEqual(calls[0].args,['auth','token','--hostname','github.com']);assert.equal(calls[0].options.shell,undefined);assert.equal(calls[0].options.timeout,7000)
 assert.equal(await githubToken({env:{DSH_GITHUB_TOKEN:'explicit-token'},execute:()=>{throw Error('must not run')}}),'explicit-token')
 await assert.rejects(githubToken({env:{DSH_GITHUB_TOKEN:'bad\ntoken'}}),{managementCode:'github-auth-required'})
 await assert.rejects(githubToken({env:{},execute:(c,a,o,cb)=>cb(Error('secret diagnostic'))}),error=>error.managementCode==='github-auth-required'&&!error.message.includes('secret'))
})

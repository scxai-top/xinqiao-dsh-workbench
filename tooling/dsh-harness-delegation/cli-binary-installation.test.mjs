/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Synthetic release metadata and local tar fixtures: no external CLI downloads. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm,access,realpath} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {CLI_CATALOG} from './cli-catalog.js'
import {archiveTool} from './platform-runtime.js'
import {cliBinaryInstallations} from './cli-binary-installation.js'
const version='1.2.3',cursorVersion='2026.12.11-abcdef',bytes=Buffer.from('synthetic native entry')
async function fixture(t,files){
 const root=await realpath(await mkdtemp(join(tmpdir(),'binary 中文 ')));t.after(()=>rm(root,{recursive:true,force:true}))
 const payload=join(root,'source');await mkdir(payload)
 for(const name of files){await mkdir(dirname(join(payload,name)),{recursive:true});await writeFile(join(payload,name),bytes)}
 const tar=join(root,'fixture.tgz');await writeFile(tar,execFileSync(process.platform==='win32'?'tar.exe':'tar',['-czf','-','.'],{cwd:payload,env:{...process.env,COPYFILE_DISABLE:'1'}}))
 const archive=await readFile(tar),hash=createHash('sha256').update(archive).digest('hex')
 const directory=join(root,'candidate');await mkdir(directory)
 return {root,archive,hash,directory}
}
const definitions=CLI_CATALOG.filter(row=>row.installation.kind==='binary')
for(const row of definitions)for(const [platform,arch] of [['darwin','arm64'],['win32','x64'],['win32','arm64']]){
 test(`${row.id}: offline native install/restore ${platform}/${arch}`,{skip:process.platform==='win32'&&platform!=='win32'},async t=>{
  const d=row.installation,supported=!d.installPlatforms||d.installPlatforms.includes(`${platform}-${arch}`)
  const name=(row.id==='cursor-cli'?'agent':row.id==='antigravity'?'agy':d.binaryEntries[0])+(platform==='win32'?'.exe':'')
  const f=await fixture(t,['vendor/bin/'+name]),requests=[]
  const url=d.binarySource==='devin'?'https://static.devin.ai/cli/1.2.3/fixture.tgz':d.binarySource==='qoder-cn'?'https://static.qoder.com.cn/qoder-cli-cn/1.2.3/fixture.tgz':d.binarySource==='kiro'?'https://prod.download.cli.kiro.dev/stable/1.2.3/fixture.tgz':'https://storage.googleapis.com/antigravity-public/antigravity-cli/1.2.3/fixture.tgz'
  const provider=cliBinaryInstallations({platform,arch,getArchiveTool:()=>archiveTool(),fetch:async target=>{
   requests.push(target)
   if(target==='https://static.devin.ai/cli/current/manifest.json')return Response.json({version,platforms:{[`${arch==='arm64'?'aarch64':'x86_64'}-${platform==='darwin'?'apple-darwin':'pc-windows'}`]:{url,sha256:f.hash}}})
   if(target==='https://static.qoder.com.cn/qoder-cli-cn/channels/manifest.json')return Response.json({latest:version,files:[{os:platform==='win32'?'windows':platform,arch:arch==='x64'?'amd64':arch,url,sha256:f.hash}]})
   if(target==='https://prod.download.cli.kiro.dev/stable/latest/manifest.json')return Response.json({version,packages:[{os:'macos',architecture:'universal',variant:'standalone',fileType:'tarGz',download:url,sha256:f.hash}]})
   if(target.startsWith('https://antigravity-cli-auto-updater-'))return Response.json({version,url,sha256:f.hash})
   if(target==='https://cursor.com/install')return new Response(`archive=https://downloads.cursor.com/lab/${cursorVersion}/`)
   return new Response(f.archive)
  }})
  if(!supported){await assert.rejects(provider.latest(d),{managementCode:'unsupported-platform'});assert.equal(requests.length,0);return}
  const selected=await provider.latest(d)
  assert.equal(selected,row.id==='cursor-cli'?cursorVersion:version)
  const argv=await provider.install(d,selected,f.directory)
  assert.ok(argv[0].endsWith(name));assert.deepEqual(await readFile(argv[0]),bytes)
  assert.deepEqual(await provider.entry(f.directory,d),argv)
  await assert.rejects(access(join(f.directory,'download.archive')))
 })
}
test('native archive with equally ranked duplicate executable names is rejected rather than guessed',{skip:process.platform==='win32'},async t=>{
 const d=CLI_CATALOG.find(row=>row.id==='devin').installation
 const f=await fixture(t,['one/devin','two/devin'])
 const provider=cliBinaryInstallations({platform:'darwin',arch:'arm64',fetch:async url=>url.endsWith('manifest.json')?Response.json({version,platforms:{'aarch64-apple-darwin':{url:'https://static.devin.ai/cli/1.2.3/pkg.tgz',sha256:f.hash}}}):new Response(f.archive)})
 await provider.latest(d)
 await assert.rejects(provider.install(d,version,f.directory),{managementCode:'archive-ambiguous'})
})
test('native checksum mismatch stops before extracting executable',{skip:process.platform==='win32'},async t=>{
 const d=CLI_CATALOG.find(row=>row.id==='qoder-cn').installation,f=await fixture(t,['qoderclicn'])
 const provider=cliBinaryInstallations({platform:'darwin',arch:'arm64',fetch:async url=>url.endsWith('manifest.json')?Response.json({latest:version,files:[{os:'darwin',arch:'arm64',url:'https://static.qoder.com.cn/qoder-cli-cn/1.2.3/pkg.tgz',sha256:'0'.repeat(64)}]}):new Response(f.archive)})
 await provider.latest(d);await assert.rejects(provider.install(d,version,f.directory),{managementCode:'checksum-mismatch'})
 await assert.rejects(access(join(f.directory,'payload')))
})

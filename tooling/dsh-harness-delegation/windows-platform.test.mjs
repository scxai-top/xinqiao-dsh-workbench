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
import { mkdir, mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pathWithin,resolveCliLaunch,resolveWindowsBash,acceptConfinement,hasAcceptedConfinement,archiveTool,executeArchive } from './platform-runtime.js'
import { createClaudeShellLauncher } from './claude-shell.js'
import { createTrustedCliExecution } from './workbench-driver/trusted-execution.mjs'
import { packagePlugin } from './package-plugin.mjs'
const acl=argv=>({argv:['C:\\DSH\\windows-acl-run.exe','--',...argv],enforcement:'partial',runnerFailureRules:[{fatalSignatures:['windows-acl-run: ']}]})
const profileContext={packageManager:{command:'C:\\DSH\\DeepSeek Harness.exe',env:{ELECTRON_RUN_AS_NODE:'1'}}}
const subprocess={async resolveExecutable(value){return value==='codex'?'C:\\工具 中文\\npm\\codex.cmd':value}}

test('Windows path containment rejects parent traversal, sibling prefixes, other drives and UNC shares',()=>{
 const paths=path.win32
 assert.equal(pathWithin('C:\\work','C:\\work\\中文 space\\file',paths),true)
 for(const target of ['C:\\work-old\\file','C:\\work\\..\\secret','D:\\work\\file','\\\\server\\share\\file'])assert.equal(pathWithin('C:\\work',target,paths),false,target)
 assert.equal(pathWithin('C:\\Work','c:\\work\\file',paths),true)
})
test('Windows npm shim resolves manifest JS bin, preserves spaces, hostile arguments and Electron environment without a shell',async()=>{
 const args=['codex','a & echo NOT_EXECUTED','%PATH%','"quoted"']
 const result=await resolveCliLaunch({argv:args,command:'codex',packageName:'@openai/codex',platform:'win32',subprocess,profileContext,
  fileExists:async()=>true,readJson:async()=>({name:'@openai/codex',bin:{codex:'bin/codex.js'}})})
 assert.deepEqual(result.argv,[profileContext.packageManager.command,'C:\\工具 中文\\npm\\node_modules\\@openai\\codex\\bin\\codex.js',...args.slice(1)])
 assert.deepEqual(result.env,{ELECTRON_RUN_AS_NODE:'1'})
})
test('Windows exe launches directly, JS uses explicit node, unknown/traversing shell shims fail',async()=>{
 const base={subprocess,platform:'win32',profileContext}
 assert.deepEqual((await resolveCliLaunch({...base,argv:['C:\\工具\\codex.exe','x']})).argv,['C:\\工具\\codex.exe','x'])
 assert.deepEqual((await resolveCliLaunch({...base,argv:['C:\\工具\\cli.js','x']})).argv,[profileContext.packageManager.command,'C:\\工具\\cli.js','x'])
 await assert.rejects(resolveCliLaunch({...base,argv:['unknown.cmd']}),/shell shims/)
 await assert.rejects(resolveCliLaunch({...base,argv:['codex'],command:'codex',packageName:'@openai/codex',fileExists:async()=>true,
  readJson:async()=>({name:'@openai/codex',bin:'../../outside.js'})}),/Cannot resolve/)
})
test('Git Bash respects explicit absolute paths and does not silently fallback when the override is broken',async()=>{
 const bash='C:\\Program Files\\Git\\bin\\bash.exe'
 assert.equal(await resolveWindowsBash({env:{ProgramFiles:'C:\\Program Files'},fileExists:async file=>file===bash}),bash)
 await assert.rejects(resolveWindowsBash({env:{CLAUDE_CODE_GIT_BASH_PATH:'relative.exe',ProgramFiles:'C:\\Program Files'},fileExists:async()=>true}),/requires Git/)
})
test('partial confinement is never silently elevated: only explicit Windows native ACL opt-in is accepted',()=>{
 for(const options of [{},{platform:'win32'},{platform:'darwin',windowsSandbox:'native-acl'}])assert.equal(acceptConfinement(acl(['cli.exe']),options),false)
 const wrapped=acl(['cli.exe']);let warned=false
 assert.equal(acceptConfinement(wrapped,{platform:'win32',windowsSandbox:'native-acl',warn:()=>{warned=true}}),true)
 assert.equal(warned,true);assert.equal(wrapped.enforcement,'partial');assert.equal(hasAcceptedConfinement(wrapped),true)
 assert.equal(hasAcceptedConfinement({...wrapped}),false)
 assert.equal(acceptConfinement({...wrapped,runnerFailureRules:[]},{platform:'win32',windowsSandbox:'native-acl'}),false)
})
test('Windows Claude confines whole native process, uses no POSIX launcher and cannot continue after a policy change',async()=>{
 const calls=[],policy={workspaceRoot:'C:\\work',mode:'workspace-write'},confine=async(argv,p)=>{calls.push({argv,p});return acl(argv)}
 const options={platform:'win32',directory:'C:\\private',bash:'C:\\Git\\bin\\bash.exe',confine}
 const strict=await createClaudeShellLauncher(options)
 await assert.rejects(strict.prepare(policy),/sandbox unavailable/)
 const shell=await createClaudeShellLauncher({...options,windowsSandbox:'native-acl'})
 const result=await shell.prepare(policy)
 assert.equal(result.enforcement,'partial');assert.equal(hasAcceptedConfinement(result),true)
 assert.deepEqual(await shell.confineProcess(['C:\\Claude\\claude.exe','a & b']),acl(['C:\\Claude\\claude.exe','a & b']).argv)
 await assert.rejects(shell.prepare({...policy,mode:'read-only'}),/policy changed/)
 await shell.close();await assert.rejects(shell.confineProcess(['cli']),/not prepared/)
})
test('Windows trusted adapters retain real confinement and spawn argv instead of /bin/sh launchers',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'windows trusted 中文 '));t.after(()=>rm(root,{recursive:true,force:true}))
 const cwd=path.join(root,'work');await mkdir(cwd)
 const options={platform:'win32',sandboxPolicy:{resolve:()=>({mode:'workspace-write',workspaceRoot:cwd})},sandbox:{confine:async argv=>acl(argv)},subprocess,profileContext}
 const input={session:{id:'session'},cwd,argv:['C:\\cli.exe']}
 await assert.rejects(createTrustedCliExecution(options).prepare(input),/confinement/)
 const prepared=await createTrustedCliExecution({...options,windowsSandbox:'native-acl'}).prepare(input)
 assert.equal(prepared.enforcement,'partial');assert.equal(hasAcceptedConfinement(prepared),true)
 assert.deepEqual(prepared.launchArgv,acl(input.argv).argv)
 await assert.rejects(prepared.launcher(),/confined argv directly/);await prepared.close()
})
test('Windows release metadata is real and platform-specific for both architectures; never bundles organization',async t=>{
 const root=fileURLToPath(new URL('./',import.meta.url))
 const parent=await mkdtemp(path.join(tmpdir(),'windows-package 中文 '));t.after(()=>rm(parent,{recursive:true,force:true}))
 for(const arch of ['x64','arm64']){
  const output=path.join(parent,'release '+arch),target='windows-'+arch
  const release=await packagePlugin({root,output,target})
  const main=JSON.parse(await readFile(path.join(output,'package/package.json')))
  const component=JSON.parse(await readFile(path.join(output,'package/packages/dsh-feature-remote-connections/package.json')))
  assert.ok(release.archive.endsWith('-'+target+'.tgz'))
  for(const manifest of [main,component]){assert.deepEqual(manifest.os,['win32']);assert.deepEqual(manifest.cpu,[arch]);assert.deepEqual(manifest.dsh.bundle.platforms,['win32'])}
  assert.equal(main.localRelease.acceptance,'pending-user-windows-acceptance')
  assert.equal(release.files.some(file=>/organization|\.node$|\.dylib$|\.so$/u.test(file)),false)
  assert.ok(release.files.includes('WINDOWS.md'));assert.ok(release.files.includes('windows-secure-storage.js'))
 }
 await assert.rejects(packagePlugin({root,output:path.join(parent,'bad'),target:'linux-x64'}),/Unsupported release target/)
})

test('Windows archive tools use native System32 tar with a minimal environment, never POSIX PATH or secrets',()=>{
 const tool=archiveTool({platform:'win32',env:{SystemRoot:'C:\\Windows',TEMP:'C:\\Temp',SECRET_TOKEN:'never-export'}})
 assert.equal(tool.command,'C:\\Windows\\System32\\tar.exe')
 assert.equal(tool.env.PATH,'C:\\Windows\\System32');assert.equal(Object.hasOwn(tool.env,'SECRET_TOKEN'),false)
})

test('pinned real Qwen SDK Query accepts DSH process transport and preserves native stdio without a shebang launcher',async t=>{
 const {adapterTestSdkLoader}=await import('./workbench-driver/optional-sdk.mjs')
 const {createQwenCodeBackend}=await import('./workbench-driver/adapters/qwen-code/backend.mjs')
 const {setup,callbacks}=await import('./workbench-driver/adapters/qwen-code/test-support.mjs')
 const {spawn}=await import('node:child_process')
 const {once}=await import('node:events')
 const h=await setup(t),prepare=h.execution.prepare.bind(h.execution)
 h.execution.prepare=async input=>({...await prepare(input),launchArgv:[process.execPath,fileURLToPath(new URL('./workbench-driver/adapters/qwen-code/fixtures/native-child.mjs',import.meta.url))],
  spawnNative(spec){const child=spawn(spec.argv[0],spec.argv.slice(1),{cwd:spec.cwd,env:{...process.env,...spec.env},stdio:['pipe','pipe','pipe'],signal:spec.signal});child.on('error',()=>{});const done=new Promise(resolve=>child.once('close',(exitCode,signal)=>resolve({exitCode,signal})));return {stdin:child.stdin,stdout:child.stdout,done,terminate:()=>child.kill(),waitForExit:async()=>{await done;return true}}},
  async launcher(){throw Error('A POSIX launcher must not be used')}})
 const backend=createQwenCodeBackend({execution:h.execution,environment:h.environment,loadSdk:adapterTestSdkLoader(),timeoutMs:10000})
 const handle=await backend.open(h.input)
 t.after(()=>handle.close())
 const first=callbacks('windows-direct-argv')
 assert.equal((await handle.run(first)).status,'completed')
 assert.deepEqual(first.events,[['text','native:windows-direct-argv']])
 await handle.close()
})

test('archive subprocess receives bytes and stdin EOF without a Unicode pathname in argv',async()=>{
 const input=Buffer.from('synthetic tar input 中文')
 const {stdout}=await executeArchive(process.execPath,['-e',"process.stdin.pipe(process.stdout)"],{input,encoding:'utf8',timeout:5000})
 assert.equal(stdout,input.toString())
})

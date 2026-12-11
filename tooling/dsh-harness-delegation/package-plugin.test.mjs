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
import {cp,mkdtemp,readFile,rm,mkdir,writeFile,readdir,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import vm from 'node:vm'
import {packagePlugin} from './package-plugin.mjs'
import {name as featureName} from './packages/dsh-feature-remote-connections/index.js'

const sourceRoot=fileURLToPath(new URL('./',import.meta.url))
const sourceManifest=JSON.parse(await readFile(join(sourceRoot,'package.json'),'utf8'))
const testVersion='0.0.0-test.0'

async function packagingFixture(parent) {
 // Exercise the full allowlist and archive checks without creating a preview.39 release archive.
 const root=join(parent,'source fixture')
 await mkdir(root)
 await writeFile(join(root,'package.json'),JSON.stringify({...sourceManifest,version:testVersion}))
 for(const file of sourceManifest.files.filter(file=>!file.includes('*'))){
  assert.ok(!file.startsWith('/')&&!file.split('/').includes('..'),`unsafe fixture path: ${file}`)
  await mkdir(dirname(join(root,file)),{recursive:true})
  await cp(join(sourceRoot,file),join(root,file),{verbatimSymlinks:true})
 }
 await cp(join(sourceRoot,'locale'),join(root,'locale'),{recursive:true,verbatimSymlinks:true})
 for(const directory of ['adapter-dependencies','workbench-client']){
  await symlink(join(sourceRoot,directory),join(root,directory),'dir')
 }
 return root
}

test('release archive is allowlisted, extracted and imported from a path with spaces and Unicode',async t=>{
 const parent=await mkdtemp(join(tmpdir(),'dsh package 中文 '));const output=join(parent,'release output');t.after(()=>rm(parent,{recursive:true,force:true}))
 const root=await packagingFixture(parent)
 const result=await packagePlugin({root,output})
 assert.equal(result.entryImported,true);assert.ok(result.files.includes('index.js'));assert.ok(result.files.includes('core-reservations.js'));assert.ok(result.files.includes('MACOS.md'))
 assert.equal(result.files.some(x=>x.split('/').some(part=>part.startsWith('._'))),false)
 for(const file of [
  'LICENSE','NOTICE','COPYRIGHT.md','GNU-GPL-3.0.txt','THIRD-PARTY-NOTICES.txt','CLI-BRAND-LICENSE.txt',
  'feature-host.js','workbench-http.js','workbench-host/index.js','workbench-host/controller.js','workbench-host/composition.js',
  'workbench-host/preset-registry.js','workbench-host/registry.js','workbench-host/file-changes.js',
  'workbench-driver/codex-plugin.mjs','workbench-driver/codex-backend.mjs',
  'workbench-driver/codex-session-import.mjs','workbench-driver/codex-import-binding.mjs',
  'workbench-driver/harness-session-import.mjs','session-import-id.mjs',
  'workbench-driver/claude-plugin.mjs','workbench-driver/claude-backend.mjs','workbench-driver/native-usage.mjs','workbench-driver/claude-session-import.mjs','workbench-driver/permissions.mjs',
  'workbench-driver/index.mjs','workbench-driver/inbox.mjs','workbench-driver/interactions.mjs','workbench-driver/protocol.mjs',
  'cli-catalog.js','cli-brands.json','CLI-BRAND-LICENSE.txt','cli-preferences.js','cli-display-store.js','installation-version.js','installation-sources.js',
  'general-settings.js','plugin-updates.js','sub2api-mcp.js','sub2api-keychain.js','workbench-host/idle-release.js','workbench-driver/idle-lifecycle.mjs',
  'usage-statistics.mjs','usage-source-io.mjs','usage-costs.mjs','usage-lifetime.mjs',
  'workbench-driver/native-reference.mjs','workbench-driver/optional-sdk.mjs','workbench-driver/trusted-execution.mjs','workbench-driver/preflight.mjs',
  'node_modules/@local/dsh-harness-workbench-client/package.json',
  'node_modules/@local/dsh-harness-workbench-client/index.js',
  'node_modules/@local/dsh-harness-workbench-client/client.js',
 ]) assert.ok(result.files.includes(file),`Missing production workbench module: ${file}`)
 assert.equal(result.files.some(x=>/^(data|tests)\//.test(x)||/\.test\./.test(x)),false)
 assert.equal(result.files.some(x=>/^(experiments|workbench-driver\/(?:fixture|deterministic-fixture|installed-probe|run-installed))/.test(x)),false)
 const digest=createHash('sha256').update(await readFile(result.archive)).digest('hex');assert.equal(result.sha256,digest)
 assert.equal((await readFile(join(output,'SHA256SUMS'),'utf8')).trim(),`${digest}  ${result.archive.split('/').at(-1)}`)
 const manifest=JSON.parse(await readFile(join(output,'package/package.json'),'utf8'));assert.equal(manifest.name,'@local/dsh-harness-delegation');assert.equal(manifest.version,testVersion);assert.deepEqual(manifest.os,['darwin']);assert.deepEqual(manifest.cpu,['arm64'])
 assert.deepEqual(manifest.author,{name:'单蔡鑫',email:'3239004397@qq.com'})
 assert.equal(manifest.dshAttribution.productName,'鑫桥 · DSH 委派工作台')
 assert.equal(manifest.license,'SEE LICENSE IN COPYRIGHT.md')
 const notice=await readFile(join(output,'package/NOTICE'),'utf8');assert.match(notice,/Copyright 2026 单蔡鑫/);assert.match(notice,/https:\/\/github.com\/scxai-top\/deepseek-harness-delegation/)
 for(const file of ['LICENSE','NOTICE','COPYRIGHT.md','GNU-GPL-3.0.txt'])assert.equal(await readFile(join(output,'package',file),'utf8'),await readFile(join(sourceRoot,file),'utf8'))
 const patch=await readFile(join(output,'package/cordis.patch.yml'),'utf8');assert.doesNotMatch(patch,/[A-Z]:[\/\\]|\/Users\//)
 assert.match(patch,/id: local-dsh-harness-workbench-client/)
 assert.match(patch,/id: local-dsh-harness-codex-driver/)
 assert.match(patch,/id: local-dsh-harness-claude-driver/)
 assert.match(patch,/id: local-dsh-harness-codex-preset\s+name: '@deepseek-ai\/dsh-agent-preset'\s+config:\s+id: local-harness\/codex\s+name: Codex\s+plugins: \[\]/)
 assert.match(patch,/id: local-dsh-harness-claude-preset\s+name: '@deepseek-ai\/dsh-agent-preset'\s+config:\s+id: local-harness\/claude\s+name: Claude Code\s+plugins: \[\]/)
 assert.match(patch,/id: local-dsh-harness-workbench-composition/)
 assert.match(patch,/id: agent-preset-registry\s+disabled: true/)
 const clientPackage=JSON.parse(await readFile(join(output,'package/node_modules/@local/dsh-harness-workbench-client/package.json'),'utf8'))
 assert.equal(clientPackage.name,'@local/dsh-harness-workbench-client')
 assert.ok(clientPackage.dsh.client.inject.includes('@deepseek-ai/dsh-api-session-controller'))
 assert.ok(manifest.bundledDependencies.includes(clientPackage.name))
 assert.match(patch,/name: '@local\/dsh-harness-workbench-client'/)
 assert.equal(manifest.exports['./workbench-driver/codex-plugin'],'./workbench-driver/codex-plugin.mjs')
 assert.equal(manifest.exports['./feature-host'],'./feature-host.js')
 assert.equal(manifest.exports['./workbench-driver/claude-plugin'],'./workbench-driver/claude-plugin.mjs')
 assert.ok(manifest.peerDependencies['@deepseek-ai/dsh-storage-domain'])
 assert.ok(manifest.peerDependencies['@deepseek-ai/dsh-user-approval'])
 assert.ok(manifest.peerDependencies['@deepseek-ai/dsh-user-questions'])
 const {loadOptionalSdk}=await import(pathToFileURL(join(output,'package/workbench-driver/optional-sdk.mjs')).href)
 for(const [name,api] of [['@qwen-code/sdk','query'],['@agentclientprotocol/sdk','ClientSideConnection'],['smol-toml','parse'],['diff','createPatch']])assert.equal(typeof (await loadOptionalSdk(name))[api],'function')
 const {loadSub2apiSdk}=await import(pathToFileURL(join(output,'package/sub2api-mcp.js')).href)
 assert.equal(typeof (await loadSub2apiSdk()).startAuthorization,'function')
 for(const [name,files] of Object.entries({'qwen-code':['backend','transport','incoming-controls','protocol','native-state','interactions','description'],'kimi-code':['backend','transport','native-state','models','session-catalog','projection','interactions','util','descriptor']})) {
  for(const file of files)assert.ok(result.files.includes(`workbench-driver/adapters/${name}/${file}.mjs`))
  await import(pathToFileURL(join(output,`package/workbench-driver/adapters/${name}/backend.mjs`)).href)
 }
 const originalSdk=await readFile(new URL('./adapter-dependencies/node_modules/@qwen-code/sdk/dist/index.mjs',import.meta.url))
 assert.deepEqual(await readFile(join(output,'package/node_modules/@qwen-code/sdk/dist/index.mjs')),originalSdk)
 for(const file of ['dist/index.cjs','package.json'])assert.deepEqual(await readFile(join(output,'package/node_modules/@qwen-code/sdk',file)),await readFile(new URL(`./adapter-dependencies/node_modules/@qwen-code/sdk/${file}`,import.meta.url)))
 assert.ok(result.files.includes('node_modules/@qwen-code/sdk/node_modules/zod/package.json'))
 assert.equal(result.files.some(x=>/adapter-dependencies|(?:^|\/)typescript\//.test(x)),false)
 const provenance=JSON.parse(await readFile(join(output,'package/RUNTIME-DEPENDENCIES.json'),'utf8'))
 assert.equal(provenance.sdkSourcesRewritten,false)
 assert.equal(provenance.lockSha256,createHash('sha256').update(await readFile(new URL('./adapter-dependencies/package-lock.json',import.meta.url))).digest('hex'))
 // Missing optional dependencies affect only their lazy adapter imports.
 const missingRoot=join(output,'missing-dependencies');await mkdir(missingRoot)
 await writeFile(join(missingRoot,'optional-sdk.mjs'),(await readFile(join(output,'package/workbench-driver/optional-sdk.mjs'),'utf8')).replace("'./protocol.mjs'",JSON.stringify(pathToFileURL(join(output,'package/workbench-driver/protocol.mjs')).href)))
 const missing=await import(pathToFileURL(join(missingRoot,'optional-sdk.mjs')).href)
 await assert.rejects(missing.loadOptionalSdk('@qwen-code/sdk'),{code:'WORKBENCH_DEPENDENCY_UNAVAILABLE'})
 await import(pathToFileURL(join(output,'package/index.js')).href+'?still-native')
 const {CLI_CATALOG,publicCli}=await import(pathToFileURL(join(output,'package/cli-catalog.js')).href)
 const {preferences}=await import(pathToFileURL(join(output,'package/cli-preferences.js')).href)
 const {newerInstallationVersion}=await import(pathToFileURL(join(output,'package/installation-version.js')).href)
 assert.equal(preferences({argv:['node','/actual/codex.cjs','--tail']}).launchSettings[0].cliEntry,'/actual/codex.cjs')
 assert.equal(newerInstallationVersion('0.200.0','0.166.0'),false)
 await import(pathToFileURL(join(output,'package/management.js')).href)
 const items=CLI_CATALOG.map(row=>({id:row.id,catalog:publicCli(row),status:'missing',version:null,
  executable:null,authentication:'not-checked',canInstall:false,diagnostic:null}))
 const modules={}
 const environment={window:{__ModuleLoader__:{load(value){
  modules[value.id]=value.factory(name=>{
   if(name==='react')return {createElement:(type,props,...children)=>({type,props,children})}
   if(name==='react-dom'||name==='@deepseek-ai/dsh-client-ui-primitives')return {}
   assert.ok(modules[name],`Unresolved browser module: ${name}`)
   return modules[name]
  })
 }}}}
 for(const file of ['node_modules/@local/dsh-harness-workbench-client/client.js','client.js']){
  vm.runInNewContext(await readFile(join(output,'package',file),'utf8'),environment)
 }
 const management=modules['@local/dsh-harness-delegation']
 assert.ok(management)
 const connections={revision:'a'.repeat(64),generation:'one',operation:null,items}
 assert.equal(management.validConnections(connections),false)
 assert.equal(management.validConnections({...connections,display:{entries:[],items:items.map(({id})=>({id,section:'more'}))}}),true)
 const workbench=modules['@local/dsh-harness-workbench-client']
 for(const item of items.filter(item => item.catalog.implemented)){
  const mark=workbench.HarnessMark({harnessId:item.id,catalog:item.catalog,size:16})
  assert.equal(mark.props['data-harness-icon'],item.id)
  const [icon]=mark.children
  if(['codex','claude'].includes(item.id)){
   assert.equal(icon.type,'svg')
   assert.equal(icon.children[0].type,'path')
   assert.match(icon.children[0].props.d,/^M/)
  }else{
   const {iconDataUrl}=item.catalog
   assert.match(iconDataUrl,/^data:image\/(?:svg\+xml,|png;base64,iVBORw0KGgo)/,item.id)
   if(iconDataUrl.startsWith('data:image/svg+xml,')){
    assert.equal(icon.type,'img')
    assert.equal(icon.props.src,iconDataUrl)
   }else{
    assert.equal(icon.type,'span')
    assert.equal(icon.children[0],mark.props['aria-label'][0].toUpperCase())
   }
  }
 }
 await writeFile(join(output,'package','private.log'),'not for distribution')
 await assert.rejects(packagePlugin({root,output}),/existing release path.*Choose a new output directory/)
 assert.equal(await readFile(join(output,'package','private.log'),'utf8'),'not for distribution')
})

test('packaging refuses an existing output, archive and metadata without changing their bytes',async t=>{
 const parent=await mkdtemp(join(tmpdir(),'dsh package guard '));const output=join(parent,'release-fixture');t.after(()=>rm(parent,{recursive:true,force:true}))
 const root=await packagingFixture(parent)
 const emptyOutput=join(parent,'empty-release');await mkdir(emptyOutput)
 await assert.rejects(packagePlugin({root,output:emptyOutput}),error=>{assert.match(error.message,/empty-release/);assert.match(error.message,/Choose a new output directory/);return true})
 assert.deepEqual(await readdir(emptyOutput),[])
 await mkdir(join(output,'package'),{recursive:true})
 const archiveName=`local-dsh-harness-delegation-${testVersion}-macos-arm64.tgz`,archive=join(output,archiveName)
 const sums=join(output,'SHA256SUMS');const marker=join(output,'package','existing-marker.txt')
 await writeFile(archive,'old archive bytes');await writeFile(sums,'old sums bytes\n');await writeFile(marker,'old staged bytes')
 const tracked=[output,archive,sums,marker]
 const before=Object.fromEntries(await Promise.all(tracked.slice(1).map(async path=>[path,createHash('sha256').update(await readFile(path)).digest('hex')])))
 await assert.rejects(
  packagePlugin({root,output}),
  error=>{assert.match(error.message,/Refusing to package into existing release path/);assert.match(error.message,/release-fixture/);assert.match(error.message,new RegExp(archiveName.replaceAll('.','\\.')));assert.match(error.message,/SHA256SUMS/);assert.match(error.message,/Choose a new output directory/);return true},
 )
 assert.deepEqual(Object.fromEntries(await Promise.all(tracked.slice(1).map(async path=>[path,createHash('sha256').update(await readFile(path)).digest('hex')]))),before)
 assert.equal((await readdir(output)).sort().join(','),['SHA256SUMS',archiveName,'package'].sort().join(','))
})
test('packaging rejects an allowlist path that could escape the source root',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dsh bad package '));t.after(()=>rm(root,{recursive:true,force:true}))
 await writeFile(join(root,'package.json'),JSON.stringify({name:'example',version:'0.1.8',files:['../private']}))
 await mkdir(join(root,'locale'));await assert.rejects(packagePlugin({root,output:join(root,'output')}),/Invalid package path/)
})

test('packaging rejects a bundled package source that could escape the source root',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dsh bad bundled package '));t.after(()=>rm(root,{recursive:true,force:true}))
 await mkdir(join(root,'locale'))
 await writeFile(join(root,'package.json'),JSON.stringify({
  name:'example',version:'0.1.8',files:[],bundledDependencies:['example-client'],
  localPackaging:{bundledPackageSources:{'example-client':'../private'}},
 }))
 await assert.rejects(packagePlugin({root,output:join(root,'output')}),/Invalid bundled package source/)
})

test('patch local plugin entries have package exports and production allowlist files', async () => {
 const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url)))
 const patch = await readFile(new URL('./cordis.patch.yml', import.meta.url), 'utf8')
 for (const name of [...patch.matchAll(/name: '(@local\/dsh-harness-delegation\/[^']+)'/g)].map(match => match[1])) {
  const subpath = name.slice('@local/dsh-harness-delegation'.length) || '.'
  const target = pkg.exports['.' + subpath]
  assert.ok(target, `missing export for ${name}`)
  assert.ok(pkg.files.includes(target.replace(/^\.\//, '')), `missing allowlist for ${name}`)
 }
 assert.ok(pkg.files.includes('feature-http.js'))
 assert.equal(pkg.files.some(file => /\.test\.(?:mjs|js)$/.test(file)), false)
})

test('suite bundles Remote Connections inside the single desktop plugin', async () => {
 const patch = await readFile(join(sourceRoot,'cordis.patch.yml'),'utf8')
 assert.doesNotMatch(patch,/remote-connections|suite-bridge|feature-package/)
 assert.equal(Object.hasOwn(sourceManifest.exports,'./features/remote-connections'),false)
 assert.ok(Object.values(sourceManifest.exports).every(target=>!target.startsWith('./features/remote-connections/')))
 assert.ok(sourceManifest.files.includes('packages/dsh-feature-remote-connections/index.js'))
 assert.ok(sourceManifest.files.includes('packages/dsh-feature-remote-connections/plugin-manifest.js'))
 assert.ok(sourceManifest.files.includes('remote-connections.mjs'))
 const featureRoot = 'packages/dsh-feature-remote-connections'
 const featureManifest = JSON.parse(await readFile(join(sourceRoot,featureRoot,'package.json'),'utf8'))
 assert.equal(featureName,'local-harness-feature-remote-connections')
 assert.equal(featureManifest.name,'@local/dsh-feature-remote-connections')
 assert.ok(featureManifest.files.includes('cordis.patch.yml'))
 for(const file of ['package.json',...featureManifest.files])assert.ok(sourceManifest.files.includes(`${featureRoot}/${file}`))
})

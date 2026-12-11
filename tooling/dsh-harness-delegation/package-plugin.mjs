/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Package only the manifest allowlist; verify the extracted entry, never include local state. */
import {mkdir,readFile,writeFile,copyFile,readdir,lstat,mkdtemp,rm} from 'node:fs/promises'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,resolve,isAbsolute,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {runtimeDependencies} from './package-runtime-dependencies.mjs'

export async function packagePlugin({root,output,target='macos-arm64'}) {
 const sourceManifest=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
 const targets={'macos-arm64':{platform:'darwin',arch:'arm64'},'windows-x64':{platform:'win32',arch:'x64'},'windows-arm64':{platform:'win32',arch:'arm64'}}
 const selected=targets[target]
 if(!selected)throw Error('Unsupported release target: '+target)
 const manifest={...sourceManifest,os:[selected.platform],cpu:[selected.arch],dsh:{...sourceManifest.dsh,bundle:{...sourceManifest.dsh?.bundle,platforms:[selected.platform]}},localRelease:{target,...selected,acceptance:selected.platform==='win32'?'pending-user-windows-acceptance':'see-verification-records'}}
 if(!Array.isArray(manifest.files))throw Error('Missing package allowlist')
 const outputDirectory=resolve(output)
 const filename=`local-dsh-harness-delegation-${manifest.version}-${target}.tgz`,archive=join(outputDirectory,filename)
 const existingReleasePaths=async()=>{
  const existing=[]
  try{await lstat(outputDirectory);existing.push(outputDirectory)}catch(error){if(error.code!=='ENOENT')throw error}
  for(const path of [archive,join(outputDirectory,'SHA256SUMS'),join(outputDirectory,'package')]){
   try{await lstat(path);existing.push(path)}catch(error){if(error.code!=='ENOENT'&&error.code!=='ENOTDIR')throw error}
  }
  return existing
 }
 const conflictError=paths=>Error(`Refusing to package into existing release path(s): ${paths.join(', ')}. Choose a new output directory; package-plugin never overwrites existing release files.`)
 const existing=await existingReleasePaths()
 if(existing.length)throw conflictError(existing)
 await mkdir(dirname(outputDirectory),{recursive:true})
 try{await mkdir(outputDirectory)}catch(error){if(error.code!=='EEXIST')throw error;throw conflictError(await existingReleasePaths())}
 const files=['package.json',...manifest.files.filter(x=>!x.includes('*')),...(await readdir(join(root,'locale'))).filter(x=>x.endsWith('.json')).map(x=>'locale/'+x)]
 const bundled=[]
 const runtime=await runtimeDependencies(root,manifest)
 bundled.push(...runtime.files)
 for(const [packageName,sourceName] of Object.entries(manifest.localPackaging?.bundledPackageSources ?? {})) {
  if(!Array.isArray(manifest.bundledDependencies)||!manifest.bundledDependencies.includes(packageName))throw Error('Bundled package source is not declared')
  if(typeof sourceName!=='string'||sourceName.split('/').includes('..')||sourceName.startsWith('/')||/[:\\\0]/.test(sourceName))throw Error('Invalid bundled package source')
  const child=JSON.parse(await readFile(join(root,sourceName,'package.json'),'utf8'))
  if(child.name!==packageName||!Array.isArray(child.files))throw Error('Bundled package identity or allowlist mismatch')
  for(const name of ['package.json',...child.files]) {
   if(typeof name!=='string'||name.split('/').includes('..')||name.startsWith('/')||/[:\\\0]/.test(name))throw Error('Invalid bundled package path')
   const relative=`node_modules/${packageName}/${name}`
   bundled.push({source:join(sourceName,name),relative})
  }
 }
 for(const name of files)if(typeof name!=='string'||name.split('/').includes('..')||name.startsWith('/')||/[:\\\0]/.test(name))throw Error('Invalid package path')
 const stage=join(outputDirectory,'package');await mkdir(stage)
 for(const name of files){if(!(await lstat(join(root,name))).isFile())throw Error('Package files must be regular files');await mkdir(dirname(join(stage,name)),{recursive:true});await copyFile(join(root,name),join(stage,name))}
 for(const file of bundled){if(!(await lstat(join(root,file.source))).isFile())throw Error('Bundled package files must be regular files');await mkdir(dirname(join(stage,file.relative)),{recursive:true});await copyFile(join(root,file.source),join(stage,file.relative))}
 await writeFile(join(stage,'package.json'),JSON.stringify(manifest,null,2)+'\n')
 const component=join(stage,'packages/dsh-feature-remote-connections/package.json')
 if(files.includes('packages/dsh-feature-remote-connections/package.json')){const child=JSON.parse(await readFile(component,'utf8'));child.os=[selected.platform];child.cpu=[selected.arch];child.dsh.bundle.platforms=[selected.platform];await writeFile(component,JSON.stringify(child,null,2)+'\n')}
 if(runtime.provenance)await writeFile(join(stage,'RUNTIME-DEPENDENCIES.json'),JSON.stringify(runtime.provenance,null,2)+'\n')
 if(process.platform==='darwin'){
  const result=spawnSync('xattr',['-cr',stage],{encoding:'utf8',windowsHide:true})
  if(result.error||result.status!==0)throw Error(result.error?.message||result.stderr||'Could not remove macOS metadata from staged package')
 }
 async function walk(directory,prefix=''){const result=[];for(const entry of await readdir(directory,{withFileTypes:true})){const name=prefix+entry.name;if(entry.isDirectory())result.push(...await walk(join(directory,entry.name),name+'/'));else result.push(name)}return result}
 const actual=(await walk(stage)).sort();const expected=[...files,...bundled.map(file=>file.relative),...(runtime.provenance?['RUNTIME-DEPENDENCIES.json']:[])].sort();if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Unexpected staged file')
 const tar=process.platform==='win32'?'tar.exe':'tar'
 const command=args=>{
  // Windows bsdtar's argv may use an ANSI code page. Pass bytes over stdin/stdout
  // and set Unicode cwd through CreateProcessW; never put archive paths in argv.
  let invocation=args,options={encoding:'utf8',windowsHide:true,maxBuffer:128*1024*1024,env:{...process.env,COPYFILE_DISABLE:'1'}},destination
  if(process.platform==='win32'){
   if(args[0]==='-czf'){destination=args[1];invocation=['-czf','-',args[4]];options={...options,cwd:args[3],encoding:null}}
   else if(args[0]==='-tzf'){invocation=['-tzf','-'];options.input=readFileSync(args[1])}
   else if(args[0]==='-xzf'){invocation=['-xzf','-'];options.input=readFileSync(args[1]);options.cwd=args[3]}
  }
  const result=spawnSync(tar,invocation,options)
  if(result.error||result.status!==0)throw Error(result.error?.message||result.stderr?.toString()||'Archive operation failed')
  if(destination)writeFileSync(destination,result.stdout)
  return result.stdout
 }
 command(['-czf',archive,'-C',outputDirectory,'package'])
 const archived=command(['-tzf',archive]).trim().split(/\r?\n/).filter(x=>!x.endsWith('/')).map(x=>x.replace(/^package\//,'')).sort()
 if(JSON.stringify(archived)!==JSON.stringify(actual))throw Error('Archive contents mismatch')
 const verification=await mkdtemp(join(outputDirectory,'verify extracted '))
 try{command(['-xzf',archive,'-C',verification]);await import(pathToFileURL(join(verification,'package/index.js')).href)}finally{await rm(verification,{recursive:true,force:true})}
 const digest=createHash('sha256').update(await readFile(archive)).digest('hex')
 await writeFile(join(outputDirectory,'SHA256SUMS'),`${digest}  ${filename}\n`)
 const summary={name:manifest.name,version:manifest.version,target,...selected,sha256:digest,entryImported:true,acceptance:manifest.localRelease.acceptance,files:actual}
 await writeFile(join(outputDirectory,'MANIFEST.json'),JSON.stringify(summary,null,2)+'\n')
 return {archive,files:actual,sha256:digest,entryImported:true,manifest:summary}
}

const featurePackageNamePattern=/^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+$/u
const featureVersionPattern=/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u

function featurePath(value,label) {
 if(typeof value!=='string'||value.length===0||value.startsWith('/')||value.startsWith('\\')||value.includes('\\')||/[:\0]/u.test(value)) throw Error(`Invalid feature ${label}`)
 const parts=value.split('/')
 if(parts.some(part=>part===''||part==='.'||part==='..')) throw Error(`Invalid feature ${label}`)
 return value
}

function featureAllowlist(manifest) {
 if(!Array.isArray(manifest.files)||manifest.files.length===0) throw Error('Missing feature package allowlist')
 const seen=new Set(['package.json'])
 const files=[]
 for(const value of manifest.files) {
  const name=featurePath(value,'allowlist path')
  if(name.includes('*')) throw Error('Feature allowlist must contain explicit files')
  if(seen.has(name)) throw Error(`Duplicate feature file: ${name}`)
  seen.add(name);files.push(name)
 }
 return files
}

function featureExportEntry(manifest,files) {
 const entry=manifest.exports?.['.']
 if(typeof entry!=='string') throw Error('Feature package must define exports["."]')
 if(!entry.startsWith('./')) throw Error('Feature entry must be a relative ./ path')
 const relative=featurePath(entry.slice(2),'entry path')
 if(!files.includes(relative)) throw Error('Feature entry is not in the allowlist')
 if(manifest.main!==undefined&&manifest.main!==`./${relative}`&&manifest.main!==relative) throw Error('Feature main and exports entry do not match')
 return relative
}

function featurePatchPath(manifest,files) {
 const patch=manifest.dsh?.bundle?.patch
 if(typeof patch!=='string') throw Error('Missing feature dsh bundle patch')
 if(!patch.startsWith('./')) throw Error('Feature bundle patch must be a relative ./ path')
 const name=featurePath(patch.slice(2),'bundle patch path')
 if(!files.includes(name)) throw Error('Feature bundle patch is not in the allowlist')
 return name
}

function validateFeaturePatch(source,packageName) {
 const names=[...source.matchAll(/\bname\s*:\s*['"]([^'"]+)['"]/gu)].map(match=>match[1])
 if(names.length===0||names.some(name=>name!==packageName&&!name.startsWith(`${packageName}/`))) throw Error('Feature bundle patch package name does not match package.json')
}

async function featureExistingReleasePaths(outputDirectory,archive) {
 const existing=[]
 try { await lstat(outputDirectory); existing.push(outputDirectory) } catch(error) { if(error.code!=='ENOENT') throw error }
 for(const path of [archive,join(outputDirectory,'SHA256SUMS'),join(outputDirectory,'MANIFEST.json'),join(outputDirectory,'package')]) {
  try { await lstat(path); existing.push(path) } catch(error) { if(error.code!=='ENOENT'&&error.code!=='ENOTDIR') throw error }
 }
 return existing
}

async function walkFeature(directory,prefix='') {
 const result=[]
 for(const entry of await readdir(directory,{withFileTypes:true})) {
  const name=prefix+entry.name
  if(entry.isDirectory()) result.push(...await walkFeature(join(directory,entry.name),`${name}/`))
  else result.push(name)
 }
 return result
}

/** Package one independent feature root without pulling files from the legacy suite. */
export async function packageFeature({root,output}) {
 if(typeof root!=='string'||typeof output!=='string') throw Error('Feature package root and output are required')
 const featureRoot=resolve(root)
 const manifest=JSON.parse(await readFile(join(featureRoot,'package.json'),'utf8'))
 if(typeof manifest.name!=='string'||!featurePackageNamePattern.test(manifest.name)) throw Error('Invalid feature package name')
 if(typeof manifest.version!=='string'||!featureVersionPattern.test(manifest.version)) throw Error('Invalid feature package version')
 const files=featureAllowlist(manifest)
 const entry=featureExportEntry(manifest,files)
 const patch=featurePatchPath(manifest,files)
 if(manifest.dependencies!==undefined||manifest.bundledDependencies!==undefined) throw Error('Feature public dependencies must be explicit peerDependencies or a contract package')
 if(manifest.peerDependencies!==undefined&&(typeof manifest.peerDependencies!=='object'||Array.isArray(manifest.peerDependencies))) throw Error('Invalid feature peerDependencies')
 if(Object.keys(manifest.peerDependencies??{}).some(name=>name==='@local/dsh-harness-delegation')) throw Error('Feature must not depend on the legacy suite')
 const patchSource=await readFile(join(featureRoot,patch),'utf8')
 validateFeaturePatch(patchSource,manifest.name)
 for(const name of ['package.json',...files]) {
  const candidate=join(featureRoot,name)
  if(!(await lstat(candidate)).isFile()) throw Error(`Feature package file is missing: ${name}`)
 }
 const outputDirectory=resolve(output)
 const filename=`${manifest.name.replace(/^@/u,'').replaceAll('/','-')}-${manifest.version}-macos-arm64.tgz`
 const archive=join(outputDirectory,filename)
 const existing=await featureExistingReleasePaths(outputDirectory,archive)
 if(existing.length) throw Error(`Refusing to package feature into existing release path(s): ${existing.join(', ')}. Choose a new output directory.`)
 await mkdir(dirname(outputDirectory),{recursive:true});await mkdir(outputDirectory)
 const stage=join(outputDirectory,'package');await mkdir(stage)
 for(const name of ['package.json',...files]) { await mkdir(dirname(join(stage,name)),{recursive:true});await copyFile(join(featureRoot,name),join(stage,name)) }
 const actual=(await walkFeature(stage)).sort()
 const expected=[...new Set(['package.json',...files])].sort()
 if(JSON.stringify(actual)!==JSON.stringify(expected)) throw Error('Unexpected feature staged file')
 if(process.platform==='darwin') { const result=spawnSync('xattr',['-cr',stage],{encoding:'utf8',windowsHide:true});if(result.error||result.status!==0) throw Error(result.error?.message||result.stderr||'Could not remove macOS metadata from staged feature package') }
 const tar=process.platform==='win32'?'tar.exe':'tar'
 const command=args=>{const result=spawnSync(tar,args,{encoding:'utf8',windowsHide:true,env:{...process.env,COPYFILE_DISABLE:'1'}});if(result.error||result.status!==0) throw Error(result.error?.message||result.stderr||'Feature archive operation failed');return result.stdout}
 command(['-czf',archive,'-C',outputDirectory,'package'])
 const listed=command(['-tzf',archive]).trim().split(/\r?\n/u).filter(Boolean)
 const archived=[];const seen=new Set()
 for(const value of listed) { if(value.endsWith('/')) continue; if(!value.startsWith('package/')) throw Error('Feature archive contains an invalid path');const name=featurePath(value.slice('package/'.length),'archive path');if(seen.has(name)) throw Error(`Duplicate feature archive file: ${name}`);seen.add(name);archived.push(name) }
 archived.sort();if(JSON.stringify(archived)!==JSON.stringify(actual)) throw Error('Feature archive contents mismatch')
 const verification=await mkdtemp(join(outputDirectory,'verify-feature '))
 try { command(['-xzf',archive,'-C',verification]); await import(`${pathToFileURL(join(verification,'package',entry)).href}?feature-cold-load=${Date.now()}`) } catch(error) { throw Error(`Feature entry cold load failed: ${error.message}`,{cause:error}) } finally { await rm(verification,{recursive:true,force:true}) }
 const digest=createHash('sha256').update(await readFile(archive)).digest('hex')
 const summary={name:manifest.name,version:manifest.version,entry:`./${entry}`,bundlePatch:`./${patch}`,peerDependencies:manifest.peerDependencies??{},files:actual,sha256:digest,platform:'darwin',arch:'arm64'}
 await writeFile(join(outputDirectory,'MANIFEST.json'),JSON.stringify(summary,null,2)+'\n')
 await writeFile(join(outputDirectory,'SHA256SUMS'),`${digest}  ${filename}\n`)
 return {archive,files:actual,sha256:digest,entryImported:true,manifest:summary}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const root=fileURLToPath(new URL('./',import.meta.url)),args=process.argv.slice(2)
 const options={}
 for(let i=0;i<args.length;i+=2){if(!['--output','--target'].includes(args[i])||!args[i+1]||Object.hasOwn(options,args[i]))throw Error('Usage: node package-plugin.mjs --target <macos-arm64|windows-x64|windows-arm64> --output <absolute-output-directory>');options[args[i]]=args[i+1]}
 if(!options['--output']||!isAbsolute(options['--output']))throw Error('An absolute --output directory is required')
 console.log(JSON.stringify(await packagePlugin({root,output:options['--output'],target:options['--target']})))
}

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
import {mkdtemp,rm,mkdir,writeFile,readFile,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {packageFeature} from './package-plugin.mjs'

async function fixture(t,{manifest={},entry='export const feature = true\n',patchName='@local/dsh-feature-fixture',files=['index.js','cordis.patch.yml']}={}) {
 const root=await mkdtemp(join(tmpdir(),'dsh feature fixture '));t.after(()=>rm(root,{recursive:true,force:true}))
 const packageJson={name:'@local/dsh-feature-fixture',version:'0.0.1',type:'module',exports:{'.':'./index.js'},files,dsh:{bundle:{patch:'./cordis.patch.yml'}},peerDependencies:{'@local/dsh-harness-feature-contract':'^1.0.0'},...manifest}
 await writeFile(join(root,'package.json'),JSON.stringify(packageJson,null,2)+'\n')
 await writeFile(join(root,'index.js'),entry)
 await writeFile(join(root,'cordis.patch.yml'),`- insert:\n    - id: dsh-feature-fixture\n      name: '${patchName}'\n`)
 return root
}

test('packages an independent feature and emits manifest and sha256',async t=>{
 const root=await fixture(t);const parent=await mkdtemp(join(tmpdir(),'dsh feature output '));t.after(()=>rm(parent,{recursive:true,force:true}))
 const output=join(parent,'release');const result=await packageFeature({root,output})
 assert.equal(result.entryImported,true);assert.equal(result.manifest.name,'@local/dsh-feature-fixture');assert.deepEqual(result.files,['cordis.patch.yml','index.js','package.json'])
 assert.equal(createHash('sha256').update(await readFile(result.archive)).digest('hex'),result.sha256)
 assert.deepEqual(JSON.parse(await readFile(join(output,'MANIFEST.json'),'utf8')),result.manifest)
 assert.equal((await readdir(output)).sort().join(','),['MANIFEST.json',result.archive.split('/').at(-1),'package','SHA256SUMS'].sort().join(','))
})

test('rejects missing package.json or allowlisted files',async t=>{
 const root=await mkdtemp(join(tmpdir(),'dsh feature missing '));t.after(()=>rm(root,{recursive:true,force:true}))
 await assert.rejects(packageFeature({root,output:join(root,'out')}),/package\.json/)
 const withMissing=await fixture(t,{files:['index.js','cordis.patch.yml','missing.js']})
 await assert.rejects(packageFeature({root:withMissing,output:join(withMissing,'out')}),/missing\.js/)
})

test('rejects traversal, duplicate paths, and a mismatched patch package name',async t=>{
 const traversal=await fixture(t,{manifest:{files:['index.js','cordis.patch.yml','../secret']}})
 await assert.rejects(packageFeature({root:traversal,output:join(traversal,'out')}),/Invalid feature allowlist path/)
 const duplicate=await fixture(t,{manifest:{files:['index.js','cordis.patch.yml','index.js']}})
 await assert.rejects(packageFeature({root:duplicate,output:join(duplicate,'out')}),/Duplicate feature file/)
 const mismatch=await fixture(t,{patchName:'@local/another-feature'})
 await assert.rejects(packageFeature({root:mismatch,output:join(mismatch,'out')}),/patch package name does not match/)
 const badEntry=await fixture(t,{manifest:{exports:{'.':'./missing.js'}}})
 await assert.rejects(packageFeature({root:badEntry,output:join(badEntry,'out')}),/Feature entry is not in the allowlist/)
})

test('rejects an existing output directory without changing it',async t=>{
 const root=await fixture(t);const parent=await mkdtemp(join(tmpdir(),'dsh feature collision '));t.after(()=>rm(parent,{recursive:true,force:true}))
 const output=join(parent,'release');await mkdir(output);await writeFile(join(output,'keep.txt'),'keep\n')
 await assert.rejects(packageFeature({root,output}),/existing release path.*Choose a new output directory/)
 assert.equal(await readFile(join(output,'keep.txt'),'utf8'),'keep\n')
})

test('reports a cold-load failure for the extracted feature entry',async t=>{
 const root=await fixture(t,{entry:'throw new Error(\'fixture cold load failure\')\n'});const output=join(root,'out')
 await assert.rejects(packageFeature({root,output}),/Feature entry cold load failed: fixture cold load failure/)
})

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Build one complete native DSH plugin per declared target, plus a single download ZIP. */
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {packagePlugin} from '../tooling/dsh-harness-delegation/package-plugin.mjs'
import {composeClient} from './compose-client.mjs'
import {zipSync} from 'fflate'
const args=process.argv.slice(2),target=args[0]??'macos-arm64'
if(args.length>1||!['macos-arm64','windows-x64','windows-arm64'].includes(target))throw Error('Usage: npm run pack -- [macos-arm64|windows-x64|windows-arm64]')
const root=resolve('tooling/dsh-harness-delegation'),manifest=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
await composeClient()
const output=resolve(`artifacts/${manifest.version}/${target}`)
await mkdir(resolve(`artifacts/${manifest.version}`),{recursive:true})
const result=await packagePlugin({root,output,target})
const name=result.archive.split('/').at(-1),prefix=`xinqiao-dsh-workbench-${manifest.version}-${target}`
const entries={}
for(const [relative,path] of [
  [name,result.archive],['SHA256SUMS',join(output,'SHA256SUMS')],['README.md','README.md'],
  ['LICENSE','LICENSE'],['NOTICE','NOTICE'],['COPYRIGHT.md','COPYRIGHT.md'],
  ['install-macos.command','scripts/install-macos.command'],['install-windows.ps1','scripts/install-windows.ps1'],
  ['组件来源.json',join(root,'SUITE-COMPONENTS.json')],
  ['PROJECT-IDENTITY.json','PROJECT-IDENTITY.json'],['安装与回退.md','docs/INSTALLATION.md'],
]){const bytes=new Uint8Array(await readFile(path));entries[`${prefix}/${relative}`]=relative.endsWith('.command')?[bytes,{os:3,attrs:(0o100755<<16)>>>0}]:bytes}
const bytes=zipSync(entries,{level:6}),zip=join(output,prefix+'.zip')
await writeFile(zip,bytes)
await writeFile(join(output,'DOWNLOAD-SHA256SUMS'),`${createHash('sha256').update(bytes).digest('hex')}  ${prefix}.zip\n`+await readFile(join(output,'SHA256SUMS'),'utf8'))
// The verified archive is sufficient for delivery; don't retain another expanded dependency tree.
await rm(join(output,'package'),{recursive:true,force:true})
console.log(JSON.stringify({archive:result.archive,zip,sha256:result.sha256,target,entryImported:result.entryImported}))

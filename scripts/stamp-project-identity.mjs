/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Reproducible project attribution; preserves all original license and author notices. */
import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {SOURCE_HEADER} from '../tooling/dsh-harness-delegation/project-identity.js'
const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean)
const extra=['scripts/stamp-project-identity.mjs','tooling/dsh-harness-delegation/project-identity.js']
let stamped=0
for(const file of new Set([...tracked,...extra])){
 if(!/\.(?:mjs|js)$/.test(file)||file==='tooling/dsh-harness-delegation/client.js')continue
 if(!file.startsWith('tooling/')&&!file.startsWith('scripts/')&&!file.startsWith('tests/'))continue
 let source=await readFile(file,'utf8')
 source=source.replace(/^\/\* XINQIAO-PROJECT-IDENTITY-BEGIN[\s\S]*?XINQIAO-PROJECT-IDENTITY-END \*\/\n/u,'')
 if(source.startsWith('#!')){const i=source.indexOf('\n');source=source.slice(0,i+1)+SOURCE_HEADER+source.slice(i+1)}else source=SOURCE_HEADER+source
 await writeFile(file,source);stamped++
}
console.log(`Stamped ${stamped} source files; existing third-party notices preserved.`)

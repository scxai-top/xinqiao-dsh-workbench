/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Compose separately maintained application UI into one DSH client entry. */
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join,dirname} from 'node:path'
import {SOURCE_HEADER} from '../tooling/dsh-harness-delegation/project-identity.js'
const root=join(dirname(fileURLToPath(import.meta.url)),'../tooling/dsh-harness-delegation')
export async function composeClient(){
  const core=await readFile(join(root,'management-client.js'),'utf8')
  const application=await readFile(join(root,'campus/client.js'),'utf8')
  const marker='export function createCampusClient(require){',start=application.indexOf(marker)
  if(start<0||!application.trimEnd().endsWith('}'))throw Error('Unexpected application client wrapper')
  const body=application.slice(start+marker.length,application.lastIndexOf('}'))
  const factory='  factory(require) {'
  const apply='      apply(ctx) {\n        accountLocale'
  if(core.split(factory).length!==2||core.split(apply).length!==2)throw Error('Core client composition markers changed; inspect the source')
  const generated=SOURCE_HEADER+'/** Generated from management-client.js and campus/client.js. Run npm run prepare:client. */\n'+core.replace(factory,factory+'\n    const campusClient=((require)=>{'+body+'\n    })(require);').replace(apply,'      apply(ctx) {\n        campusClient.apply(ctx);\n        accountLocale')
  await writeFile(join(root,'client.js'),generated)
  return generated
}
await composeClient()

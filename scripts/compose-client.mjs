/** Compose separately maintained application UI into one DSH client entry. */
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join,dirname} from 'node:path'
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
  const generated='/** Generated from management-client.js and campus/client.js. Run npm run prepare:client. */\n'+core.replace(factory,factory+'\n    const campusClient=((require)=>{'+body+'\n    })(require);').replace(apply,'      apply(ctx) {\n        campusClient.apply(ctx);\n        accountLocale')
  await writeFile(join(root,'client.js'),generated)
  return generated
}
await composeClient()

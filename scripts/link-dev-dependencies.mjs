import {symlink,lstat} from 'node:fs/promises'
import {resolve} from 'node:path'
const target=resolve('tooling/dsh-harness-delegation/adapter-dependencies/node_modules')
for(const name of ['node_modules','tooling/dsh-harness-delegation/node_modules']){
 try{await lstat(name)}catch(error){if(error.code!=='ENOENT')throw error;await symlink(target,resolve(name),process.platform==='win32'?'junction':'dir')}
}

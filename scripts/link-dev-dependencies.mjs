/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import {symlink,lstat} from 'node:fs/promises'
import {resolve} from 'node:path'
const target=resolve('tooling/dsh-harness-delegation/adapter-dependencies/node_modules')
for(const name of ['node_modules','tooling/dsh-harness-delegation/node_modules']){
 try{await lstat(name)}catch(error){if(error.code!=='ENOENT')throw error;await symlink(target,resolve(name),process.platform==='win32'?'junction':'dir')}
}

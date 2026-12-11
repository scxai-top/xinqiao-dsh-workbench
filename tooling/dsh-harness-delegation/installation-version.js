/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// SPDX-License-Identifier: LGPL-3.0-only
// Adapted from CodexHost 646151b packages/harness-discovery/src/installation.ts.
// DSH's supported CLI versions use strict three-component SemVer, not date versions.
export function installationVersion(value) {
 if(typeof value!=='string'||value.length>256||
  !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(value))
  throw new TypeError('Invalid CLI semantic version')
 const pre=value.replace(/\+.*/,'').split('-').slice(1).join('-')
 if(pre&&pre.split('.').some(part=>/^\d+$/.test(part)&&part.length>1&&part[0]==='0'))
  throw new TypeError('Invalid CLI semantic version')
 return value
}
/** Release > prerelease; numeric identifiers compare numerically; build is ignored. */
export function newerInstallationVersion(current,latest) {
 const a=installationVersion(current).replace(/\+.*/,''),b=installationVersion(latest).replace(/\+.*/,'')
 const coreA=a.replace(/-.*/,'').split('.').map(BigInt),coreB=b.replace(/-.*/,'').split('.').map(BigInt)
 for(let i=0;i<3;i++)if(coreA[i]!==coreB[i])return coreB[i]>coreA[i]
 const preA=a.includes('-')?a.slice(a.indexOf('-')+1).split('.'):[],preB=b.includes('-')?b.slice(b.indexOf('-')+1).split('.'):[]
 if(!preA.length||!preB.length)return Boolean(preA.length&&!preB.length)
 for(let i=0;i<Math.max(preA.length,preB.length);i++) {
  const x=preA[i],y=preB[i]
  if(x===y)continue
  if(x===undefined||y===undefined)return x===undefined
  const numericX=/^\d+$/.test(x),numericY=/^\d+$/.test(y)
  if(numericX&&numericY)return BigInt(y)>BigInt(x)
  if(numericX!==numericY)return numericX
  return y>x
 }
 return false
}

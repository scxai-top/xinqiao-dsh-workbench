/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export const LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION = '1.1.0'

export const descriptor = Object.freeze({
  contractVersion: LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION,
  id: 'remote-connections',
  displayName: 'Remote Connections',
  capabilities: Object.freeze(['target-management', 'version-diagnostics']),
  storageNamespace: 'remote-connections',
  routes: ['/api/local-harness-remote-connections'],
})

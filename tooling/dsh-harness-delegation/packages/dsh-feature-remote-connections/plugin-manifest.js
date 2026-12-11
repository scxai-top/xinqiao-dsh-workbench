/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export const pluginManifest = Object.freeze({
  manifestVersion: '1.0.0',
  id: 'remote-connections',
  packageName: '@local/dsh-feature-remote-connections',
  displayName: 'Remote Connections',
  version: '0.2.1',
  hostContractVersion: '1.1.0',
  dshCompatibility: '>=0.2.2-rc.1 <0.3.0',
  entry: './index.js',
  capabilities: Object.freeze(['target-management', 'version-diagnostics']),
  storageNamespace: 'remote-connections',
  routes: Object.freeze(['/api/local-harness-remote-connections']),
  dependencies: Object.freeze([]),
  reload: Object.freeze({ mode: 'restart-required' }),
})

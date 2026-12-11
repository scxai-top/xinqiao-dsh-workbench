/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Core routes and storage names owned by the core plugin. */
export const CORE_ROUTE_RESERVATIONS = Object.freeze({
  exact: Object.freeze([
    '/api/local-harness-console',
    '/api/local-harness-general',
    '/api/local-harness-loaded-sessions',
    '/api/local-harness-plugin-updates',
    '/api/local-harness-preferences',
    '/api/local-harness-connections',
    '/api/local-harness-information',
    '/api/local-harness-usage-statistics',
    '/api/local-harness-session-import-sources',
    '/api/local-harness-session-import',
    '/api/local-harness-account-details',
    '/api/local-harness-settings',
    '/api/local-harness-sub2api-config',
  ]),
  prefixes: Object.freeze([
    '/api/local-harness/',
    '/api/local-harness-sub2api/',
  ]),
})

export const CORE_LEGACY_STORAGE_OWNERS = Object.freeze({
  'remote-connections': 'remote-connections',
  'preferences/sub2api.json': 'sub2api',
})

export const CORE_STORAGE_RESERVATIONS = Object.freeze(Object.keys(CORE_LEGACY_STORAGE_OWNERS))

/** Stable feature ownership coordination metadata. */
export const CORE_FEATURE_OWNERS = Object.freeze({
  'remote-connections': 'feature-package',
})

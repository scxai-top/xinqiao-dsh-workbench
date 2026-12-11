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

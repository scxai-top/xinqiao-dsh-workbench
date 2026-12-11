export const LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION = '1.1.0'

export const descriptor = Object.freeze({
  contractVersion: LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION,
  id: 'remote-connections',
  displayName: 'Remote Connections',
  capabilities: Object.freeze(['target-management', 'version-diagnostics']),
  storageNamespace: 'remote-connections',
  routes: ['/api/local-harness-remote-connections'],
})

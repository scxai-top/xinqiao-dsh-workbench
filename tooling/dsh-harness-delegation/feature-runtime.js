/**
 * DeepSeek Suite feature runtime contract.
 *
 * The implementation lives in feature-host.js for compatibility with preview
 * releases. New features should use the runtime terminology and this entry.
 */
export {
  LOCAL_HARNESS_FEATURE_HOST_CONTRACT_VERSION as LOCAL_HARNESS_FEATURE_RUNTIME_CONTRACT_VERSION,
  LOCAL_HARNESS_FEATURE_STORAGE_NAMESPACE_PREFIX as LOCAL_HARNESS_FEATURE_RUNTIME_STORAGE_NAMESPACE_PREFIX,
  LOCAL_HARNESS_FEATURE_ROUTE_PREFIX as LOCAL_HARNESS_FEATURE_RUNTIME_ROUTE_PREFIX,
  LOCAL_HARNESS_FEATURE_ROUTE_ROOTS as LOCAL_HARNESS_FEATURE_RUNTIME_ROUTE_ROOTS,
  CORE_ROUTE_RESERVATIONS,
  CORE_STORAGE_RESERVATIONS,
  CORE_LEGACY_STORAGE_OWNERS,
  CORE_FEATURE_OWNERS,
  LocalHarnessFeatureHostError as LocalHarnessFeatureRuntimeError,
  validateLocalHarnessFeature as validateLocalHarnessFeatureRuntime,
  createLocalHarnessFeatureHost as createLocalHarnessFeatureRuntime,
} from './feature-host.js'

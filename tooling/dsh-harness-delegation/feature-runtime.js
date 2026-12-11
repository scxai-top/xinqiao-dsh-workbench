/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

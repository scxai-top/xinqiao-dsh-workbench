/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from './protocol.mjs';

export function effectiveDshPermission(session, sandboxPolicy) {
  if (!session || !sandboxPolicy || typeof sandboxPolicy.resolve !== 'function') {
    throw new TypeError('A live DSH Session and sandbox policy are required');
  }
  const mode = sandboxPolicy.resolve({ session })?.mode;
  if (mode === 'read-only') return 'read-only';
  if (mode === 'workspace-write' || mode === 'danger-full-access') return 'workspace-write';
  throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'The DSH permission mode cannot be represented by an external Harness');
}

export function effectiveDshPolicy(session, sandboxPolicy) {
  if (!session || typeof sandboxPolicy?.resolve !== 'function') {
    throw new TypeError('A live DSH Session and sandbox policy are required');
  }
  const policy = sandboxPolicy.resolve({ session });
  if (!policy || !['read-only','workspace-write','danger-full-access'].includes(policy.mode) ||
      typeof policy.workspaceRoot !== 'string' || !policy.workspaceRoot) {
    throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'The full trusted DSH sandbox policy is required');
  }
  return { ...policy, mode:policy.mode === 'read-only' ? 'read-only' : 'workspace-write',
    ...(policy.additionalWritableRoots ? { additionalWritableRoots: [...policy.additionalWritableRoots] } : {}) };
}

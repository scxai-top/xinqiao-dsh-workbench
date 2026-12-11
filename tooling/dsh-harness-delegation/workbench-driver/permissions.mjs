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

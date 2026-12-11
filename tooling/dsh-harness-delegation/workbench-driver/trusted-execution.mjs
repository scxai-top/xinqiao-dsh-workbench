import { pathWithin, acceptConfinement, transferConfinement, resolveCliLaunch } from '../platform-runtime.js';
import { realpath, mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { isAbsolute, relative, join } from 'node:path';
import { tmpdir } from 'node:os';
import { effectiveDshPolicy } from './permissions.mjs';
import { driverError } from './protocol.mjs';

const within = pathWithin;
const fingerprint = policy => JSON.stringify({ ...policy,
  additionalWritableRoots: [...(policy.additionalWritableRoots ?? [])].sort() });
const quote = value => `'${value.replaceAll("'", "'\\''")}'`;

// Candidate adapters have no native DSH policy equivalent. Confine the entire
// native process; an approval response alone cannot enforce filesystem limits.
export function createTrustedCliExecution({ sandboxPolicy, sandbox, directory, subprocess, profileContext, cli, platform=process.platform, windowsSandbox='strict', warn }) {
  if (typeof sandboxPolicy?.resolve !== 'function' || typeof sandbox?.confine !== 'function') {
    throw new TypeError('Trusted DSH policy and sandbox services are required');
  }
  return {
    policyFor: session => effectiveDshPolicy(session, sandboxPolicy),
    async prepare({ session, cwd, argv, storedPermission, signal }) {
      signal?.throwIfAborted();
      if (!Array.isArray(argv) || !argv.length || argv.some(value => typeof value !== 'string' || !value || /[\0\r\n]/u.test(value))) {
        throw new TypeError('A trusted CLI argv is required');
      }
      const policy = effectiveDshPolicy(session, sandboxPolicy);
      const root = await realpath(policy.workspaceRoot), actualCwd = await realpath(cwd);
      if (!within(root, actualCwd)) throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'CLI cwd is outside the DSH workspace');
      if (storedPermission === 'read-only' && policy.mode !== 'read-only') {
        throw driverError('WORKBENCH_PERMISSION_WIDENING', 'A restored native Session cannot receive broader permissions');
      }
      const resolved=platform==='win32'?await resolveCliLaunch({argv,command:cli?.command,packageName:cli?.installation?.packageName,subprocess,profileContext,platform}):{argv};
      const wrapped = await sandbox.confine([...resolved.argv], structuredClone(policy), signal);
      signal?.throwIfAborted();
      if (!acceptConfinement(wrapped,{platform,windowsSandbox,warn}) || !Array.isArray(wrapped.argv) || !wrapped.argv.length ||
          wrapped.argv.some(value => typeof value !== 'string' || !value || /[\0\r\n]/u.test(value))) {
        throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'Full native-process confinement is unavailable');
      }
      const original = fingerprint(policy);
      let launcherRoot;
      return transferConfinement(wrapped,{
        ...(platform==='win32'?{launchArgv:[...wrapped.argv],launchEnvironment:resolved.env,spawnNative:spec=>subprocess.spawn(spec)}:{}),
        policy: structuredClone(policy), permission: policy.mode, enforcement: wrapped.enforcement, argv: [...wrapped.argv],
        assertCurrent() {
          signal?.throwIfAborted();
          if (fingerprint(effectiveDshPolicy(session, sandboxPolicy)) !== original) {
            throw driverError('WORKBENCH_POLICY_CHANGED', 'DSH policy changed; close this native process before continuing');
          }
        },
        async launcher() {
          if(platform==='win32')throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE','Windows uses confined argv directly, not POSIX launchers');
          this.assertCurrent();
          if (!isAbsolute(directory ?? '')) throw new TypeError('A private absolute launcher directory is required');
          await mkdir(directory, { recursive: true, mode: 0o700 });
          const parent = await realpath(directory);
          const roots = await Promise.all([policy.workspaceRoot, ...(policy.additionalWritableRoots ?? []), tmpdir(), '/tmp'].map(value => realpath(value)));
          if (roots.some(root => within(root, parent))) throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'SDK launcher must be outside writable and temporary roots');
          if (!launcherRoot) {
            launcherRoot = await mkdtemp(join(parent, 'native-'));
            await writeFile(join(launcherRoot, 'cli'), `#!/bin/sh\nexec ${wrapped.argv.map(quote).join(' ')} "$@"\n`, { mode: 0o700, flag: 'wx' });
          }
          return join(launcherRoot, 'cli');
        },
        async close() { if (launcherRoot) await rm(launcherRoot, { recursive: true, force: true }); },
      });
    },
  };
}

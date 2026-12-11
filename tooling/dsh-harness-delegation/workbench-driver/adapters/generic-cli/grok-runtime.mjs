import { mkdtemp, readdir, symlink, rm, chmod } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { transferConfinement } from '../../../platform-runtime.js';
import { driverError } from '../../protocol.mjs';

// Operational state must not require write access to the user's whole home.
// Link every existing config/policy entry (including unknown future policy
// files/signatures) read-only through the unchanged sandbox. Never copy keys.
const transient = new Set(['sessions', 'logs', 'cache', 'debug', 'agent_id',
  '.config-init.lock', 'managed_config.lock', 'leader.sock', 'leader.sock.daemon']);

export function createGrokRuntimeExecution(execution, {
  home = process.env.GROK_HOME || join(homedir(), '.grok'), temporaryRoot = tmpdir(),
} = {}) {
  return {
    async prepare(input) {
      const prepared = await execution.prepare(input);
      let state;
      try {
        state = await mkdtemp(join(temporaryRoot, 'dsh-grok-'));
        await chmod(state, 0o700);
        let entries;
        try { entries = await readdir(home); }
        catch (error) { if (error.code !== 'ENOENT') throw error; entries = []; }
        for (const name of entries) {
          if (transient.has(name) || name.startsWith('leader-') && /\.sock(?:\.daemon)?$/u.test(name)) continue;
          await symlink(resolve(home, name), join(state, name));
        }
        let closing;
        return transferConfinement(prepared, {
          ...prepared,
          launchEnvironment: { ...prepared.launchEnvironment, GROK_HOME: state },
          close: () => closing ??= (async () => {
            try { await prepared.close(); }
            finally { await rm(state, { recursive: true, force: true }); }
          })(),
        });
      } catch {
        try { await prepared.close(); }
        finally { if (state) await rm(state, { recursive: true, force: true }); }
        throw driverError('WORKBENCH_GROK_STATE_UNAVAILABLE', 'Grok could not prepare private runtime state; the existing configuration and sandbox were not changed');
      }
    },
  };
}

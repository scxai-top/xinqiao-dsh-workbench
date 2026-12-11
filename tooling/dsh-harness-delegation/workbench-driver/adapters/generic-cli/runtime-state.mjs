/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { mkdtemp, readdir, symlink, rm, chmod, mkdir } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { transferConfinement } from '../../../platform-runtime.js';
import { driverError } from '../../protocol.mjs';
import { createGrokRuntimeExecution } from './grok-runtime.mjs';

// Per-tool, documented home overrides only. HOME itself is never changed.
const layouts = {
  pi: ['PI_CODING_AGENT_DIR', ['.pi', 'agent'], ['sessions', 'logs', 'cache', 'tmp']],
  omp: ['PI_CODING_AGENT_DIR', ['.omp', 'agent'], ['sessions', 'logs', 'cache', 'tmp']],
  codebuddy: ['CODEBUDDY_CONFIG_DIR', ['.codebuddy'], ['projects', 'sessions', 'logs', 'debug', 'cache', 'todos', 'shell-snapshots']],
  'qoder-cn': ['QODERCN_CONFIG_DIR', ['.qoder-cn'], ['projects', 'sessions', 'logs', 'cache', 'todos']],
  qoder: ['QODER_CONFIG_DIR', ['.qoder'], ['projects', 'sessions', 'logs', 'cache', 'todos']],
  copilot: ['COPILOT_HOME', ['.copilot'], ['session-state', 'sessions', 'logs', 'cache']],
  hermes: ['HERMES_HOME', ['.hermes'], ['sessions', 'logs', 'cache', 'state.db', 'state.db-shm', 'state.db-wal']],
};
async function linkConfiguration(source, target, transient) {
  let entries;
  try { entries = await readdir(source); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return; }
  for (const name of entries) {
    if (!transient.includes(name)) await symlink(resolve(source, name), join(target, name));
  }
}
export function createCliRuntimeExecution(execution, id, {
  environment = process.env, home = homedir(), temporaryRoot = tmpdir(),
} = {}) {
  if (id === 'grok') return createGrokRuntimeExecution(execution, {
    home: environment.GROK_HOME || join(home, '.grok'), temporaryRoot,
  });
  if (!layouts[id] && !['gemini-cli', 'opencode'].includes(id)) return execution;
  return {
    async prepare(input) {
      // Named OMP profiles ignore its agent-dir override. Do not silently
      // replace the user's selected profile with an empty/default profile.
      if (id === 'omp' && (environment.OMP_PROFILE || environment.PI_PROFILE)) {
        throw driverError('WORKBENCH_CLI_PROFILE_UNSUPPORTED', 'Oh My Pi named-profile runtime isolation needs version-specific verification; the selected profile was not changed');
      }
      const prepared = await execution.prepare(input);
      let root;
      try {
        root = await mkdtemp(join(temporaryRoot, `dsh-${id}-`));
        await chmod(root, 0o700);
        const env = { ...prepared.launchEnvironment };
        if (layouts[id]) {
          const [variable, suffix, transient] = layouts[id];
          await linkConfiguration(environment[variable] || join(home, ...suffix), root, transient);
          env[variable] = root;
        } else if (id === 'gemini-cli') {
          // GEMINI_CLI_HOME is a parent home, not the .gemini directory.
          const target = join(root, '.gemini');
          await mkdir(target, { mode: 0o700 });
          await linkConfiguration(join(environment.GEMINI_CLI_HOME || home, '.gemini'), target,
            ['tmp', 'history', 'logs', 'cache', 'installation_id', 'projects.json']);
          env.GEMINI_CLI_HOME = root;
        } else {
          // Preserve the original XDG config path and auth data as read-only
          // links; databases/logs/cache belong to this private invocation.
          for (const [variable, fallback, transient] of [
            ['XDG_DATA_HOME', ['.local', 'share'], ['log', 'logs', 'bin', 'opencode.db', 'opencode.db-shm', 'opencode.db-wal', 'storage']],
            ['XDG_STATE_HOME', ['.local', 'state'], ['history', 'prompt-history.jsonl']],
          ]) {
            const parent = join(root, variable);
            const target = join(parent, 'opencode');
            await mkdir(target, { recursive: true, mode: 0o700 });
            await linkConfiguration(join(environment[variable] || join(home, ...fallback), 'opencode'), target, transient);
            env[variable] = parent;
          }
          env.XDG_CONFIG_HOME = environment.XDG_CONFIG_HOME || join(home, '.config');
          env.XDG_CACHE_HOME = join(root, 'cache');
          env.OPENCODE_DB = join(root, 'opencode.db');
        }
        let closing;
        return transferConfinement(prepared, { ...prepared, launchEnvironment: env,
          close: () => closing ??= (async () => {
            try { await prepared.close(); }
            finally { await rm(root, { recursive: true, force: true }); }
          })(),
        });
      } catch {
        try { await prepared.close(); }
        finally { if (root) await rm(root, { recursive: true, force: true }); }
        throw driverError('WORKBENCH_CLI_STATE_UNAVAILABLE', `${id} private runtime state could not be prepared; configuration and sandbox permissions were not changed`);
      }
    },
  };
}

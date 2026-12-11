import { join } from 'node:path';
import { cliDefinition, configuredCliArgv } from '../cli-catalog.js';
import { launcherEnvironment } from '../connection-manager.js';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { createTrustedCliExecution } from './trusted-execution.mjs';
import { loadOptionalSdk } from './optional-sdk.mjs';
import { createQwenCodeBackend } from './adapters/qwen-code/backend.mjs';
import { createKimiCodeBackend } from './adapters/kimi-code/backend.mjs';

const constructors = { 'qwen-code': createQwenCodeBackend, 'kimi-code': createKimiCodeBackend };
const dependencies = { 'qwen-code': ['@qwen-code/sdk'], 'kimi-code': ['@agentclientprotocol/sdk', 'smol-toml', 'diff'] };
export const name = 'local-harness-external-driver';
export const inject = ['localHarnessRuntime', 'localHarnessWorkbench', 'sandboxPolicy', 'sandbox', 'subprocess', ...DRIVER_SERVICES];

export async function apply(ctx, { harnessId } = {}) {
  const construct = constructors[harnessId], row = cliDefinition(harnessId);
  if (!construct || !row?.implemented) throw new TypeError('Unknown external driver');
  const runtime = ctx.get('localHarnessRuntime'), config = runtime?.config;
  const argv = config && configuredCliArgv(config, harnessId);
  if (!argv || config.cli?.[harnessId]?.enabled === false) return;
  // Import availability is only driver eligibility. Exact Session preflight
  // remains mandatory for native identity, authentication, models and policy.
  let reason;
  try { for (const dependency of dependencies[harnessId]) await loadOptionalSdk(dependency); }
  catch (error) { reason = error.code === 'WORKBENCH_DEPENDENCY_UNAVAILABLE' ? 'Required dependency unavailable' : 'Adapter dependency could not load'; }
  if (reason) {
    const unregister = ctx.localHarnessWorkbench.register({ id: harnessId, name: row.name, presetId: row.presetId, ready: false, reason });
    ctx.effect(() => unregister);
    return;
  }
  const backend = construct({ argv, environment: { ...process.env, ...launcherEnvironment(argv, ctx.get('profileContext')) },
    subprocess: ctx.subprocess, timeoutMs: config.rpcTimeoutMs,
    execution: createTrustedCliExecution({ sandboxPolicy: ctx.sandboxPolicy, sandbox: ctx.sandbox,
        subprocess:ctx.subprocess,profileContext:ctx.get('profileContext'),cli:row,windowsSandbox:config.windowsSandbox,warn:message=>ctx.logger?.warn?.(message),
      directory: join(config.directory, 'native-launchers', harnessId) }) });
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  const unregister = ctx.localHarnessWorkbench.register({ ...backend, name: row.name, presetId: row.presetId, factory, ready: true });
  ctx.effect(() => async () => { unregister(); await factory.dispose(); });
}

import { createClaudeWorkbenchBackend } from './claude-backend.mjs';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { effectiveDshPermission, effectiveDshPolicy } from './permissions.mjs';

export const name = 'local-harness-claude-driver';
export const inject = ['localHarnessRuntime', 'localHarnessWorkbench', 'sandboxPolicy', ...DRIVER_SERVICES];

export async function apply(ctx) {
  const runtime = ctx.get('localHarnessRuntime');
  if (runtime?.config?.cli?.claude?.enabled === false) return;
  if (!runtime?.claudeBackend) return;
  const backend = createClaudeWorkbenchBackend({
    backend: runtime.claudeBackend,
    permissionFor: session => effectiveDshPermission(session, ctx.sandboxPolicy),
    policyFor: session => effectiveDshPolicy(session, ctx.sandboxPolicy),
  });
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  const adapter = {
    ...backend,
    name: 'Claude Code',
    presetId: 'local-harness/claude',
    factory,
    ready: true,
    preflight: context => backend.preflight(context),
  };
  const unregister = ctx.localHarnessWorkbench.register(adapter);
  ctx.effect(() => async () => { unregister(); await factory.dispose(); });
}

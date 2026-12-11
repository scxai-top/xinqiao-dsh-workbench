import { createCodexWorkbenchBackend } from './codex-backend.mjs';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { effectiveDshPermission } from './permissions.mjs';

export const name = 'local-harness-codex-driver';
export const inject = ['localHarnessRuntime', 'localHarnessWorkbench', 'sandboxPolicy', ...DRIVER_SERVICES];

export async function apply(ctx) {
  const runtime = ctx.get('localHarnessRuntime');
  if (runtime?.config?.cli?.codex?.enabled === false) return;
  if (!runtime?.codexBackend) throw new Error('The Codex delegation backend is unavailable');
  const permissionFor = session => effectiveDshPermission(session, ctx.sandboxPolicy);
  const backend = createCodexWorkbenchBackend({ backend: runtime.codexBackend, permissionFor,
    sessionImport: runtime.codexSessionImport });
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  const adapter = {
    ...backend,
    name: 'Codex',
    presetId: 'local-harness/codex',
    factory,
    ready: true,
    preflight: context => backend.preflight(context),
  };
  const unregister = ctx.localHarnessWorkbench.register(adapter);
  ctx.effect(() => async () => { unregister(); await factory.dispose(); });
}

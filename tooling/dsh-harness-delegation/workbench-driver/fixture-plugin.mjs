import { z } from 'zod';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { deterministicFixtureBackend } from './deterministic-fixture.mjs';

export const name = 'local-harness-deterministic-fixture';
export const inject = ['localHarnessWorkbench', ...DRIVER_SERVICES];
export const Config = z.object({ enabled: z.literal(true), delayMs: z.number().int().min(0).max(1000).default(30) });

export async function apply(ctx, input) {
  const config = Config.parse(input);
  const backend = deterministicFixtureBackend({ delayMs: config.delayMs });
  const factory = await createWorkbenchAgentFactory(ctx, { backend });
  const unregister = ctx.localHarnessWorkbench.register({
    id: backend.id, name: 'Deterministic Fixture', presetId: 'local-harness/deterministic-fixture',
    factory, defaultSelection: backend.defaultSelection, preflight: async () => {}, models: { groups: [{ id: backend.id, name: 'Deterministic Test Backend', models: [
      { id: 'echo', name: 'Test Echo', available: true },
      { id: 'uppercase', name: 'Test Uppercase', available: true },
    ] }], failures: [] }, testOnly: true, ready: true,
  });
  ctx.effect(() => async () => { await unregister(); await factory.dispose(); });
}

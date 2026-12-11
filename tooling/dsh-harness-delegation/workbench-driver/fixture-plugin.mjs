/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

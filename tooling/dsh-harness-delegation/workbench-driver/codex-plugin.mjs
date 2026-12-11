/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

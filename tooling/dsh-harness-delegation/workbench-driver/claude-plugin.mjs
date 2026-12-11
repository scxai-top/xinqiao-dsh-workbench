/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

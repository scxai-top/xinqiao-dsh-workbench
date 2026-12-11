/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { CLI_CATALOG, configuredCliArgv } from '../cli-catalog.js';
import { launcherEnvironment } from '../connection-manager.js';
import { join } from 'node:path';
import { createWorkbenchAgentFactory, DRIVER_SERVICES } from './index.mjs';
import { createTrustedCliExecution } from './trusted-execution.mjs';
import { createGenericCliBackend } from './adapters/generic-cli/backend.mjs';
import { createCliRuntimeExecution } from './adapters/generic-cli/runtime-state.mjs';

export const name = 'local-harness-generic-cli-drivers';
export const inject = ['localHarnessRuntime', 'localHarnessWorkbench', 'sandboxPolicy', 'sandbox', 'subprocess', ...DRIVER_SERVICES];

const genericRows = CLI_CATALOG.filter(row => row.adapter === 'generic-stdio');

export async function apply(ctx) {
  const runtime = ctx.get('localHarnessRuntime');
  const config = runtime?.config;
  if (!config) return;
  const registrations = [];

  for (const row of genericRows) {
    const argv = configuredCliArgv(config, row.id);
    if (!argv || config.cli?.[row.id]?.enabled === false || !row.adapterConfig || row.adapterConfig.pendingReason) {
      registrations.push(ctx.localHarnessWorkbench.register({
        id: row.id,
        name: row.name,
        presetId: row.presetId,
        ready: false,
        reason: row.adapterConfig?.pendingReason ?? (!row.adapterConfig ? 'CLI 无界面协议尚未配置（兼容待验证）' : 'CLI is not configured'),
        capabilities: row.capabilities,
      }));
      continue;
    }

    const execution = createTrustedCliExecution({
      sandboxPolicy: ctx.sandboxPolicy,
      sandbox: ctx.sandbox,
      subprocess:ctx.subprocess,profileContext:ctx.get('profileContext'),cli:row,windowsSandbox:config.windowsSandbox,warn:message=>ctx.logger?.warn?.(message),
      directory: join(config.directory, 'native-launchers', row.id),
    });
    const backend = createGenericCliBackend({
      id: row.id,
      name: row.name,
      argv,
      promptArgs: row.adapterConfig.promptArgs,
      outputFormat: row.adapterConfig.outputFormat,
      inputFormat: row.adapterConfig.inputFormat,
      promptFileFlag: row.adapterConfig.promptFileFlag,
      environment: { ...process.env, ...launcherEnvironment(argv, ctx.get('profileContext')) },
      subprocess: ctx.subprocess,
      timeoutMs: config.toolTimeoutMs,
      execution: createCliRuntimeExecution(execution, row.id),
    });
    const factory = await createWorkbenchAgentFactory(ctx, { backend });
    registrations.push(ctx.localHarnessWorkbench.register({
      ...backend,
      presetId: row.presetId,
      factory,
      ready: true,
      capabilities: row.capabilities,
    }));
    ctx.effect(() => async () => { await factory.dispose(); });
  }

  ctx.effect(() => async () => {
    for (const unregister of registrations.reverse()) await unregister();
  });
}

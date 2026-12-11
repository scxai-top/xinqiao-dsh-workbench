/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { cliDefinition, configuredCliArgv } from './cli-catalog.js';

const fail = (code, message) => Object.assign(new Error(message), { code });

// Configuration and a supported protocol are separate from installation and
// credentials. Never launch/login/download or silently substitute an executor.
export function assertConfiguredDelegationTarget(config, harness) {
  const row = cliDefinition(harness);
  if (!row?.implemented) throw fail('CLI_ADAPTER_UNAVAILABLE', 'This CLI does not have a delegation adapter');
  if (row.adapter === 'generic-stdio' && (!row.adapterConfig || row.adapterConfig.pendingReason)) {
    throw fail('CLI_PROTOCOL_PENDING', row.adapterConfig?.pendingReason ?? 'This CLI delegation protocol is pending compatibility verification');
  }
  if (config.cli?.[harness]?.enabled === false) throw fail('CLI_DISABLED', `${row.name} is disabled; no delegation was sent`);
  if (!configuredCliArgv(config, harness)) throw fail('CLI_NOT_CONFIGURED', `${row.name} is not configured; install and configure it on this computer before delegating`);
  return row;
}

export async function assertLiveDelegationTarget(config, harness, workbench, subprocess) {
  const row = assertConfiguredDelegationTarget(config, harness);
  if (typeof workbench?.describe !== 'function') {
    throw fail('CLI_DRIVER_UNAVAILABLE', 'The live CLI delegation registry is unavailable; no delegation was sent');
  }
  const roster = await workbench.describe();
  const target = roster?.harnesses?.find(item => item.id === harness);
  if (target?.available !== true) throw fail('CLI_DRIVER_UNAVAILABLE', `${row.name} delegation driver is not ready; inspect this CLI in connection management`);
  if (!target.presets?.some(preset => preset.id === row.presetId && preset.available === true)) {
    throw fail('CLI_PRESET_UNAVAILABLE', `${row.name} conversation preset is missing or unavailable; repair or update the delegation plugin`);
  }
  if (typeof subprocess?.resolveExecutable === 'function') {
    try { await subprocess.resolveExecutable(configuredCliArgv(config, harness)[0]); }
    catch { throw fail('CLI_NOT_INSTALLED', `${row.name} executable is unavailable on this computer; install or repair its connection before delegating`); }
  }
  return row;
}

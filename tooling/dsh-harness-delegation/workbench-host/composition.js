/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { EntryTree } from '@deepseek-ai/cordis-plugin-loader'
import * as registry from './registry.js'
import * as presets from './preset-registry.js'
import * as controller from './controller.js'

export const name = 'local-harness-workbench-composition'
export const inject = ['loader', 'configEditor']

const replacements = new Map([
  ['@deepseek-ai/dsh-agent', registry],
  ['@deepseek-ai/dsh-agent-preset-registry', presets],
  ['@deepseek-ai/dsh-api-session-controller', controller],
])

// The tree owns these entries. Their installed package identities retain the
// official browser companions while their Host implementations are subclasses.
export class WorkbenchProviderTree extends EntryTree {
  import(specifier, getOuterStack) {
    return replacements.get(specifier) ?? super.import(specifier, getOuterStack)
  }
  commit(_change) {}
}

export async function apply(ctx, config) {
  const originalConfig = (id, fallback) => {
    const row = ctx.configEditor.configuration().find(item => item.entry.options.id === id)
    return row?.entry.options.config ?? fallback
  }
  const agents = originalConfig('agent', config?.agents)
  const presetsConfig = originalConfig('agent-preset-registry', config?.presets)
  const controller = originalConfig('session-controller', config?.controller)
  if (!config || typeof presetsConfig?.default !== 'string' || !presetsConfig.default.trim()) {
    throw new Error('Workbench composition requires the original AgentPresetRegistry configuration')
  }
  const tree = new WorkbenchProviderTree(ctx)
  ctx.effect(() => () => tree.root.stop())
  await tree.root.update([
    { id: 'agent', name: '@deepseek-ai/dsh-agent', ...(agents === undefined ? {} : { config: agents }) },
    { id: 'agent-preset-registry', name: '@deepseek-ai/dsh-agent-preset-registry', config: presetsConfig },
    { id: 'session-controller', name: '@deepseek-ai/dsh-api-session-controller', config: controller ?? {} },
  ])
}

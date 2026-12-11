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

import { AgentPresetRegistry } from '@deepseek-ai/dsh-agent-preset-registry'

export default class WorkbenchPresetRegistry extends AgentPresetRegistry {
  constructor(ctx, config) { super(ctx, config); this.workbenchRuntime = { ctx } }

  select(agent, presetId) {
    const workbench = this.workbenchRuntime.ctx.get('localHarnessWorkbench')
    if (!workbench) throw new Error('Workbench selection service is unavailable')
    return workbench.core.selectPreset(agent, presetId, current => super.select(current, presetId))
  }

  mount(context, presetId) {
    const workbench = this.workbenchRuntime.ctx.get('localHarnessWorkbench')
    if (!workbench) return super.mount(context, presetId)
    return workbench.core.guardMount(context, presetId, () => super.mount(context, presetId))
  }

  recompose(context, presetId) {
    const workbench = this.workbenchRuntime.ctx.get('localHarnessWorkbench')
    if (!workbench) throw new Error('Workbench selection service is unavailable')
    return workbench.core.guardMount(context, presetId, () => super.recompose(context, presetId))
  }
}

import { AgentRegistry } from '@deepseek-ai/dsh-agent'

export default class WorkbenchAgentRegistry extends AgentRegistry {
  constructor(ctx) { super(ctx); this.workbenchRuntime = { ctx } }

  setFactory(nativeFactory) {
    const invoke = (method, ownerCtx, options) => {
      const workbench = this.workbenchRuntime.ctx.get('localHarnessWorkbench')
      if (!workbench) throw new Error('Workbench routing service is unavailable')
      return workbench.core.invokeFactory(nativeFactory, method, ownerCtx, options)
    }
    return super.setFactory({
      createAgent: (ownerCtx, options) => invoke('createAgent', ownerCtx, options),
      resume: (ownerCtx, options) => invoke('resume', ownerCtx, options),
    })
  }
}

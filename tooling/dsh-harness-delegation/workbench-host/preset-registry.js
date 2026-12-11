/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

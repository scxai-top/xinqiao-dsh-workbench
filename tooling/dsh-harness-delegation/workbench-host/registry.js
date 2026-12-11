/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

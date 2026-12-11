import { SessionController } from '@deepseek-ai/dsh-api-session-controller'
import { Service } from '@deepseek-ai/cordis'
import { installRemovalRelay } from './removal-relay.js'

export default class WorkbenchSessionController extends SessionController {
  static inject = [...SessionController.inject, 'localHarnessWorkbench']

  constructor(ctx, config) {
    super(ctx, config)
    this.workbenchRuntime = { ctx }
    const unbind = ctx.localHarnessWorkbench.core.bindController({
      create: request => super.create(request),
      selectModel: request => super.selectModel(request),
      modelCatalog: () => super.modelCatalog(),
    })
    ctx.effect(() => unbind)
  }

  async [Service.init]() {
    const relay = installRemovalRelay(this.workbenchRuntime.ctx, session => this.workbenchCore.isReplacingSession(session))
    try {
      await super[Service.init]()
      relay.finish()
    } finally { relay.stop() }
  }

  get workbenchCore() { return this.workbenchRuntime.ctx.localHarnessWorkbench.core }
  create(request) { return this.workbenchCore.create(request, (next = request) => super.create(next)) }
  prompt(request, signal) { return this.workbenchCore.admit(request.sessionId, () => super.prompt(request, signal)) }
  selectModel(request) { return this.workbenchCore.nativeModel(request.sessionId, () => super.selectModel(request)) }
  updateQueue(request) { return this.workbenchCore.admit(request.sessionId, () => super.updateQueue(request)) }
  cancel(request) { return this.workbenchCore.admit(request.sessionId, () => super.cancel(request)) }
  rename(request) { return this.workbenchCore.admit(request.sessionId, () => super.rename(request)) }
  fork(request) { return this.workbenchCore.admit(request.sessionId, () => super.fork(request)) }
  resolveAgent(sessionId) { return this.workbenchCore.admit(sessionId, () => super.resolveAgent(sessionId)) }
}

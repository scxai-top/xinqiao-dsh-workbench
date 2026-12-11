/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export const DEFAULT_IDLE_RELEASE = Object.freeze({ enabled: false, timeoutMinutes: 10 })

export function idleReleaseSettings(value) {
  if (!value || typeof value.enabled !== 'boolean' || !Number.isInteger(value.timeoutMinutes) ||
      value.timeoutMinutes < 5 || value.timeoutMinutes > 1440) throw new TypeError('Invalid idle release settings')
  return { enabled: value.enabled, timeoutMinutes: value.timeoutMinutes }
}

/** Only inspects already-owned handles. Session resolution/preflight is deliberately absent. */
export class IdleRelease {
  constructor({ handles, queue, release, failed, now = Date.now, interval = setInterval, clear = clearInterval }) {
    Object.assign(this, { handles, queue, release, failed, now, interval, clear })
    this.settings = { ...DEFAULT_IDLE_RELEASE }
    this.scheduled = new Set()
    this.failures = new WeakSet()
  }
  configure(value) {
    const settings = idleReleaseSettings(value)
    if (this.stopped) throw new Error('Host is stopping')
    this.settings = settings
    if (settings.enabled && !this.timer) {
      this.timer = this.interval(() => { void this.check() }, 60000)
      this.timer.unref?.()
    } else if (!settings.enabled && this.timer) {
      this.clear(this.timer)
      this.timer = undefined
    }
  }
  view(id, handle, queued = false) {
    let facts
    try {
      facts = handle.lifecycle?.() ?? { state: handle.agent?.status === 'running' ? 'running' : 'blocked',
        reason: handle.agent?.status === 'running' ? 'operation' : 'unsupported', lastActivityAt: null }
    } catch { facts = { state: 'blocked', reason: 'persistence', lastActivityAt: null } }
    const lastActivityAt = facts.lastActivityAt ?? null
    const inactiveMs = lastActivityAt === null ? null : Math.max(0, this.now() - lastActivityAt)
    let { state, reason } = facts
    if (this.failures.has(handle)) { state = 'failed'; reason = 'close-failed' }
    else if (state === 'idle') {
      if (!queued && this.queue.pending.has(id)) { state = 'busy'; reason = 'operation' }
      else if (!this.settings.enabled) reason = 'disabled'
      else if (inactiveMs < this.settings.timeoutMinutes * 60000) reason = 'timeout'
    }
    return { sessionId: id, harnessId: handle.harnessId, state, reason, lastActivityAt, inactiveMs }
  }
  list() { return [...this.handles()].map(([id, handle]) => this.view(id, handle)) }
  eligible(id, handle, queued = false) {
    if (this.stopped || !this.settings.enabled || !handle.releaseIdle) return false
    const view = this.view(id, handle, queued)
    return view.state === 'idle' && view.reason === 'none'
  }
  async check() {
    if (this.stopped || !this.settings.enabled) return
    const tasks = []
    for (const [id, handle] of this.handles()) {
      if (this.scheduled.has(id) || !this.eligible(id, handle)) continue
      this.scheduled.add(id)
      tasks.push(this.queue.run(id, async () => {
        if (new Map(this.handles()).get(id) !== handle || !this.eligible(id, handle, true)) return
        try { await this.release(id, handle) }
        catch (error) { this.failures.add(handle); this.failed(id, error) }
      }).finally(() => this.scheduled.delete(id)))
    }
    await Promise.allSettled(tasks)
  }
  stop() {
    if (this.stopped) return
    this.configure({ ...this.settings, enabled: false })
    this.stopped = true
  }
}

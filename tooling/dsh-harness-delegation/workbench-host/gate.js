/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { AsyncLocalStorage } from 'node:async_hooks'

export class SessionGate {
  constructor() { this.pending = new Map(); this.context = new AsyncLocalStorage() }

  run(id, operation) {
    const current = this.context.getStore()
    if (current?.active && current.id === id) return Promise.resolve().then(operation)
    const task = (this.pending.get(id) ?? Promise.resolve()).then(async () => {
      const token = { id, active: true }
      try { return await this.context.run(token, operation) }
      finally { token.active = false }
    })
    const tail = task.then(() => undefined, () => undefined)
    this.pending.set(id, tail)
    return task.finally(() => { if (this.pending.get(id) === tail) this.pending.delete(id) })
  }

  async drain() { await Promise.all([...this.pending.values()]) }
}

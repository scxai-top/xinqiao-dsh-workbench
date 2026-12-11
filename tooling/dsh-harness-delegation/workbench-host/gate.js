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

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const clone = value => structuredClone(value)
const emptyState = () => ({ version: 1, watches: [], outbox: [] })
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const timestamp = value => Number.isSafeInteger(value) && value >= 0
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const storageUnknown = cause => Object.assign(new Error('delegation-watch-store-unknown-state', { cause }), {
  code: 'delegation-watch-store-unknown-state',
})

export function validateWatchState(state) {
  if (!object(state) || state.version !== 1 || !Array.isArray(state.watches) || !Array.isArray(state.outbox)) {
    throw new Error('invalid-delegation-watch-store')
  }
  const watchIds = new Set()
  for (const watch of state.watches) {
    if (!object(watch) || !nonempty(watch.id) || watchIds.has(watch.id) ||
        !nonempty(watch.parentId) || !nonempty(watch.childId) || !nonempty(watch.requestId) ||
        !nonempty(watch.harnessId) || watch.parentId === watch.childId ||
        !['prepared', 'active', 'terminal', 'expired', 'blocked'].includes(watch.state) ||
        !['initial-read', 'synchronous', 'background', 'reconcile'].includes(watch.delivery) ||
        !timestamp(watch.createdAtMs) || !timestamp(watch.updatedAtMs) ||
        !timestamp(watch.expiresAtMs) || watch.updatedAtMs < watch.createdAtMs ||
        watch.expiresAtMs < watch.createdAtMs) throw new Error('invalid-delegation-watch-record')
    watchIds.add(watch.id)
  }
  const notificationIds = new Set()
  for (const item of state.outbox) {
    if (!object(item) || !nonempty(item.id) || notificationIds.has(item.id) ||
        !nonempty(item.parentId) || !nonempty(item.requestId) ||
        !['pending', 'dispatching', 'admitted', 'unknown', 'blocked'].includes(item.state) ||
        item.templateVersion !== 1 || !nonempty(item.payloadDigest) ||
        !Array.isArray(item.targets) || item.targets.length < 1 || item.targets.length > 20 ||
        item.targets.some(target => !object(target) || !watchIds.has(target.watchId) || !nonempty(target.childId) ||
          !nonempty(target.requestId) || !nonempty(target.harnessId) ||
          !['terminal', 'expired', 'unreadable'].includes(target.reason))) {
      throw new Error('invalid-delegation-outbox-record')
    }
    const targetIds = new Set()
    for (const target of item.targets) {
      const watch = state.watches.find(record => record.id === target.watchId)
      if (targetIds.has(target.watchId) || watch.parentId !== item.parentId ||
          watch.childId !== target.childId || watch.requestId !== target.requestId ||
          watch.harnessId !== target.harnessId) throw new Error('invalid-delegation-outbox-target')
      targetIds.add(target.watchId)
    }
    notificationIds.add(item.id)
  }
  return state
}

/** A single durable record keeps watch transitions and their outbox together. */
export function createDelegationWatchStore({ table, file } = {}) {
  if (!table && !file) throw new Error('delegation-watch-storage-required')
  let state
  let closed = false
  let poisoned
  let writes = Promise.resolve()
  const ready = (async () => {
    let saved
    if (table) saved = await table.get('state')
    else {
      try { saved = JSON.parse(await readFile(file, 'utf8')) }
      catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    state = clone(validateWatchState(saved === undefined ? emptyState() : saved))
  })()
  // Initialization may reject before the caller performs its first operation.
  ready.catch(() => {})
  async function persist(next) {
    if (table) return table.put('state', next)
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    const temporary = join(dirname(file), `.${randomUUID()}.tmp`)
    try {
      const handle = await open(temporary, 'wx', 0o600)
      try { await handle.writeFile(JSON.stringify(next)); await handle.sync() }
      finally { await handle.close() }
      await rename(temporary, file)
    } finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error }) }
  }
  return {
    async read() { await ready; if (poisoned) throw poisoned; return clone(state) },
    transact(update) {
      if (closed) return Promise.reject(new Error('delegation-watch-store-closed'))
      const operation = writes.then(async () => {
        await ready
        if (poisoned) throw poisoned
        const next = clone(state)
        const result = update(next)
        if (result?.then) {
          Promise.resolve(result).catch(() => {})
          throw new TypeError('Watch storage updates must be synchronous')
        }
        validateWatchState(next)
        const committed = clone(next)
        const returned = clone(result)
        try { await persist(clone(committed)) }
        catch (error) { poisoned = storageUnknown(error); throw poisoned }
        state = committed
        return returned
      })
      writes = operation.catch(() => {})
      return operation
    },
    async close() { closed = true; await writes; await ready },
  }
}

export async function openDelegationWatchStore({ storageDomain, file } = {}) {
  // Official modules are loaded only inside the DSH Host, not by the package verifier.
  if (!storageDomain) return createDelegationWatchStore({ file })
  const [{ defineDomain, domainTable }, { z }] = await Promise.all([
    import('@deepseek-ai/dsh-storage-domain'), import('zod'),
  ])
  const domain = await storageDomain.open(defineDomain({
    name: 'local_harness_delegation_watch',
    version: 1,
    tables: { records: domainTable(z.object({
      version: z.literal(1), watches: z.array(z.unknown()), outbox: z.array(z.unknown()),
    })) },
  }))
  const store = createDelegationWatchStore({ table: domain.table('records') })
  return {
    read: () => store.read(),
    transact: update => store.transact(update),
    async close() { try { await store.close() } finally { await domain.close() } },
  }
}

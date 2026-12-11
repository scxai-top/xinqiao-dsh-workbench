/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createScope, scopeTarget } from '@deepseek-ai/dsh-scope'
import { installRemovalRelay } from './removal-relay.js'

export const inject = ['appReady', 'appExit', 'sessions']

export function apply(ctx) {
  let pending
  ctx.effect(() => async () => { await pending })
  ctx.appReady.onReady(() => {
    pending = probe(ctx)
    void pending.then(() => ctx.appExit(0), error => { process.stderr.write(`${error.stack}\n`); ctx.appExit(1) })
  })
}

async function probe(ctx) {
  const results = []
  const check = async (name, operation) => { await operation(); results.push({ name, passed: true }) }
  const ownerKey = {}, otherKey = {}
  const owner = createScope(ctx, ownerKey), other = createScope(ctx, otherKey)
  const replacing = new WeakSet(), relayed = [], cleanup = [], globalCleanup = [], otherCleanup = [], receivers = []
  const relay = installRemovalRelay(owner.ctx, session => replacing.has(session))
  const stopGlobal = owner.ctx.on('session/disposed', session => globalCleanup.push(session), { global: true })
  other.ctx.on('session/disposed', session => otherCleanup.push(session))
  ctx.on('session/disposed', session => cleanup.push(session))
  const stopRelay = owner.ctx.on('session/disposed', function (session) { receivers.push(this); relayed.push(session) })
  relay.finish()
  const make = id => {
    const session = owner.ctx.sessions.prepare(id, { meta: { cwd: process.cwd() } })
    const dispose = owner.ctx.sessions.enter(session)
    owner.ctx.sessions.announce(session)
    return { session, dispose }
  }
  await check('real Session detach suppresses the relay but preserves global and unrelated cleanup', async () => {
    const first = make('relay-exact-object')
    replacing.add(first.session)
    await first.dispose()
    assert.equal(relayed.length, 0)
    assert.deepEqual(cleanup, [first.session])
    assert.deepEqual(globalCleanup, [first.session])
    assert.equal(otherCleanup.length, 0)
    replacing.delete(first.session)
    const second = make('relay-exact-object')
    await second.dispose()
    assert.deepEqual(relayed, [second.session])
    assert.equal(cleanup.length, 2)
    assert.equal(globalCleanup.length, 2)
    assert.notEqual(first.session, second.session)
  })
  await check('dispatch receiver and owning scope filter survive wrapping', () => {
    const carrier = scopeTarget({}, ownerKey)
    const session = { id: 'receiver-test' }
    owner.ctx.emit(carrier, 'session/disposed', session)
    assert.equal(receivers.at(-1), carrier)
    assert.equal(relayed.at(-1), session)
    assert.equal(otherCleanup.length, 0)
  })
  await check('returned listener disposer removes exactly the replacement registration', async () => {
    const before = relayed.length
    await stopRelay()
    await stopRelay()
    const next = make('relay-explicit-dispose')
    await next.dispose()
    assert.equal(relayed.length, before)
    assert.equal(globalCleanup.at(-1), next.session)
  })
  await check('owner fiber teardown removes the wrapped callback and leaves other fibers alive', async () => {
    const scope = createScope(ctx, {})
    const temporary = installRemovalRelay(scope.ctx, () => false)
    const calls = []
    scope.ctx.on('session/disposed', session => calls.push(session))
    temporary.finish()
    await scope.dispose()
    ctx.emit('session/disposed', { id: 'after-owner-dispose' })
    assert.equal(calls.length, 0)
    assert.equal(otherCleanup.at(-1).id, 'after-owner-dispose')
  })
  await check('zero or duplicate local relay registrations fail closed', async () => {
    for (const count of [0, 2]) {
      const scope = createScope(ctx, {})
      const candidate = installRemovalRelay(scope.ctx, () => false)
      try {
        if (!count) assert.throws(() => candidate.finish(), /expected one/)
        else {
          scope.ctx.on('session/disposed', () => {})
          assert.throws(() => scope.ctx.on('session/disposed', () => {}), /multiple local/)
        }
      } finally { candidate.stop(); await scope.dispose() }
    }
  })
  await stopGlobal()
  await owner.dispose()
  await other.dispose()
  const report = { passed: true, node: process.version, pid: process.pid, runId: process.env.WORKBENCH_RELAY_RUN_ID, results }
  await writeFile(join(process.env.WORKBENCH_RELAY_ROOT, 'result.json'), JSON.stringify(report, null, 2))
  process.stdout.write(`WORKBENCH_RELAY_RESULT ${JSON.stringify(report)}\n`)
}

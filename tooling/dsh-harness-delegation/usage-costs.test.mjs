/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict'
import test from 'node:test'
import { addCost, costTotals, createUsagePriceResolver, parseUsageCost, publicCost } from './usage-costs.mjs'

const price = { provider: 'relay', model: 'model', currency: 'USD', source: 'fixture-price-list',
  effectiveFromMs: 100, effectiveToMs: 200, unitTokens: 1_000_000,
  input: 2, output: 10, cacheRead: 0.2, cacheWrite: 3, cacheWrite1h: 4 }
const request = { provider: 'relay', model: 'model', harness: 'claude', occurredAtMs: 100,
  inputTokens: 1000, outputTokens: 100, cachedInputTokens: 200, cacheWriteInputTokens: 100,
  cacheWrite1hInputTokens: 40 }

test('exact provider/model/interval tariffs price disjoint caches and retain provenance', () => {
  const resolve = createUsagePriceResolver([price])
  const fact = resolve(request)
  assert.equal(fact.amount, (700 * 2 + 200 * 0.2 + 60 * 3 + 40 * 4 + 100 * 10) / 1_000_000)
  assert.equal(fact.kind, 'estimated')
  assert.equal(fact.source, price.source)
  assert.equal(fact.effectiveToMs, 200)
  assert.equal(fact.provider, 'relay')
  assert.equal(fact.unitTokens, 1_000_000)
  for (const patch of [{ provider: 'official' }, { model: 'unknown' }, { occurredAtMs: 99 }, { occurredAtMs: 200 },
    { tokensUnknown: true }, { cachedInputTokens: undefined }, { cacheWriteInputTokens: undefined },
    { cacheWrite1hInputTokens: undefined }]) assert.equal(resolve({ ...request, ...patch }), null)
  assert.equal(createUsagePriceResolver([price, price])(request), null)
  assert.equal(createUsagePriceResolver([{ ...price, harness: 'codex' }])(request), null)
})

test('unknown cache tariffs and missing write TTL cannot silently become zero-cost cache tokens', () => {
  assert.equal(createUsagePriceResolver([{ ...price, cacheRead: undefined }])(request), null)
  assert.equal(createUsagePriceResolver([{ ...price, cacheWrite: undefined }])(request), null)
  assert.equal(createUsagePriceResolver([{ ...price, cacheWrite1h: undefined }])(request), null)
  assert.ok(createUsagePriceResolver([{ ...price, cacheWrite1h: undefined }])({
    ...request, cacheWrite1hInputTokens: undefined,
  })) // One uniform write tariff needs no TTL guess.
})

test('reported request facts are validated; a known subtotal is never advertised as a complete bill', () => {
  assert.equal(parseUsageCost({ amount: 2, currency: 'usd', source: 'receipt', kind: 'reported' }), null)
  assert.equal(parseUsageCost({ amount: -1, currency: 'USD', source: 'receipt', kind: 'reported' }), null)
  assert.equal(parseUsageCost({ amount: 1, currency: 'USD', source: 'receipt', kind: 'estimated' }), null)
  assert.throws(() => createUsagePriceResolver([{ ...price, input: NaN }]), /Invalid usage price/)
  const total = costTotals()
  addCost(total, parseUsageCost({ amount: 0, currency: 'USD', source: 'receipt', kind: 'reported' }))
  addCost(total, null)
  const partial = publicCost(total)
  assert.equal(partial.status, 'partial')
  assert.equal(partial.amount, null)
  assert.equal(partial.complete, false)
  assert.equal(partial.byCurrency[0].amount, 0) // Explicit free request is different from missing price.
  assert.equal(partial.unknownRequests, 1)
})

test('currency buckets are never converted or summed together; overflow stays explicit', () => {
  const total = costTotals()
  for (const currency of ['USD', 'CNY']) addCost(total, { amount: 2, currency, kind: 'reported', source: 'fixture' })
  const mixed = publicCost(total)
  assert.equal(mixed.status, 'mixed-currency')
  assert.equal(mixed.amount, null)
  assert.equal(mixed.complete, true) // All facts known, no single-currency total.
  for (let i = 0; i < 2; i++) addCost(total, { amount: Number.MAX_VALUE, currency: 'USD', kind: 'reported', source: 'fixture' })
  const overflow = publicCost(total)
  assert.equal(overflow.status, 'overflow')
  assert.equal(overflow.complete, false)
  assert.equal(overflow.byCurrency.find(row => row.currency === 'USD').amount, null)
})

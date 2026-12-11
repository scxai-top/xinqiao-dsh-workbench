/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0
const label = value => typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[\0\r\n]/u.test(value)
const currency = value => typeof value === 'string' && /^[A-Z]{3}$/u.test(value)

/** Cost facts are trusted Host inputs, never inferred from balances or a model name. */
export function parseUsageCost(value) {
  if (!value || !finite(value.amount) || !currency(value.currency) || !label(value.source) ||
      !['reported', 'estimated'].includes(value.kind)) return null
  const result = { amount: value.amount, currency: value.currency, source: value.source, kind: value.kind }
  if (value.kind === 'estimated') {
    if (!label(value.provider) || !label(value.model) || !Number.isSafeInteger(value.unitTokens) || value.unitTokens < 1 ||
        !Number.isSafeInteger(value.effectiveFromMs) || value.effectiveFromMs < 0 ||
        value.effectiveToMs !== undefined && (!Number.isSafeInteger(value.effectiveToMs) || value.effectiveToMs <= value.effectiveFromMs)) return null
    Object.assign(result, { provider: value.provider, model: value.model, unitTokens: value.unitTokens,
      effectiveFromMs: value.effectiveFromMs, ...(value.effectiveToMs === undefined ? {} : { effectiveToMs: value.effectiveToMs }) })
  }
  return result
}

/** Explicit local price rows only. No fetch, official-price fallback, aliasing or FX conversion. */
export function createUsagePriceResolver(rows) {
  if (!Array.isArray(rows)) throw new TypeError('Usage prices must be an array')
  const prices = rows.map(row => {
    const parsed = parseUsageCost({ ...row, amount: 0, kind: 'estimated' })
    if (!parsed || !finite(row.input) || !finite(row.output) ||
        ['cacheRead', 'cacheWrite', 'cacheWrite1h'].some(field => row[field] !== undefined && !finite(row[field])) ||
        row.harness !== undefined && !label(row.harness)) throw new TypeError('Invalid usage price')
    return { ...row, ...parsed }
  })
  return entry => {
    if (entry.tokensUnknown) return null
    const found = prices.filter(row => row.provider === entry.provider && row.model === entry.model &&
      (row.harness === undefined || row.harness === entry.harness) &&
      entry.occurredAtMs >= row.effectiveFromMs && (row.effectiveToMs === undefined || entry.occurredAtMs < row.effectiveToMs))
    if (found.length !== 1) return null // Overlapping or ambiguous tariffs are not guessed between.
    const row = found[0], read = entry.cachedInputTokens, written = entry.cacheWriteInputTokens
    if (read === undefined || written === undefined) return null
    // A 1h bucket is a subset of writes; unknown write TTL cannot use a distinct 1h tariff.
    if (written > 0 && row.cacheWrite1h !== undefined && entry.cacheWrite1hInputTokens === undefined) return null
    const hour = entry.cacheWrite1hInputTokens ?? 0
    if (read > 0 && row.cacheRead === undefined || written - hour > 0 && row.cacheWrite === undefined ||
        hour > 0 && row.cacheWrite1h === undefined) return null
    const amount = ((entry.inputTokens - read - written) * row.input + read * (row.cacheRead ?? 0) +
      (written - hour) * (row.cacheWrite ?? 0) + hour * (row.cacheWrite1h ?? 0) + entry.outputTokens * row.output) / row.unitTokens
    return parseUsageCost({ ...row, amount, kind: 'estimated' })
  }
}

export function costTotals() {
  return { knownRequests: 0, unknownRequests: 0, reportedRequests: 0, estimatedRequests: 0,
    byCurrency: new Map(), sources: new Map(), sourcesTruncated: false }
}

export function addCost(total, fact) {
  if (!fact) { total.unknownRequests++; return }
  total.knownRequests++
  total[`${fact.kind}Requests`]++
  const row = total.byCurrency.get(fact.currency) ?? { currency: fact.currency, amount: 0, requests: 0 }
  row.amount += fact.amount
  row.requests++
  total.byCurrency.set(fact.currency, row)
  const { amount, ...source } = fact
  const key = JSON.stringify(source)
  if (total.sources.size < 128 || total.sources.has(key)) total.sources.set(key, source)
  else total.sourcesTruncated = true
}

export function publicCost(total, { sourceComplete = true } = {}) {
  const byCurrency = [...total.byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency))
  const valid = byCurrency.every(row => Number.isFinite(row.amount))
  const complete = total.unknownRequests === 0 && valid && sourceComplete
  const single = complete && byCurrency.length === 1
  return { status: !valid ? 'overflow' : byCurrency.length > 1 ? 'mixed-currency' :
    total.unknownRequests || !sourceComplete ? total.knownRequests ? 'partial' : 'unknown' : total.knownRequests ? 'complete' : 'empty',
    complete, sourceComplete, amount: single ? byCurrency[0].amount : null, currency: single ? byCurrency[0].currency : null,
    knownRequests: total.knownRequests, unknownRequests: total.unknownRequests,
    reportedRequests: total.reportedRequests, estimatedRequests: total.estimatedRequests,
    byCurrency: byCurrency.map(row => ({ ...row, amount: Number.isFinite(row.amount) ? row.amount : null })),
    sources: [...total.sources.values()], sourcesTruncated: total.sourcesTruncated }
}

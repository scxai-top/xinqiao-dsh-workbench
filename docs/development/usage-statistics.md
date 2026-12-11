# Usage API 2.1.0

2026-11-14. Additive to existing Usage JSON/CSV. This formal contract precedes
route binding; the CLI-0 integration report records verified implementation.
General/Updates endpoint version remains 2.0.0; document version is independent.
CLI-1 may consume this contract without changing those exact-version validators.

## Request and lifetime

Owner-only `GET /api/local-harness-usage-statistics`, no-store, no body.
Only these query keys, once each; URL query at most 8192 characters:

| Key | Values/default |
| --- | --- |
| range | today, 7d, 30d (default), 90d, all |
| timeZone | valid Intl timezone, at most 128 chars; Host local default |
| harness | deepseek, codex, claude; omitted means all supported local sources |
| model / project | exact native model ID / cwd, at most 4096 chars; literal unknown selects missing identity; omitted means all |
| date | real YYYY-MM-DD date in requested timezone |
| refresh | omitted or 1; on-demand rescan, no background polling |
| format | json (default), csv (legacy), cost-csv (new) |

Unknown/duplicate/invalid query -> 400 `invalid`; non-owner -> 403; wrong method
-> 405 `invalid`. Request abort -> 499 `cancelled`; collection timeout -> 504
`timeout`; service unload -> 503 `closed`; other unavailable service -> 503
`unavailable`. Errors are `{"error":{"code":"..."}}`, never raw native exceptions.
Source-specific parse/read failures instead return 200 partial results with
`reading.complete:false` and sanitized failures. A partial response is not an
empty complete bill.

The route passes the actual Request.signal to get(query,{refresh,signal}).
Cancelling a request cancels only that waiter, not another request's shared
collection. Management disposal closes the service and fences new reads; late
I/O cannot publish a new cache snapshot. No Session/Agent/model is activated.

## JSON DTO

New top-level fields:

```json
{
  "contractVersion": "2.1.0",
  "coverage": {
    "scope": "local-history",
    "harnesses": ["deepseek", "codex", "claude"],
    "excludedMirrorHarnesses": ["codex", "claude", "qwen-code", "kimi-code"]
  },
  "capabilities": {
    "formats": ["json", "csv", "cost-csv"],
    "pricing": {"available": false, "reason": "source-unconfigured"}
  },
  "pricing": {"configured": false, "failures": 0, "automaticExternalSource": false}
}
```

No native Qwen/Kimi usage reader or cross-Host totals are implied. Their DSH
mirrors are excluded to prevent double charging. Pricing capability is false:
no public tariff/receipt write action, default provider or guessed relay price.
`configured` says whether a trusted resolver is actually bound; current production
does not bind one. It is not an account-balance or billing-service signal.

Existing fields retained: range/from/to (from=null for all), timeZone,
updatedAtMs, filters:{harness,model,project,date} (null means no filter),
reading:{sources,read,complete}, failures:[{harness,message}], options:
{harnesses,models,projects} (unknown model/project = null).
Options are drawn from the range before filters (caps 64/512/512).
date outside the range is normalized to filters.date=null; clients must render
the echoed effective filters, not assume the requested day was applied.

All totals and breakdown rows contain:

```json
{
  "requests": 2, "unmeteredRequests": 1, "partialInputRequests": 0,
  "inputTokens": 10, "outputTokens": 2, "totalTokens": 12,
  "cachedInputTokens": 0, "cacheWriteInputTokens": 0,
  "cacheKnownRequests": 1, "reasoningOutputTokens": 0, "uncachedTokens": 12,
  "tokenCountsComplete": false, "cacheCountsComplete": false,
  "cost": {
    "status": "unknown", "complete": false, "sourceComplete": true,
    "amount": null, "currency": null,
    "knownRequests": 0, "unknownRequests": 2,
    "reportedRequests": 0, "estimatedRequests": 0,
    "byCurrency": [], "sources": [], "sourcesTruncated": false
  }
}
```

This example has one metered and one unmetered observed request, no prices.
Token numbers are known subtotals, not evidence of complete consumption.
Missing usage retains a request; optional cache fields are not invented.
inputTokens includes known cache reads/writes; outputTokens includes reasoning.
uncachedTokens is total input+output minus known cache reads/writes (not just
input); it remains a known subtotal when cache/input is incomplete.
reasoningOutputTokens is a known subtotal, with no independent completeness flag.
Unsafe summed token integers become null, never rounded or coerced to zero.
tokenCountsComplete covers observed token pairs/input completeness/overflow;
cacheCountsComplete means both cache buckets are known for every observed request.
Always also inspect reading.complete: unread source requests cannot be counted.
Unmetered/partial-input counts, null/false completeness and unavailable sources
must remain visible; do not label these totals as an exact bill.

Breakdowns use the same totals fields:

| Array | Additional identity / scope |
| --- | --- |
| byHarness | harness; selected date and all other filters |
| byModel | model (nullable), maximum 100 rows |
| byProject | project (nullable), maximum 100 rows |
| daily | date,harness; full range, all filters except date, at most last 3660 rows |
| hourly | weekday 0..6, hour 0..23; all filters; DST repeats combine |
| sessions | harness,sessionId,project nullable,title optional,models up to16,firstAtMs,lastAtMs; all filters; top50 by known uncachedTokens/activity |

Truncated breakdowns need not sum to totals. Sessions without a native identity
count in totals but cannot appear in sessions. Lists expose history identity for
display, never authority to change parent Session/model or import a CLI Session.

## Money and provenance

cost.status = empty|unknown|partial|complete|mixed-currency|overflow.
amount and currency are non-null only when all observed costs and source reads
are complete and exactly one currency is present. Empty, unknown, partial,
mixed-currency and overflow amounts are null. Known zero is permitted only from
a valid trusted cost fact; missing price is never zero.

byCurrency:[{currency,amount,requests}] are covered subtotals; amount may be null
on numeric overflow. Different currencies are never summed/converted.
complete can be true for all-known mixed currencies while amount/currency stay
null; status then remains mixed-currency. sourceComplete is false if collection,
dedup or source diagnostics are incomplete (conservative across all filters).
knownRequests+unknownRequests equals observed requests; the missing-source count
is not guessed. reportedRequests+estimatedRequests equals knownRequests.

sources is up to128 distinct provenance objects (no amount) with:
{source,kind:"reported"|"estimated",currency}; estimates additionally include
provider,model,unitTokens,effectiveFromMs and optional exclusive effectiveToMs.
sourcesTruncated flags further provenance. Same-currency amounts can include
both kinds; clients must show counts/kinds, never call an estimate actual billed
cost. Reported facts require a trusted request receipt; test fixtures are not a
production ledger. No receipts are currently bound.

The private reviewed resolver supports explicit local tariffs with currency,
exact provider/model, optional harness, effective period, unitTokens, input,
output and optional cacheRead/cacheWrite/cacheWrite1h rates. No public editing
API is added. Unknown identity/cache/TTL, overlapping tariffs or missing rates
remain unknown; no aliases, FX, balances or external network fallback.

## Exports

Both formats are UTF-8 CSV, CRLF, attachment, no-store; same collection/filters
as JSON. Rows are daily/harness aggregates, not request-level billing receipts.
JSON daily intentionally spans the range; CSV applies echoed filters.date too.

csv filename dsh-usage-statistics.csv, unchanged seven columns:
Date,Harness,Requests,Input tokens,Output tokens,Cached input tokens,Cache write tokens.
Unknown/incomplete token cells are blank (not zero); CSV quoting unchanged.

cost-csv filename dsh-usage-costs.csv, every cell quoted, exact 18 columns:
Date,Harness,Requests,Known input tokens,Known output tokens,Unmetered requests,
Partial input requests,Token counts complete,Cache counts complete,Cost status,
Complete amount,Currency,Known requests,Unknown requests,Reported requests,
Estimated requests,Known subtotals by currency,Cost sources.
Last two cells are JSON arrays matching cost.byCurrency and cost.sources.
Null complete amount/currency are blank. Known token subtotals may be incomplete;
booleans/counts explain the coverage. Full sourceComplete/sourcesTruncated and
pricing/read diagnostics remain available in JSON, not extra CSV columns.
No second scan or change to filters occurs for export.

Examples:

```text
GET /api/local-harness-usage-statistics?range=30d&timeZone=Asia%2FTaipei&refresh=1
GET /api/local-harness-usage-statistics?range=all&harness=codex&model=unknown&format=cost-csv
GET /api/local-harness-usage-statistics?range=all&date=2026-11-14&format=csv
```

Reference: fixed 39169a9c shared-contracts/src/usage-statistics.ts and
host-runtime usage-statistics/source/calendar implementations and matching
tests. Adapted local filters/cache/dedup/provenance separation; DSH does not
adopt upstream public-price USD defaults. Full Codex multi-segment/compaction
reconciliation remains partial as documented in CLI-2-REPORT.md.

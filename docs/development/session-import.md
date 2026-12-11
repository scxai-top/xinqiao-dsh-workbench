# Native Session Import Contract 2.2.0

2026-11-14. Additive shared interface for CLI-1. General/Updates retain endpoint
`contractVersion:"2.0.0"`, Usage retains 2.1.0, Connections retains 1.4.0.
Reference: CodexHost `39169a9c6ae514db2495ecbc79dbc82b6aa71ba0`,
`session-import-requests.ts`, `harness-session-import.ts`, their tests, prepared
import tests, and app-server-host read/busy/exact-resume controls.

All endpoints are owner-only, no-store, strict bounded requests. The browser
cannot provide argv, home, cwd grants, nativeRef, revision, selection, policy or
a Session. Unknown response fields may be ignored; unknown request fields fail.
DeepSeek remains the native parent coordinator.

## Sources

`GET /api/local-harness-session-import-sources` (no query):

```json
{"harnesses":[{"harnessId":"codex","name":"Codex"},{"harnessId":"claude","name":"Claude Code"}]}
```

Only actually registered adapters with bound list and resolve capabilities are
advertised. A disabled/unbound capability is absent. Qwen/Kimi installation is
not import support. An empty list means no bound sources, not no native history.
Catalog reads do not activate an Agent, start native processes or issue turns.

## List

`GET /api/local-harness-session-import?harnessId=codex&query=task&offset=0&limit=50`

```json
{"harnessId":"codex","candidates":[{"nativeSessionId":"native-thread-a","title":"Existing task","cwd":"/trusted/workspace","updatedAt":1794600000000,"running":null}],"total":1}
```

Omitting harnessId retains legacy Claude. query defaults empty (max 256 chars,
no NUL); offset defaults 0 (0..99999999); limit defaults 50 (1..100).
Duplicate/unknown parameters fail. Search is case insensitive across title, ID,
cwd. Sort is updatedAt descending, native ID ascending. Exclude same-Harness
reserved/unknown/ready mappings BEFORE filtering, counting and pagination.
total is filtered count, not page length; discovery limits fail explicitly.
Different Harnesses may use the same ID. running:true disables import; null is
unknown external activity and must not be displayed as confirmed idle/exclusive.

Sources are bound to Host configuration, not browser-selected paths. Codex uses
the same configured launcher/environment as execution, CODEX_HOME (or the native
HOME/.codex default), and trusted DSH agentless root plus registered Workspace
paths. Only official bounded thread/list/read and returned, confined rollout
files are used. A launcher that secretly redirects native home cannot authorize
reading elsewhere; such mismatches fail closed. No personal history is copied
or scanned by validation fixtures.

## Import

`POST /api/local-harness-session-import`

```json
{"harnessId":"codex","nativeSessionId":"native-thread-a"}
```

Claude IDs are UUIDs; Codex IDs match `[A-Za-z0-9][A-Za-z0-9_.-]{0,199}`.
`.`/`..`, path separators, options and control characters are invalid.
Omitting harnessId still means Claude. Sources unavailable on this Host fail;
the client must not invent catalog entries or enforce UUID for Codex.

```json
{"harnessId":"codex","sessionId":"dsh-codex-import-<uuid>","title":"Existing task","cwd":"/trusted/workspace","imported":false}
```

`imported:false` means newly mapped; `true` returns an already durable ready
mapping. Open the returned DSH Session; navigation failure must not recreate it.
Concurrent imports of the same Harness/ID coalesce. Ready mappings survive Host
restart; reserved/unknown mappings forbid automatic recreation.
Opening, cold restoration and sending to a reserved/unknown imported DSH ID also
fail with `session-import-uncertain`; an empty partial DSH transcript cannot
silently become a newly created native Thread.

Host resolves and optionally read-only revalidates the exact source before its
existing durable reservation. Codex observed model/effort/Fast are validated
against the actual prepared target Session's catalog, passed to exact resume,
and persisted in the existing model-selection sidecar. No silent default model.
Imported history is display-only durable DSH events, never prompt replay.
Codex consumes the trusted nativeRef as the exact string thread ID. On the SAME
native writer connection, read checks ID/cwd/idle before resume, then confirms
resume ID/cwd/idle. No new/fork/turn/start; no second inspection writer. Cold
restore retains exact ID/model/history and the saved permission upper bound.
New permissions come from the actual prepared DSH Session's existing policy.
Native source settings/history never grant permissions. No global native lease
or exclusivity across unrelated clients is claimed.

## Cancellation And Errors

The HTTP Request signal is propagated to discovery/revalidation and the initial
import operation. Cancellation before reservation has no mutation. After a
reservation, cancellation/failure leaves unknown with the recorded DSH Session;
it is not rollback. A coalesced follower cannot replace the initial operation's
signal or cancel its owner. Host shutdown aborts/drains imports before disposal.

```json
{"error":{"code":"session-import-uncertain","sessionId":"dsh-codex-import-<uuid>"}}
```

400: `invalid` (wire validation), `session-import-invalid` (Host validation).
409: `session-import-stale`, `session-import-busy`, `session-import-changed`,
`session-import-uncertain`. Only uncertain may expose the recorded DSH ID.
503: `session-import-unavailable`, `session-import-read-failed`,
`session-import-identity-mismatch`, `session-import-configuration-unavailable`,
`session-import-permission-unavailable`, `durability-unavailable`, `unavailable`.
499: `session-import-cancelled`, only before reservation. Raw native errors,
stderr, rollout locators, source revision/selection and credentials are private.
After unknown, inspect the recorded Session; do not retry with a new identity.

## Private Adapter Compatibility

Legacy `listCandidates()` returning `{ok:true,value:Candidate[]}` and
`resolveCandidate(id)` returning `{ok:true,value:Source}` remain supported.
Optional `sessionImport.paged=true` binds
`listCandidates({query,offset,limit,excludeNativeIds,signal})` returning
`{ok:true,value:{candidates,total}}`; exclusions come from Host importStore.
Optional `prepareImport(source,{signal})` is read-only revalidation and returns
the revalidated Source, not an opened handle or lease. Source may privately carry
selection/reference/revision; none are accepted from HTTP.

## Remote Diagnostics

Existing remote save/remove/probe CAS DTO remains compatible. GET additionally
returns `capabilities:{targetManagement:true,versionDiagnostics:true,
remoteWorkbench:false,reason:"remote-host-transport-required"}`. Probe consumes
the HTTP signal; management disposal calls manager.close and confirms child
cleanup. `cancelled`/`closed`/`ssh-cleanup` are failures, never success.
SSH remains version diagnostics, not remote execution or deployment.

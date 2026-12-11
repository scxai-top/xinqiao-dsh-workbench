# Kimi Code Backend

Exports `createKimiCodeBackend` from `backend.mjs`. Reviewed shared preflight
CONTRACT 1.3.0 is now cherry-picked in this worktree.
Registration, presets, discovery admission, production dependencies and packaging
are CLI-0 integration work. Importing the factory does not load optional SDKs.

The production backend uses `session-catalog.mjs` for confirmed per-Session
model/default/Thinking facts. Synchronous `modelState(context)` returns only
the exact target's models/defaultSelection; `validateSelection(value, context)`
uses the same private facts. The shared factory supplies trusted context and
Host validation closures. Global metadata remains empty and is never a fallback.
This integration still requires CLI-0 admission/packaging review and real CLI
validation; deterministic ACP/DSH consumer evidence is not model acceptance.

```js
import { createKimiCodeBackend } from './adapters/kimi-code/backend.mjs';

const backend = createKimiCodeBackend({
  argv: trustedKimiArgv,
  environment: trustedKimiEnvironment,
  execution: trustedCliExecution,
  subprocess: ctx.subprocess,
  loadSdk: loadOptionalSdk,
  timeoutMs: 30000,
});
```

Runtime modules: `backend.mjs`, `transport.mjs`, `native-state.mjs`,
`models.mjs`, `session-catalog.mjs`, `projection.mjs`, `interactions.mjs`, `util.mjs`, and the
optional integration descriptor `descriptor.mjs`. Their shared imports are
`../../{protocol,native-reference,optional-sdk}.mjs`.

Optional packages: `@agentclientprotocol/sdk@1.3.0`
(`ClientSideConnection`, `ndJsonStream`, including its `zod` peer),
`smol-toml@1.3.4` (`parse`) and `diff@8.0.2` (`createTwoFilesPatch`).
Keep their runtime modules and license notices. Tests use the independent
T0 dependency loader. Do not publish `fixture.mjs`, `*.test.mjs`,
`*-probe.mjs` or `run-*.mjs` as runtime assets.

The backend adapts the fixed CodexHost Kimi implementation and matching tests
at `646151b590baa3c4cac6e3bb84cbf5d73bb35ec9`, especially
`acp-transport.ts`, `kimi-session.ts`, `history.ts`, `wire-history.ts`,
`models.ts`, `projection.ts`, `plan-approval.ts`, `command.ts` and
`test/acp-lifecycle.test.ts`. It deliberately strengthens identity checking
and the terminal/permission boundary required by DSH.

Each connection serves one native prompt. Another prompt loads the same native
Session on a fresh connection, because ACP notifications do not mandate turn
IDs. A native state/index identity and cwd check precedes load and is repeated
afterward. A unique new terminal wire turn must agree with the prompt result.
An ACK, timeout, output message or process exit is never a terminal result.
Unknown outcomes break the handle instead of replaying a task.

`timeoutMs` bounds control requests, cancellation terminal confirmation,
native persistence confirmation and each cleanup attempt. It does not bound
the prompt's model execution time, including silent work. Prompt waiting still
races connection/process failure, explicit close, cancellation failure and
current-policy failure; progress and timers never establish a terminal state.

Cleanup requires DSH `waitForExit()` to return exactly `true`. A direct command
exit, terminate ACK, false result or expired deadline cannot release its writer
or dispose trusted preparation. Concurrent close calls share an attempt;
rejected attempts are retryable and successful close is idempotent. The backend
owns the transport before initialization so handshake failure cannot lose its
cleanup handle. If open fails before returning a public handle, a module-local
reservation retains a cleanup closure. A later open in the same canonical Kimi
home retries abandoned cleanup first, and spawns nothing until that succeeds.
The same recovery path covers failed run teardown and failed explicit close.
An unresolved create also reserves provisional identity until it can be
confirmed or cleaned. These reservations are runtime-local, not a cross-process
or durable locking service. DSH must still own teardown on runtime shutdown.

Native persistence must already exist in a trusted writable root. No extra
roots are granted; default `~/.kimi-code` commonly fails this requirement.
Read-only execution and branched/forked native history are explicitly rejected.
Each process uses the shared trusted prepare helper and DSH subprocess service.
Policy is checked at turn/answer boundaries and every 100ms during handshake and a turn;
this polling is not atomic prevention of a change between two checks.
The native default approval mode is selected and verified; yolo is never used.

Tools, text/reasoning, successful ACP file diffs, one-time permission choices,
plan approve/revise/reject and enumerated nonsecret questions are mapped.
Unsupported media, secret/free-form/URL questions and unsupported schemas fail
explicitly. Native import, fork, rollback, native slash-command catalogs and
subagent observation are not advertised by this integration.

Preflight requires trusted Host/Driver input:

```js
await backend.preflight({
  sessionId, cwd, session, reference, storedPermission, signal,
  phase: 'describe', // 'create' and 'resume' are also accepted.
});
```

The Session must have the same ID/exact cwd and provide `snapshotEvents`.
The Driver owns the persisted reference/permission. Request fields claiming
to be live have no effect. Missing trusted input fails before prepare or spawn.
Every cold inspection uses trusted prepare and actual ACP initialization/auth.
With a reference it only loads that exact native identity, checking native
index/state/cwd/idle wire before and after load. Missing state or an unknown
turn cannot fall back to a new Session. Without a reference it obtains native
configOptions via session/new in that cwd. This creates an empty native
catalog Session within the existing permitted home, without a model prompt;
the adapter closes its resources and does not delete native persistence.
Nonempty DSH transcripts without a bound reference are rejected.

Catalog readiness requires actual ACP model choices and confirmed current
model/thinking values; TOML alone cannot establish readiness. Inspections
never send config setters, prompt or cancel. A privately owned live handle
requires the same trusted Session object, exact reference/cwd and permission
cap. While connected/running it checks current policy/transport and reads
the last confirmed catalog without awaiting an approval callback queue.
After per-turn teardown, an idle live handle rechecks trusted prepare and
native persistence without spawning. It uses its last confirmed catalog;
it does not promise to refresh external config edits while live.

Cold resources must close successfully before publishing readiness. Failed
cleanup retains the existing writer/retry path. Inspection abort, concurrent
live close and policy changes are rechecked before publishing, including after
idle/cold cleanup. Aborting a live description never cancels its model turn.
Persisted cold running/unknown rejection remains a shared Driver requirement;
the adapter separately refuses incomplete native wire history.

Each owner has stable models/groups/default objects, updated only by its
confirmed native config, including idle connected updates. Identity includes
the exact trusted Session object, cwd, native reference and saved permission.
Cold inspection commits only after confirmed cleanup and keeps its snapshot;
the next official prepare object must perform its own exact inspection.
Open binds the actual native reference/permission. Close/failure invalidates
only that owner; stale generation callbacks/teardown cannot change a successor.
Concurrent same-Session inspection/open is rejected before replacing an owner.
Synchronous model hooks perform no native IO or teardown; policy/transport
checks may reject cached facts, while lifecycle guards own process cleanup.

Run focused regression from the CLI-3 worktree with the supplied DSH Node:

```sh
node tooling/dsh-harness-delegation/workbench-driver/adapters/kimi-code/run-checks.mjs
node tooling/dsh-harness-delegation/workbench-driver/adapters/kimi-code/run-checks.mjs --catalog-only
node tooling/dsh-harness-delegation/workbench-driver/adapters/kimi-code/run-consumer.mjs
```

The default runs backend lifecycle tests plus private catalog tests.
`--catalog-only` runs the isolated ownership logic; it has no ACP/child/Driver
coverage by itself. The backend suite
exercises the real ACP SDK against deterministic native stdio. Its
subprocess/policy fixture uses the actual shared prepare helper but does not
prove OS confinement. The separate `run-installed.mjs` creates an isolated
DSH Profile and uses installed sandbox/subprocess services with that fixture.
Its previous result is historical; it was not rerun for the preflight revision.
`run-consumer.mjs` runs create/fresh-process restore in an isolated real DSH
Profile, with actual shared factory/Agent/Core and the production Kimi backend,
ACP SDK and controlled stdio children. It verifies independent A relay/high
and B second/off defaults, alternating describe/select/send, C permission
failure isolation, held read counters, exact cold reference/history, stale
snapshots, and validation before native admission. Its confine and subprocess
managed-range service are fixtures; no OS enforcement or real model is claimed.
None of these runners execute the real Kimi CLI or request a model.

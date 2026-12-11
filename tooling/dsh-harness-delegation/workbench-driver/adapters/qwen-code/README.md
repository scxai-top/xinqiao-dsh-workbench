# Qwen Code Backend

`backend.mjs` exports `createQwenCodeBackend` for CONTRACT 1.2.1. It does not
register a preset, replace DeepSeek, maintain a second journal, or import the SDK
at module load. CLI-0 owns registration and packaging.

```js
import { createQwenCodeBackend } from './backend.mjs';

const backend = createQwenCodeBackend({
  argv: trustedArgv,
  environment: trustedEnvironment,
  execution: trustedCliExecution,
  subprocess: ctx.subprocess,
});
// Only the owning factory supplies Session and saved table facts.
await backend.preflight({ sessionId, cwd, session, reference, storedPermission, signal, phase });
const handle = await backend.open({ sessionId, cwd, session, selection });
```

The default SDK loader resolves `@qwen-code/sdk` lazily. Integration must bundle
exactly 0.1.26 with its package exports, runtime dependency closure and notices.
Tests inject `adapterTestSdkLoader()` from the shared helper; no CLI installation,
credentials, model requests or global configuration are needed.

## Native Boundary

- Persistent SDK Query, `sessionId` for create, `resume` for cold restore.
  References use shared encode/decode and bind DSH identity and exact cwd.
- Open requires native system `init` confirming canonical cwd, native UUID and
  CLI version; the SDK getter is only an additional consistency check. Models
  come from the real catalog and context controls without a user prompt.
- Resume requires valid existing JSONL under the runtime/project/native UUID.
  It never projects old native messages into DSH. Completion additionally requires
  a matching native result and this prompt appended to that native transcript.
  Existing history plus init does not independently attest the model loaded every
  historical item; actual CLI continuity must be accepted in integration.
- Writer leases are process-local. The existing DSH Session persistence writer
  supplies the cross-process boundary; this adapter adds no durable lock/journal.
- Output is awaited serially. Full messages supplement only the unstreamed
  text/reasoning suffix. Tool results require a matching persisted tool start.
  Unsupported media and protocol shapes throw. SDK 0.1.26 does not expose
  structured file changes through this transport: tool prose is never a diff.
- Only native result yields completed/failed. SDK result types contain no
  documented cancelled terminal, so interruption never manufactures cancelled.
  An interrupt ACK, close, EOF, signal or timeout without result throws (unknown
  in Driver). Native success after an interrupt stays completed.
- Known old message/tool IDs and duplicate UUIDs are isolated. Novel unsolicited
  idle events poison the handle. The protocol has no prompt correlation field on
  every event: a new-UUID old event arriving during a later prompt cannot be
  reliably distinguished. Do not claim exactly-once delivery across that case.

## Permissions And Cleanup

Every process uses `execution.prepare` with the live DSH Session and requires
full confinement. `default` only requests native approvals; it is not a sandbox.
Current policy is checked before turns, output handling and approval answers.
On detected drift the old process stops. Continuous mid-turn policy changes
without another boundary event are unsupported.

Qwen persistence needs writes. Read-only fails closed. Runtime resolution matches
the fixed reference: `QWEN_RUNTIME_DIR`, then `QWEN_HOME`, then `~/.qwen`, with
relative overrides resolved against cwd. Its canonical path must already lie in
the existing writable roots. No roots or override are added. Transcript symlinks
escaping the runtime root fail; files are bounded and parsed strictly.
Archived-only histories and cold identities without persisted user history
are explicitly rejected rather than guessed/restored as fresh conversations.

Approvals use the SDK callback's third-argument signal plus turn and expiry
signals. Each response is returned directly to the same pending callback.
Expiry/cancel/native abort denies; late allow cannot approve. Questions support
declared non-secret options and return the original input with numeric native
answers. Unsupported/secret shapes fail explicitly.

The pinned SDK has two transport gaps and one routing gap. Its stdin lacks the
upstream EPIPE guard; the adapter installs a per-instance error listener
immediately after query creation. Its `close`/`waitForExit` can return on kill
dispatch; the adapter waits for the actual child `close`, escalating if
necessary. Native `control_cancel_request` does not index incoming permission
controllers and the SDK router waits for the callback; `incoming-controls.mjs`
installs a version/fingerprint-checked instance hook that dispatches incoming
controls without blocking, tracks request IDs and aborts the matching controller
on withdrawal, close, EOF, result, turn cancellation and expiry. It drains every
tracked task and preserves outgoing controls, MCP responses and terminal events.
Only `transport.message` after native identity, UUID deduplication and terminal
validation ends incoming lifetimes for a result; raw SDK result routing has no
such side effect. An unchanged previous-turn result cannot cancel a new approval.
Unknown/repeated IDs cannot affect another pending request, and late answers are
denied. These checks deliberately depend on the pinned private
`query.transport.{childProcess,childStdin,inputClosed}` and Query method shape and
fail closed on mismatch. No shared node_modules files are patched.

## Evidence

Fixed reference `646151b590baa3c4cac6e3bb84cbf5d73bb35ec9`:
`packages/adapters/qwen-code/{manifest.json,package.json,src/sdk-transport.ts,
src/qwen-code-adapter.ts,src/command.ts,src/permission-modes.ts,src/qwen-models.ts,
src/qwen-tool-output.ts,src/qwen-usage.ts,src/qwen-history.ts}` and matching tests.
The upstream close-resolves-cancelled behavior is deliberately not used.
Patch `patches/@qwen-code__sdk@0.1.26.patch` was inspected only around its stdin
error change, not emitted in full.

`fixtures/sdk-events.mjs` cites SDK 0.1.26 type shapes and fixed transport tests.
`fixtures/native-child.mjs` is a deterministic protocol peer, not a captured
Qwen session. The real locked SDK and actual subprocess EPIPE test exercise the
adapter's launcher/transport; the sandbox service in those tests is a recorder,
so they do not prove OS confinement or real CLI/model behavior.

Run all owned tests from the CLI-2 worktree:

```sh
'/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/node/bin/node' \
  docs/codex-host-research/parallel-codex-tasks-2026-11-13/deliveries/CLI-2/run-checks.mjs
```

The runner enumerates every `*.test.mjs` recursively and records exact argv,
counts, exit status and TAP under the CLI-2 delivery directory.

The separate `run-installed.mjs` runs the installed DSH Host/Driver factory with
this actual backend, locked SDK and deterministic child in an isolated profile.
It checks creation, two turns, held-run describe without additional native
operations, cold describe/resume after process restart, stable catalog objects,
saved model selection, missing/unknown records and saved permission caps:

```sh
'/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/node/bin/node' \
  tooling/dsh-harness-delegation/workbench-driver/adapters/qwen-code/run-installed.mjs
```

Reports/raw logs remain in `deliveries/CLI-2/logs`; profile, persistence and
workspace remain inside ignored `deliveries/CLI-2/test-state`. It injects the
worktree SDK loader and a recording confine fixture, without installing anything
or changing production homes. This proves real DSH factory/persistence
consumption, not OS sandbox enforcement, native Qwen model continuity or UI
admission. Exclude these two probe modules, tests and fixtures from production.

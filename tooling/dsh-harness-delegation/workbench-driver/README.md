# Workbench Text Driver

This directory implements external Agent drivers through public DSH services. `codex-backend.mjs` adapts the existing Codex app-server backend; `deterministic-fixture.mjs` is an explicit test backend that starts no model, CLI, or network request. Only the Codex driver and runtime dependencies are included in the installable package; fixture and probe modules remain development-only.

## Integration

`await createWorkbenchAgentFactory(ctx, { backend })` returns the public factory methods `createAgent(ownerCtx, options)`, `resume(ownerCtx, options)`, and an awaited `dispose()`. The exported `DRIVER_SERVICES` lists the required injected services. The caller owns factory disposal; the factory also tracks each caller's Agent lifetime.

`fixture-plugin.mjs` registers the fixture with `localHarnessWorkbench`. It requires `{ enabled: true }`, accepts `delayMs` from 0 to 1000, and needs a separately registered preset named `local-harness/deterministic-fixture`. Its two test models, `echo` and `uppercase`, produce different text and persist the selected model through public `AgentModel`. It is intentionally absent from the production entry and bundle patch.

The registered adapter exposes `defaultSelection` for the workbench's Harness-switch coordinator. Ordinary restoration never rewrites a recorded model choice. An explicit switch uses the public factory `setup` callback to select the target Harness's remembered model or default before publishing the replacement Agent. The backend validates the selected model before dispatching a turn.

Backend contract:

```js
const backend = {
  id: 'your-backend',
  defaultSelection: { provider: 'your-backend', model: 'your-model' },
  validateSelection(selection) {},
  async open({ sessionId, cwd, reference, signal }) {
    return {
      reference: 'stable-external-session-reference',
      async run({ text, turn, selection, signal, onText, onReasoning, onToolStart, onToolResult }) {
        await onText('incremental text');
        await onReasoning('native reasoning summary');
        await onToolStart({ callId: 'native-call-id', name: 'read', arguments: { path: 'README.md' } });
        await onToolResult({ callId: 'native-call-id', output: 'file contents', isError: false });
        return { status: 'completed' }; // or confirmed 'cancelled'
      },
      async cancel() {},
      async close() {},
    };
  },
};
```

`open` must not execute user work. With a supplied reference it must reopen that exact external session; an unexpected reference is rejected. `run` is single-flight and captures the model selection at admission. It must stop emitting text when settled, respect cancellation, and return `cancelled` only after the backend has acknowledged cancellation. An exception after dispatch is an uncertain outcome even if the AbortSignal is set. There is no automatic resend.

`codex-plugin.mjs` and `claude-plugin.mjs` register adapters against the configured native CLI backends. Both resolve permission from the active DSH `sandboxPolicy`; `danger-full-access` is conservatively represented as `workspace-write`. A stored read-only Session cannot be resumed with broader permissions. Codex preflight reads its native model catalog only when selected. Claude receives a live full-policy resolver, uses restricted/safe-mode native file tools, and permits foreground Bash only through the DSH-confined shell launcher with an exact native approval. Policy is rechecked at operation boundaries; a turn can only narrow its shell grant. Native file writes remain within cwd; approved extra roots work through Bash. CLI authentication and history remain native. The in-memory settings bridge supports only documented user connection/model environment keys. Background execution, MCP, Chrome and hooks remain disabled. Visible Session approvals and non-secret questions use DSH Agent-scoped services; unsupported or secret interactions fail closed. Legacy mode-only sessions do not gain Bash.

## Persistence and Lifecycle

Standard Session events store inbox edits, user text, turn/step boundaries, compact assistant streams, and normalized external Harness tool calls/results. Reasoning and tool-call chunks use the DSH V4 assistant-stream contract; tools are persisted as ordinary `assistant/message`, `tool/call`, and `tool/result` events. Claude Edit/Write patches are projected as validated DSH `meta.diffs` fragments, not claimed to be complete file snapshots. Unsupported non-text Claude tool-result blocks fail the turn explicitly instead of being dropped and recorded as an empty success. Codex reasoning summaries, command execution and MCP tool lifecycle are projected; Codex file-change items still need a supported DSH UI projection. User and assistant messages use the public `surfaceOp: 'append'` contract. Process-local stream revisions and chunk indexes are dense; each compact stream is committed before its matching committed end frame. Cancellation preserves partial text, closes unresolved calls as failed with an explicit diagnostic, and records an aborted turn.

The driver acquires the exclusive public persistence writer before publishing a Session. It stores constructor recovery markers before attaching the live event feed, flushes input before dispatch, and flushes complete output before marking the external operation ready. Cleanup stops work, waits for settlement, releases the Agent scope and external handle, closes the writer, then removes the live Agent and Session.

Each backend uses a public `storageDomain` sidecar named `local_harness_driver_<backend_id>` with durable `ready`, `running`, or `unknown` state. No plugin record or private host event is written. A nonempty Session without its sidecar is refused. After an unclean stop during an external operation, a `running` or `unknown` sidecar blocks another prompt until a future adapter supplies reconciliation. Sidecar state and Session logs are separate commits; a crash between them may conservatively require reconciliation.

`WorkbenchCore` stores the complete external model selection separately from DSH's generic `model/selection` projection, which may omit backend-specific fields such as Codex `serviceTier`. On cold resume, the stored selection is checked against the freshly loaded Harness catalog and passed to the driver before the native session is reopened. The driver also keeps that full selection in memory; untrusted factory options cannot supply the internal `workbenchSelection` restore value.

The current scope is text and generic-file conversations plus normal restart. File blocks use DSH's public `llm.fileRequestText()` projection, which supplies the saved read-only path; file bytes are not copied into the external Harness request. Draft attachment retention is implemented in the UI, but image blocks are rejected: DSH's native prompt controller resolves image capability through the DSH LLM catalog before the external driver receives the message. Active steering, native DSH Agent tools, seeded forks, and subagents are still unsupported. External Harness tools are executed by their own CLI sessions; this plugin records their native lifecycle and does not execute them through the DSH tool registry. Restored queued input remains pending until a user wakes the Agent; it is not automatically replayed on startup. Native AgentLoop behavior is not replaced or copied.

## Checks

```sh
node --test tooling/dsh-harness-delegation/workbench-driver/protocol.test.mjs
node --test tooling/dsh-harness-delegation/workbench-driver/codex-backend.test.mjs
node --test tooling/dsh-harness-delegation/workbench-driver/claude-backend.test.mjs
node --test tooling/dsh-harness-delegation/claude-backend.test.mjs
node tooling/dsh-harness-delegation/workbench-driver/run-installed.mjs
```

The installed test uses the public DSH launcher, a fresh ignored artifact directory, an environment whitelist, public `appReady`/`appExit`, a synthetic file projection, and no GUI. It checks text and projected-file turns, imported user/assistant history and turn boundaries in the persisted DSH transcript, dense live frames, compact transcript replay, a partial cancellation, pending inbox recovery, model selection recovery, multiple simultaneous tool calls whose results arrive out of order, and teardown. An empty Session also undergoes repeated disposal and restoration: recorded choices remain unchanged on ordinary resume, explicit setup chooses the target model, and every released writer can be reacquired. It verifies that uncertain execution refuses retries and resumes, and failed setup releases its handles. Passing requires exactly one valid matching result per process, matching saved JSON, exit code 0, and no signal or timeout. UI behavior is verified separately by the workbench integration Profile.

The package containing these modules must declare host peer dependencies for `dsh-agent`, `dsh-scope`, `dsh-llm`, `dsh-session`, `dsh-storage-domain`, and `zod`; `test-package.json` pins the tested installed build.

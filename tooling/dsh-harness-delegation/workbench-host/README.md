# Workbench Host Candidate

This opt-in candidate composes public DSH providers. It does not patch the app,
access private Host fields, or install itself into a personal Profile.

The Profile disables the default AgentRegistry, AgentPresetRegistry, and
SessionController rows, then mounts `composition.js`. The composition reads
their effective profile configuration through DSH's public `configEditor`
service and passes it to replacement providers.
It owns an exported public EntryTree subclass; its documented `import` method
supplies `registry.js`, `preset-registry.js`, and `controller.js` for the original
three package specifiers. Normal live Loader entries keep those original names,
so ClientModuleRegistry discovers the installed browser companions. The default
rows must be disabled to avoid duplicate providers or multiple client sources.
No global loader, module namespace, or prototype is mutated; tree teardown uses
the same public EntryGroup.stop lifecycle as Cordis Group.

`composition.js` injects `loader` and `configEditor`. `index.js` supplies
`localHarnessWorkbench` and remains a separate row. Keep the real native
AgentLoop; use `agents: []` for the isolated fixture so startup does not dispatch
before the coordinator and adapters are ready. Replacing these providers is a
version-specific compatibility obligation, not an ordinary tool-only plugin.

## Service Contract

- `register({id,name,presetId,factory,preflight?,models?,defaultSelection?,testOnly?,ready,reason?})`
  returns an unregister function. External presets must start with
  `local-harness/`; this makes unloaded persisted external Sessions fail closed.
  The factory implements the public `createAgent(ownerCtx,options)` and
  `resume(ownerCtx,options)` methods, returning `{agent,dispose}`.
- `describe(sessionId?)` returns the selector catalog and, when supplied, a
  Session snapshot. Harness id `native` groups native presets. No Session means
  catalog only; it does not create or resume a Session.
- `switch({sessionId,harnessId,presetId?})` returns an updated snapshot.
  Returning to native without a preset uses the last native selection in the
  persisted history, then the deployment default if none exists.
- `selectModel({sessionId,provider,model,reasoningEffort?})` returns `{selected}`.
  Native selection delegates to the unchanged native model command. External
  selection must occur in its adapter's declared model catalog and never calls
  an LLM provider or saves a native default. Empty groups means no model selector.

Model choices are stored per Session and per Harness in the
`local_harness_workbench_models` storageDomain. A switch saves the old driver's
valid choice, validates the target driver's saved choice or declared default,
and writes the target selection through the public AgentModel during setup.
Returning to native cannot inherit the external model projection. Recovery uses
the original Harness model as well. The service therefore also injects
`storageDomain`; it opens and closes this domain in its public service lifecycle.

The HTTP layer owns authenticated Session authorization and translates stable
`local-harness/*` errors. The service itself is an internal Host capability.
There is no revision API. The caller must refresh the snapshot after a command.

## Concurrency And Recovery

One reentrant per-Session gate covers create, prompt admission, model selection,
queue mutation, cancellation, rename, fork, resume, and preset selection. Public
factory admission uses the same gate. The old preset select entry redirects
cross-Harness choices into the same replacement transaction. Direct live
mount/recompose attempts cannot change a driver underneath an Agent.

Switching requires an exact owned handle, idle blank Session, empty inbox, no
subagent ownership, and an unchanged valid Workspace/cwd. It rejects historical
or archived Sessions. Workspace ownership is preserved and native create still
performs its own attachment checks. Target resolution, availability and scoped
preset preflight precede release. A persistence checkpoint materializes blank
Sessions before close; otherwise DSH correctly discards a never-stored draft.

The replacement uses the real native create command, a bounded routing intent,
and the normal cold resume setup to append the target preset. On initialization
failure, it attempts to restore the original driver and preset under the same ID.
If restoration also fails, further admission is blocked until external recovery.
This recovery is in-process; it is not a crash-recovery journal. Direct calls by
other plugins to an Agent's input methods are not serialized by this Host API
gate. The adapter must synchronously queue input or become busy before prompt
admission returns.

The empty-scope preset preflight is only an early validation. It does not promise
that arbitrary preset plugins cannot fail when mounted into the final Agent.
The only external adapter for G0 is explicitly deterministic and uses no model.
No production Codex or other CLI capability is implied by this coordinator.

## Checks

```sh
node --test tooling/dsh-harness-delegation/workbench-host/core.test.mjs
```

These are pure contract tests for routing, Workspace retention, failure recovery,
and ordering. They do not substitute for the isolated real Host and native UI
integration run maintained by the parent task.

# T0 Shared Contract

Version: **1.4.0**, compatible panel maintenance increment on 2026-11-14. Paths below are relative to `tooling/dsh-harness-delegation/`. `BASELINE.json` retains the accepted T0 baseline and records the separate shared patches after commit; this document never contains its own commit hash.

Revision 1.4.0 adds fixed official Qwen npm/Kimi native installation, current-channel version checks, installation phase/outcome projections and display-only persistence without runtime reconfiguration. The 1.3.0 Session model/preflight/permission interfaces below are unchanged. Consumer actions and complete examples are in [PANEL-CONTRACT.md](PANEL-CONTRACT.md). This repair is not a desktop release.

Revision 1.2.0 added private Host/Driver preflight context and deferred fresh native inspection until official Session preparation. Revision 1.2.1 corrected healthy live describe and passed independent review. Revision 1.3.0 added optional private per-Session model facts/validation; the 1.2.1 live/cold boundaries remain. At that revision public DTOs were unchanged apart from contractVersion. Subsequent reviewed preview.26 integrated the four CLI backends; historical T0 candidate examples below do not supersede current registration.

Revision 1.1.0 preserves the backend/permission/dependency contract. It fixes inherited configuration writes and downgrade prevention, and adds owner launch/display preferences for CLI-1. Original 1.0.0 remains traceable in `fee9d248e6ca079b050753c6e459b7d5ff40cae6` (contract SHA-256 `d467fc2cac6ee6887c4b430fc1b6cec81b90c1b25ab2dc35d30d17598240c6f5`). Existing connection POST input is unchanged.

## Ownership And Reference

DeepSeek remains the native parent coordinator. `codex` and `claude`, `local-harness/codex` and `local-harness/claude`, and their persisted native references remain unchanged. Opening a CLI child must not select a different parent model. New adapters use the existing `workbench-host/core.js` registration and `workbench-driver/index.mjs`; no second journal, relationship graph, event writer or watch engine.

Fixed upstream: `646151b590baa3c4cac6e3bb84cbf5d73bb35ec9`. Read via `git --git-dir=<isolation-root>/reference-objects.git show <commit>:<path>`. The read-only sibling checkout is older. The remote check found `d17498d0158d102d53cbd63a2deaf01fd683e809`; relevant adapter contracts, Qwen/Kimi transports, discovery and settings files did not change. A coordinator change adds `notifyTreeChanged(childThreadId)` after external registration; it is outside T0 and does not change this batch baseline.

The 1.2 preflight check observed remote main `3271f91066bbad985c4e7ded3857822c94ea523e`. The relevant official cold `model/list` and thread-start methods, native-codex-fast tests and Kimi transport are unchanged from the fixed reference; the inspected Host diff concerns thread-tree notifications/section serialization. This patch still uses the fixed reference.

The 1.2.1 live correction observed remote main `efa0fc54ff5bce5400f921ef052937400f5535aa`. Its `native-client-channel.ts` confirmed-configuration inspect branch and the matching cached-inspection test are unchanged from the fixed reference. Online comparisons of `app-server-host.ts`, `native-thread-controls.ts` and `native-codex-fast.test.ts` timed out; these were inspected at the fixed commit, not claimed unchanged on current main. The fixed native channel reads established live configuration without repeated resume; active delegation reads likewise inspect without sending a turn. DSH adapts that distinction through its owning factory and official Agent/Session registries.

The 1.3 check observed main `314d84a0435155be848d3f38620ee55eda0a6f48`. Kimi `kimi-adapter.ts`, `kimi-session.ts`, and `kimi-session.test.ts` are byte-identical to the fixed reference. `stateFromConfig` builds each native Session's confirmed model/thinking state; `KimiSession.#state` / config update handlers and the matching per-Session thinking test isolate those facts. Native client channel changed elsewhere but its confirmed-configuration inspect branch is unchanged. The DSH-specific optional hook below adapts those per-owner facts without native IO.

The 1.4 check uses fetched main `0311069a75f517af4f8364116cb98139263353b7`. Relevant manifest, Kimi installation, settings connections/install/launch and grouping behavior remain unchanged from fixed `646151b5`. Read Host `harness-installation.ts`, `harness-installation-tasks.ts` and their task tests: never overwrite an existing unauthenticated CLI; surface progress/sanitized failures; read back verified versions. DSH retains synchronous POST plus pollable operation phases rather than introducing a second background-task protocol. Kimi's official installer now supports a checksummed standalone binary but can also migrate global shims/write shell files; DSH downloads the same official manifest asset directly into private staging, without running that shell installer. External CLI updates remain manual to preserve the user's global installation.

Reference implementation/tests read:

- `packages/harness-adapter/src/{index,text-session}.ts` and `test/text-session.test.ts` contract boundary.
- `packages/renderer-extension/src/settings/{core,pages,connections-page}.ts`, `test/settings/{core,pages}.test.ts` installation descriptions, status, managed versus manual actions.
- `packages/harness-discovery/src/npm-installation.ts` and `test/npm-installation.test.ts`.
- `packages/harness-discovery/src/installation.ts` and `test/installation.test.ts`: version precedence and no-op update before running an updater. `installation-version.js` adapts that comparison with strict three-component SemVer validation.
- `packages/renderer-extension/src/settings/harness-launch-controls.ts`, `settings/connections-page.ts` (`get/setLaunchSettings`, `groupPreference.moveAgent`), `agent-group-{preference,sync}.ts`, `renderer-agent-picker.ts`, and matching `test/agent-group-{preference,sync}.test.ts`, `test/renderer-agent-picker.test.ts`: Host-confirmed launch settings, display-only Main/More and shared order.
- `packages/adapters/qwen-code/{manifest.json,package.json,src/sdk-transport.ts}`.
- `packages/adapters/kimi-code/{manifest.json,package.json,src/acp-transport.ts,src/installation.ts,test/installation.test.ts}`.

DSH has no exact upstream equivalent for its live Session sandbox services or ModuleLoader. The nearest reference is the adapter/session execution boundary; the concrete DSH implementation and tests below govern those differences.

CLI-0 exclusively owns shared catalog, Host/Driver, connections, management API, backend mention/Skill, configuration, dependency/packaging, brands, parity matrix and release. After T0, CLI-1 owns `client.js`, `client.test.mjs`, `console-client.test.mjs`, `workbench-client/client.js`, `workbench-client/client.test.mjs`, plus new client-only modules/styles/tests explicitly registered with the coordinator. CLI-2 owns `workbench-driver/adapters/qwen-code/**`; CLI-3 owns `workbench-driver/adapters/kimi-code/**`. Each owns its `deliveries/CLI-N/**`. Shared changes go back to CLI-0 through the main assistant. No worker edits `STATUS.md`.

## Catalog And Configuration

`cli-catalog.js` is the single trusted directory. `CLI_CATALOG`, `cliDefinition`, `publicCli`, `configuredCliArgv`, `withCliArgv`, `mergeCliConfig`, `normalizeCliConfig` and `executionTargets` are its APIs. Execution argv and installation implementation facts remain Host-owned.

Canonical configuration:

```js
{
  argv: ['codex'],                     // existing alias retained
  claudeArgv: ['claude'],              // existing alias retained
  cli: {
    codex: { argv: ['codex'], enabled: true },
    claude: { argv: ['claude'], enabled: true },
    'qwen-code': { argv: ['qwen'], enabled: false },
    'kimi-code': { argv: ['kimi'], enabled: false }
  }
}
```

Per-ID argv takes precedence over legacy aliases; normalization copies arrays, preserves unknown fields and other CLI configuration, and never modifies caller objects. Missing canonical old entries inherit aliases. `withCliArgv` writes the canonical entry and matching legacy alias. `enabled:false` removes an implemented target from executor registration and model/Skill/mention admission; detection facts are separate. Candidate configuration alone cannot activate an unimplemented adapter.

ConfigEditor replaces a **complete raw config**, rather than applying a sparse/deep override. `mergeCliConfig(inherited,current)` normalizes each layer independently, merges CLI IDs and each entry's fields with current precedence, and then normalizes aliases. Therefore a current legacy argv still overrides inherited argv, while inherited canonical paths/disabled flags/unknown CLI fields survive another CLI's edit. Every settings, connection and preference write materializes the resulting complete config before editing. Unedited argv arguments remain byte-for-byte strings; replacing a complete argv is an explicit separate action. This can pin inherited defaults into the profile, consistent with the official editor. The installed DSH source was read at `app.asar:dsh/node_modules/@deepseek-ai/dsh-config-editor/src/index.ts` (`configuration`, `edit`, `fiber.resolveConfig(next)` and YAML replacement/reconciliation).

Public DTO:

```js
{
  id: 'qwen-code', name: 'Qwen Code', iconKey: 'qwen-code',
  iconDataUrl: 'data:image/svg+xml,...',
  presetId: 'local-harness/qwen-code', platforms: ['darwin-arm64'],
  implemented: false,
  capabilities: { directChat:false, delegation:false, resume:false,
    cancellation:false, tools:false, approvals:false, questions:false,
    files:false, images:false, sessionImport:false, fork:false, rollback:false },
  installation: { kind:'manual', url:'https://github.com/QwenLM/qwen-code#installation',
    instructions:'npm install -g @qwen-code/qwen-code@latest; then run qwen to sign in.' }
}
```

No argv, installer path, environment, authentication material or policy appears in catalog DTOs. Public capabilities are declarations; real per-Session availability/models/capabilities still come from the registered adapter and native checks. Do not fabricate a model catalog. T0 exposes four directory rows, with only the old two implemented. Candidates have no registered preset or executor and return `adapter-not-implemented`, never ready.

Valid collection examples are `items:[]`, `items:[codexRow,claudeRow]`, and `items:[codexRow,claudeRow,qwenRow,kimiRow]`; clients accept 0..100 unique IDs matching `^[a-z][a-z0-9-]*$`. These are shape examples, not permission to invent executable targets. Workbench describe separately includes `native` plus registered adapters and unavailable directory rows. The native row keeps the Session's DeepSeek model.

## Connections And Installation

Owner-authenticated API, through existing DSH connection admission:

```text
GET  /api/local-harness-connections
GET  /api/local-harness-connections?refresh=1
GET  /api/local-harness-connections?refresh=1&harness=codex
POST /api/local-harness-connections
     {action:"configure"|"install"|"update"|"check-updates",harness:"codex",expectedRevision:"<64 lowercase hex>"}
```

GET returns `{contractVersion:"1.4.0",revision,generation,operation:null|{harness,action,phase,startedAt},lastOperation,items,display}`. Item fields retain `{id,status,version,executable,authentication,canInstall,canUpdate,installationKind,diagnostic,catalog}` and add `{versionState,latestVersion,updateAvailable,updateDiagnostic,actions}` as defined in PANEL-CONTRACT. `lastOperation` is the last connection success/failure in this management lifetime, not a durable task ledger. Internal argv is stripped. Authentication stays `not-checked`; version detection does not prove login. Status is `configured|found|broken|missing`, not job status. `installationKind` is `managed|external|none` (unsupported-platform results can omit it). Mutation returns `{status:"applied",revision,generation,item}` after fresh runtime generation/config and command verification; check-updates changes no config/generation and can return a missing/found item.

`inspect(id,config,{refresh})` coalesces concurrent same-key detection and caches for 30 seconds by ID, directory and selected argv. `detect` is fresh. Targeted refresh bypasses cache only for that ID; configure/install/update invalidate cache after application. No model turn is started.

Revision includes config/runtime generation and, after display migration, the display store digest. One Host connection operation rejects concurrent connection writes; expectedRevision guards stale requests. This is conflict/in-flight deduplication, not a durable request-ID/exactly-once API. POST is owner-only (403 for other principals); malformed/unsupported input is 400, conflict/busy 409, unavailable/uncertain outcomes 503. After a write result is unknown, clients must GET fresh state before allowing a repeat; never blindly retry a POST. Idle reconfiguration and original generation/lease checks remain mandatory for actual launcher/config changes; check-updates and display moves do not acquire that lease.

Trusted installation descriptor shape:

```js
{ kind:'npm', packageName:'@openai/codex', version:'0.166.0', latest:true,
  entry:'bin/codex.js', minNode:16, minimumVersion:[0,166,0],
  versionPattern:String.raw`\bcodex(?:-cli)?\s+(\S+)` }
// Or {kind:'native',base:'https://code.kimi.com/kimi-code',entry:'bin/kimi',latest:true,...}
```

T0 tested Codex 0.166.0 and Claude 2.1.310 remain compatibility metadata/minimums, not latest claims. Production install/update resolves official current latest at action time (npm `/latest` for Codex/Claude/Qwen; Kimi native `/latest` channel). Public `testedVersion` and legacy `targetVersion` describe the tested baseline only; current latest is item.latestVersion after a successful check. Unchecked/failed state cannot claim up-to-date. Qwen uses official `@qwen-code/qwen-code`, Node >=22, entry `cli-entry.js`; Kimi uses the official platform manifest's SHA256-verified native asset. Kimi native and npm channels can publish different versions; native checks never substitute npm's newer number as a downloadable native release.

Npm install uses trusted DSH profile package manager / Node, official registry, `--ignore-scripts`; native install uses fixed official HTTPS sources (including official cdn.kimi.com redirects/fallback), bounded downloads and manifest SHA256. Neither runs a downloaded installer script or modifies shell startup/global shims/credentials. Both stage at `tools/<id>/candidate-*` with marker `{"name":"dsh-managed-<id>","private":true}` and validate exact CLI version before guarded configuration selection/re-discovery. An existing valid CLI returns unchanged on install (canInstall:false), including unauthenticated external installs. Explicit external argv never silently falls back. Update accepts only the **selected managed install**, canonical marker/path and matching actual package/native entry inside its state directory, including pnpm symlink layouts and legacy managed roots. Failed staging is removed; old executable and argv survive. External installs can configure/check versions but cannot update through this API. Old successful installations remain for recovery.

`canUpdate` is true only when the selected managed installation's supported semantic version is strictly older than the trusted target. Equal/newer current versions, including equal precedence with different build metadata, return the current result without a download, staging directory, config edit or argv switch. SemVer core and numeric prerelease components compare numerically, release sorts after prerelease, numeric identifiers precede nonnumeric identifiers, and build metadata is ignored for precedence. Full strict `major.minor.patch[-prerelease][+build]` is supported; malformed/truncated versions fail detection. The protocol minimum still compares the numeric core, preserving the existing accepted prerelease floor. Real upgrades preserve launcher options and CLI trailing arguments around the known entry index, validate the staged version separately and retain the selected old installation until ConfigEditor confirms the new selection.

## Owner Launch And Display Preferences (CLI-1)

Both clients use the same durable Host facts: launch config and a display sidecar. No browser localStorage is a source of truth, no client imports the Host module, and no client maintains a second catalog. DeepSeek's native row stays outside the external CLI catalog, pinned by the host workflow; `native` and `deepseek` are invalid mutation targets. A saved path or Main group never marks an adapter ready or overrides admission.

```text
GET  /api/local-harness-preferences
POST /api/local-harness-preferences
```

GET is owner-only, performs **no executable probe or model turn**, and returns this shape (illustrative paths/revision):

```js
{
 contractVersion:"1.4.0",revision:"a".repeat(64),generation:"generation-one",
 operation:null,reloadImpact:"closes-idle-handles",
 actions:{
  move:{confirmReload:false,reloadImpact:"none"},
  "reset-order":{confirmReload:false,reloadImpact:"none"},
  "set-launch":{confirmReload:true,reloadImpact:"closes-idle-handles"},
  "reset-launch":{confirmReload:true,reloadImpact:"closes-idle-handles"}
 },
 launchSettings:[
  {id:"codex",argv:["node","/selected/codex.cjs","--tail"],launcherExecutable:"node",
   cliEntry:"/selected/codex.cjs",entryIndex:1,mode:"explicit"},
  {id:"claude",argv:["claude"],launcherExecutable:"claude",cliEntry:"claude",entryIndex:0,mode:"automatic"},
  {id:"qwen-code",argv:["qwen"],launcherExecutable:"qwen",cliEntry:"qwen",entryIndex:0,mode:"automatic"},
  {id:"kimi-code",argv:["kimi"],launcherExecutable:"kimi",cliEntry:"kimi",entryIndex:0,mode:"automatic"}
 ],
 display:{entries:[
  {id:"codex",section:"auto"},{id:"claude",section:"auto"},
  {id:"qwen-code",section:"auto"},{id:"kimi-code",section:"auto"}
 ]}
}
```

Launch definitions:

- `argv[0]` / `launcherExecutable` is the OS executable. With Node/Electron it is **not** the actual CLI script. `cliEntry` is the argv element designated by `entryIndex`; direct binaries use index 0. A simple known runtime + `.js/.cjs/.mjs` at argv[1] uses index 1. Complex wrappers/options without an explicit hint return `cliEntry:null,entryIndex:null` rather than guessing.
- An owner can replace only `executable` or only `cliEntry` while retaining all other arguments. Editing `cliEntry` with unknown index is 400; first save the complete argv plus `entryIndex`. Full argv save intentionally replaces the vector and clears the prior hint unless a new hint is supplied. Valid indices are zero-based integers within argv. Empty/control-character arguments, >128 arguments and >4096-character elements are rejected.
- `mode:"automatic"` means the default one-element discovery command for that ID, not installed/ready/authenticated. Reset writes that command, removes the entry hint and preserves enabled/unknown fields. Neither save nor reset probes the new executable; GET connections with targeted refresh checks actual availability.
- Full argv is exposed **only** by this owner configuration endpoint. It can contain private arguments: never log it or pass it to model/delegation contexts. Regular connections/catalog/settings retain their previous redaction.

Concrete requests (substitute the latest GET revision):

```js
// Launcher-only replacement keeps the existing script and all tail arguments.
{action:"set-launch",harness:"codex",expectedRevision:"a".repeat(64),confirmReload:true,
 changes:{executable:"/selected/node"}}
// CLI-script-only replacement keeps Node and all tail arguments.
{action:"set-launch",harness:"codex",expectedRevision:"a".repeat(64),confirmReload:true,
 changes:{cliEntry:"/other/codex.cjs"}}
// Explicit complete invocation; entryIndex distinguishes runtime options from CLI arguments.
{action:"set-launch",harness:"qwen-code",expectedRevision:"a".repeat(64),confirmReload:true,
 changes:{argv:["/selected/node","--no-warnings","/selected/qwen.js","--tail"],entryIndex:2}}
{action:"reset-launch",harness:"claude",expectedRevision:"a".repeat(64),confirmReload:true}
{action:"move",harness:"kimi-code",section:"main",beforeHarness:"codex",
 expectedRevision:"a".repeat(64),confirmReload:true}
{action:"move",harness:"claude",section:"more",beforeHarness:null,
 expectedRevision:"a".repeat(64),confirmReload:true}
{action:"reset-order",expectedRevision:"a".repeat(64),confirmReload:true}
```

Each POST returns `{status:"applied",...GETShape}` only after observing requested effective state. Launch writes retain fixed ConfigEditor/callback revision/lease checks and require confirmReload:true; actual effective changes require a new runtime generation. Display-only move/reset-order accept omitted/false/legacy true confirmReload, require no lease and keep the exact runtime/handles/generation. Display writes remain available while a CLI is active or a connection operation is waiting. `operation` can therefore still describe another running action in a display response. No application restart is required after confirmed config reload.

Legacy display config remains `cliDisplay:{entries:[{id,section:"main"|"more"|"auto"}]}`. Before the first display write, GET uses that effective config. First write migrates it to private `<directory>/preferences/cli-display.json` with `{format:1,display:{...unknown,entries}}`, 0700 directory/0600 file, atomic rename and serialized optimistic writes. Existing raw/inherited cliDisplay remains untouched for compatibility; the sidecar becomes authoritative and survives plugin reload. Unknown entries/fields remain; corruption/symlinks/unsafe permissions fail closed. Display migration changes connections/preferences revision, not settings-only revision or generation. Stored order is global; move removes that ID and inserts before beforeHarness, or appends when null. It sets the explicit section. Self/unknown/native anchors are invalid; unrecorded catalog IDs append auto. Reset intentionally stores empty entries (defaults). Section/order never changes enabled flags, installation or parent identity.

Connections GET adds **the same** `display.entries` plus resolved `display.items:[{id,section:"main"|"more"}]` in shared order. Only returned catalog IDs appear in items. Auto folds only confirmed `status:"missing"` into More; found/configured/broken rows remain Main. Example after moving Kimi before Codex while Codex/Claude are configured and Qwen is missing:

```js
display:{
 entries:[{id:"kimi-code",section:"main"},{id:"codex",section:"auto"},
  {id:"claude",section:"auto"},{id:"qwen-code",section:"auto"}],
 items:[{id:"kimi-code",section:"main"},{id:"codex",section:"main"},
  {id:"claude",section:"main"},{id:"qwen-code",section:"more"}]
}
```

CLI-1 uses connections `display.items` for both the connection list and Picker order/groups, filtering by real per-Session admission for selectable items. Path forms use preferences `launchSettings`. After save, apply only the Host-confirmed response, then re-read connections (targeted refresh for path changes). Re-read on reconnect/focus/reentry to share changes between clients. There is no new event transport. Suppress stale GET responses arriving after a write; keep last confirmed state on errors.

Connections/preferences share an opaque revision/generation; settings-only retains its config revision, which deliberately excludes display. Use the revision returned by the addressed surface. Before sidecar migration these tokens match the old 1.3 behavior; existing clients already use connections/preferences together. Connection and launch operations share a guard; display actions use their own serialized store and optimistic checks rather than closing handles. Legacy operation values remain accepted by clients; new connection actions add check-updates. Auth/malformed/conflict/busy/unavailable/unknown status semantics remain (403/400/409/409/503/503), with store-invalid for unreadable display state. After any lost/unknown outcome, read fresh state, never auto-replay POST.

Executable examples: `management.test.mjs` exercises the real registered routes with official complete-raw ConfigEditor replacement, settings executable, configure/install/update writes, all four IDs' save/reset, unknown entry indices, cross-instance persistence, ordering shared with connections, authorization, stale/callback races, busy and unknown reloads. `workbench-driver/shared-contract.test.mjs` executes the request/response transformations above; `package-plugin.test.mjs` imports these modules from the extracted production archive.

## Backend Construction And Lifecycle

CLI-2 exports `createQwenCodeBackend` from `workbench-driver/adapters/qwen-code/backend.mjs`; CLI-3 exports `createKimiCodeBackend` from the analogous path. Native transport/test files stay inside the owned directory. An optional future `plugin.mjs` can export `apply`, but registration, patch, presets, allowlist, shared dependency changes and candidate activation are CLI-0-only integration work.

Frozen construction input:

```js
createQwenCodeBackend({ argv, environment:{}, execution, subprocess,
  loadSdk:loadOptionalSdk, timeoutMs:30000 })
createKimiCodeBackend({ argv, environment:{}, execution, subprocess,
  loadSdk:loadOptionalSdk, timeoutMs:30000 })
```

`argv`/environment are trusted configuration. `subprocess` is DSH's service (test-injectable); Kimi launches confined argv through it. Qwen normally lets its SDK launch the confined executable wrapper. `execution` is the concrete trusted helper below. `loadSdk` is injectable and lazy. Factories may supply these documented defaults; additions to the public shared contract require CLI-0 review. Do not import optional SDKs at module startup.

Return a definition compatible with existing Driver:

```js
{ id, models:{groups:[],failures:[]}, defaultSelection, validateSelection,
  async preflight({sessionId,cwd,session,reference,storedPermission,signal,phase}) {},
  async open({sessionId,cwd,session,selection,storedPermission,reference,signal}) {
    return {reference:'<stable string>',permission:'workspace-write',
      async run({text,turn,selection,signal,onText,onReasoning,
        onToolStart,onToolResult,onInteraction,onFileChanges}) {},
      async cancel() {}, async close() {}}
  }
}
```

`preflight` and `open` must not send a user task. Preflight can validate CLI/SDK availability and obtain real model facts; describe must not activate an Agent. Existing source examples are `codex-backend.mjs`, `claude-backend.mjs`; Driver tests/examples are `workbench-driver/installed-probe.mjs` and the backend tests.

### Trusted Preflight Context (1.2, Private In-Process Interface)

Register the same backend definition used by `createWorkbenchAgentFactory(ctx,{backend})`. The returned factory implements `await factory.preflight({session,signal?,phase?}) -> undefined`. Host prefers this method over the registered adapter callback. For cold/fresh inspection it invokes **backend.preflight**, so workers must put native inspection in the backend definition, not solely in a registration wrapper. For a healthy owned live Session, it reads the established catalog without invoking backend preflight. Without the optional Session model hook below, `models`/`defaultSelection` must remain shared mutable objects (or equivalent getters) so inspection facts reach the registered catalog. Existing two-field backend callbacks still work: JavaScript ignores added fields. Custom older factories without this method retain their adapter callback path; they receive the Host Session when available but cannot claim Driver-provided saved-reference guarantees.

| Backend preflight field | Trusted source / semantics |
| --- | --- |
| `sessionId`, `cwd` | Exact `session.id` / immutable `session.header.cwd`; request fields cannot override them |
| `session` | Cold: Host persistence reader + official `sessions.prepare(seed,header,eventState,inheritedEventCount)`. Fresh/resume factory: its actual officially prepared Session before enter/announce. Host passes an actual live Session to the factory, which validates ownership and skips backend inspection |
| `reference?` | Only this factory's `local_harness_driver_<backend>` sessions table, after backend/cwd/state validation; absent for a new native identity |
| `storedPermission?` | Same record's saved `read-only|workspace-write`; consumers pass it to `execution.prepare`, which rejects widening |
| `signal` | Host inspection lifetime combined with factory lifetime, or factory construction signal combined with lifetime; abort closes inspection and disposal awaits it |
| `phase` | `describe` for live/cold Host inspection/selection checks; `create` or `resume` inside Driver before model selection and native open. It describes the DSH operation, not proof of native identity |

Example backend consumer:

```js
async preflight(input) {
  const confined = await execution.prepare({...input,argv:trustedConfiguredArgv})
  try {
    if (input.reference !== undefined) {
      // Decode/validate exact identity and perform only a native load/inspect.
      await inspectExistingNative(input.reference,confined,input.signal)
    } else {
      await inspectNewNative(confined,input.signal)
    }
  } finally { await confined.close() }
}
```

`target/create/invokeFactory/switch/selectPreset/guardMount` do not invent an empty Session. For a shared factory, inspection of a not-yet-created identity or a different target Harness is deferred until the Driver prepares the selected Session. Early target/preset/admission and existing draft/history/Workspace checks remain in place. Native DeepSeek bypasses external inspection. Existing cold cross-Harness draft nomination still mints a new identity. A selected existing target receives only its own factory record, never another Harness's reference.

Cold `describe` is serialized with same-Session Host operations. It reads/closes a persistence reader and prepares an unpublished Session, without writer/open Agent/setup/mount/turn. Cold factory routing also inspects that trusted cold Session before validating model-selection sidecars, so an initially empty catalog cannot discard Fast or other retained selections. Driver checks again with its actual resume Session before open. Cold/construct preflight validates `backendId`, cwd, ready state and a missing reference for nonempty turn history **before invoking the backend**. Cold/resume `running|unknown` fails with `WORKBENCH_RECONCILIATION_REQUIRED`; missing nonempty reference fails with `WORKBENCH_REFERENCE_MISSING`; mismatched backend/cwd fails with `WORKBENCH_REFERENCE_MISMATCH`. No automatic repair, replay or replacement is attempted. Exact native identity verification remains the adapter's responsibility; a throwaway probe is not evidence of resume. The real native open must still return the exact saved reference, as before.

For live describe, the factory finds its own successfully published handle and requires exact Agent and Session object matches in the official registries. It checks not closing/disposed/blocked, matching backend/cwd/reference/permission, and known ready/running records. A running record additionally requires that exact Agent's running status, activity and turn controller. Healthy idle/running reads reuse the owner's catalog and current selection: no backend preflight/open/run/cancel, no writer, no state rewrite. A cached metadata read does not authorize execution after a policy change; execution still checks its trusted policy and saved permission cap at the existing boundary. Unknown, stale running without an active owner, foreign/stale Session objects and factory ownership mismatch fail closed. Host recovery-blocked Sessions are rejected before factory inspection. Caller fields such as `live:true` or `ready:true` are ignored, and an attached Session cannot be passed as a create/resume inspection to reopen it.

The private method accepts no policy, argv, credentials, or caller-provided reference/permission. Host ignores such request extras; Driver derives context again from the actual Session and table. Nothing here is added to public describe/model/HTTP DTOs. This patch does not authorize granting native home writes or marking a denied native CLI ready.

Executable checks: `workbench-driver/preflight.test.mjs`, `workbench-host/core.test.mjs`, and `node workbench-driver/run-installed.mjs --preflight` (two consumers, actual DSH prepare/policy/projection/persistence across process restart; offline held backend runs and fake confine executor, zero model calls). For the live correction run `node tooling/dsh-harness-delegation/run-preflight-checks.mjs --live-only` from CLI-0; it runs only the six affected test files, without generating another package.

### Optional Session Model State (1.3.0)

```js
// Private Backend hooks, synchronous, no IO or native operations.
modelState({sessionId,cwd,session,reference,storedPermission,phase}) {
  return {models:{groups,failures},defaultSelection}; // exact target snapshot
},
validateSelection(selection, context) { /* throw on unsupported target selection */ }
```

Only `modelState` is new; the existing optional validator gains an additional trusted context argument. Old single-argument validators ignore it. Context uses the real prepared/live Session and Driver-owned reference/permission, never public request fields. `phase` is the successful create/resume/describe inspection phase; an owned Agent retains its original context with current saved reference/permission. Hook/validator are synchronous and cannot preflight/open/run/cancel. The backend maintains confirmed private snapshots for each target, including native config updates; no global union. Failure/clear of C must not affect A/B. A cold prepared object may be associated only after its exact trusted preflight succeeds. Missing/invalid state must throw; it cannot fall back to backend global values. Shared code clones returned catalog/default data before use.

When the backend declares `modelState`, its shared factory exposes private synchronous `factory.modelState({session}) -> {models,defaultSelection,validateSelection(selection)}`. This factory verifies its exact published live handle + official registries, or the exact unpublished Session object successfully inspected by this factory plus strict saved-state checks. Cold reference/permission must still match that successful inspection; changed saved identity requires another exact preflight. The validator closure rechecks this ownership and invokes the backend validator with trusted context. Host only obtains the hook through the factory; registration wrappers need no new pass-through. No functions/context/private Session fields enter describe DTOs.

Host describe/modelCatalog/selectModel, remembered sidecars, cold saved events including Fast, and Driver construction/resume defaults, `Agent.model.select`, and `runTurn` all use the target Session. New Session default data is captured after that Session's preflight; concurrent B cannot donate its default to A. For a new native identity use that target's confirmed default, not an old Harness projection. A trusted saved target sidecar can be passed through a cross-Harness replacement before target preparation, but validation is deferred until Driver has its actual target Session. On resume, preserve target native default fields omitted by DSH's generic projection only for the same model; the trusted full sidecar takes precedence. A declared scoped backend rejects invalid saved/current selections instead of silently choosing a default.

Backends without this hook (existing Codex/Claude and undeclared Qwen) keep the original global catalog/default route and existing validators. Live model reads keep 1.2.1's no-native-preflight/reopen rule; cold exact identity, saved permission and running/unknown refusal remain.

Consumer migration and example are in `SESSION-MODELS-INTERFACE.md`. Executable shared checks are `preflight.test.mjs` and `workbench-host/core.test.mjs`; `session-models-probe.mjs` extends the actual DSH `run-installed.mjs --preflight` create/restore probe with A relay/high/Fast, B second/off, failing C, concurrent new defaults, held/idle/cold reads and target validation. Offline backend/confine fixtures are not real-model or adapter admission evidence.

Use `encodeNativeReference(id,{sessionId,cwd,nativeSessionId})` / `decodeNativeReference(id,reference,{sessionId,cwd})` from `native-reference.mjs`. New format is `<id>:v1:<base64url JSON>` with exactly those three fields. Nonempty opaque native IDs are supported (no UUID assumption); field limits are 4096 chars without NUL/newlines, reference <=32768. Decoding rejects other Harness/DSH identity/cwd. The Driver additionally checks backend/cwd, persisted ready state and exact reopened reference. Existing Codex/Claude formats are unchanged. Running/unknown records are not automatically replayed or replaced. Native import remains Claude-only; new adapters cannot claim import by reusing its UUID loader.

Every run owns and drains its callbacks. Stop/drain late native events before resolving, cancelling or admitting another turn. In particular shared `onToolResult` is not a late-event ownership firewall. Cancellation acknowledgment alone is not a confirmed native terminal outcome.

## Callback And Terminal Contract

- `onText(delta)` / `onReasoning(delta)`: strings, combined limit 2,000,000 characters. Do not stringify unknown events into prose.
- `await onToolStart({callId,name,arguments})`: nonempty unique active callId/name; arguments string or JSON-serializable object, serialized <=200000 chars. Await persistence before delivering its result.
- `await onToolResult({callId,output,isError,meta})`: callId must match an active tool. Output is string or `[{text:string}]`; Driver truncates text above 200000. Optional `meta.diffs` is <=100 `{path,oldText,newText}` entries, nonempty path without NUL/newlines, text or null on both sides, at least one non-null, combined old/new <=200000 per diff. Only successful tools project diffs. Validate unsupported/malformed media or metadata at the adapter; Driver text filtering is not permission to silently drop native content.
- `await onInteraction(request,nativeSignal?)`: exact typed request/response below, with one native pending request and a unique requestId. Native answers must be returned to that same pending operation.
- `onFileChanges({itemId,status,changes})`: status `inProgress|completed|failed|cancelled`; `changes:[{path,kind:"add"|"update"|"delete"|{type,move_path?},movePath?,diff}]`. Host supplies sessionId/harnessId/turn. itemId <=256, path <=2048, no NUL/newlines, diff <=200000 chars, <=100 items/files, <=1.5MB/turn and <=4MB/Session. Stale/out-of-turn events rejected by store. Driver catches recorder failures, so validate your event and never claim a malformed diff was saved.

Interaction examples:

```js
await onInteraction({
  kind:'approval', requestId:'native-1', callId:'tool-1', toolName:'shell',
  title:'Run command', detail:'...', expiresAt:new Date(Date.now()+30000).toISOString()
}, nativeSignal)
// -> {decision:'allow'|'deny'}

await onInteraction({
  kind:'questions', requestId:'native-2', callId:'question-1', title:'Choose',
  questions:[{id:'choice',question:'Which target?',options:[{label:'A',description:'...'}],
    multiple:false,allowOther:false,optional:false,secret:false}]
}, nativeSignal)
// -> {answers:{choice:['A']}}
```

Limits: <=32 questions, <=100 options/question, bounded text 20000, unique question IDs/option labels. Optional expiresAt is an ISO date string, never a numeric timestamp. Free text requires allowOther and cannot be multiple. Secret requests fail explicitly. Existing `interactions.mjs` binds live root Agent, turn/native abort and expiry, handles each request once and rejects malformed responses. Do not route visible requests through ordinary chat or the legacy controller. Adapter `{decision:'allow'|'deny'}` is different from external `harness_session respond` accept/decline schema.

Run terminal values:

```js
{status:'completed',usage}
{status:'cancelled',usage}
{status:'failed',error:{code:'NATIVE_REJECTED',message:'Exact native failure'},usage}
```

Only a confirmed native terminal can resolve one of those. Failed error code is nonempty and not `UNKNOWN`; message is nonempty. Confirmed failed returns Driver to ready. Throwing, stream ending without a terminal, lost identity or unconfirmed cancel becomes unknown and blocks blind resume/replay. Do not label an unconfirmed process failure as a confirmed native failed outcome.

Usage is the native inclusive `inputTokens` plus `outputTokens`; optional `cachedInputTokens`, `cacheWriteInputTokens`, `reasoningOutputTokens`, `totalTokens` must be valid nonnegative bounded counts. `nativeSessionUsage` splits inclusive input into uncached/cache buckets for DSH; sparse context/timing stays sidecar-only. Do not invent missing totals or write malformed DSH message usage. Tests: `native-usage.test.mjs`, `interactions.test.mjs`, installed Driver probe.

## Trusted Permission Boundary

Source is the live DSH Session and `ctx.sandboxPolicy.resolve({session})`, never model/request JSON. `permissions.mjs` preserves full policy fields and writable roots; supported effective modes are read-only and workspace-write, with danger-full-access capped to workspace-write. Missing/unsupported policy fails closed. A stored read-only Session cannot restore into broader permission.

`createTrustedCliExecution({sandboxPolicy:ctx.sandboxPolicy,sandbox:ctx.sandbox,directory:<private-launcher-root>})` exposes:

```js
execution.policyFor(session) // full effective policy, trusted origin only
const prepared=await execution.prepare({session,cwd,argv,storedPermission,signal})
// {policy,permission,enforcement:'full',argv,assertCurrent,launcher,close}
prepared.assertCurrent()
// Kimi: ctx.subprocess.spawn({argv:prepared.argv,cwd,graceMs:1000,...})
// Qwen SDK: pathToQwenExecutable: await prepared.launcher()
await prepared.close()
```

The helper realpaths cwd/workspace, requires cwd containment, calls DSH `sandbox.confine` with full effective policy, rejects non-full enforcement, and provides the wrapped argv. It never grants extra writable roots. The Qwen launcher is shell-quoted, private, outside workspace/additional writable/system temp roots, and `exec`s confined argv plus SDK arguments. It is removed on close. Place its private directory under isolated adapter state in tests, not workspace or temp.

Call prepare per process and assertCurrent before native turns and approval answers. On policy change, stop the old native process and fail; never continue with old permissions. The helper checks at call boundaries, not continuously. Workers must prove or explicitly reject unsupported native modes, persistence directories and mid-turn tightening; helper unit tests, permission-mode labels and approval callbacks alone do not prove those. Read-only may forbid CLI native persistence: report exact limitation and fail closed instead of widening roots. Native SDK/ACP behavior under this confinement remains B/C and later integration verification.

## Dependency Baseline

`adapter-dependencies/{package.json,package-lock.json}` is an isolated, installable test dependency baseline, outside the production allowlist:

```text
@qwen-code/sdk              0.1.26
@agentclientprotocol/sdk    1.3.0
diff                       8.0.2
smol-toml                  1.3.4
```

In each worktree: `cd tooling/dsh-harness-delegation/adapter-dependencies && npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org`. Lock pins 102 packages from official registry. No global install/configuration is required. Each worktree has independent node_modules. Test injection:

```js
import {adapterTestSdkLoader} from '../../optional-sdk.mjs'
const loadSdk=adapterTestSdkLoader()
// Pass loadSdk to your backend under test; use fakes for native execution.
```

`loadOptionalSdk(name)` lazily loads the four allowlisted names from production resolution and reports `WORKBENCH_DEPENDENCY_UNAVAILABLE` if missing. T0 does not package optional SDKs or admit candidate adapters, so their absence cannot break DeepSeek/Codex/Claude startup. Actual optional production dependency bundling is a CLI-0 integration task after B/C delivery; workers must report needed exports/transitive runtime files.

## Frontend Loading And Brands

Keep `window.__ModuleLoader__.load` IDs `@local/dsh-harness-workbench-client` and `@local/dsh-harness-delegation`. Management requires the workbench module's `HarnessMark` and `harnessDisplayName`. Browser gets catalog and encoded SVG over existing trusted HTTP responses; it never imports Host `cli-catalog.js`, Node modules or SDKs. `HarnessMark({harnessId,size,catalog})` accepts explicit metadata; describe responses also cache metadata for persisted rows. Existing Codex/Claude marks retain their paths.

`generate-cli-brands.mjs <reference-git-directory>` extracts fixed-reference Qwen/Kimi SVGs and LICENSE, rejects executable/external-linked SVG content, emits `cli-brands.json` and `CLI-BRAND-LICENSE.txt`. Source paths/commit are embedded in JSON; LGPL notice in `THIRD-PARTY-NOTICES.txt`. Generated resources are allowlisted. No new browser module or competing composer overlay.

`package-plugin.test.mjs` extracts the actual archive, imports the Host catalog, runs both archived clients through a ModuleLoader fixture, accepts four public rows, renders both new marks and proves absent SDK fails lazily. This is loading/contract evidence, not installed visible layout parity. CLI-1 must verify actual layout/navigation and both entry flows later.

## Check Entry Points

- `node run-t0-checks.mjs`: scoped catalog, config, connections/API, mention/Skill, Host/Driver, clients and package tests; log/counts in `artifacts/t0-checks/`.
- From CLI-0 root, `node tooling/dsh-harness-delegation/run-t0-revision-checks.mjs`: affected catalog/config/connection API/preferences/SemVer/shared/package regressions only, with complete command/counts and a newly generated production archive in `artifacts/t0-revision/`. Use a fresh archive output directory if rerunning after packaging changes.
- `node workbench-driver/shared-contract.test.mjs` (or `node --test ...`): executable opaque-reference/policy/SDK examples.
- `node package-plugin.mjs --output <absolute-empty-output>`.
- `node tests/run-candidate-installed.mjs <archive>`: isolated profile, native parent, cold restore, uninstall, installed DSH confinement; no native model task.
- `node workbench-driver/run-installed.mjs`: existing deterministic backend on installed DSH Driver, persistence/interactions/cancel/restart. Does not prove real Codex/Claude model execution.

The report records actual commands and results. T0 stops after handoff; no desktop installation or candidate implementation is authorized in this turn.

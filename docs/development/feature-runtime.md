# Local harness feature contract 1.1.0

This document defines the process-local `localHarnessFeatureHost` contract in the `@local/dsh-harness-delegation` package. It provides feature metadata, route and storage ownership, and lifecycle cleanup. It does not create another package, dynamically import feature code, or change installation, enable, update, or rollback behavior.

## Default descriptor format

The current contract version is `1.1.0`. Descriptors using `1.0.0` remain accepted during migration. Other contract versions are rejected. A descriptor uses this shape:

```js
{
  contractVersion: '1.1.0',
  id: 'remote-connections',
  displayName: 'Remote Connections',
  capabilities: ['read'],
  storageNamespace: 'remote-connections',
  routes: ['/api/local-harness-remote-connections'],
  routePrefixes: [],
  cleanup: async () => {}, // optional
}
```

The singular `route` and `routePrefix` fields remain accepted as compatibility aliases for one exact route or one route prefix. New descriptors should use `routes` and `routePrefixes` so the complete route surface is visible.

## Current management route surface

The current 14 flat management routes are:

```text
/api/local-harness-console
/api/local-harness-general
/api/local-harness-loaded-sessions
/api/local-harness-plugin-updates
/api/local-harness-preferences
/api/local-harness-connections
/api/local-harness-remote-connections
/api/local-harness-information
/api/local-harness-usage-statistics
/api/local-harness-session-import-sources
/api/local-harness-session-import
/api/local-harness-account-details
/api/local-harness-settings
/api/local-harness-sub2api-config
```

The reserved workbench prefix includes paths such as `/api/local-harness/workbench`.

Sub2API uses an action prefix plus the `-config` exact sibling. They are compatible because overlap is checked by path segments:

```text
exact:  /api/local-harness-sub2api-config
prefix: /api/local-harness-sub2api/
actions: status, connect, refresh, disconnect
```

The exact `sub2api-config` sibling does not overlap the `sub2api/` action prefix. An action such as `/api/local-harness-sub2api/status` does overlap that prefix and cannot be claimed by another feature.

## Constraints

- `contractVersion` uses numeric `major.minor.patch` form. The Host contract is `1.1.0` and accepts the prior `1.0.0` descriptor during migration. Unrelated versions are rejected.
- The suite Host supplies a trusted absolute plugin data directory. Registration returns `storageDirectory`, which is the validated feature namespace joined under that trusted root. Features use this returned path for owned storage.
- `id` starts with a lowercase letter and contains only lowercase letters, digits, `.`, `_`, or `-`.
- `displayName` is trimmed, non-empty text. `capabilities` contains unique capability names.
- `storageNamespace` is a relative path below the plugin data directory. Existing paths remain registered as `remote-connections` and `preferences/sub2api.json`. Absolute paths, empty segments, `.` and `..` traversal are rejected. Storage claims overlap when either path is the same as, or a path ancestor of, the other.
- `routes` contain exact absolute paths without a trailing slash. `routePrefixes` contain absolute paths ending in `/`. Query strings, fragments, repeated slashes, literal traversal, and encoded `%2e` or `%2f` traversal are rejected.
- Route claims overlap by path segments. Exact sibling paths such as `sub2api` and `sub2api-config` may coexist; an exact descendant of a prefix may not.
- The Host requires a trusted absolute storage root from its caller. Feature storage scope is a contract/API convention enforced by the Host registration checks, not a filesystem security boundary. The Host defaults to route root `/api/` and freezes core reservations. The shared workbench prefix `/api/local-harness/` is reserved in full. A feature may claim only `/api/local-harness-<its-id>` or `/api/local-harness-<its-id>-...`; the shared `/api/local-harness/` namespace is forbidden. Core exact reservations are console, general, loaded-sessions, plugin-updates, preferences, connections, information, usage-statistics, session-import-sources, session-import, account-details, settings, and `sub2api-config`; the `sub2api` action prefix reserves `status`, `connect`, `refresh`, and `disconnect`, while `remote-connections` remains a flat exact core route. Storage is allowlisted and must be exactly `features/<its-id>`, or one assigned legacy owner path: `remote-connections` for `remote-connections`, and `preferences/sub2api.json` for `sub2api`. Other paths are rejected with `FEATURE_STORAGE_NAMESPACE_INVALID`; M4b may transfer route reservations before those descriptors can register. Invalid custom roots fail during Host creation.
- A registration returns the only unregistration capability for that registration instance. An old handle cannot remove a later registration with the same id. `close()` awaits cleanup in reverse registration order, reports cleanup failures, and is idempotent.
- The public Host exposes metadata, `has`, `get`, `list`, compatibility checking, registration, and close. It does not expose id-only `unregister`; feature-private context remains inside the feature.

## Validation commands

Run the focused feature-host tests and the adjacent package tests:

```sh
node --test \
  tooling/dsh-harness-delegation/feature-host.test.mjs \
  tooling/dsh-harness-delegation/host.test.mjs \
  tooling/dsh-harness-delegation/package-plugin.test.mjs
```

Run the recursive plugin suite (54 test files, with adapter dependency fixtures excluded):

```sh
DSH_NODE="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/node/bin/node"
find tooling/dsh-harness-delegation \
  -path '*/adapter-dependencies/node_modules' -prune -o \
  -type f \( -name '*.test.mjs' -o -name '*.test.js' \) -print0 |
xargs -0 "$DSH_NODE" --test --test-concurrency=2 \
  --test-reporter=tap --test-timeout=30000
```

For M4a, the baseline suite had 893 tests and the feature-host additions contributed 3 tests. After `npm ci --prefix tooling/dsh-harness-delegation/adapter-dependencies` using the existing lockfile, the focused feature-host plus package-plugin command passed `18/18`, and the recursive 54-file command passed `896/896`, with 0 failed and 0 skipped. The source and tests alone do not prove an installed runtime.

## Evidence and unverified scope

M4a is based on `fea8b1c` and adds frozen core route reservations, feature-id route binding, strict storage allowlisting, and legacy owner compatibility without transferring those core routes before M4b. The 14 focused feature-host tests retain the original lifecycle, stale-handle, compatibility, traversal, query/fragment, repeated-slash, and segment-overlap assertions and add M4a reservation and storage coverage.

The source and tests establish in-process contract behavior only. They do not validate installed runtime loading, desktop UI, real CLI or model calls, authentication, Keychain/OAuth, browser consent, Sub2API account reads, production servers, or user data.

## Commit note

This M4a contract record documents the frozen route table, workbench and Sub2API prefix boundaries, strict storage allowlist, legacy owner table, M4b handoff rule, and the focused and recursive commands used for validation. The package adapter fixtures must be installed with the existing lockfile before running the full suite.

## M4b remote-connections handoff

Baseline: `e4e7885`. The remote-connections route and legacy storage owner were transferred from management to the feature plugin. Core reservations retain the remaining management routes; the feature declares `/api/local-harness-remote-connections` through `routes`.

Environment preparation used `tooling/dsh-harness-delegation/adapter-dependencies/npm ci --ignore-scripts --no-audit --no-fund`. Focused feature and management tests pass. The repository suite currently reports 56 files, 903 tests, 903 passing, 0 failing, 0 skipped; console-client regression passes. Real isolated DSH_HOME V2/V3/V4 installation and boot verification remains blocked and is recorded as such.

## T3 feature ownership arbitration

The core reservation table assigns `remote-connections` to the versioned active owner declared by the release. Preview.38 used `suite-bridge`, while preview.39 uses `feature-package`. The independent package is inactive only when its owner is not the expected owner for that release. Registration accepts the explicit owner through the patch entry configuration and preserves the `1.1.0` contract with `1.0.0` descriptor compatibility.

Owner ids are coordination metadata and do not grant authorization. `localHarnessFeatureHost.ownership(featureId)` returns the frozen diagnostic projection `{ featureId, expectedOwner, activeOwner, inactiveOwners, state }`. `state` is `active` for the registered owner, `inactive` for a configured feature without an active owner registration, and `absent` for an unknown feature id. Inactive registrations do not enter `list()`, register routes, initialize managers, or create storage. Their unregister handles remove only that owner's diagnostic record, and Host cleanup clears inactive records.

Preview.38 used `suite-bridge` for the suite patch while the independent package patch used `feature-package`. Preview.39 removes the suite bridge registration and makes `feature-package` the expected owner. The shared storage namespace remains `remote-connections` for rollback compatibility.

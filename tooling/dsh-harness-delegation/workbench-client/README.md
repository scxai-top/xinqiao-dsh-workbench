# Native Conversation Controls

This package contributes Harness/preset selection, a session Harness label, and model selection to DSH's existing conversation slots. Its Harness menu marks the selected Harness as a radio menu item and supports selected-item focus, arrow-key wrapping, Home/End, Escape, and Tab. Install/connect/diagnostic actions remain separate from creating a Harness Session. It also owns `/model`. The built-in `ui-model-selection` and `ui-agent-preset` modules must be disabled when this package is enabled to avoid duplicate contributions.

The browser module uses the active Session binding and scope. Same-ID Harness switches use a version-sensitive DSH draft rebinding adapter that requires `conversation.resolveDraftAttachments`, `conversation.createDrafts`, `conversation.releaseDraftAttachments`, `uiWorkspace.openSession`, the input state's `attachmentIds`, and `inputActions.addAttachments`. Before switching, it retains the staged `File` references; after reopening the same Session, it signals the mounted input scope to re-check its draft. Attachments already retained by that scope are left alone; only missing drafts receive fresh IDs. Missing APIs or unavailable draft files fail closed before changing the Harness. It does not create Sessions or invoke a driver directly. Harness and external model changes use the authenticated `/api/local-harness/workbench` endpoint. Native models use DSH's `remote.session.modelCatalog()` and `remote.session.selectModel()`; the workbench Host gates that official selector with the same per-Session transaction boundary.

External choices come only from the Host's advertised Harnesses and model catalogs. Empty external catalogs disable the model seat. The header stays read-only after the first message. Addressed subagent Sessions and missing bindings cannot mutate selection.

Reads are scoped to a generation; stale responses cannot replace newer state. Selection blocks competing mutations until the request and authoritative refresh finish. Network or server failures with uncertain outcomes require a refresh before retry. Binding teardown releases subscriptions and prevents late writes.

Run focused tests from the repository root:

```sh
node --test tooling/dsh-harness-delegation/workbench-client/client.test.mjs
```

Browser integration must additionally verify the native seats, `/model`, popup placement, keyboard interaction, session identity, and attachment re-staging against the isolated DSH profile. The current isolated-browser check confirms a synthetic file can be selected, retained across a blank-session Harness switch, and shown once afterward; it does not verify attachment-body delivery to a production driver. Unit tests use synthetic catalogs and never contact a model provider.

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const codex = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/;

// Unknown legacy adapters retain their UUID contract; advertising new sources
// still requires an actual registered import capability.
export function validNativeImportId(harnessId, value) {
  return typeof value === 'string' && (harnessId === 'codex' ? codex : uuid).test(value);
}

/**
 * The Host passes its registered adapters, never CLI installation rows or browser claims.
 * A discovery-only helper is deliberately insufficient to advertise native import.
 */
export function sessionImportSources(adapters) {
  const entries = adapters instanceof Map ? [...adapters.values()] : adapters
  if (!Array.isArray(entries)) throw new TypeError('Registered Harness adapters are required')
  const ids = new Set()
  const harnesses = []
  for (const adapter of entries) {
    const capability = adapter?.sessionImport
    if (!capability || capability.available === false || typeof capability.listCandidates !== 'function' ||
        typeof capability.resolveCandidate !== 'function') continue
    if (typeof adapter.id !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/u.test(adapter.id) || ids.has(adapter.id)) {
      throw new TypeError('Invalid or duplicate registered import source')
    }
    ids.add(adapter.id)
    harnesses.push({ harnessId: adapter.id, name: typeof adapter.name === 'string' && adapter.name ? adapter.name : adapter.id })
  }
  return { harnesses }
}

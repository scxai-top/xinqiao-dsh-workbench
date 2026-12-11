/** Abort the wait, not somebody else's single-flight collection. Drain late failures. */
export function abortable(promise, signal, onLateValue) {
  if (!signal) return Promise.resolve(promise)
  return new Promise((resolve, reject) => {
    let stopped = false
    const aborted = () => { stopped = true; reject(signal.reason) }
    if (signal.aborted) aborted()
    else signal.addEventListener('abort', aborted, { once: true })
    Promise.resolve(promise).then(value => {
      if (stopped) return Promise.resolve().then(() => onLateValue?.(value)).catch(() => {})
      resolve(value)
    }, error => { if (!stopped) reject(error) })
      .finally(() => signal.removeEventListener('abort', aborted))
  })
}

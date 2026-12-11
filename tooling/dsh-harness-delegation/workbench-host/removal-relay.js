export function installRemovalRelay(ctx, shouldSuppress) {
  const fiber = ctx.fiber
  let registering = false
  let installed = 0
  let open = true
  const stop = ctx.on('internal/listener', function (name, listener, options) {
    if (!open || registering || this.fiber !== fiber || name !== 'session/disposed' || options?.global) return
    if (installed) throw new Error('Unsupported SessionController: multiple local session/disposed listeners')
    registering = true
    try {
      const dispose = this.on(name, function (...args) {
        if (!shouldSuppress(args[0])) return Reflect.apply(listener, this, args)
      }, options)
      installed++
      return dispose
    } finally { registering = false }
  })
  return {
    finish() {
      open = false
      stop()
      if (installed !== 1) throw new Error('Unsupported SessionController: expected one local session/disposed listener')
    },
    stop() { open = false; stop() },
  }
}

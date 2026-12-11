/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

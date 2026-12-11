/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

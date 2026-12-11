/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

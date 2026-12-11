/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from '../../protocol.mjs';

export const fault = (code, message) => driverError(`WORKBENCH_KIMI_${code}`, message);
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const validText = (value, max = 4096) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\0\r\n]/u.test(value);
export const count = value => Number.isSafeInteger(value) && value >= 0;
export function requireText(value, max = 4096) {
  if (!validText(value, max)) throw fault('PROTOCOL', 'Invalid native identifier or path');
  return value;
}
export async function bounded(promise, timeoutMs, operation) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(fault('TIMEOUT', `${operation} timed out; native outcome is unknown`)), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}
export function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  void promise.catch(() => {});
  return { promise, resolve, reject };
}

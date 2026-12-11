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

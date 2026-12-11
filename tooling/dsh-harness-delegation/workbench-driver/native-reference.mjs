/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from './protocol.mjs';

const text = value => typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\0\r\n]/u.test(value);
export function encodeNativeReference(id, { sessionId, cwd, nativeSessionId }) {
  if (!/^[a-z][a-z0-9-]*$/.test(id) || ![sessionId, cwd, nativeSessionId].every(text)) {
    throw driverError('WORKBENCH_REFERENCE_INVALID', 'A bound native identity is required');
  }
  return `${id}:v1:${Buffer.from(JSON.stringify({ sessionId, cwd, nativeSessionId })).toString('base64url')}`;
}
export function decodeNativeReference(id, reference, { sessionId, cwd }) {
  const prefix = `${id}:v1:`;
  try {
    if (typeof reference !== 'string' || reference.length > 32768 || !reference.startsWith(prefix)) throw Error();
    const encoded = reference.slice(prefix.length);
    if (!/^[A-Za-z0-9_-]+$/.test(encoded)) throw Error();
    const value = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!value || Object.keys(value).length !== 3 || ![value.sessionId, value.cwd, value.nativeSessionId].every(text)) throw Error();
    if (value.sessionId !== sessionId || value.cwd !== cwd) {
      throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Native identity belongs to another DSH Session or working directory');
    }
    return value;
  } catch (error) {
    if (error.code === 'WORKBENCH_REFERENCE_MISMATCH') throw error;
    throw driverError('WORKBENCH_REFERENCE_INVALID', 'Stored native reference is invalid');
  }
}

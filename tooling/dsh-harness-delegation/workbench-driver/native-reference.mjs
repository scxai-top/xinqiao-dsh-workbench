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

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { isAbsolute } from 'node:path';
import { CodexSessionImportIndex } from './codex-session-import.mjs';

// scope/spawn/home are Host closures. No browser field participates in them.
export function bindCodexSessionImport({ spawn, scope, codexHome, timeoutMs, maxFrameBytes }) {
  const indices = new Set();
  const lifetime = new AbortController();
  let cleanupFailed = false;
  const trustedScope = () => {
    const value = scope();
    if (!isAbsolute(value?.cwd ?? '') || !Array.isArray(value.allowedRoots) ||
        !value.allowedRoots.length || value.allowedRoots.some(root => !isAbsolute(root)) ||
        !isAbsolute(codexHome ?? '')) throw new Error('Codex import scope is unavailable');
    return value;
  };
  const read = async (operation, signal) => {
    lifetime.signal.throwIfAborted();
    signal?.throwIfAborted();
    if (cleanupFailed) throw Object.assign(new Error('History cleanup is unconfirmed'), { code: 'SESSION_IMPORT_CLEANUP' });
    const index = new CodexSessionImportIndex({ spawn, codexHome, ...trustedScope(), timeoutMs, maxFrameBytes });
    indices.add(index);
    const combined = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
    try { return await operation(index, combined); }
    finally {
      try { await index.close(); indices.delete(index); }
      catch (error) { cleanupFailed = true; throw error; }
    }
  };
  return {
    paged: true,
    get available() {
      try { trustedScope(); return !lifetime.signal.aborted; } catch { return false; }
    },
    async listCandidates({ signal, ...query } = {}) {
      return { ok: true, value: await read((index, active) => index.list({ ...query, signal: active }), signal) };
    },
    async resolveCandidate(id, { signal } = {}) {
      return { ok: true, value: await read((index, active) => index.resolve(id, active), signal) };
    },
    prepareImport(source, { signal } = {}) {
      return read((index, active) => index.prepareImport(source, { signal: active }), signal);
    },
    async close() {
      lifetime.abort(Object.assign(new Error('Codex import closed'), { code: 'SESSION_IMPORT_CLOSED' }));
      const outcomes = await Promise.allSettled([...indices].map(async index => {
        await index.close(); indices.delete(index);
      }));
      const failures = outcomes.filter(result => result.status === 'rejected').map(result => result.reason);
      if (failures.length) throw new AggregateError(failures, 'Codex import cleanup is unconfirmed');
      cleanupFailed = false;
    },
  };
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fault, nonempty } from './protocol.mjs';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const within = (root, target) => {
  const part = relative(root, target);
  return part === '' || part !== '..' && !part.startsWith('../') && !part.startsWith('..\\') && !isAbsolute(part);
};
const leases = new Set();

export function acquire(keys) {
  if (keys.some(key => leases.has(key))) throw fault('WRITER_CONFLICT', 'Qwen native Session already has a writer');
  keys.forEach(key => leases.add(key));
  return () => keys.forEach(key => leases.delete(key));
}

async function canonicalFuture(path) {
  try { return await realpath(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = dirname(path);
    if (parent === path) throw error;
    return resolve(await canonicalFuture(parent), relative(parent, path));
  }
}

export async function persistence({ cwd, environment, policy }) {
  const configured = environment.QWEN_RUNTIME_DIR || environment.QWEN_HOME;
  const expanded = configured?.startsWith('~/') ? join(homedir(), configured.slice(2))
    : configured === '~' ? homedir() : configured;
  const runtime = await canonicalFuture(expanded ? resolve(cwd, expanded) : join(homedir(), '.qwen'));
  if (policy?.mode !== 'workspace-write') {
    throw fault('PERSISTENCE_PERMISSION', 'Qwen native persistence requires workspace-write; read-only is unsupported');
  }
  const roots = await Promise.all([policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])].map(path => realpath(path)));
  if (!roots.some(root => within(root, runtime))) {
    throw fault('PERSISTENCE_PERMISSION', 'Qwen runtime directory is outside the existing DSH writable roots');
  }
  const project = (process.platform === 'win32' ? cwd.toLowerCase() : cwd).replace(/[^a-zA-Z0-9]/gu, '-');
  return {
    runtime,
    async snapshot(nativeSessionId, required = false) {
      if (!UUID.test(nativeSessionId)) throw fault('IDENTITY', 'Qwen SDK requires a UUID native Session');
      const path = join(runtime, 'projects', project, 'chats', `${nativeSessionId}.jsonl`);
      // Do not follow a project/chats symlink outside the authorized runtime root.
      if (!within(runtime, await canonicalFuture(path))) throw fault('IDENTITY', 'Qwen transcript escaped its runtime directory');
      let content;
      try {
        const info = await stat(path);
        if (!info.isFile() || info.size > 16_000_000) throw fault('HISTORY', 'Qwen transcript is not a bounded regular file');
        content = await readFile(path, 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT' && !required) return { path, content: '', records: [] };
        throw fault('HISTORY', `Qwen resume requires a readable native transcript: ${error.message}`);
      }
      let records;
      try { records = content.split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line)); }
      catch { throw fault('HISTORY', 'Qwen native transcript contains invalid JSONL'); }
      if (required && !records.some(row => row?.type === 'user' && row.message?.role === 'user')) {
        throw fault('HISTORY', 'Qwen native transcript has no persisted user history');
      }
      for (const row of records) {
        const id = row.sessionId ?? row.session_id;
        if (id !== undefined && id !== nativeSessionId) throw fault('IDENTITY', 'Qwen transcript Session differs from the reference');
        if (nonempty(row.cwd) && await realpath(row.cwd) !== cwd) throw fault('IDENTITY', 'Qwen transcript cwd differs from the reference');
      }
      return { path, content, records };
    },
  };
}

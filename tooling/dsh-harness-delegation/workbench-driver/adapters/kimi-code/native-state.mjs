/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { hasAcceptedConfinement } from '../../../platform-runtime.js';
import { readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { count, fault, record, requireText } from './util.mjs';

export const within = (root, target) => {
  const path = relative(root, target);
  return path === '' || path !== '..' && !path.startsWith('../') && !path.startsWith('..\\') && !isAbsolute(path);
};
export const kimiHome = environment => resolve(environment.KIMI_CODE_HOME || join(environment.HOME || homedir(), '.kimi-code'));

async function readBounded(path, max = 16000000) {
  if ((await stat(path)).size > max) throw fault('STATE_TOO_LARGE', 'Native state exceeds the inspection limit');
  return readFile(path, 'utf8');
}
export async function confinedHome(home, prepared) {
  if (!hasAcceptedConfinement(prepared)) throw fault('CONFINEMENT', 'Full process confinement is required');
  if (prepared.permission !== 'workspace-write') throw fault('READ_ONLY_UNSUPPORTED', 'Kimi native persistence requires a writable native home; read-only Sessions are unsupported');
  const actual = await realpath(home);
  const roots = await Promise.all([prepared.policy.workspaceRoot, ...(prepared.policy.additionalWritableRoots ?? [])].map(path => realpath(path)));
  if (!roots.some(root => within(root, actual))) throw fault('PERSISTENCE_DENIED', 'KIMI_CODE_HOME must already exist within a trusted DSH writable root');
  return actual;
}

export async function inspectNative(home, nativeSessionId, cwd) {
  requireText(nativeSessionId);
  const root = await realpath(home);
  const indexPath = await realpath(join(root, 'session_index.jsonl'));
  if (!within(root, indexPath)) throw fault('IDENTITY', 'Native index escapes KIMI_CODE_HOME');
  let entry;
  for (const line of (await readBounded(indexPath)).split('\n')) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row?.sessionId === nativeSessionId) entry = row;
  }
  if (!entry || entry.deleted || !isAbsolute(entry.sessionDir ?? '')) throw fault('IDENTITY', 'Native Session has no active persistence entry');
  const directory = await realpath(entry.sessionDir);
  if (!within(root, directory)) throw fault('IDENTITY', 'Native Session directory escapes KIMI_CODE_HOME');
  const statePath = await realpath(join(directory, 'state.json'));
  if (!within(directory, statePath)) throw fault('IDENTITY', 'Native state file escapes Session directory');
  const state = JSON.parse(await readBounded(statePath, 1000000));
  const actualCwd = await realpath(cwd);
  if (state.id !== nativeSessionId || typeof state.cwd !== 'string' || await realpath(state.cwd) !== actualCwd ||
      entry.workDir !== undefined && await realpath(entry.workDir) !== actualCwd) {
    throw fault('IDENTITY', 'Native Session ID or working directory differs from the bound DSH Session');
  }
  const main = await realpath(state.agents?.main?.homedir || join(directory, 'agents', 'main'));
  if (!within(directory, main)) throw fault('IDENTITY', 'Native main agent home escapes Session directory');
  const wirePath = await realpath(join(main, 'wire.jsonl'));
  if (!within(main, wirePath)) throw fault('IDENTITY', 'Native wire file escapes main agent directory');
  const turns = new Map();
  for (const line of (await readBounded(wirePath)).split('\n')) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { throw fault('IDENTITY', 'Native wire history is incomplete or malformed'); }
    if (!record(row) || row.agentId !== undefined && row.agentId !== 'main') continue;
    if (['context.undone', 'context.forked', 'agent.switched'].includes(row.type)) throw fault('HISTORY_UNSUPPORTED', 'Branched native history requires an explicit import/fork adapter');
    if (row.type === 'turn.prompt') {
      if (!count(row.turnId) || turns.has(row.turnId) || !Array.isArray(row.input) ||
          row.input.some(part => part?.type !== 'text' || typeof part.text !== 'string')) throw fault('IDENTITY', 'Native turn identity is ambiguous or unsupported');
      turns.set(row.turnId, { id: row.turnId, promptId: row.promptId, text: row.input.map(part => part.text).join('\n'), reason: undefined, records: [] });
    }
    const turn = turns.get(row.turnId);
    if (!turn) continue;
    turn.records.push(row);
    if (row.type === 'turn.ended') turn.reason = row.reason;
    if (row.type === 'agent.turn.ended') turn.reason = ({ done: 'completed', failed: 'failed', cancelled: 'cancelled', interrupted: 'cancelled', aborted: 'cancelled' })[row.outcome] ?? turn.reason;
    if (row.type === 'prompt.completed') turn.reason = ({ completed: 'completed', failed: 'failed', error: 'failed', cancelled: 'cancelled', user_cancelled: 'cancelled', aborted: 'cancelled' })[row.reason] ?? turn.reason;
    // turn.cancel records intent, never a terminal fact.
  }
  return { directory, main, turns };
}

export function assertIdle(state) {
  if ([...state.turns.values()].some(turn => !['completed', 'failed', 'cancelled'].includes(turn.reason))) {
    throw fault('NATIVE_BUSY', 'Native history contains an unconfirmed turn; automatic replay is forbidden');
  }
}
export async function confirmTurn({ home, nativeSessionId, cwd, baseline, text, timeoutMs, assertCurrent }) {
  const deadline = Date.now() + Math.min(timeoutMs, 6000);
  do {
    assertCurrent();
    const state = await inspectNative(home, nativeSessionId, cwd);
    const added = [...state.turns.values()].filter(turn => !baseline.has(turn.id));
    if (added.length > 1 || added.some(turn => turn.text !== text)) throw fault('IDENTITY', 'Unrelated or ambiguous native turn appeared');
    if (added.length === 1 && ['completed', 'failed', 'cancelled'].includes(added[0].reason)) return added[0];
    if (Date.now() >= deadline) break;
    await delay(50);
  } while (true);
  throw fault('IDENTITY', 'Kimi did not persist a unique terminal native turn');
}

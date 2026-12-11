/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from './protocol.mjs';

/** Private capability of the actual factory owner; never populated from a request DTO. */
export function createIdleLifecycle({ agent, owned, persisted, background, subagents, flush, closeNative,
  closeWriter, drain, retire, timeoutMs = 60000 }) {
  let releasing = false, failed = false, released = false;
  const matches = record => record?.state === 'ready' && Boolean(record.reference) &&
    ['read-only', 'workspace-write'].includes(record.permission) &&
    ['backendId', 'cwd', 'reference', 'permission'].every(key => record[key] === agent.record[key]);
  function lifecycle() {
    const facts = { lastActivityAt: agent.lastActivityAt };
    const view = (state, reason) => ({ ...facts, state, reason });
    if (failed) return view('failed', 'close-failed');
    if (releasing) return view('closing', 'none');
    if (released || agent.closing || agent.disposed || !owned()) return view('blocked', 'identity');
    if (agent.blocked) return view('blocked', 'persistence');
    if (agent.status !== 'idle' || agent.activity || agent.abort || agent.wakeRequested || agent.steerRequested)
      return view('running', 'operation');
    if (agent.inbox.hasPending || agent.inbox.nextTurn.length || agent.inbox.nextStep.length) return view('busy', 'inbox');
    const record = persisted();
    if (!matches(record)) return view('blocked', 'identity');
    if (agent.session.header.origin === 'subagent' || subagents()) return view('blocked', 'subagent');
    try { if (background()) return view('busy', 'background'); }
    catch { return view('blocked', 'background'); }
    return view('idle', 'none');
  }
  async function releaseIdle() {
    if (lifecycle().state !== 'idle') throw driverError('WORKBENCH_BUSY', 'Agent is not safely idle');
    // Fence direct Agent.send synchronously, before the first asynchronous flush.
    releasing = true;
    agent.closing = true;
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(driverError('WORKBENCH_RELEASE_TIMEOUT', 'Idle release timed out')), timeoutMs);
    });
    const bounded = task => Promise.race([Promise.resolve().then(task), deadline]);
    try {
      await bounded(flush);
      await bounded(closeNative);
      await bounded(drain);
      await bounded(flush);
      const record = persisted();
      if (agent.blocked || !owned() || !matches(record))
        throw driverError('WORKBENCH_RELEASE_UNCERTAIN', 'Native identity or history could not be confirmed');
      await bounded(closeWriter);
      // No late continuation after a timed-out native close may retire this owner.
      retire();
      released = true;
    } catch (error) {
      failed = true;
      agent.blocked = driverError('WORKBENCH_RELEASE_UNCERTAIN', 'Release failed; recovery is required to avoid duplicate writers');
      throw error;
    } finally { clearTimeout(timer); releasing = false; }
  }
  return { lifecycle, releaseIdle };
}

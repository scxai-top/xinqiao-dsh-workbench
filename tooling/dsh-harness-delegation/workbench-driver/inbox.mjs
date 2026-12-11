/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { assertUniqueMessages, inputText, restoredInbox } from './protocol.mjs';

export class WorkbenchInbox {
  constructor(agent, events, fileRequestText) {
    this.agent = agent;
    this.fileRequestText = fileRequestText;
    this.queues = restoredInbox(events);
  }
  get nextTurn() { return Object.freeze([...this.queues['next-turn']]); }
  get nextStep() { return Object.freeze([...this.queues['next-step']]); }
  get hasPending() { return this.nextTurn.length + this.nextStep.length > 0; }
  append(target, message) { return this.splice(target, Infinity, 0, [message]); }
  prepend(target, message) { return this.splice(target, 0, 0, [message]); }
  clear() {
    for (const target of Object.keys(this.queues)) this.splice(target, 0, Infinity, []);
  }
  replace(id, message) { return this.change(id, message); }
  remove(id) { return this.change(id); }
  change(id, replacement) {
    for (const [target, messages] of Object.entries(this.queues)) {
      const index = messages.findIndex(message => message.id === id);
      if (index < 0) continue;
      this.splice(target, index, 1, replacement === undefined ? [] : [replacement]);
      return true;
    }
    return false;
  }
  splice(target, start, deleteCount, inserted) {
    return this.edit(target, start, deleteCount, inserted, undefined);
  }
  claim(turn) {
    const context = this.edit('next-step', 0, Infinity, [], turn);
    const prompt = this.edit('next-turn', 0, 1, [], turn);
    return [...context, ...prompt];
  }
  edit(target, start, deleteCount, inserted, claimedTurn) {
    this.agent.assertAvailable();
    const previous = this.queues[target];
    if (!previous || !Array.isArray(inserted)) throw new TypeError('Invalid Inbox operation');
    const messages = inserted.map(input => {
      inputText(input, this.fileRequestText);
      return createUserMessage(input);
    });
    // Native Array.splice determines the public splice coordinates, including Infinity.
    const positions = previous.map((_, index) => index);
    const deletedPositions = positions.splice(start, deleteCount);
    const offset = deletedPositions[0] ?? (start < 0 ? Math.max(previous.length + Math.trunc(start), 0) : Math.min(Number.isNaN(start) ? 0 : Math.trunc(start), previous.length));
    const candidate = [...previous];
    const removed = candidate.splice(start, deleteCount, ...messages);
    const next = { ...this.queues, [target]: candidate };
    assertUniqueMessages(next);
    if (!removed.length && !messages.length) return [];
    const data = { target, start: offset, inserted: messages,
      ...(removed.length ? { removedCount: removed.length } : {}),
      ...(removed.length && claimedTurn === undefined ? { outcome: 'canceled' } : {}),
    };
    this.agent.session.append('agent/inbox/spliced', data);
    this.queues = next;
    for (const message of removed) this.agent.events.emit(claimedTurn === undefined ? 'agent/inbox/discarded' : 'agent/inbox/claimed', {
      message, ...(claimedTurn === undefined ? {} : { turn: claimedTurn }),
    });
    for (const message of messages) this.agent.events.emit('agent/inbox/inserted', { message });
    return removed;
  }
}

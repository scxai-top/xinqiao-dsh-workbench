/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export function driverError(code, message) {
  return Object.assign(new Error(message), { code });
}

export function inputText(message, fileRequestText) {
  if (!message || !Array.isArray(message.content) || !message.content.length) {
    throw driverError('WORKBENCH_EMPTY_INPUT', 'A nonempty message is required');
  }
  const parts = message.content.map(block => {
    if (block?.type === 'text' && typeof block.text === 'string') return block.text;
    if (block?.type === 'file' && block.attachment && typeof fileRequestText === 'function') {
      const projected = fileRequestText(block.attachment);
      if (typeof projected === 'string' && projected.trim()) return projected;
      throw driverError('WORKBENCH_FILE_UNAVAILABLE', 'The attached file could not be projected for Codex');
    }
    if (block?.type === 'image') throw driverError('WORKBENCH_IMAGE_UNSUPPORTED', 'Image attachments are not yet supported by this Harness');
    throw driverError('WORKBENCH_CONTENT_UNSUPPORTED', 'This Harness accepts text and readable file attachments only');
  });
  const text = parts.join('\n');
  if (!text.trim()) throw driverError('WORKBENCH_EMPTY_INPUT', 'A nonempty text message is required');
  if (text.length > 100000) throw driverError('WORKBENCH_INPUT_TOO_LARGE', 'Text input exceeds 100000 characters');
  return text;
}

export function restoredInbox(events) {
  const queues = { 'next-turn': [], 'next-step': [] };
  for (const event of events) {
    if (event.type !== 'agent/inbox/spliced') continue;
    const { target, start, removedCount = 0, inserted } = event.data;
    const list = queues[target];
    if (!list || !Number.isSafeInteger(start) || start < 0 || start > list.length ||
        !Number.isSafeInteger(removedCount) || removedCount < 0 || removedCount > list.length - start ||
        !Array.isArray(inserted)) {
      throw driverError('WORKBENCH_INVALID_INBOX', `Invalid inbox history at seq ${event.seq}`);
    }
    list.splice(start, removedCount, ...inserted);
    assertUniqueMessages(queues);
  }
  return queues;
}

export function assertUniqueMessages(queues) {
  const all = [...queues['next-turn'], ...queues['next-step']];
  if (all.some(message => typeof message.id !== 'string' || !message.id) ||
      new Set(all.map(message => message.id)).size !== all.length) {
    throw driverError('WORKBENCH_DUPLICATE_INPUT', 'Pending messages must have distinct identities');
  }
}

export function checkBackend(backend) {
  if (!backend || typeof backend.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(backend.id) ||
      typeof backend.open !== 'function') throw new TypeError('A named Workbench backend is required');
}

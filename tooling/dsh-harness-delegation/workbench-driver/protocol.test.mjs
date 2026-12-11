/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test';
import assert from 'node:assert/strict';
import { deterministicFixtureBackend } from './deterministic-fixture.mjs';
import { inputText, restoredInbox } from './protocol.mjs';

test('input validation projects DSH file references and rejects unsupported image blocks', () => {
  assert.equal(inputText({ content: [{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }] }), 'one\ntwo');
  const file = { attachmentId: 'sha256:test', name: 'notes.txt', bytes: 12 };
  assert.equal(inputText({ content: [{ type: 'text', text: 'Read this:' }, { type: 'file', attachment: file }] },
    ref => `File ${ref.name} at /readonly/${ref.name}`), 'Read this:\nFile notes.txt at /readonly/notes.txt');
  assert.throws(() => inputText({ content: [{ type: 'file', attachment: file }] }), { code: 'WORKBENCH_CONTENT_UNSUPPORTED' });
  assert.throws(() => inputText({ content: [{ type: 'image', attachment: {} }] }), { code: 'WORKBENCH_IMAGE_UNSUPPORTED' });
  assert.throws(() => inputText({ content: [{ type: 'text', text: ' ' }] }), { code: 'WORKBENCH_EMPTY_INPUT' });
});

test('inbox replay preserves pending input and refuses invalid persisted edits', () => {
  const input = { id: 'm1', content: [{ type: 'text', text: 'pending' }] };
  const event = { type: 'agent/inbox/spliced', seq: 0, data: { target: 'next-turn', start: 0, inserted: [input] } };
  assert.deepEqual(restoredInbox([event])['next-turn'], [input]);
  assert.throws(() => restoredInbox([event, { ...event, seq: 1 }]), { code: 'WORKBENCH_DUPLICATE_INPUT' });
  assert.throws(() => restoredInbox([{ ...event, data: { ...event.data, start: 2 } }]), { code: 'WORKBENCH_INVALID_INBOX' });
});

test('fixture references reopen exactly and both model choices affect output', async () => {
  const backend = deterministicFixtureBackend({ delayMs: 0, chunkChars: 7 });
  const first = await backend.open({ sessionId: 'one' });
  const parts = [];
  assert.deepEqual(await first.run({ text: 'Mixed case', turn: 1, selection: { model: 'uppercase' }, signal: new AbortController().signal, onText: text => parts.push(text) }), { status: 'completed' });
  assert.equal(parts.join(''), 'DETERMINISTIC FIXTURE, TURN 1: MIXED CASE');
  assert(parts.length > 1);
  await first.close();
  const second = await backend.open({ sessionId: 'one', reference: first.reference });
  assert.equal(second.reference, first.reference);
  await second.close();
  await assert.rejects(backend.open({ sessionId: 'two', reference: first.reference }), { code: 'WORKBENCH_REFERENCE_MISMATCH' });
});

test('fixture cancellation acknowledges settlement and emits no late text', async () => {
  const handle = await deterministicFixtureBackend({ delayMs: 2, chunkChars: 1 }).open({ sessionId: 'cancel' });
  const parts = [];
  const result = await handle.run({ text: 'cancel me', turn: 1, selection: { model: 'echo' }, signal: new AbortController().signal,
    onText: text => { parts.push(text); handle.cancel(); },
  });
  assert.equal(result.status, 'cancelled');
  assert.equal(parts.length, 1);
  await handle.close();
});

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
import { usageFromResult, modelCatalog, toolText } from './protocol.mjs';
import { nativeSessionUsage } from '../../native-usage.mjs';
import { qwenCodeDescription } from './description.mjs';

test('usage preserves sparse facts without inventing totals or DSH token buckets', () => {
  assert.equal(usageFromResult({ input_tokens: -1, output_tokens: 0 }), undefined);
  assert.equal(usageFromResult({ input_tokens: 4, output_tokens: 1, total_tokens: 6 }), undefined);
  assert.equal(usageFromResult({ input_tokens: 4, cache_read_input_tokens: 5 }), undefined);
  assert.equal(usageFromResult({ input_tokens: 4, output_tokens: 1, thinking_tokens: 2 }), undefined);
  const sparse = usageFromResult({ input_tokens: 4 });
  assert.deepEqual(sparse, { inputTokens: 4 });
  assert.equal(nativeSessionUsage(sparse), undefined);
  const complete = usageFromResult({ input_tokens: 10, output_tokens: 3, cache_read_input_tokens: 4, cache_creation_input_tokens: 1, thinking_tokens: 2 });
  assert.equal(complete.totalTokens, undefined);
  assert.deepEqual(nativeSessionUsage(complete), {
    inputTokens: 5, outputTokens: 3, totalTokens: 13, cacheReadTokens: 4, cacheWriteTokens: 1, reasoningTokens: 2,
  });
});

test('catalog requires actual current model; no guessed Thinking/Fast', () => {
  assert.throws(() => modelCatalog({ models: [{ id: 'first' }] }, null), /current model/u);
  assert.throws(() => modelCatalog({ models: [{ id: 'a' }, { id: 'a' }] }, { modelName: 'a' }), /duplicate/u);
  assert.deepEqual(modelCatalog({ models: [{ id: 'a' }, { id: 'b', label: 'B' }] }, { modelName: 'b' }), {
    models: [{ id: 'a', name: 'a', available: true }, { id: 'b', name: 'B', available: true }], currentModel: 'b',
  });
  assert.equal(qwenCodeDescription.sdk.version, '0.1.26');
  assert.equal(qwenCodeDescription.capabilities.thinkingControl, false);
  assert.equal(qwenCodeDescription.capabilities.structuredFileChanges, false);
  assert.throws(() => toolText([{ type: 'text', text: 'ok' }, { type: 'image' }]), /cannot be represented/u);
});

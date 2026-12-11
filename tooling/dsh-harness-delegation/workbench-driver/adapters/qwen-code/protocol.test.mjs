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

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaudeUsageCapture, CodexUsageCapture, nativeSessionUsage } from './native-usage.mjs';

test('native DSH usage omits partial telemetry and converts inclusive input and cache field names', () => {
  assert.equal(nativeSessionUsage({ contextUsedTokens: 25396, contextWindowTokens: 272000 }), undefined);
  assert.equal(nativeSessionUsage({}), undefined);
  assert.deepEqual(nativeSessionUsage({ inputTokens: 100, outputTokens: 20, cachedInputTokens: 50,
    cacheWriteInputTokens: 10, totalTokens: 120, reasoningOutputTokens: 5 }), {
    inputTokens: 40, outputTokens: 20, totalTokens: 120, cacheReadTokens: 50,
    cacheWriteTokens: 10, reasoningTokens: 5,
  });
  assert.deepEqual(nativeSessionUsage({ inputTokens: 100, outputTokens: 20 }), {
    inputTokens: 100, outputTokens: 20, totalTokens: 120,
  });
  for (const invalid of [
    { inputTokens: 100 }, { outputTokens: 20 }, { inputTokens: NaN, outputTokens: 20 },
    { inputTokens: 100, outputTokens: 20, cachedInputTokens: 101 },
    { inputTokens: 100, outputTokens: 20, totalTokens: 121 },
    { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 1 },
  ]) assert.equal(nativeSessionUsage(invalid), undefined);
});

test('Codex usage deduplicates native responses and reports only reliable totals and timing', () => {
  const capture = new CodexUsageCapture();
  capture.observe({ type: 'turn/started', data: { turn: { id: 'turn-1' } } }, 100);
  capture.observe({
    type: 'thread/tokenUsage/updated',
    data: { tokenUsage: { last: { totalTokens: 130 }, modelContextWindow: 200000 } },
  }, 102);
  capture.observe({ type: 'item/started', data: {
    turnId: 'turn-1', item: { type: 'agentMessage' },
  } }, 110);
  const response = {
    type: 'rawResponse/completed',
    data: {
      turnId: 'turn-1', responseId: 'response-1',
      usage: { inputTokens: 100, outputTokens: 20, cachedInputTokens: 50, cacheWriteInputTokens: 10 },
    },
  };
  capture.observe(response, 130);
  capture.observe(response, 140);
  assert.deepEqual(capture.snapshot(), {
    inputTokens: 100,
    outputTokens: 20,
    cachedInputTokens: 50,
    cacheWriteInputTokens: 10,
    totalTokens: 120,
    contextUsedTokens: 130,
    contextWindowTokens: 200000,
    timeToFirstOutputMs: 10,
    outputTokensPerSecond: 1000,
  });
});

test('Codex omits incomplete or overflowing totals instead of publishing partial session math', () => {
  const incomplete = new CodexUsageCapture();
  incomplete.observe({ type: 'turn/started', data: { turn: { id: 'turn-1' } } }, 100);
  incomplete.observe({ type: 'rawResponse/completed', data: {
    turnId: 'turn-1', usage: { inputTokens: 10, outputTokens: 2 },
  } }, 110);
  assert.deepEqual(incomplete.snapshot(), {});

  const overflow = new CodexUsageCapture();
  overflow.observe({ type: 'turn/started', data: { turn: { id: 'turn-2' } } }, 100);
  for (const responseId of ['r1', 'r2']) {
    overflow.observe({ type: 'rawResponse/completed', data: {
      turnId: 'turn-2', responseId,
      usage: { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 1 },
    } }, 110);
  }
  assert.deepEqual(overflow.snapshot(), { outputTokens: 2 });
});

test('Claude uses root native message usage, native result cost, and first-output timing', () => {
  const capture = new ClaudeUsageCapture(100);
  const stream = (event, parent_tool_use_id = null) => ({
    type: 'stream_event', event, parent_tool_use_id,
  });
  capture.observe(stream({ type: 'message_start', message: {
    id: 'message-1', model: 'claude-test',
    usage: { input_tokens: 10, cache_read_input_tokens: 50, cache_creation_input_tokens: 20 },
  } }), 110);
  capture.observe(stream({ type: 'content_block_start', index: 0 }), 120);
  capture.observe(stream({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'answer' } }), 130);
  capture.observe(stream({ type: 'message_delta', usage: {
    input_tokens: 10, output_tokens: 30, cache_read_input_tokens: 50, cache_creation_input_tokens: 20,
  } }), 160);
  capture.observe(stream({ type: 'message_start', message: { id: 'subagent-message', model: 'claude-test' } }, 'tool-1'), 170);

  assert.deepEqual(capture.snapshot({
    total_cost_usd: 0.004,
    modelUsage: {
      'claude-test': {
        inputTokens: 10, outputTokens: 30, cacheReadInputTokens: 50,
        cacheCreationInputTokens: 20, contextWindow: 1000,
      },
    },
  }), {
    inputTokens: 80,
    outputTokens: 30,
    cachedInputTokens: 50,
    cacheWriteInputTokens: 20,
    totalTokens: 110,
    contextUsedTokens: 80,
    contextWindowTokens: 1000,
    totalCostUsd: 0.004,
    costSource: 'native',
    timeToFirstOutputMs: 20,
    outputTokensPerSecond: 750,
  });
});

test('Claude leaves interrupted in-flight requests and absent cost unknown', () => {
  const capture = new ClaudeUsageCapture(100);
  capture.observe({
    type: 'stream_event',
    parent_tool_use_id: null,
    event: { type: 'message_start', message: { id: 'message-1', model: 'claude-test' } },
  }, 110);
  capture.observe({
    type: 'stream_event',
    parent_tool_use_id: null,
    event: { type: 'content_block_start', index: 0 },
  }, 120);
  const snapshot = capture.snapshot({});
  assert.equal(Object.hasOwn(snapshot, 'inputTokens'), false);
  assert.equal(Object.hasOwn(snapshot, 'outputTokens'), false);
  assert.equal(Object.hasOwn(snapshot, 'outputTokensPerSecond'), false);
  assert.equal(Object.hasOwn(snapshot, 'totalCostUsd'), false);
  assert.equal(snapshot.timeToFirstOutputMs, 20);
});

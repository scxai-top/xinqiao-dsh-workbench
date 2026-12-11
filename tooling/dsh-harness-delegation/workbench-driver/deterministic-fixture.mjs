/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { setTimeout as delay } from 'node:timers/promises';
import { driverError } from './protocol.mjs';

/** Explicit test backend. It never opens a subprocess, network connection, or model. */
export function deterministicFixtureBackend({ delayMs = 30, chunkChars = 8 } = {}) {
  if (!Number.isSafeInteger(delayMs) || delayMs < 0 || delayMs > 1000 ||
      !Number.isSafeInteger(chunkChars) || chunkChars < 1 || chunkChars > 1000) {
    throw new TypeError('Invalid deterministic fixture timing');
  }
  return {
    id: 'deterministic-fixture',
    defaultSelection: { provider: 'deterministic-fixture', model: 'echo' },
    validateSelection(selection) {
      if (selection?.provider !== 'deterministic-fixture' || !['echo', 'uppercase'].includes(selection.model) || selection.reasoningEffort !== undefined) {
        throw driverError('WORKBENCH_MODEL_UNAVAILABLE', 'Unknown deterministic fixture model');
      }
    },
    async open({ sessionId, reference, signal }) {
      signal?.throwIfAborted();
      const expected = `deterministic-fixture:${sessionId}`;
      if (reference !== undefined && reference !== expected) {
        throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Fixture reference does not match the Session');
      }
      let active;
      let closed = false;
      return {
        reference: expected,
        async run({ text, turn, selection, signal, onText, onReasoning, onToolStart, onToolResult, onInteraction }) {
          if (closed || active) throw driverError('WORKBENCH_BACKEND_BUSY', 'Fixture is closed or busy');
          active = new AbortController();
          const combined = AbortSignal.any([signal, active.signal]);
          try {
            if (text.includes('DSH_INTERACTION_FIXTURE')) {
              await onInteraction({
                kind: 'questions',
                requestId: `fixture-question-${turn}`,
                callId: `fixture-native-question-${turn}`,
                title: 'Fixture question',
                questions: [{
                  id: 'fixture-choice',
                  question: 'Which fixture option should I use?',
                  options: [{ label: 'Option A' }, { label: 'Option B' }],
                }],
              }, combined);
              await onInteraction({
                kind: 'approval',
                requestId: `fixture-approval-${turn}`,
                callId: `fixture-native-approval-${turn}`,
                toolName: 'fixture.command',
                title: 'Fixture approval',
                detail: 'Run the deterministic fixture action',
              }, combined);
            }
            if (text.includes('DSH_MULTI_TOOL_FIXTURE')) {
              const calls = ['a', 'b'].map(suffix => ({
                callId: `fixture-call-${turn}-${suffix}`,
                name: `fixture.${suffix}`,
                arguments: { turn, suffix },
              }));
              for (const call of calls) await onToolStart(call);
              for (const call of calls.slice().reverse()) {
                await onToolResult({
                  callId: call.callId,
                  output: `Fixture result for ${call.callId}.`,
                  isError: false,
                });
              }
            }
            if (text.includes('DSH_EVENT_PROJECTION_FIXTURE')) {
              const callId = `fixture-call-${turn}`;
              await onReasoning('Deterministic fixture reasoning.');
              await onToolStart({ callId, name: 'fixture.echo', arguments: { turn } });
              await onToolResult({
                callId,
                output: `Fixture tool result for turn ${turn}.`,
                isError: false,
                meta: { diffs: [{ path: 'fixture.txt', oldText: 'before', newText: 'after' }] },
              });
            }
            const plain = `Deterministic fixture, turn ${turn}: ${text}`;
            const answer = selection.model === 'uppercase' ? plain.toUpperCase() : plain;
            for (let offset = 0; offset < answer.length; offset += chunkChars) {
              await delay(delayMs, undefined, { signal: combined });
              combined.throwIfAborted();
              await onText(answer.slice(offset, offset + chunkChars));
            }
            return { status: 'completed' };
          } catch (error) {
            if (combined.aborted) return { status: 'cancelled' };
            throw error;
          } finally { active = undefined; }
        },
        cancel() { active?.abort(); },
        async close() { closed = true; active?.abort(); },
      };
    },
  };
}

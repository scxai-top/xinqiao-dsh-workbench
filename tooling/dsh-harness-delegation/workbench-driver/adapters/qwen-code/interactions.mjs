/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto';
import { bounded, fault, nonempty, record } from './protocol.mjs';

const text = value => nonempty(value) && value.length <= 20000;

export function questionRequest(input, requestId) {
  if (!record(input) || !Array.isArray(input.questions) || input.questions.length < 1 || input.questions.length > 32) {
    throw fault('INTERACTION_UNSUPPORTED', 'Invalid Qwen questions');
  }
  return {
    kind: 'questions', requestId, title: 'Qwen Code question',
    questions: input.questions.map((question, index) => {
      if (!record(question) || !text(question.question) || question.secret === true || question.isSecret === true ||
          !Array.isArray(question.options) || !question.options.length || question.options.length > 100) {
        throw fault('INTERACTION_UNSUPPORTED', 'Qwen questions must have non-secret declared options');
      }
      const labels = new Set();
      const options = question.options.map(option => {
        if (!record(option) || !text(option.label) || labels.has(option.label) ||
            option.description !== undefined && !text(option.description)) throw fault('INTERACTION_UNSUPPORTED', 'Invalid Qwen question option');
        labels.add(option.label);
        return { label: option.label, ...(option.description ? { description: option.description } : {}) };
      });
      return {
        id: String(index), question: question.question, options,
        multiple: question.multiSelect === true, allowOther: false, optional: false, secret: false,
      };
    }),
  };
}

function answersFor(request, response) {
  if (!record(response?.answers) || Object.keys(response.answers).length !== request.questions.length) {
    throw fault('INTERACTION_RESPONSE', 'Qwen answers do not match the pending questions');
  }
  const answers = {};
  for (const question of request.questions) {
    const values = response.answers[question.id];
    if (!Array.isArray(values) || values.length < 1 || values.length > (question.multiple ? 100 : 1) ||
        new Set(values).size !== values.length || values.some(value => !question.options.some(option => option.label === value))) {
      throw fault('INTERACTION_RESPONSE', 'Qwen answer contains invalid or undeclared options');
    }
    answers[question.id] = values.join(', ');
  }
  return answers;
}

export async function permissionRequest({ toolName, input, nativeSignal, active, prepared, timeoutMs }) {
  const deny = message => ({ behavior: 'deny', message });
  if (!active || active.settled || active.cancelRequested) return deny('No active Qwen turn');
  const expiry = new AbortController();
  const lifetime = AbortSignal.any([nativeSignal, active.lifetime.signal, expiry.signal]);
  const timer = setTimeout(() => expiry.abort(fault('TIMEOUT', 'Qwen approval expired')), timeoutMs);
  const requestId = `qwen-${randomUUID()}`;
  let task;
  try {
    prepared.assertCurrent();
    if (!text(toolName) || toolName.length > 256 || !record(input) || JSON.stringify(input).length > 200000) throw fault('INTERACTION_UNSUPPORTED', 'Invalid Qwen tool permission request');
    const detail = JSON.stringify(input);
    const request = toolName === 'ask_user_question' ? questionRequest(input, requestId) : {
      kind: 'approval', requestId, toolName, title: `Approve ${toolName}`,
      detail: detail.length > 20000 ? `${detail.slice(0, 19980)}...[truncated]` : detail,
      expiresAt: new Date(Date.now() + timeoutMs).toISOString(),
    };
    request.expiresAt ??= new Date(Date.now() + timeoutMs).toISOString();
    if (typeof active.callbacks.onInteraction !== 'function') throw fault('INTERACTION_UNSUPPORTED', 'No live DSH interaction handler');
    lifetime.throwIfAborted();
    task = bounded(Promise.resolve().then(() => active.callbacks.onInteraction(request, lifetime)), timeoutMs,
      'Qwen approval', lifetime);
    active.pending.add(task);
    const response = await task;
    lifetime.throwIfAborted();
    if (active.settled || active.cancelRequested) return deny('Qwen turn ended or cancelled');
    prepared.assertCurrent();
    if (request.kind === 'questions') return { behavior: 'allow', updatedInput: { ...input, answers: answersFor(request, response) } };
    if (!record(response) || Object.keys(response).length !== 1 || !['allow', 'deny'].includes(response.decision)) {
      throw fault('INTERACTION_RESPONSE', 'An explicit allow or deny is required');
    }
    return response.decision === 'allow' ? { behavior: 'allow', updatedInput: input } : deny('Denied by user');
  } catch (error) {
    // Expiry/abort denies this exact SDK pending request. Never forward a late answer.
    if (error.code === 'WORKBENCH_POLICY_CHANGED') active.policyFailure = error;
    else if (!lifetime.aborted && error.code !== 'WORKBENCH_QWEN_TIMEOUT') active.interactionFailure ??= error;
    return deny(error instanceof Error ? error.message : 'Qwen approval rejected');
  } finally {
    clearTimeout(timer);
    expiry.abort(fault('INTERACTION_CLOSED', 'Qwen approval settled'));
    if (task) active.pending.delete(task);
  }
}

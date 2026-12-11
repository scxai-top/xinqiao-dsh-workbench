/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto';
import { driverError } from './protocol.mjs';

const MAX_TEXT_LENGTH = 20000;
const MAX_QUESTIONS = 32;
const MAX_OPTIONS = 100;

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function boundedText(value, field, { optional = false } = {}) {
  if (optional && value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.length > MAX_TEXT_LENGTH) {
    throw driverError('WORKBENCH_INTERACTION_INVALID', `${field} must be nonempty text within the interaction limit`);
  }
  return value.trim();
}

function validateRequest(request) {
  if (!record(request) || !['approval', 'questions'].includes(request.kind)) {
    throw driverError('WORKBENCH_INTERACTION_INVALID', 'Native interaction kind is unsupported');
  }
  const requestId = boundedText(request.requestId, 'Native interaction request ID');
  const callId = boundedText(request.callId ?? request.requestId, 'Native interaction call ID');
  const title = boundedText(request.title, 'Native interaction title', { optional: true });
  const detail = boundedText(request.detail, 'Native interaction detail', { optional: true });
  const toolName = boundedText(request.toolName, 'Native interaction tool name', { optional: true });

  if (request.expiresAt !== undefined &&
      (typeof request.expiresAt !== 'string' || !Number.isFinite(Date.parse(request.expiresAt)))) {
    throw driverError('WORKBENCH_INTERACTION_INVALID', 'Native interaction expiry is invalid');
  }

  if (request.kind === 'approval') {
    if (!toolName) throw driverError('WORKBENCH_INTERACTION_INVALID', 'Approval interaction must identify its native tool');
    return { ...request, requestId, callId, title, detail, toolName };
  }

  if (!Array.isArray(request.questions) || request.questions.length < 1 || request.questions.length > MAX_QUESTIONS) {
    throw driverError('WORKBENCH_INTERACTION_INVALID', 'Question interaction must contain a bounded nonempty question list');
  }
  const ids = new Set();
  const questions = request.questions.map((item, index) => {
    if (!record(item)) throw driverError('WORKBENCH_INTERACTION_INVALID', `Question ${index + 1} is invalid`);
    const id = boundedText(item.id, `Question ${index + 1} ID`);
    if (ids.has(id)) throw driverError('WORKBENCH_INTERACTION_INVALID', 'Question IDs must be unique');
    ids.add(id);
    const question = boundedText(item.question, `Question ${id}`);
    const questionDetail = boundedText(item.detail, `Question ${id} detail`, { optional: true });
    if (item.secret === true) {
      throw driverError('WORKBENCH_SECRET_INTERACTION_UNSUPPORTED', 'Secret Harness questions cannot be shown in the DSH composer');
    }
    const multiple = item.multiple === true;
    const allowOther = item.allowOther === true;
    const optional = item.optional === true;
    let options;
    if (item.options !== undefined) {
      if (!Array.isArray(item.options) || item.options.length < 1 || item.options.length > MAX_OPTIONS) {
        throw driverError('WORKBENCH_INTERACTION_INVALID', `Question ${id} options must be a bounded nonempty list`);
      }
      const labels = new Set();
      options = item.options.map((option, optionIndex) => {
        if (!record(option)) throw driverError('WORKBENCH_INTERACTION_INVALID', `Question ${id} option ${optionIndex + 1} is invalid`);
        const label = boundedText(option.label, `Question ${id} option label`);
        if (labels.has(label)) throw driverError('WORKBENCH_INTERACTION_INVALID', `Question ${id} option labels must be unique`);
        labels.add(label);
        const description = boundedText(option.description, `Question ${id} option description`, { optional: true });
        return { label, ...(description ? { description } : {}) };
      });
    } else if (multiple || !allowOther) {
      throw driverError('WORKBENCH_INTERACTION_INVALID', `Free-text question ${id} must allow a custom answer only`);
    }
    return {
      id,
      question,
      ...(questionDetail ? { detail: questionDetail } : detail ? { detail } : {}),
      ...(title ? { header: title } : {}),
      ...(options ? { options } : {}),
      ...(multiple ? { multiSelect: true } : {}),
      multiple,
      allowOther,
      optional,
    };
  });
  return { ...request, requestId, callId, title, detail, toolName, questions };
}

function makeExpirySignal(expiresAt) {
  if (expiresAt === undefined) return undefined;
  const controller = new AbortController();
  let timer;
  const expire = () => {
    const remaining = Date.parse(expiresAt) - Date.now();
    if (remaining <= 0) {
      controller.abort(driverError('WORKBENCH_INTERACTION_EXPIRED', 'Native interaction expired before it was answered'));
      return;
    }
    timer = setTimeout(expire, Math.min(remaining, 2147483647));
  };
  expire();
  return {
    signal: controller.signal,
    dispose() { if (timer !== undefined) clearTimeout(timer); },
  };
}

function assertRoot(ctx, agent) {
  const agents = ctx?.agents;
  const hasLegacyRoots = typeof agents?.roots === 'function';
  const legacyRoots = hasLegacyRoots ? agents.roots() : undefined;
  const root = !hasLegacyRoots
    ? agent?.session?.id === agent?.id && Boolean(agent?.session?.header) &&
      agent.session.header.origin !== 'subagent'
    : Array.isArray(legacyRoots) && legacyRoots.includes(agent);
  if (!agent || !agents || agents.get?.(agent.id) !== agent || !root) {
    throw driverError('WORKBENCH_INTERACTION_OWNER_INVALID', 'Native interaction requires the exact live root DSH Agent');
  }
}

function raceSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason ?? driverError('WORKBENCH_INTERACTION_CANCELLED', 'Native interaction was cancelled'));
  return new Promise((resolve, reject) => {
    const aborted = () => reject(signal.reason ?? driverError('WORKBENCH_INTERACTION_CANCELLED', 'Native interaction was cancelled'));
    signal.addEventListener('abort', aborted, { once: true });
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted));
  });
}

function validateAnswers(request, result) {
  if (!record(result) || !Array.isArray(result.answers)) {
    throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', 'DSH returned an invalid structured question answer');
  }
  const byId = new Map();
  for (const answer of result.answers) {
    if (!record(answer) || typeof answer.id !== 'string' || byId.has(answer.id) ||
        !Array.isArray(answer.selected) || !answer.selected.every(value => typeof value === 'string') ||
        answer.custom !== undefined && typeof answer.custom !== 'string') {
      throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', 'DSH returned a malformed or repeated answer');
    }
    byId.set(answer.id, answer);
  }
  if (byId.size !== request.questions.length || request.questions.some(question => !byId.has(question.id))) {
    throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', 'DSH answer IDs do not match the pending native questions');
  }

  const answers = {};
  for (const question of request.questions) {
    const answer = byId.get(question.id);
    if (question.options) {
      const allowed = new Set(question.options.map(option => option.label));
      if (answer.selected.some(value => !allowed.has(value))) {
        throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', `Answer for ${question.id} contains an undeclared option`);
      }
      if (!question.multiple && answer.selected.length > 1) {
        throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', `Answer for ${question.id} selected multiple values`);
      }
    } else if (answer.selected.length) {
      throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', `Free-text answer ${question.id} cannot contain selected options`);
    }
    if (answer.custom !== undefined && !question.allowOther) {
      throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', `Answer for ${question.id} contains an unoffered custom response`);
    }
    const values = [...answer.selected];
    if (answer.custom?.trim()) values.push(answer.custom);
    if (!question.optional && values.length === 0) {
      throw driverError('WORKBENCH_INTERACTION_RESPONSE_INVALID', `Required question ${question.id} was skipped`);
    }
    answers[question.id] = values;
  }
  return { answers };
}

export function createWorkbenchInteractionHandler({
  ctx,
  agent,
  signal: turnSignal,
  onQuestionStart,
  onQuestionResult,
}) {
  if (!ctx || !agent || typeof ctx.approval?.request !== 'function' ||
      typeof ctx.userQuestions?.ask !== 'function') {
    throw new TypeError('Workbench interactions require DSH approval and user-question services');
  }
  const seen = new Set();

  return async (rawRequest, nativeSignal) => {
    const request = validateRequest(rawRequest);
    if (seen.has(request.requestId)) {
      throw driverError('WORKBENCH_INTERACTION_REPLAYED', 'Native interaction request was already handled');
    }
    seen.add(request.requestId);
    assertRoot(ctx, agent);

    const expiry = makeExpirySignal(request.expiresAt);
    const signals = [turnSignal, nativeSignal, expiry?.signal].filter(Boolean);
    const interactionSignal = signals.length === 1 ? signals[0] : signals.length ? AbortSignal.any(signals) : undefined;
    const ensureOpen = () => {
      if (expiry?.signal.aborted) throw expiry.signal.reason;
      interactionSignal?.throwIfAborted();
    };

    try {
      ensureOpen();
      if (request.kind === 'approval') {
        const result = await raceSignal(ctx.approval.request({
          agent,
          toolName: request.toolName,
          ...(request.callId ? { callId: request.callId } : {}),
          ...(request.detail ?? request.title ? { reason: request.detail ?? request.title } : {}),
          ...(interactionSignal ? { signal: interactionSignal } : {}),
        }), interactionSignal);
        ensureOpen();
        return { decision: result === 'allowed-once' ? 'allow' : 'deny' };
      }

      const interactionId = randomUUID();
      const display = await onQuestionStart?.({
        callId: interactionId,
        nativeCallId: request.callId,
        questions: request.questions.map(({ multiple, allowOther, optional, ...question }) => question),
      });
      const callId = typeof display?.callId === 'string' && display.callId
        ? display.callId
        : interactionId;
      try {
        const result = await raceSignal(ctx.userQuestions.ask({
          agent,
          wait: { callId },
          ...(interactionSignal ? { signal: interactionSignal } : {}),
          questions: request.questions.map(question => ({
            id: question.id,
            question: question.question,
            ...(question.detail ? { detail: question.detail } : {}),
            ...(question.header ? { header: question.header } : {}),
            ...(question.options ? { options: question.options } : {}),
            ...(question.multiSelect ? { multiSelect: true } : {}),
          })),
        }), interactionSignal);
        ensureOpen();
        const answer = validateAnswers(request, result);
        await onQuestionResult?.({ callId, nativeCallId: request.callId, answer });
        ensureOpen();
        return answer;
      } catch (error) {
        await onQuestionResult?.({
          callId,
          nativeCallId: request.callId,
          error: { code: error?.code ?? 'WORKBENCH_INTERACTION_FAILED', message: error instanceof Error ? error.message : String(error) },
        });
        throw error;
      }
    } finally {
      expiry?.dispose();
    }
  };
}

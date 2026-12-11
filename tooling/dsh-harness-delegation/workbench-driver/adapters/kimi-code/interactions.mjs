/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto';
import { fault, record, requireText } from './util.mjs';

const text = value => {
  if (typeof value !== 'string' || !value.trim() || value.length > 20000 || value.includes('\0')) throw fault('INTERACTION', 'Malformed native interaction text');
  return value;
};
export function contentText(content) {
  if (content === undefined) return '';
  if (!Array.isArray(content)) throw fault('MEDIA_UNSUPPORTED', 'Native tool content must be an array');
  return content.map(part => {
    const nested = part?.type === 'content' ? part.content : part;
    if (nested?.type !== 'text' || typeof nested.text !== 'string') throw fault('MEDIA_UNSUPPORTED', 'Native interaction contains unsupported media');
    return nested.text;
  }).join('\n');
}
function expiry(raw, timeoutMs) {
  const value = raw.expiresAt ?? raw._meta?.expiresAt;
  if (value !== undefined && (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) throw fault('INTERACTION', 'Invalid native interaction expiry');
  return Math.min(value ? Date.parse(value) : Infinity, Date.now() + timeoutMs);
}
export async function answerPending(raw, request, { onInteraction, signal, assertCurrent, timeoutMs, active }) {
  if (typeof onInteraction !== 'function') throw fault('INTERACTION_UNAVAILABLE', 'DSH live interaction service is required');
  const controller = new AbortController();
  const expires = expiry(raw, timeoutMs);
  const cancel = () => controller.abort(fault('INTERACTION_CANCELLED', 'Native interaction was cancelled'));
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(fault('INTERACTION_EXPIRED', 'Native interaction expired')), Math.max(0, expires - Date.now()));
  let rejectAbort;
  const aborted = new Promise((_, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(controller.signal.reason);
  controller.signal.addEventListener('abort', onAbort, { once: true });
  try {
    if (signal?.aborted || !active() || expires <= Date.now()) cancel();
    controller.signal.throwIfAborted();
    assertCurrent();
    const answer = await Promise.race([
      Promise.resolve().then(() => onInteraction({ ...request, requestId: randomUUID(), expiresAt: new Date(expires).toISOString() }, controller.signal)),
      aborted,
    ]);
    controller.signal.throwIfAborted();
    if (!active() || Date.now() >= expires) throw fault('INTERACTION_EXPIRED', 'Native answer arrived after its pending request ended');
    assertCurrent();
    return answer;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
    controller.signal.removeEventListener('abort', onAbort);
    controller.abort();
  }
}
export async function permission(raw, context) {
  if (!record(raw.toolCall) || !Array.isArray(raw.options) || !raw.options.length || raw.options.length > 100) throw fault('INTERACTION', 'Invalid native permission options');
  const ids = new Set();
  for (const option of raw.options) {
    requireText(option.optionId);
    text(option.name);
    if (ids.has(option.optionId)) throw fault('INTERACTION', 'Duplicate native permission option');
    ids.add(option.optionId);
  }
  const callId = requireText(raw.toolCall.toolCallId);
  const title = text(raw.toolCall.title || 'Kimi tool approval');
  const detail = contentText(raw.toolCall.content);
  if (detail.length > 20000) throw fault('INTERACTION', 'Native permission detail is too large');
  let optionId;
  if (title === 'ExitPlanMode') {
    const options = raw.options;
    if (!options.some(option => option.optionId === 'plan_revise' && option.kind === 'reject_once') ||
        !options.some(option => option.optionId === 'plan_reject_and_exit' && option.kind === 'reject_once') ||
        !options.some(option => option.kind === 'allow_once') ||
        new Set(options.map(option => option.name)).size !== options.length ||
        !options.every(option => option.kind === 'allow_once'
          ? option.optionId === 'plan_approve' || /^plan_opt_\d+$/u.test(option.optionId)
          : option.kind === 'reject_once' && ['plan_revise', 'plan_reject_and_exit'].includes(option.optionId))) {
      throw fault('PLAN_UNSUPPORTED', 'Kimi plan options cannot be represented without losing their meaning');
    }
    const answer = await answerPending(raw, { kind: 'questions', callId, title, questions: [{
      id: 'planApproval', question: detail || title,
      options: options.map(option => ({ label: option.name })), multiple: false, allowOther: false, optional: false, secret: false,
    }] }, context);
    const labels = answer?.answers?.planApproval;
    if (!Array.isArray(labels) || labels.length !== 1) throw fault('ANSWER', 'A single plan action is required');
    optionId = options.find(option => option.name === labels[0])?.optionId;
  } else {
    const allow = raw.options.filter(option => option.kind === 'allow_once');
    const deny = raw.options.filter(option => option.kind === 'reject_once');
    if (allow.length !== 1 || deny.length !== 1) throw fault('PERMISSION_UNSUPPORTED', 'DSH requires unambiguous one-time allow and deny options');
    const answer = await answerPending(raw, { kind: 'approval', callId, toolName: title, title, ...(detail.trim() ? { detail } : {}) }, context);
    if (!['allow', 'deny'].includes(answer?.decision)) throw fault('ANSWER', 'Invalid DSH approval answer');
    optionId = answer.decision === 'allow' ? allow[0].optionId : deny[0].optionId;
  }
  if (!optionId) throw fault('ANSWER', 'The answer is not an offered native action');
  return { outcome: { outcome: 'selected', optionId } };
}

export async function elicit(raw, context) {
  const schema = raw.requestedSchema;
  if (raw.mode !== 'form' || !record(schema) || schema.type !== 'object' || !record(schema.properties) ||
      Object.keys(schema).some(key => !['type', 'properties', 'required', 'title', 'additionalProperties'].includes(key)) ||
      schema.additionalProperties === true) throw fault('QUESTION_UNSUPPORTED', 'Unsupported native question schema');
  const required = schema.required ?? [];
  if (!Array.isArray(required) || required.some(id => typeof id !== 'string' || !Object.hasOwn(schema.properties, id))) throw fault('QUESTION_UNSUPPORTED', 'Invalid required question fields');
  const entries = Object.entries(schema.properties);
  if (!entries.length || entries.length > 32) throw fault('QUESTION_UNSUPPORTED', 'Invalid native question count');
  const mappings = new Map();
  const questions = entries.map(([id, prop]) => {
    requireText(id, 256);
    if (!record(prop) || prop.secret || prop.writeOnly || prop.format || prop.type !== 'string' && prop.type !== 'array' ||
        Object.keys(prop).some(key => !['type', 'oneOf', 'items', 'title', 'description'].includes(key))) throw fault('QUESTION_UNSUPPORTED', 'Secret or unsupported native question');
    const multiple = prop.type === 'array';
    const choices = multiple ? prop.items?.anyOf : prop.oneOf;
    if (multiple && (!record(prop.items) || Object.keys(prop.items).some(key => !['type', 'anyOf'].includes(key)) ||
        prop.items.type !== undefined && prop.items.type !== 'string')) throw fault('QUESTION_UNSUPPORTED', 'Unsupported native array question');
    if (!Array.isArray(choices) || !choices.length || choices.length > 100) throw fault('QUESTION_UNSUPPORTED', 'Native questions require enumerated choices');
    const map = new Map();
    for (const choice of choices) {
      if (!record(choice) || Object.keys(choice).some(key => !['const', 'title', 'description'].includes(key))) throw fault('QUESTION_UNSUPPORTED', 'Unsupported native choice');
      text(choice.const);
      const label = text(choice.title ?? choice.const);
      if (map.has(label) || [...map.values()].includes(choice.const)) throw fault('QUESTION_UNSUPPORTED', 'Ambiguous native question choices');
      map.set(label, choice.const);
    }
    mappings.set(id, { map, multiple });
    return { id, question: text(prop.description || prop.title || raw.message || id),
      options: [...map.keys()].map(label => ({ label })), multiple, allowOther: false, optional: !required.includes(id), secret: false };
  });
  if (JSON.stringify(questions).length > 20000) throw fault('QUESTION_UNSUPPORTED', 'Native questions exceed the DSH text limit');
  const answer = await answerPending(raw, { kind: 'questions', ...(raw.toolCallId ? { callId: requireText(raw.toolCallId) } : {}),
    title: text(schema.title || raw.message || 'Kimi question'), questions }, context);
  if (!record(answer?.answers) || Object.keys(answer.answers).some(id => !mappings.has(id))) throw fault('ANSWER', 'Unexpected native answer fields');
  const content = {};
  for (const [id, spec] of mappings) {
    const values = answer.answers[id] ?? [];
    if (!Array.isArray(values) || required.includes(id) && !values.length || !spec.multiple && values.length > 1 ||
        new Set(values).size !== values.length || values.some(value => !spec.map.has(value))) throw fault('ANSWER', 'Invalid native question answer');
    if (values.length) content[id] = spec.multiple ? values.map(value => spec.map.get(value)) : spec.map.get(values[0]);
  }
  return { action: 'accept', content };
}

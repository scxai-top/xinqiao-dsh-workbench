/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from '../../protocol.mjs';

export const ID = 'qwen-code';
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const integer = value => Number.isSafeInteger(value) && value >= 0;
export const nonempty = value => typeof value === 'string' && value.trim().length > 0;
export const fault = (code, message) => driverError(`WORKBENCH_QWEN_${code}`, message);

export function classify(error, startup = false) {
  if (typeof error?.code === 'string' && error.code.startsWith('WORKBENCH_')) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/auth_required|auth type|authentication|not logged in|sign in/iu.test(message)) {
    return fault('AUTHENTICATION_REQUIRED', message);
  }
  if (startup && (error?.code === 'ENOENT' || /executable file not found/iu.test(message))) {
    return fault('NOT_INSTALLED', message);
  }
  return fault('UNAVAILABLE', message);
}

export function deferred() {
  const value = Promise.withResolvers();
  // Startup/close can fail before the caller has installed its waiter.
  value.promise.catch(() => {});
  return value;
}

export async function bounded(promise, timeoutMs, label, signal) {
  signal?.throwIfAborted();
  let timer;
  let aborted;
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(fault('TIMEOUT', `${label} timed out`)), timeoutMs);
    if (signal) {
      aborted = () => reject(signal.reason ?? fault('ABORTED', label));
      signal.addEventListener('abort', aborted, { once: true });
    }
  });
  try { return await Promise.race([promise, deadline]); }
  finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', aborted);
  }
}

export class InputStream {
  queue = [];
  waiter = null;
  closed = false;
  push(value) {
    if (this.closed) throw fault('INPUT_CLOSED', 'Qwen input is closed');
    if (this.waiter) {
      this.waiter.resolve({ done: false, value });
      this.waiter = null;
    } else this.queue.push(value);
  }
  close() {
    this.closed = true;
    this.queue.length = 0;
    this.waiter?.resolve({ done: true, value: undefined });
    this.waiter = null;
  }
  [Symbol.asyncIterator]() {
    return { next: () => {
      if (this.queue.length) return Promise.resolve({ done: false, value: this.queue.shift() });
      if (this.closed) return Promise.resolve({ done: true, value: undefined });
      if (this.waiter) throw fault('WRITER_CONFLICT', 'Qwen input has more than one reader');
      this.waiter = deferred();
      return this.waiter.promise;
    } };
  }
}

export function usageFromResult(usage) {
  if (!record(usage)) return undefined;
  const names = {
    input_tokens: 'inputTokens', output_tokens: 'outputTokens', total_tokens: 'totalTokens',
    cache_read_input_tokens: 'cachedInputTokens', cache_creation_input_tokens: 'cacheWriteInputTokens',
    thinking_tokens: 'reasoningOutputTokens',
  };
  const result = {};
  for (const [native, field] of Object.entries(names)) {
    if (usage[native] !== undefined) {
      if (!integer(usage[native])) return undefined;
      result[field] = usage[native];
    }
  }
  if (!Object.keys(result).length) return undefined;
  if (result.inputTokens !== undefined &&
      (result.cachedInputTokens ?? 0) + (result.cacheWriteInputTokens ?? 0) > result.inputTokens) return undefined;
  if (result.outputTokens !== undefined && result.reasoningOutputTokens > result.outputTokens) return undefined;
  if (result.inputTokens !== undefined && result.outputTokens !== undefined &&
      (!integer(result.inputTokens + result.outputTokens) ||
       result.totalTokens !== undefined && result.totalTokens !== result.inputTokens + result.outputTokens)) return undefined;
  return result;
}

export function modelCatalog(response, context) {
  if (!record(response) || !Array.isArray(response.models)) throw fault('PROTOCOL', 'Invalid Qwen model catalog');
  const seen = new Set();
  const models = response.models.map(model => {
    if (!record(model) || !nonempty(model.id) || seen.has(model.id)) throw fault('PROTOCOL', 'Invalid or duplicate Qwen model');
    seen.add(model.id);
    return {
      id: model.id, name: nonempty(model.label) ? model.label : model.id, available: true,
      ...(integer(model.contextWindowSize) && model.contextWindowSize > 0 ? { contextWindow: model.contextWindowSize } : {}),
    };
  });
  if (!models.length || !seen.has(context?.modelName)) throw fault('PROTOCOL', 'Qwen did not confirm a selectable current model');
  return { models, currentModel: context.modelName };
}

export function toolText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) throw fault('UNSUPPORTED_CONTENT', 'Qwen tool result is not text');
  return content.map(block => {
    if (!record(block) || block.type !== 'text' || typeof block.text !== 'string') {
      throw fault('UNSUPPORTED_CONTENT', 'Qwen tool media/content cannot be represented by this Driver');
    }
    return block.text;
  }).join('\n');
}

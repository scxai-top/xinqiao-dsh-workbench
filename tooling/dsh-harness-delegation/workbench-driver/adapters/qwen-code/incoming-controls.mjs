/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createHash } from 'node:crypto';
import { bounded, fault, nonempty, record } from './protocol.mjs';

export const controlMethods = Object.freeze([
  'routeMessage', 'handleControlRequest', 'handleControlCancelRequest',
  'handlePermissionRequest', 'finishTransportRead', 'sendControlResponse',
  'handleMcpMessage', 'handleMcpRequest', 'handleControlResponse',
]);
// Exact unmodified 0.1.26 ESM/CJS implementations. A version label alone cannot
// attest the private methods used here. Packaging must preserve these methods.
const fingerprints = new Set([
  '77723d91d58f25e311b314e186cee252bf0f64a4be4847a77b8b98a8de1acb02',
  '7202cf596cf190d48965b6dc26fdd2998da95ef118e6e7d00f2da48896d37d2e',
]);

export function installIncomingControls(query, { signal, turnSignal, timeoutMs, onFault }) {
  const source = controlMethods.map(name => {
    if (typeof query?.[name] !== 'function') throw fault('SDK_SHAPE', `Missing SDK 0.1.26 ${name}`);
    return `${name}:${Function.prototype.toString.call(query[name])}`;
  }).join('\n');
  if (!fingerprints.has(createHash('sha256').update(source).digest('hex')) ||
      !['pendingControlRequests', 'pendingMcpResponses', 'sdkMcpTransports'].every(name => query[name] instanceof Map) ||
      typeof query.transport?.write !== 'function' || typeof query.options?.canUseTool !== 'function' ||
      !(signal instanceof AbortSignal)) {
    throw fault('SDK_SHAPE', 'Incoming controls require the locked @qwen-code/sdk 0.1.26 implementation and transport shape');
  }
  const original = Object.fromEntries(controlMethods.map(name => [name, query[name].bind(query)]));
  const pending = new Map(), seen = new Set(), tasks = new Set();
  let stopped = false;
  const stop = reason => {
    stopped = true;
    for (const entry of pending.values()) {
      entry.suppressed = true;
      entry.controller.abort(reason);
    }
  };
  const aborted = () => stop(signal.reason);
  signal.addEventListener('abort', aborted, { once: true });

  function cancelTurn(lifetime) {
    for (const entry of pending.values()) {
      if (entry.turn === lifetime) {
        entry.suppressed = true;
        entry.controller.abort(fault('TURN_ENDED', 'Qwen native result ended the incoming request'));
      }
    }
  }

  async function mcp(request, lifetime) {
    // Preserve the SDK's embedded MCP response table and resolver. On abort,
    // reject only the entry created by this specific incoming request.
    const key = `${request.server_name}:${request.message?.id}`;
    if (query.pendingMcpResponses.has(key)) throw fault('PROTOCOL', 'Repeated pending Qwen MCP request ID');
    const response = query.handleMcpMessage(request.server_name, request.message);
    response.catch(() => {});
    const owned = query.pendingMcpResponses.get(key);
    const abort = () => {
      if (owned && query.pendingMcpResponses.get(key) === owned) owned.reject(lifetime.reason);
    };
    lifetime.addEventListener('abort', abort, { once: true });
    if (lifetime.aborted) abort();
    try { return await bounded(response, timeoutMs, 'Qwen incoming MCP', lifetime); }
    finally { lifetime.removeEventListener('abort', abort); }
  }

  async function dispatch(entry, request) {
    const expiry = new AbortController();
    const timer = setTimeout(() => expiry.abort(fault('TIMEOUT', 'Qwen incoming control expired')), timeoutMs);
    const lifetime = AbortSignal.any([entry.controller.signal, signal, expiry.signal, ...(entry.turn ? [entry.turn] : [])]);
    let success = true, response;
    try {
      lifetime.throwIfAborted();
      if (request.subtype === 'can_use_tool') {
        // The adapter callback is itself bounded and observes this exact native
        // lifetime. Await the SDK helper too, so its timeout is cleared/drained.
        response = await query.handlePermissionRequest(
          request.tool_name, request.input, request.permission_suggestions, lifetime,
        );
        if (lifetime.aborted) response = { behavior: 'deny', message: 'Qwen permission request ended' };
      } else if (request.subtype === 'mcp_message') response = await mcp(request, lifetime);
      else throw fault('PROTOCOL', `Unknown incoming control subtype: ${String(request.subtype)}`);
    } catch (error) {
      if (request.subtype === 'can_use_tool' && lifetime.aborted) {
        response = { behavior: 'deny', message: 'Qwen permission request ended' };
      } else {
        success = false;
        response = error instanceof Error ? error.message : String(error);
      }
    }
    try {
      if (!entry.suppressed && !stopped && !entry.turn?.aborted) {
        await bounded(query.sendControlResponse(entry.id, success, response), timeoutMs, 'Qwen incoming response');
      }
    } finally {
      clearTimeout(timer);
      entry.controller.abort(fault('INTERACTION_CLOSED', 'Qwen incoming request settled'));
      pending.delete(entry.id);
    }
  }

  query.handleControlRequest = message => {
    const id = message?.request_id;
    if (!nonempty(id) || id.length > 1024 || !record(message.request) ||
        seen.has(id) || seen.size >= 100000 || pending.size >= 128 || stopped) {
      throw fault('PROTOCOL', 'Invalid, repeated or excessive Qwen incoming control request');
    }
    // Keep tombstones for the whole Query: a duplicate ID cannot adopt a late
    // answer or let a repeated withdrawal reach an unrelated outgoing request.
    seen.add(id);
    const entry = { id, controller: new AbortController(), turn: turnSignal(), suppressed: false };
    pending.set(id, entry);
    const task = Promise.resolve().then(() => dispatch(entry, message.request));
    entry.task = task;
    tasks.add(task);
    // SDK's router awaits this method. Return immediately, but retain every
    // operation, observe failures, and drain before turn/Session completion.
    void task.catch(onFault).finally(() => tasks.delete(task));
  };
  query.handleControlCancelRequest = message => {
    const entry = pending.get(message?.request_id);
    if (entry) {
      entry.suppressed = true;
      entry.controller.abort(fault('WITHDRAWN', 'Qwen withdrew the native control request'));
    } else if (!seen.has(message?.request_id)) original.handleControlCancelRequest(message);
  };
  query.finishTransportRead = error => {
    stop(error ?? fault('EOF', 'Qwen transport ended during an incoming request'));
    return original.finishTransportRead(error);
  };
  if (signal.aborted) aborted();
  return {
    stop,
    terminal: cancelTurn,
    async drain(lifetime) {
      const selected = lifetime
        ? [...pending.values()].filter(entry => entry.turn === lifetime).map(entry => entry.task)
        : [...tasks];
      await bounded(Promise.allSettled(selected), timeoutMs + 1000, 'Qwen incoming control drain');
      if (stopped) signal.removeEventListener('abort', aborted);
    },
  };
}

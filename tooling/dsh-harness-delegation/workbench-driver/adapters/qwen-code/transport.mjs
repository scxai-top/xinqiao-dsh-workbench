/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createDshQwenQuery } from './windows-query.mjs';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { dirname, delimiter } from 'node:path';
import { bounded, classify, deferred, fault, InputStream, modelCatalog, nonempty, record, toolText, usageFromResult } from './protocol.mjs';
import { permissionRequest } from './interactions.mjs';
import { installIncomingControls } from './incoming-controls.mjs';

// SDK 0.1.26's public close/waitForExit may resolve on kill dispatch. Retain
// the actual ChildProcess close event, and guard stdin as the upstream patch does.
export function guardSdkProcess(query, onFault) {
  const transport = query?.transport, child = transport?.childProcess, stdin = transport?.childStdin;
  if (!child || typeof child.once !== 'function' || typeof stdin?.on !== 'function') {
    throw fault('SDK_SHAPE', 'Expected the pinned @qwen-code/sdk 0.1.26 process transport');
  }
  const closed = deferred();
  let didClose = false;
  child.once('close', () => { didClose = true; closed.resolve(); });
  const error = cause => {
    transport.inputClosed = true;
    onFault(fault('STDIN_CLOSED', `Qwen stdin failed: ${cause.message}`));
  };
  stdin.on('error', error);
  return {
    async wait(timeoutMs) {
      if (didClose) return;
      try { await bounded(closed.promise, timeoutMs, 'Qwen process close'); }
      catch {
        child.kill('SIGKILL');
        await bounded(closed.promise, timeoutMs, 'Qwen process kill');
      }
    },
  };
}

export class QwenTransport {
  constructor({ sdk, cwd, nativeSessionId, resume, model, environment, prepared, timeoutMs }) {
    Object.assign(this, { sdk, cwd, nativeSessionId, resume, model, environment, prepared, timeoutMs });
    this.input = new InputStream();
    this.abort = new AbortController();
    this.identity = deferred();
    this.seen = new Set();
    this.retiredMessages = new Set();
    this.retiredTools = new Set();
    this.closed = false;
    this.failure = null;
    this.active = null;
  }

  fail(cause) {
    if (this.failure || this.closed) return;
    this.failure = classify(cause);
    this.identity.reject(this.failure);
    this.active?.lifetime.abort(this.failure);
    this.active?.done.reject(this.failure);
    // Do not await our own consumer while handling an event from that consumer.
    queueMicrotask(() => { void this.close().catch(() => {}); });
  }

  check() {
    if (this.failure) throw this.failure;
    if (this.closed) throw fault('CLOSED', 'Qwen native Session is closed');
    this.prepared.assertCurrent();
  }

  async open(signal) {
    try {
      const env = Object.fromEntries(Object.entries({ ...process.env, ...this.environment }).filter(([, value]) => typeof value === 'string'));
      env.PATH = [...new Set([...(env.PATH ?? '').split(delimiter), dirname(process.execPath)])].filter(Boolean).join(delimiter);
      const queryInput={
        prompt: this.input,
        options: {
          cwd: this.cwd, env:{...env,...this.prepared.launchEnvironment}, abortController: this.abort, includePartialMessages: true,
          ...(this.prepared.launchArgv?{}:{pathToQwenExecutable: await this.prepared.launcher()}), permissionMode: 'default',
          ...(this.model ? { model: this.model } : {}),
          ...(this.resume ? { resume: this.nativeSessionId } : { sessionId: this.nativeSessionId }),
          timeout: { controlRequest: this.timeoutMs, canUseTool: this.timeoutMs + 1000, streamClose: this.timeoutMs },
          canUseTool: (toolName, input, { signal: nativeSignal }) => {
            const active = this.active;
            return permissionRequest({ toolName, input, nativeSignal, active, prepared: this.prepared, timeoutMs: this.timeoutMs })
              .then(response => {
                if (active?.policyFailure) this.fail(active.policyFailure);
                return response;
              });
          },
        },
      };
      this.query=this.prepared.launchArgv?createDshQwenQuery({sdk:this.sdk,...queryInput,prepared:this.prepared}):this.sdk.query(queryInput);
      this.process = guardSdkProcess(this.query, error => this.fail(error));
      this.incoming = installIncomingControls(this.query, {
        signal: this.abort.signal, turnSignal: () => this.active?.lifetime.signal,
        timeoutMs: this.timeoutMs, onFault: error => this.fail(error),
      });
      this.consume = this.read();
      await bounded(this.query.initialized, this.timeoutMs, 'Qwen initialization', signal);
      // Getter is only a consistency check; native init/cwd is required separately.
      if (this.query.getSessionId() !== this.nativeSessionId) throw fault('IDENTITY', 'Qwen SDK Session differs from the requested identity');
      await bounded(this.identity.promise, this.timeoutMs, 'Qwen native init/cwd confirmation', signal);
      this.check();
      return await this.catalog(signal);
    } catch (error) {
      const cause = classify(error, true);
      this.fail(cause);
      await this.close();
      throw cause;
    }
  }

  async catalog(signal) {
    this.check();
    const models = await bounded(this.query.getAvailableModels(), this.timeoutMs, 'Qwen models', signal);
    const context = await bounded(this.query.getContextUsage(), this.timeoutMs, 'Qwen context', signal);
    this.check();
    return modelCatalog(models, context);
  }

  async select(model) {
    this.check();
    if (this.active || this.starting) throw fault('BUSY', 'Qwen model cannot change during a turn');
    await bounded(this.query.setModel(model), this.timeoutMs, 'Qwen set model');
    const catalog = await this.catalog();
    if (catalog.currentModel !== model) throw fault('MODEL_UNCONFIRMED', 'Qwen did not confirm the selected model');
    this.model = model;
  }

  async read() {
    try {
      for await (const message of this.query) {
        if (this.closed || this.failure) break;
        await this.message(message);
      }
      if (!this.closed && !this.failure) this.fail(fault('EOF', 'Qwen stream ended without a reusable native Session'));
    } catch (error) { this.fail(error); }
  }

  async emit(active, kind, value) {
    if (active !== this.active || active.settled || this.closed || this.failure) return;
    if (kind === 'onText' || kind === 'onReasoning') {
      if (typeof value !== 'string') throw fault('PROTOCOL', 'Invalid Qwen text delta');
      active.characters += value.length;
      if (active.characters > 2_000_000) throw fault('OUTPUT_LIMIT', 'Qwen text exceeds the Driver limit');
      if (!value) return;
    }
    const callback = active.callbacks[kind];
    if (typeof callback !== 'function') throw fault('CALLBACK', `Missing ${kind} callback`);
    await callback(value);
  }

  async message(message) {
    if (!record(message) || message.session_id !== this.nativeSessionId) throw fault('IDENTITY', 'Qwen native event Session identity drifted');
    if (message.uuid !== undefined) {
      if (!nonempty(message.uuid)) throw fault('PROTOCOL', 'Invalid Qwen event UUID');
      if (this.seen.has(message.uuid)) return;
      if (this.seen.size >= 100000) throw fault('EVENT_LIMIT', 'Qwen event deduplication limit reached; reopen the Session');
      this.seen.add(message.uuid);
    }
    if (message.type === 'system') {
      if (message.subtype === 'init') {
        if (!nonempty(message.cwd) || await realpath(message.cwd) !== this.cwd) throw fault('IDENTITY', 'Qwen init did not confirm the exact cwd');
        if (typeof message.qwen_code_version !== 'string' ||
            !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u.test(message.qwen_code_version)) throw fault('VERSION', 'Qwen init did not report a valid CLI version');
        this.version = message.qwen_code_version;
        if (this.initializedNative) throw fault('IDENTITY', 'Qwen emitted an unexpected second native init');
        this.initializedNative = true;
        this.identity.resolve();
      }
      return;
    }
    const active = this.active;
    const nativeMessageId = message.type === 'assistant' ? message.message?.id
      : message.event?.type === 'message_start' ? message.event.message?.id : undefined;
    if (this.retiredMessages.has(nativeMessageId)) {
      if (active && message.type === 'stream_event') active.dropRetiredStream = true;
      return;
    }
    if (!active) {
      if (message.type === 'result' && message.is_error === true) throw classify(new Error(message.error?.message ?? message.subtype));
      throw fault('UNSOLICITED_EVENT', 'Qwen emitted output outside the active native turn');
    }
    this.prepared.assertCurrent();
    if (message.type === 'result') {
      if (!nonempty(message.uuid) || !(
        message.subtype === 'success' && message.is_error === false && typeof message.result === 'string' ||
        ['error_max_turns', 'error_during_execution'].includes(message.subtype) && message.is_error === true
      )) throw fault('PROTOCOL', 'Invalid Qwen native result');
      if (message.is_error === false && active.tools.size) throw fault('PROTOCOL', 'Qwen succeeded with unresolved tool calls');
      if ([...active.messages.values()].some(state => !state.complete &&
          [...state.blocks.values()].some(block => block.type === 'tool_use'))) {
        throw fault('PROTOCOL', 'Qwen result omitted the full streamed tool call');
      }
      active.settled = true;
      // Only the validated, deduplicated native terminal may retire this turn's
      // incoming controls; raw SDK routing also sees previous-turn duplicates.
      this.incoming.terminal(active.lifetime.signal);
      active.lifetime.abort(fault('TURN_ENDED', 'Qwen native result received'));
      await Promise.allSettled([...active.pending]);
      await this.incoming.drain(active.lifetime.signal);
      if (active.interactionFailure) throw active.interactionFailure;
      if (active.policyFailure) throw active.policyFailure;
      this.prepared.assertCurrent();
      for (const id of active.messages.keys()) this.retiredMessages.add(id);
      for (const id of active.toolIds) this.retiredTools.add(id);
      const usage = usageFromResult(message.usage);
      const outcome = message.is_error ? {
        status: 'failed', error: {
          code: classify(new Error(message.error?.message ?? message.subtype)).code,
          message: nonempty(message.error?.message) ? message.error.message : `Qwen returned ${message.subtype}`,
        },
      } : { status: 'completed' };
      this.active = null;
      active.done.resolve({ ...outcome, ...(usage ? { usage } : {}) });
      return;
    }
    if (message.type === 'stream_event') {
      const event = message.event;
      if (!record(event)) throw fault('PROTOCOL', 'Invalid Qwen stream event');
      if (event.type === 'message_start') {
        const id = event.message?.id;
        if (!nonempty(id) || active.messages.has(id)) throw fault('PROTOCOL', 'Invalid Qwen message start');
        active.currentMessage = id;
        active.dropRetiredStream = false;
        active.messages.set(id, { blocks: new Map(), complete: false });
        return;
      }
      if (active.dropRetiredStream) return;
      const state = active.messages.get(active.currentMessage);
      if (!state || state.complete) throw fault('PROTOCOL', 'Qwen stream delta has no active message');
      if (event.type === 'content_block_start') {
        if (!Number.isSafeInteger(event.index) || event.index < 0 || state.blocks.has(event.index)) throw fault('PROTOCOL', 'Invalid Qwen content index');
        const block = event.content_block;
        if (!record(block) || !['text', 'thinking', 'tool_use'].includes(block.type)) throw fault('UNSUPPORTED_CONTENT', 'Unsupported Qwen stream content');
        const entry = { type: block.type, value: '', json: '' };
        state.blocks.set(event.index, entry);
        if (block.type !== 'tool_use') {
          const value = block.type === 'text' ? block.text : block.thinking;
          if (typeof value !== 'string') throw fault('PROTOCOL', 'Invalid Qwen content start');
          entry.value = value;
          await this.emit(active, block.type === 'text' ? 'onText' : 'onReasoning', value);
        }
      } else if (event.type === 'content_block_delta') {
        const block = state.blocks.get(event.index), delta = event.delta;
        if (!block || !record(delta)) throw fault('PROTOCOL', 'Qwen delta has no content block');
        if (delta.type === 'input_json_delta' && block.type === 'tool_use' && typeof delta.partial_json === 'string') {
          block.json += delta.partial_json;
          if (block.json.length > 200000) throw fault('OUTPUT_LIMIT', 'Qwen tool input exceeds limit');
        } else {
          const kind = delta.type === 'text_delta' && block.type === 'text' ? 'onText'
            : delta.type === 'thinking_delta' && block.type === 'thinking' ? 'onReasoning' : null;
          const value = kind === 'onText' ? delta.text : delta.thinking;
          if (!kind || typeof value !== 'string') throw fault('UNSUPPORTED_CONTENT', 'Unsupported Qwen delta');
          block.value += value;
          await this.emit(active, kind, value);
        }
      } else if (!['content_block_stop', 'message_stop'].includes(event.type)) throw fault('UNSUPPORTED_CONTENT', 'Unsupported Qwen stream event');
      return;
    }
    if (message.type === 'assistant') {
      const data = message.message;
      if (!nonempty(data?.id) || !Array.isArray(data.content)) throw fault('PROTOCOL', 'Invalid Qwen assistant message');
      const state = active.messages.get(data.id) ?? { blocks: new Map() };
      if (state.complete) return;
      active.messages.set(data.id, state);
      for (const [index, block] of data.content.entries()) {
        if (!record(block)) throw fault('PROTOCOL', 'Invalid Qwen assistant content');
        if (state.blocks.has(index) && state.blocks.get(index).type !== block.type) {
          throw fault('PROTOCOL', 'Qwen full content changed the streamed block type');
        }
        if (block.type === 'text' || block.type === 'thinking') {
          const value = block.type === 'text' ? block.text : block.thinking;
          const streamed = state.blocks.get(index)?.value ?? '';
          if (typeof value !== 'string' || !value.startsWith(streamed)) throw fault('PROTOCOL', 'Qwen full content differs from streamed content');
          await this.emit(active, block.type === 'text' ? 'onText' : 'onReasoning', value.slice(streamed.length));
        } else if (block.type === 'tool_use') {
          if (!nonempty(block.id) || !nonempty(block.name) || !record(block.input) ||
              JSON.stringify(block.input).length > 200000 || active.toolIds.has(block.id) || this.retiredTools.has(block.id)) throw fault('PROTOCOL', 'Invalid or reused Qwen tool call');
          active.toolIds.add(block.id);
          active.tools.set(block.id, block);
          await this.emit(active, 'onToolStart', { callId: block.id, name: block.name, arguments: block.input });
        } else throw fault('UNSUPPORTED_CONTENT', 'Unsupported Qwen assistant content');
      }
      state.complete = true;
      return;
    }
    if (message.type === 'user') {
      if (typeof message.message?.content === 'string') {
        if (message.message.content !== active.text) throw fault('UNSOLICITED_EVENT', 'Qwen replayed an unrelated user prompt');
        return;
      }
      if (!Array.isArray(message.message?.content)) throw fault('PROTOCOL', 'Invalid Qwen user content');
      for (const block of message.message.content) {
        if (block?.type !== 'tool_result') throw fault('UNSUPPORTED_CONTENT', 'Unsupported Qwen user content');
        if (this.retiredTools.has(block.tool_use_id)) continue;
        if (!active.tools.has(block.tool_use_id)) throw fault('PROTOCOL', 'Qwen tool result has no active tool call');
        if (block.is_error !== undefined && typeof block.is_error !== 'boolean') throw fault('PROTOCOL', 'Invalid Qwen tool result status');
        const output = block.content === undefined ? '' : toolText(block.content);
        active.tools.delete(block.tool_use_id);
        await this.emit(active, 'onToolResult', { callId: block.tool_use_id, output, isError: block.is_error === true });
      }
      return;
    }
    throw fault('UNSUPPORTED_CONTENT', `Unsupported Qwen event type: ${String(message.type)}`);
  }

  async run(callbacks) {
    this.check();
    if (this.active || this.starting) throw fault('BUSY', 'Qwen Session already has an active turn');
    callbacks.signal?.throwIfAborted();
    if (typeof callbacks.text !== 'string' || !callbacks.text.trim()) throw fault('INPUT', 'A nonempty Qwen prompt is required');
    this.starting = true;
    let active;
    const abort = () => { void this.cancel().catch(error => this.fail(error)); };
    try {
      if (callbacks.selection?.model !== this.model) {
        await bounded(this.query.setModel(callbacks.selection.model), this.timeoutMs, 'Qwen turn model');
        const catalog = await this.catalog();
        if (catalog.currentModel !== callbacks.selection.model) throw fault('MODEL_UNCONFIRMED', 'Qwen model selection is unconfirmed');
        this.model = catalog.currentModel;
      }
      this.check();
      callbacks.signal?.throwIfAborted();
      active = {
        callbacks, text: callbacks.text, done: deferred(), lifetime: new AbortController(),
        pending: new Set(), tools: new Map(), toolIds: new Set(), messages: new Map(), characters: 0,
        settled: false, cancelRequested: false,
      };
      this.active = active;
      callbacks.signal?.addEventListener('abort', abort, { once: true });
      this.input.push({ type: 'user', uuid: randomUUID(), session_id: this.nativeSessionId,
        message: { role: 'user', content: callbacks.text }, parent_tool_use_id: null });
      this.starting = false;
      return await active.done.promise;
    } catch (error) {
      this.fail(error);
      throw error;
    } finally {
      this.starting = false;
      callbacks.signal?.removeEventListener('abort', abort);
      if (active) {
        active.lifetime.abort(fault('TURN_ENDED', 'Qwen run ended'));
        await Promise.allSettled([...active.pending]);
      }
    }
  }

  cancel() {
    const active = this.active;
    if (!active) return Promise.resolve();
    if (active.cancellation) return active.cancellation;
    active.cancelRequested = true;
    active.lifetime.abort(fault('CANCEL_REQUESTED', 'Qwen interruption requested'));
    active.cancellation = (async () => {
      try {
        await bounded(this.query.interrupt(), this.timeoutMs, 'Qwen interrupt ACK');
        // An ACK, aborted signal, process close or late event cannot invent cancelled.
        return await bounded(active.done.promise, this.timeoutMs, 'Qwen interrupt result');
      } catch (error) { this.fail(error); throw error; }
    })();
    return active.cancellation;
  }

  close() {
    if (this.closing) return this.closing;
    this.closed = true;
    const error = this.failure ?? fault('CLOSED_WITHOUT_RESULT', 'Qwen closed without a native terminal result');
    this.identity.reject(error);
    this.active?.lifetime.abort(error);
    this.active?.done.reject(error);
    this.incoming?.stop(error);
    this.input.close();
    this.closing = (async () => {
      this.abort.abort(error);
      if (this.query) await bounded(this.query.close(), this.timeoutMs, 'Qwen SDK close');
      if (this.process) await this.process.wait(this.timeoutMs);
      if (this.consume) await bounded(this.consume, this.timeoutMs, 'Qwen event drain');
      await Promise.allSettled([...(this.active?.pending ?? [])]);
      await this.incoming?.drain();
    })();
    return this.closing;
  }
}

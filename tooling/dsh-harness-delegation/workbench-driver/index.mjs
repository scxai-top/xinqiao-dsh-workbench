/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { randomUUID } from 'node:crypto';
import { AgentModel, agentEvents, modelSelectionProjectionDefinition } from '@deepseek-ai/dsh-agent';
import { createScope } from '@deepseek-ai/dsh-scope';
import { AssistantStreamAccumulator, createAssistantMessage, createUserMessage } from '@deepseek-ai/dsh-llm';
import { interruptedTurnClosers } from '@deepseek-ai/dsh-session';
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { WorkbenchInbox } from './inbox.mjs';
import { createWorkbenchInteractionHandler } from './interactions.mjs';
import { checkBackend, driverError, inputText } from './protocol.mjs';
import { nativeSessionUsage } from './native-usage.mjs';
import { assertLivePreflightState, backendModelState, externalAgentOptions, trustedPreflightContext } from './preflight.mjs';
import { createIdleLifecycle } from './idle-lifecycle.mjs';
import { validNativeImportId } from '../session-import-id.mjs';

export const DRIVER_SERVICES = ['agents', 'approval', 'sessions', 'sessionPersistence', 'sessionProjections', 'storageDomain', 'userQuestions'];
const referenceSpec = backendId => defineDomain({ name: `local_harness_driver_${backendId.replaceAll('-', '_')}`, version: 1, tables: {
  sessions: domainTable(z.object({
    backendId: z.string(), reference: z.string(), cwd: z.string(),
    permission: z.enum(['read-only', 'workspace-write']).optional(),
    state: z.enum(['ready', 'running', 'unknown']),
  })),
} });

class WorkbenchAgent {
  constructor(ctx, session, backend, definition, record, records, options, selection, history, openingSelection, modelContext, defaults) {
    this.id = session.id;
    this.session = session;
    this.options = externalAgentOptions(options, defaults);
    this.scope = createScope(ctx, this);
    this.ctx = this.scope.ctx;
    this.events = agentEvents(this.ctx, this);
    const model = new AgentModel(selection.readerFor(session), session, this.options);
    // Keep backend-specific selection fields that DSH's generic projection may omit.
    let currentSelection = openingSelection ?? model.current();
    this.model = { current: () => currentSelection && { ...currentSelection }, select: value => {
      this.assertAvailable();
      backendModelState(definition, this.modelContext()).validateSelection(value);
      model.select(value);
      currentSelection = { ...value };
      this.lastActivityAt = Date.now();
    } };
    this.definition = definition;
    this.modelContext = () => Object.freeze({ ...modelContext, reference: this.record.reference,
      ...(this.record.permission ? { storedPermission: this.record.permission } : {}) });
    const llm = ctx.get?.('llm');
    this.fileRequestText = typeof llm?.fileRequestText === 'function' ? llm.fileRequestText.bind(llm) : undefined;
    this.inbox = new WorkbenchInbox(this, history, this.fileRequestText);
    this.backend = backend;
    this.record = record;
    this.records = records;
    const workbench = ctx.get?.('localHarnessWorkbench');
    this.usageRecorder = typeof workbench?.recordUsage === 'function'
      ? workbench.recordUsage.bind(workbench)
      : null;
    this.fileChangeRecorder = typeof workbench?.recordFileChange === 'function'
      ? workbench.recordFileChange.bind(workbench)
      : null;
    this.fileChangeTurnRecorder = typeof workbench?.recordFileChangeTurn === 'function'
      ? workbench.recordFileChangeTurn.bind(workbench)
      : null;
    this.status = 'idle';
    this.lastTurn = ctx.agents.turnBoundaryOf(session).lastTurn;
    this.revision = 0;
    this.activity = undefined;
    this.abort = undefined;
    this.cancellation = undefined;
    this.disposed = false;
    this.closing = false;
    this.blocked = undefined;
    this.wakeRequested = false;
    this.steerRequested = false;
    this.lastActivityAt = Date.now();
  }
  assertAvailable() {
    if (this.disposed || this.closing) throw driverError('WORKBENCH_DISPOSED', 'This Agent is closing');
    if (this.blocked) throw this.blocked;
  }
  send(input, target = 'next-turn', wakeup = true) {
    this.assertAvailable();
    this.lastActivityAt = Date.now();
    inputText(input, this.fileRequestText);
    this.inbox.append(target, input);
    if (wakeup) this.wake();
  }
  followup(input) { this.send(input, 'next-turn', true); }
  steer(input) {
    this.assertAvailable();
    inputText(input, this.fileRequestText);
    if (this.steerRequested) {
      throw driverError('WORKBENCH_STEER_PENDING', 'This Agent is already changing direction');
    }
    if (this.status === 'running' && this.abort && !this.abort.signal.aborted) {
      this.inbox.prepend('next-turn', input);
      this.steerRequested = true;
      this.wakeRequested = true;
      this.abort.abort({ kind: 'user' });
      this.cancellation = Promise.resolve().then(() => this.backend.cancel());
      void this.cancellation.catch(() => {});
      return;
    }
    this.send(input, 'next-step', true);
  }
  inject(input) { this.send(input, 'next-step', false); }
  cancel(cause = { kind: 'user' }, { keepInbox = false } = {}) {
    if (this.disposed) return;
    this.steerRequested = false;
    if (!keepInbox && !this.closing && !this.blocked) this.inbox.clear();
    this.wakeRequested = false;
    if (!this.abort) return;
    this.abort.abort(cause);
    this.cancellation = Promise.resolve().then(() => this.backend.cancel());
    void this.cancellation.catch(() => {});
  }
  async whenIdle() {
    while (this.activity) await this.activity;
  }
  async runMaintenance(task) {
    this.assertAvailable();
    this.lastActivityAt = Date.now();
    if (this.activity) throw driverError('WORKBENCH_BUSY', 'The Agent has active work');
    this.abort = new AbortController();
    const signal = this.abort.signal;
    this.activity = Promise.resolve().then(() => task(signal));
    try { return await this.activity; }
    finally {
      this.lastActivityAt = Date.now();
      this.activity = undefined;
      this.abort = undefined;
      if (this.wakeRequested && !this.closing) this.wake();
    }
  }
  setStatus(status) {
    if (status === this.status) return;
    this.lastActivityAt = Date.now();
    this.status = status;
    this.events.emit('agent/status', { status });
  }
  wake() {
    this.assertAvailable();
    this.wakeRequested = true;
    if (this.activity) return;
    // Busy is visible before prompt admission returns, so a blank-draft switch cannot race it.
    this.setStatus('running');
    this.activity = Promise.resolve().then(() => this.ctx.agents.withInitiator(this, () => this.drain()))
      .catch(error => {
        this.blocked = error;
        this.events.emit('agent/error', { turn: this.lastTurn, step: 1, error });
      }).finally(() => {
        this.activity = undefined;
        this.abort = undefined;
        this.setStatus('idle');
        if (this.wakeRequested && this.inbox.hasPending && !this.closing && !this.blocked) this.wake();
      });
  }
  async drain() {
    while (this.wakeRequested && this.inbox.hasPending && !this.closing) {
      this.wakeRequested = false;
      this.abort = new AbortController();
      this.cancellation = undefined;
      const signal = this.abort.signal;
      const outcome = await this.runTurn(signal);
      if (outcome === 'failed' && this.steerRequested) {
        // A failed stop is not permission to execute the replacement request.
        this.steerRequested = false;
        this.wakeRequested = false;
        await this.ctx.sessions.flush(this.session);
        return;
      }
      if (this.steerRequested && signal.aborted) {
        this.steerRequested = false;
        this.wakeRequested = this.inbox.nextTurn.length > 0;
      } else if (!signal.aborted && this.inbox.nextTurn.length) {
        this.wakeRequested = true;
      }
    }
  }
  async saveState(state) {
    const updated = { ...this.record, state, reference: this.backend.reference };
    await this.records.put(this.id, updated);
    this.record = updated;
  }
  async runTurn(signal) {
    const selection = this.model.current() ?? { provider: this.record.backendId, model: this.record.backendId };
    backendModelState(this.definition, this.modelContext()).validateSelection(selection);
    const turn = ++this.lastTurn;
    const step = 1;
    let attempt;
    let totalOutputChars = 0;
    let accepting = true;
    let failure;
    let terminalFailure;
    let usageSnapshot;
    let cancelled = false;
    let dispatched = false;
    const activeTools = new Map();
    const emitFrame = (current, payload) => {
      this.lastActivityAt = Date.now();
      this.events.emit('agent/assistant-stream', {
        frame: { ...payload, attemptId: current.attemptId, revision: ++this.revision },
      });
    };
    const chunk = (current, value) => {
      const timed = current.compact.push({ time: Date.now(), chunk: value });
      emitFrame(current, { type: 'chunk', index: current.index++, ...timed });
    };
    const beginAttempt = () => {
      const current = {
        attemptId: randomUUID(),
        compact: new AssistantStreamAccumulator(),
        index: 0,
        blockIndex: 0,
        content: [],
        block: undefined,
      };
      emitFrame(current, { type: 'start', turn, step });
      return current;
    };
    const closeBlock = current => {
      if (!current.block) return;
      const { index: blockIndex, type, text } = current.block;
      const block = { type, text };
      chunk(current, { type: 'block-end', index: blockIndex, block });
      current.content.push(block);
      current.block = undefined;
    };
    const appendDelta = (type, delta) => {
      if (!delta) return;
      const current = attempt;
      if (current.block?.type !== type) {
        closeBlock(current);
        current.block = { type, index: current.blockIndex++, text: '' };
        chunk(current, { type: 'block-start', index: current.block.index, blockType: type });
      }
      current.block.text += delta;
      chunk(current, { type: type === 'reasoning' ? 'reasoning-delta' : 'text-delta', index: current.block.index, text: delta });
    };
    const appendToolBlock = (tool, args) => {
      const current = attempt;
      closeBlock(current);
      const blockIndex = current.blockIndex++;
      const block = { type: 'tool-call', id: tool.callId, name: tool.name, arguments: args };
      chunk(current, { type: 'block-start', index: blockIndex, blockType: 'tool-call' });
      chunk(current, {
        type: 'tool-call-delta', index: blockIndex, id: tool.callId, name: tool.name, argumentsDelta: args,
      });
      chunk(current, { type: 'block-end', index: blockIndex, block });
      current.content.push(block);
    };
    const finishAttempt = (reason, { interrupted = false, usage } = {}) => {
      const current = attempt ?? beginAttempt();
      closeBlock(current);
      chunk(current, { type: 'finish', reason });
      const stream = current.compact.snapshot();
      const sessionUsage = nativeSessionUsage(usage);
      const settlement = current.content.length
        ? this.session.append('assistant/message', {
          turn, step,
          message: createAssistantMessage({
            content: current.content,
            source: { provider: selection.provider, model: selection.model },
          }),
          stream,
          ...(sessionUsage ? { usage: sessionUsage } : {}),
          ...(interrupted ? { interrupted: true } : {}),
        }, { surfaceOp: 'append' })
        : this.session.append('assistant/attempt', { turn, step, stream });
      emitFrame(current, {
        type: 'end', index: current.index,
        outcome: { kind: 'committed', eventType: settlement.type, seq: settlement.seq },
      });
      attempt = undefined;
      return settlement;
    };
    const outputText = value => {
      if (typeof value === 'string') return value;
      if (Array.isArray(value)) return value.filter(item => typeof item?.text === 'string').map(item => item.text).join('');
      return '';
    };
    const finishTool = async (result, fallback = false) => {
      const callId = result?.callId;
      const tool = activeTools.get(callId);
      if (!tool) {
        if (fallback) return;
        throw driverError('WORKBENCH_TOOL_RESULT_UNMATCHED', 'Backend returned a result for an unknown tool call');
      }
      const rawOutput = outputText(result.output);
      const output = rawOutput.length > 200000 ? `${rawOutput.slice(0, 200000)}\n[Tool output truncated]` : rawOutput;
      const diffs = !result.isError && Array.isArray(result.meta?.diffs) && result.meta.diffs.length > 0 &&
        result.meta.diffs.length <= 100 && result.meta.diffs.every(diff =>
          diff && typeof diff.path === 'string' && diff.path.trim() && !/[\0\r\n]/u.test(diff.path) &&
          (diff.oldText === null || typeof diff.oldText === 'string') &&
          (diff.newText === null || typeof diff.newText === 'string') &&
          (diff.oldText !== null || diff.newText !== null) &&
          (diff.oldText?.length ?? 0) + (diff.newText?.length ?? 0) <= 200000)
        ? result.meta.diffs.map(diff => ({ path: diff.path, oldText: diff.oldText, newText: diff.newText }))
        : undefined;
      this.session.append('tool/result', {
        turn, step,
        message: {
          id: randomUUID(), role: 'tool', toolCallId: callId,
          source: { kind: 'tool', callId },
          content: output ? [{ type: 'text', text: output }] : [],
          ...(result.isError === true ? { isError: true } : {}),
        },
        ...(diffs ? { meta: { diffs } } : {}),
      }, { surfaceOp: 'append' });
      activeTools.delete(callId);
      await this.ctx.sessions.flush(this.session);
    };
    const startTool = async event => {
      if (!accepting || signal.aborted) return;
      if (!event || typeof event.callId !== 'string' || !event.callId.trim() ||
          typeof event.name !== 'string' || !event.name.trim() || activeTools.has(event.callId)) {
        throw driverError('WORKBENCH_INVALID_TOOL_CALL', 'Backend returned an invalid or duplicate tool call');
      }
      const args = typeof event.arguments === 'string' ? event.arguments : JSON.stringify(event.arguments ?? {});
      if (typeof args !== 'string' || args.length > 200000) {
        throw driverError('WORKBENCH_TOOL_ARGUMENTS_TOO_LARGE', 'Tool arguments exceed the limit');
      }
      const tool = { callId: event.callId, name: event.name };
      appendToolBlock(tool, args);
      finishAttempt({ kind: 'tool-calls' });
      this.session.append('tool/call', { turn, step, callId: tool.callId, name: tool.name, arguments: args });
      activeTools.set(tool.callId, tool);
      await this.ctx.sessions.flush(this.session);
      attempt = beginAttempt();
    };
    const interactions = createWorkbenchInteractionHandler({
      ctx: this.ctx,
      agent: this,
      signal,
      onQuestionStart: async interaction => {
        const callId = interaction.callId;
        const questions = interaction.questions.map(question => ({
          id: question.id,
          question: question.question,
          ...(question.header ? { header: question.header } : {}),
          ...(question.detail ? { detail: question.detail } : {}),
          ...(question.options ? { options: question.options } : {}),
          ...(question.multiSelect ? { multiSelect: true } : {}),
        }));
        await startTool({
          callId,
          name: 'ask_user_question',
          arguments: JSON.stringify({ questions }),
        });
        return { callId };
      },
      onQuestionResult: async result => {
        const tool = activeTools.get(result.callId);
        if (!tool) return;
        await finishTool({
          callId: result.callId,
          output: result.error ? result.error.message : JSON.stringify(result.answer),
          isError: Boolean(result.error),
        });
      },
    });
    await this.saveState('running');
    this.session.append('turn/start', { turn });
    const messages = this.inbox.claim(turn);
    this.session.append('step/start', { turn, step });
    for (const message of messages) this.session.append('user/message', message, { surfaceOp: 'append' });
    await this.ctx.sessions.flush(this.session);
    attempt = beginAttempt();
    try {
      signal.throwIfAborted();
      dispatched = true;
      const outcome = await this.backend.run({
        text: messages.map(message => inputText(message, this.fileRequestText)).join('\n\n'), turn, selection, signal,
        onText: delta => {
          if (!accepting || signal.aborted) return;
          if (typeof delta !== 'string') throw driverError('WORKBENCH_INVALID_DELTA', 'Backend text delta must be a string');
          totalOutputChars += delta.length;
          if (totalOutputChars > 2000000) throw driverError('WORKBENCH_OUTPUT_TOO_LARGE', 'Backend output exceeds the text limit');
          appendDelta('text', delta);
        },
        onReasoning: delta => {
          if (!accepting || signal.aborted) return;
          if (typeof delta !== 'string') throw driverError('WORKBENCH_INVALID_REASONING', 'Backend reasoning delta must be a string');
          totalOutputChars += delta.length;
          if (totalOutputChars > 2000000) throw driverError('WORKBENCH_OUTPUT_TOO_LARGE', 'Backend output exceeds the text limit');
          appendDelta('reasoning', delta);
        },
        onToolStart: startTool,
        onToolResult: result => finishTool(result),
        onInteraction: interactions,
        onFileChanges: event => this.fileChangeRecorder?.({
          sessionId: this.id,
          harnessId: this.record.backendId,
          turn,
          ...event,
        }).catch(() => {}),
      });
      if (outcome?.status === 'failed' && typeof outcome.error?.code === 'string' &&
          outcome.error.code && outcome.error.code !== 'UNKNOWN' &&
          typeof outcome.error.message === 'string' && outcome.error.message.trim()) {
        terminalFailure = { code: outcome.error.code, message: outcome.error.message };
      } else if (outcome?.status !== 'completed' && outcome?.status !== 'cancelled') {
        throw driverError('WORKBENCH_UNKNOWN_OUTCOME', 'Backend did not return a terminal outcome');
      }
      usageSnapshot = outcome.usage;
      cancelled = !terminalFailure && (signal.aborted || outcome.status === 'cancelled');
    } catch (error) {
      cancelled = signal.aborted && !dispatched;
      if (!cancelled) failure = error;
    } finally { accepting = false; }
    try { await this.cancellation; }
    catch (error) { cancelled = false; failure = error; }
    const failed = Boolean(failure || terminalFailure);
    const diagnostic = !failure && terminalFailure ? terminalFailure
      : { code: cancelled ? 'ABORTED' : 'UNKNOWN', message: cancelled ? 'Request cancelled' : String(failure?.message ?? 'Backend failed') };
    try {
      for (const tool of activeTools.values()) {
        await finishTool({
          callId: tool.callId,
          output: 'Tool did not return a terminal result before the Harness turn ended.',
          isError: true,
        }, true);
      }
      finishAttempt(
        cancelled ? { kind: 'aborted', failure: diagnostic } : failed
          ? { kind: 'error', failure: diagnostic }
          : { kind: 'stop' },
        { interrupted: cancelled || failed, usage: usageSnapshot },
      );
      this.session.append('step/end', { turn, step });
      this.session.append('turn/end', { turn, reason: cancelled ? { kind: 'aborted', reason: signal.reason ?? { kind: 'user' } } : failed ? { kind: 'error', error: diagnostic } : { kind: 'completed' } });
      await this.ctx.sessions.flush(this.session);
      await this.fileChangeTurnRecorder?.({
        sessionId: this.id,
        harnessId: this.record.backendId,
        turn,
        status: cancelled ? 'cancelled' : failed ? 'failed' : 'completed',
      }).catch(() => {});
      if (!failed && !cancelled && usageSnapshot && this.usageRecorder) {
        await this.usageRecorder({ sessionId: this.id, harnessId: this.record.backendId, turn, usage: usageSnapshot }).catch(() => {});
      }
      await this.saveState(failure ? 'unknown' : 'ready');
    } catch (error) {
      await this.fileChangeTurnRecorder?.({
        sessionId: this.id,
        harnessId: this.record.backendId,
        turn,
        status: 'failed',
      }).catch(() => {});
      if (attempt) {
        emitFrame(attempt, { type: 'end', index: attempt.index, outcome: { kind: 'abandoned' } });
        attempt = undefined;
      }
      throw error;
    }
    if (failure) throw failure;
    if (terminalFailure) {
      this.events.emit('agent/error', { turn, step, error: driverError(terminalFailure.code, terminalFailure.message) });
      return 'failed';
    }
    return cancelled ? 'cancelled' : 'completed';
  }
}

function appendImportedHistory(session, history, selection) {
  let turn = 0;
  let open = false;
  const closeTurn = () => {
    if (!open) return;
    session.append('step/end', { turn, step: 1 });
    session.append('turn/end', { turn, reason: { kind: 'completed' } });
    open = false;
  };
  for (const item of history) {
    if (item.role === 'user') {
      closeTurn();
      turn += 1;
      open = true;
      session.append('turn/start', { turn });
      session.append('step/start', { turn, step: 1 });
      session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: item.text }],
        source: { kind: 'user' },
      }), { surfaceOp: 'append' });
      continue;
    }
    if (!open || item.role !== 'assistant') continue;
    session.append('assistant/message', {
      turn,
      step: 1,
      message: createAssistantMessage({
        content: [{ type: 'text', text: item.text }],
        source: { provider: selection.provider, model: selection.model },
      }),
      stream: [],
    }, { surfaceOp: 'append' });
  }
  closeTurn();
}

/**
 * Backend contract: id, open({ sessionId, cwd, reference?, signal }) ->
 * { reference: string, run({ text, turn, selection, signal, onText }) -> { status }, cancel(), close() }.
 * Open must not execute a user task. A supplied reference must reopen that exact session.
 */
export async function createWorkbenchAgentFactory(ctx, { backend }) {
  checkBackend(backend);
  const domain = await ctx.storageDomain.open(referenceSpec(backend.id));
  const records = domain.table('sessions');
  let selection;
  try { selection = await ctx.sessionProjections.register(modelSelectionProjectionDefinition); }
  catch (error) { await domain.close(); throw error; }
  const handles = new Set();
  const inspected = new WeakMap();
  const loading = new Set();
  const lifetime = new AbortController();
  let stopped = false;
  let disposal;
  const inspect = async ({ session, signal, phase }) => {
    if (stopped) throw driverError('WORKBENCH_FACTORY_CLOSED', 'Workbench factory is closing');
    const combined = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
    combined.throwIfAborted();
    const live = ctx.agents.get(session?.id), published = ctx.sessions.get(session?.id);
    if (live || published) {
      const owner = [...handles].find(handle => handle.published && handle.agent === live &&
        handle.agent?.session === session && published === session);
      if (!owner || phase !== undefined && phase !== 'describe') {
        throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Inspection does not own this exact live Session');
      }
      owner.agent.assertAvailable();
      assertLivePreflightState(backend.id, records, owner.agent);
      // Catalog/selection were established by this owner. Native preflight may
      // load a writer, so neither idle nor active live reads reopen it.
      return Object.freeze({ sessionId: session.id, cwd: session.header.cwd, session, phase: 'describe',
        reference: owner.agent.record.reference,
        ...(owner.agent.record.permission ? { storedPermission: owner.agent.record.permission } : {}) });
    }
    inspected.delete(session);
    const context = trustedPreflightContext(backend.id, records, { session, signal: combined, phase });
    await backend.preflight?.(context);
    combined.throwIfAborted();
    inspected.set(session, context);
    return context;
  };
  const modelContext = session => {
    const live = ctx.agents.get(session?.id), published = ctx.sessions.get(session?.id);
    if (live || published) {
      const owner = [...handles].find(handle => handle.published && handle.agent === live &&
        handle.agent?.session === session && published === session);
      if (!owner) throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Model state does not own this exact live Session');
      owner.agent.assertAvailable();
      assertLivePreflightState(backend.id, records, owner.agent);
      return owner.agent.modelContext();
    }
    const previous = inspected.get(session);
    if (!previous) throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Model state requires this factory to inspect the exact prepared Session');
    const current = trustedPreflightContext(backend.id, records, { session, phase: previous.phase });
    if (current.reference !== previous.reference || current.storedPermission !== previous.storedPermission) {
      throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'The saved native identity changed after model inspection');
    }
    return current;
  };

  const construct = async (ownerCtx, options, resume) => {
    if (stopped) throw driverError('WORKBENCH_FACTORY_CLOSED', 'Workbench factory is closing');
    const id = resume ? options.resumeSessionId : options.sessionId;
    if (options.parentAgent || options.seed?.length || options.meta?.isSeeded || options.meta?.origin === 'subagent') throw driverError('WORKBENCH_UNSUPPORTED_FORK', 'Forks and subagents are not supported by this driver');
    const workbenchImport = resume ? undefined : options.workbenchImport;
    if (workbenchImport && (workbenchImport.harnessId !== backend.id ||
        workbenchImport.nativeRef?.harnessId !== backend.id ||
        workbenchImport.nativeRef.formatVersion !== 1 ||
        !validNativeImportId(backend.id, workbenchImport.nativeRef.nativeSessionId) ||
        !Array.isArray(workbenchImport.history) || !workbenchImport.history.length ||
        workbenchImport.history.some(item => !item || !['user', 'assistant'].includes(item.role) ||
          typeof item.text !== 'string' || !item.text.trim()))) {
      throw driverError('WORKBENCH_IMPORT_INVALID', 'The trusted Session import payload is invalid');
    }
    let writer;
    let remote;
    let agent;
    let detachSession;
    let detachAgent;
    let stopOwner;
    let closing;
    const abort = new AbortController();
    const signal = options.signal ? AbortSignal.any([options.signal, abort.signal]) : abort.signal;
    let finishLoading;
    const loaded = new Promise(resolve => { finishLoading = resolve; });
    const handle = { get agent() { return agent; }, dispose: () => closing ??= (async () => {
      abort.abort({ kind: 'disposed' });
      if (agent) { agent.closing = true; agent.cancel({ kind: 'disposed' }, { keepInbox: true }); }
      await loaded;
      const errors = [];
      for (const cleanup of [() => agent?.whenIdle(), () => agent?.scope.dispose(), () => remote?.close(), () => writer?.close(), () => detachAgent?.(), () => detachSession?.()]) {
        try { await cleanup(); } catch (error) { errors.push(error); }
      }
      if (agent) agent.disposed = true;
      handles.delete(handle);
      if (errors.length) throw new AggregateError(errors, 'Workbench Agent teardown failed');
    })() };
    handles.add(handle);
    stopOwner = ownerCtx.effect(() => handle.dispose);
    try {
      signal.throwIfAborted();
      let session;
      let history = [];
      if (resume) {
        writer = await ctx.sessionPersistence.open(id, 'write', { signal });
        const read = await writer.read();
        const closers = interruptedTurnClosers(read.events);
        if (closers.length) await writer.append(closers);
        history = [...read.events, ...closers];
        session = ctx.sessions.prepare(id, { seed: history, eventState: read.eventState,
          meta: structuredClone(writer.header), inheritedEventCount: writer.inheritedEventCount });
        // Restore may add a public recovery marker; constructor events never use the live event feed.
        const preparedSuffix = session.snapshotEvents(history.length);
        if (preparedSuffix.length) await writer.append(preparedSuffix);
      } else {
        session = ctx.sessions.prepare(id, { meta: options.meta });
        writer = await ctx.sessionPersistence.create(session.header, { signal });
      }
      const cwd = session.header.cwd;
      if (typeof cwd !== 'string') throw driverError('WORKBENCH_CWD_REQUIRED', 'Workbench Session requires a cwd');
      const previous = records.get(id);
      if (previous && (previous.backendId !== backend.id || previous.cwd !== cwd)) throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Stored backend identity differs from the selected backend');
      if (previous && workbenchImport) throw driverError('WORKBENCH_IMPORT_ALREADY_STARTED', 'This DSH Session already has a native Harness reference');
      if (previous?.state === 'running' || previous?.state === 'unknown') throw driverError('WORKBENCH_RECONCILIATION_REQUIRED', 'An interrupted external operation needs reconciliation before another prompt');
      if (!previous && history.some(event => event.type === 'turn/start')) throw driverError('WORKBENCH_REFERENCE_MISSING', 'A nonempty external Session has no backend reference');
      const context = Object.freeze(await inspect({ session, signal, phase: resume ? 'resume' : 'create' }));
      const state = backendModelState(backend, context);
      const projectedSelection = new AgentModel(selection.readerFor(session), session,
        externalAgentOptions(options.agentOptions, state.defaultSelection)).current();
      // DSH's generic projection omits fields such as Fast. Preserve confirmed
      // target defaults only for that same model; the trusted sidecar wins below.
      let openingSelection = projectedSelection;
      if (state.scoped) {
        const sameProvider = projectedSelection?.provider === state.defaultSelection?.provider;
        if (!previous && !sameProvider) openingSelection = state.defaultSelection;
        else if (sameProvider && projectedSelection?.model === state.defaultSelection?.model) {
          openingSelection = { ...state.defaultSelection, ...projectedSelection };
        }
      }
      const selectedModel = options.workbenchSelection === undefined
        ? openingSelection
        : { ...options.workbenchSelection };
      if (state.scoped || selectedModel !== undefined) state.validateSelection(selectedModel);
      remote = await backend.open({ sessionId: id, cwd, session, selection: selectedModel,
        ...(previous?.permission ? { storedPermission: previous.permission } : {}),
        ...(previous ? { reference: previous.reference } : {}),
        ...(workbenchImport ? { importReference: workbenchImport.nativeRef } : {}),
        signal });
      if (typeof remote?.reference !== 'string' || !remote.reference || ['run', 'cancel', 'close'].some(key => typeof remote[key] !== 'function')) throw new TypeError('Invalid Workbench backend handle');
      if (previous && previous.reference !== remote.reference) throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Backend reopened a different session');
      if (remote.permission !== undefined && !['read-only', 'workspace-write'].includes(remote.permission)) throw new TypeError('Invalid Workbench backend permission');
      if (previous?.permission === 'read-only' && remote.permission === 'workspace-write') {
        throw driverError('WORKBENCH_PERMISSION_WIDENING', 'A restored Session cannot receive broader permissions');
      }
      const record = previous
        ? { ...previous, ...(remote.permission ? { permission: remote.permission } : {}) }
        : { backendId: backend.id, reference: remote.reference, cwd, state: 'ready', ...(remote.permission ? { permission: remote.permission } : {}) };
      if (!previous || record.permission !== previous.permission) await records.put(id, record);
      signal.throwIfAborted();
      agent = new WorkbenchAgent(ctx, session, remote, backend, record, records, options.agentOptions ?? {}, selection, history, selectedModel, context, state.defaultSelection);
      detachSession = agent.ctx.sessions.enter(session);
      agent.ctx.sessions.announce(session);
      if (workbenchImport) {
        appendImportedHistory(session, workbenchImport.history, selectedModel);
        agent.lastTurn = ctx.agents.turnBoundaryOf(session).lastTurn;
      }
      const commit = await agent.runMaintenance(() => options.setup?.(agent.ctx, agent));
      signal.throwIfAborted();
      commit?.commit();
      detachAgent = ctx.agents.enter(agent, options.parentAgent);
      await ctx.agents.announce(agent, resume ? 'resume' : 'startup', signal);
      await agent.ctx.sessions.flush(session);
      signal.throwIfAborted();
      handle.published = true;
      const idle = createIdleLifecycle({
        agent,
        owned: () => handle.published && ctx.agents.get(id) === agent && ctx.sessions.get(id) === session,
        persisted: () => records.get(id),
        background: () => remote.hasBackgroundWork?.() ?? false,
        subagents: () => {
          const live = ctx.agents.list();
          return live.some(other => {
            if (other === agent) return false;
            let parent = other.session.header.parentSession;
            const seen = new Set();
            while (parent && !seen.has(parent)) {
              if (parent === id) return true;
              seen.add(parent);
              parent = live.find(item => item.id === parent)?.session.header.parentSession;
            }
            return typeof ctx.agents.isOwnedBy === 'function' &&
              (ctx.agents.isOwnedBy(id, other) || ctx.agents.isOwnedBy(other.id, agent));
          });
        },
        flush: async () => {
          if (await ctx.sessions.flush(session) !== true)
            throw driverError('WORKBENCH_DURABILITY_UNAVAILABLE', 'Idle release requires confirmed durable history');
        },
        closeNative: () => remote.close(),
        closeWriter: () => writer.close(),
        drain: () => agent.scope.dispose(),
        retire: () => {
          detachAgent();
          detachSession();
          agent.disposed = true;
          handles.delete(handle);
          // Owner-context disposal must not cancel or close the released writer twice.
          closing = Promise.resolve();
        },
      });
      return { agent, lifecycle: idle.lifecycle, async releaseIdle() {
        await idle.releaseIdle();
        await stopOwner();
      }, async dispose() { await handle.dispose(); await stopOwner(); } };
    } catch (error) {
      finishLoading();
      await handle.dispose();
      await stopOwner();
      throw error;
    } finally { finishLoading(); }
  };
  const start = (ownerCtx, options, resume) => {
    const pending = construct(ownerCtx, options, resume);
    loading.add(pending);
    void pending.then(() => loading.delete(pending), () => loading.delete(pending));
    return pending;
  };
  return {
    ...(typeof backend.modelState !== 'function' ? {} : { modelState: ({ session }) => {
      if (stopped) throw driverError('WORKBENCH_FACTORY_CLOSED', 'Workbench factory is closing');
      const context = modelContext(session);
      const state = backendModelState(backend, context);
      return { models: state.models, defaultSelection: state.defaultSelection,
        validateSelection: value => backendModelState(backend, modelContext(session)).validateSelection(value) };
    } }),
    preflight: input => {
      const pending = inspect(input);
      loading.add(pending);
      void pending.then(() => loading.delete(pending), () => loading.delete(pending));
      // Do not expose the private context to callers or public DTOs.
      return pending.then(() => undefined);
    },
    createAgent: (ownerCtx, options) => start(ownerCtx, options, false),
    resume: (ownerCtx, options) => start(ownerCtx, options, true),
    dispose: () => disposal ??= (async () => {
      stopped = true;
      lifetime.abort({ kind: 'disposed' });
      const results = await Promise.allSettled([...handles].map(handle => handle.dispose()));
      await Promise.allSettled([...loading]);
      await selection.dispose();
      await domain.close();
      const errors = results.filter(result => result.status === 'rejected').map(result => result.reason);
      if (errors.length) throw new AggregateError(errors, 'Workbench factory teardown failed');
    })(),
  };
}

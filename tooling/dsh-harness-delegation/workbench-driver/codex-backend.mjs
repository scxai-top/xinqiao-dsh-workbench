/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from './protocol.mjs';
import { CodexUsageCapture } from './native-usage.mjs';
import { validNativeImportId } from '../session-import-id.mjs';

const emptyCatalog = { groups: [], failures: [] };

function modelRow(model) {
  const id = model.model;
  const efforts = Array.isArray(model.supportedReasoningEfforts)
    ? model.supportedReasoningEfforts.filter(item => typeof item?.reasoningEffort === 'string')
      .map(item => ({ id: item.reasoningEffort, name: item.reasoningEffort }))
    : [];
  return {
    id,
    name: typeof model.displayName === 'string' && model.displayName ? model.displayName : id,
    available: model.available !== false,
    ...(Array.isArray(model.serviceTiers) && model.serviceTiers.some(item => item?.id === 'priority')
      ? { fastServiceTier: 'priority' } : {}),
    ...(efforts.length ? { reasoning: {
      efforts,
      ...(typeof model.defaultReasoningEffort === 'string' ? { defaultEffort: model.defaultReasoningEffort } : {}),
    } } : {}),
  };
}

function codexToolStart(item) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) return null;
  if (item.type === 'commandExecution' && typeof item.command === 'string') {
    return {
      callId: item.id,
      name: 'commandExecution',
      arguments: { command: item.command, ...(typeof item.cwd === 'string' ? { cwd: item.cwd } : {}) },
    };
  }
  if (item.type === 'mcpToolCall' && typeof item.toolName === 'string') {
    return {
      callId: item.id,
      name: typeof item.serverName === 'string' ? `${item.serverName}.${item.toolName}` : item.toolName,
      arguments: item.arguments ?? {},
    };
  }
  return null;
}

function codexFileChangeStatus(status) {
  if (status === 'completed' || status === 'succeeded') return 'completed';
  if (status === 'failed' || status === 'errored') return 'failed';
  if (status === 'cancelled' || status === 'canceled' || status === 'interrupted') return 'cancelled';
  return 'inProgress';
}

function codexFileChanges(item) {
  if (!Array.isArray(item?.changes)) return [];
  return item.changes.map(change => ({
    path: change?.path,
    kind: change?.kind,
    diff: change?.diff,
  }))
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function interactionText(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function abortable(promise, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

function projectCodexQuestionRequest(data) {
  if (!isRecord(data) || !Array.isArray(data.questions) || data.questions.length === 0 ||
      data.questions.length > 20) {
    throw driverError('WORKBENCH_INVALID_INTERACTION', 'Codex returned an invalid user-question request');
  }
  const ids = new Set();
  const questions = data.questions.map(question => {
    if (!isRecord(question) || typeof question.id !== 'string' || !question.id.trim() ||
        ids.has(question.id) || typeof question.question !== 'string' || !question.question.trim()) {
      throw driverError('WORKBENCH_INVALID_INTERACTION', 'Codex returned an invalid or duplicate question');
    }
    ids.add(question.id);
    const freeText = question.options == null;
    const options = freeText ? [] : question.options;
    if (!Array.isArray(options) || (!freeText && options.length === 0) || options.length > 100) {
      throw driverError('WORKBENCH_INVALID_INTERACTION', 'Codex returned invalid question options');
    }
    const labels = new Set();
    const normalizedOptions = options.map(option => {
      if (!isRecord(option) || typeof option.label !== 'string' || !option.label.trim() ||
          labels.has(option.label)) {
        throw driverError('WORKBENCH_INVALID_INTERACTION', 'Codex returned an invalid or duplicate option');
      }
      labels.add(option.label);
      return {
        label: option.label,
        ...(typeof option.description === 'string' && option.description
          ? { description: option.description } : {}),
      };
    });
    return {
      id: question.id,
      question: question.question,
      ...(freeText ? {} : { options: normalizedOptions }),
      multiple: question.isMultiple === true || question.multiple === true || question.multiSelect === true,
      allowOther: freeText || question.isOther === true,
      secret: question.isSecret === true,
      optional: question.optional === true,
    };
  });
  return {
    kind: 'questions',
    requestId: String(data.requestId),
    title: interactionText(data.title, 'Codex question'),
    callId: typeof data.itemId === 'string' ? data.itemId : undefined,
    ...(Number.isFinite(data.autoResolutionMs) && data.autoResolutionMs >= 0
      ? { expiresAt: new Date(Date.now() + data.autoResolutionMs).toISOString() } : {}),
    questions,
  };
}

function validateQuestionResponse(request, response) {
  if (!isRecord(response) || !isRecord(response.answers)) {
    throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', 'The question response has no answers object');
  }
  if (Object.keys(response).some(key => !['answers', 'cancelled'].includes(key)) ||
      (response.cancelled !== undefined && typeof response.cancelled !== 'boolean')) {
    throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', 'The question response contains invalid fields');
  }
  if (response.cancelled === true) {
    if (Object.keys(response.answers).length !== 0) {
      throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', 'A cancelled question cannot contain answers');
    }
    return { answers: {} };
  }
  const expected = new Set(request.questions.map(question => question.id));
  const entries = Object.entries(response.answers);
  if (entries.length !== expected.size || entries.some(([id]) => !expected.has(id))) {
    throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', 'The question response does not match the pending questions');
  }
  const answers = {};
  for (const [id, values] of entries) {
    const question = request.questions.find(item => item.id === id);
    if (!Array.isArray(values) || !values.every(value => typeof value === 'string') ||
        new Set(values).size !== values.length ||
        values.length > (question.multiple ? 100 : 1) ||
        (!question.optional && values.length === 0)) {
      throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', `The response for question ${id} is invalid`);
    }
    const declared = new Set((question.options ?? []).map(option => option.label));
    if (!question.allowOther && values.some(value => !declared.has(value))) {
      throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', `The response for question ${id} contains an undeclared option`);
    }
    Object.defineProperty(answers, id, { value: { answers: [...values] }, enumerable: true });
  }
  return { answers };
}

function codexInteraction(data) {
  if (!isRecord(data) || (typeof data.requestId !== 'string' && typeof data.requestId !== 'number') ||
      !String(data.requestId)) {
    throw driverError('WORKBENCH_INVALID_INTERACTION', 'Codex returned an interaction without a valid request id');
  }
  const requestId = String(data.requestId);
  const method = data.method;
  if (method === 'item/tool/requestUserInput') {
    return { request: projectCodexQuestionRequest({ ...data.params, requestId }), fallback: { answers: {} } };
  }
  if (method === 'item/commandExecution/requestApproval' ||
      method === 'item/fileChange/requestApproval') {
    const params = isRecord(data.params) ? data.params : {};
    const command = typeof params.command === 'string' ? params.command : undefined;
    const path = typeof params.path === 'string' ? params.path : undefined;
    const detail = [interactionText(params.reason), command, path].filter(Boolean).join('\n') ||
      (typeof params.cwd === 'string' ? params.cwd : undefined);
    return {
      request: {
        kind: 'approval',
        requestId,
        title: interactionText(params.title,
          method === 'item/fileChange/requestApproval' ? 'Approve file changes' : 'Approve command execution'),
        ...(detail ? { detail } : {}),
        toolName: method === 'item/fileChange/requestApproval' ? 'fileChange' : 'commandExecution',
        ...(typeof params.itemId === 'string' ? { callId: params.itemId } : {}),
      },
      fallback: { decision: 'decline' },
    };
  }
  return null;
}

function codexResponse(request, response) {
  if (request.kind === 'approval') {
    if (!isRecord(response) || Object.keys(response).length !== 1 || !['allow', 'deny'].includes(response.decision)) {
      throw driverError('WORKBENCH_INVALID_INTERACTION_RESPONSE', 'The approval response must explicitly allow or deny');
    }
    return { decision: response.decision === 'allow' ? 'accept' : 'decline' };
  }
  if (request.kind === 'questions') return validateQuestionResponse(request, response);
  throw driverError('WORKBENCH_INVALID_INTERACTION', 'Unsupported Codex interaction kind');
}

export function createCodexWorkbenchBackend({ backend, permissionFor, sessionImport, approvalPolicy = 'on-request' }) {
  if (backend?.id !== 'codex' || typeof backend.listModels !== 'function' ||
      typeof backend.create !== 'function' || typeof backend.resume !== 'function' ||
      typeof permissionFor !== 'function' || !['never', 'on-request'].includes(approvalPolicy)) {
    throw new TypeError('Codex Workbench requires the native Codex backend, permission resolver, and approval policy');
  }

  const models = emptyCatalog;
  const defaultSelection = {};
  let catalogCache;
  let catalogPending;
  const refreshCatalog = async cwd => {
    const listed = await backend.listModels({ cwd });
    const rows = listed.filter(model => typeof model?.model === 'string' && model.model)
      .map(modelRow).filter(model => model.available);
    if (!rows.length) throw driverError('WORKBENCH_MODEL_UNAVAILABLE', 'Codex did not report any available models');
    models.groups.splice(0, models.groups.length, { id: 'codex', name: 'Codex', models: rows });
    const preferred = listed.find(model => model.isDefault === true && rows.some(row => row.id === model.model)) ?? listed.find(model => rows.some(row => row.id === model.model));
    const selectedModel = preferred?.model ?? rows[0].id;
    const selectedRow = rows.find(row => row.id === selectedModel);
    for (const key of Object.keys(defaultSelection)) delete defaultSelection[key];
    Object.assign(defaultSelection, { provider: 'codex', model: selectedModel, serviceTier: null },
      selectedRow?.reasoning?.defaultEffort ? { reasoningEffort: selectedRow.reasoning.defaultEffort } : {});
  };
  const backendAdapter = {
    id: 'codex',
    ...(sessionImport ? { sessionImport } : {}),
    models,
    defaultSelection,
    validateSelection(selection) {
      const model = models.groups.flatMap(group => group.models).find(item => item.id === selection?.model);
      if (selection?.provider !== 'codex' || !model || model.available === false ||
          selection.reasoningEffort !== undefined && !model.reasoning?.efforts.some(item => item.id === selection.reasoningEffort) ||
          selection.serviceTier !== undefined && selection.serviceTier !== null && selection.serviceTier !== model.fastServiceTier) {
        throw driverError('WORKBENCH_MODEL_UNAVAILABLE', 'The selected Codex model is unavailable');
      }
    },
    async preflight({ cwd }) {
      if (typeof cwd !== 'string' || !cwd) throw driverError('WORKBENCH_CWD_REQUIRED', 'Codex model discovery requires a Session working directory');
      if (catalogCache && Date.now() - catalogCache.time < 30000) return;
      if (catalogPending) return catalogPending;
      catalogPending = refreshCatalog(cwd).then(() => { catalogCache = { time: Date.now() }; })
        .finally(() => { catalogPending = undefined; });
      return catalogPending;
    },
    async open({ cwd, reference, importReference, storedPermission, session, selection, signal }) {
      signal?.throwIfAborted();
      const permission = permissionFor(session);
      if (permission !== 'read-only' && permission !== 'workspace-write') {
        throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'The Session permission cannot be represented by Codex');
      }
      if (reference && storedPermission === 'read-only' && permission === 'workspace-write') {
        throw driverError('WORKBENCH_PERMISSION_WIDENING', 'A restored Codex Session cannot receive broader permissions');
      }
      if (importReference !== undefined && (importReference?.harnessId !== 'codex' ||
          importReference.formatVersion !== 1 || !validNativeImportId('codex', importReference.nativeSessionId))) {
        throw driverError('WORKBENCH_IMPORT_INVALID', 'The imported Codex reference is invalid');
      }
      if (importReference !== undefined) backendAdapter.validateSelection(selection);
      if (reference && importReference && reference !== importReference.nativeSessionId) {
        throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'The imported Codex identity differs from the saved reference');
      }
      const nativeRef = reference ?? importReference?.nativeSessionId;
      if (nativeRef !== undefined && !validNativeImportId('codex', nativeRef)) {
        throw driverError('WORKBENCH_REFERENCE_INVALID', 'The Codex native identity is invalid');
      }
      const input = { cwd, permission, approvalPolicy, signal, ...(selection?.model ? { model: selection.model } : {}),
        ...(Object.hasOwn(selection ?? {}, 'serviceTier') ? { serviceTier: selection.serviceTier } : {}) };
      const native = nativeRef !== undefined
        ? await backend.resume({ ...input, nativeRef, verifyResume: true })
        : await backend.create(input);
      let closed = false;
      let active = false;
      let cancellation;
      let interactionLifetime;
      return {
        reference: native.nativeRef,
        permission,
        async selectModel(chosen) {
          backendAdapter.validateSelection({ provider: 'codex', ...chosen });
          if (typeof native.updateSettings !== 'function') {
            throw driverError('WORKBENCH_MODEL_SELECTION_UNSUPPORTED', 'Codex settings cannot be confirmed by this App Server');
          }
          return native.updateSettings({ model: chosen.model, serviceTier: chosen.serviceTier ?? null });
        },
        async run({ text, selection: chosen, signal: turnSignal, onText, onReasoning, onToolStart, onToolResult, onFileChanges, onInteraction }) {
          if (closed || active) throw driverError('WORKBENCH_BACKEND_BUSY', 'Codex session is closed or busy');
          backendAdapter.validateSelection(chosen);
          active = true;
          let unsupportedInteraction;
          interactionLifetime = new AbortController();
          const interactionSignal = turnSignal
            ? AbortSignal.any([turnSignal, interactionLifetime.signal])
            : interactionLifetime.signal;
          const seenInteractions = new Set();
          const pendingInteractions = new Set();
          const usage = new CodexUsageCapture();
          const tools = new Map();
          const fileItems = new Set();
          const rejectInteraction = async (data, error) => {
            if (interactionSignal.aborted) return;
            unsupportedInteraction ??= error;
            const method = data?.method;
            if (['item/tool/requestUserInput', 'item/commandExecution/requestApproval',
              'item/fileChange/requestApproval'].includes(method) &&
                (typeof data?.requestId === 'string' || typeof data?.requestId === 'number')) {
              try {
                await native.respond(String(data.requestId),
                  method === 'item/tool/requestUserInput' ? { answers: {} } : { decision: 'decline' });
              } catch {}
            }
            await this.cancel();
          };
          const handleInteraction = async data => {
            let projected;
            try {
              projected = codexInteraction(data);
              if (!projected) {
                throw driverError('WORKBENCH_INTERACTION_UNSUPPORTED', `Unsupported Codex interaction: ${data?.method ?? 'unknown'}`);
              }
              const { request } = projected;
              if (request.kind === 'questions' && request.questions.some(question => question.secret)) {
                throw driverError('WORKBENCH_SECRET_INTERACTION_UNSUPPORTED', 'Secret Codex questions cannot be shown in the DSH composer');
              }
              if (seenInteractions.has(request.requestId)) {
                throw driverError('WORKBENCH_INTERACTION_DUPLICATE', 'Codex reused an interaction request id');
              }
              seenInteractions.add(request.requestId);
              if (typeof onInteraction !== 'function') {
                throw driverError('WORKBENCH_INTERACTION_UNSUPPORTED', `No DSH interaction handler is available for ${request.kind}`);
              }
              const response = await abortable(
                Promise.resolve().then(() => onInteraction(request, interactionSignal)), interactionSignal);
              interactionSignal.throwIfAborted();
              await native.respond(request.requestId, codexResponse(request, response));
            } catch (error) {
              await rejectInteraction(data, error instanceof Error ? error : String(error));
            }
          };
          try {
            turnSignal?.throwIfAborted();
            const outcome = await native.execute({
              text,
              model: chosen.model === 'default' ? undefined : chosen.model,
              serviceTier: chosen.serviceTier ?? null,
              effort: chosen.reasoningEffort,
            }, async event => {
              usage.observe(event);
              if (event.type === 'turn/completed') {
                interactionLifetime.abort(driverError('WORKBENCH_INTERACTION_CLOSED', 'The native turn ended'));
              } else if (event.type === 'item/agentMessage/delta') {
                await onText(event.data?.delta);
              } else if (event.type === 'item/reasoning/summaryTextDelta') {
                if (typeof event.data?.delta === 'string') await onReasoning(event.data.delta);
              } else if (event.type === 'item/started') {
                const item = event.data?.item;
                if (item?.type === 'fileChange' && typeof item.id === 'string' && item.id) {
                  fileItems.add(item.id);
                  await onFileChanges?.({
                    itemId: item.id,
                    status: codexFileChangeStatus(item.status),
                    changes: codexFileChanges(item),
                  });
                }
                const tool = codexToolStart(item);
                if (tool) {
                  tools.set(tool.callId, tool);
                  await onToolStart({ callId: tool.callId, name: tool.name, arguments: tool.arguments });
                }
              } else if (event.type === 'item/fileChange/patchUpdated') {
                const id = event.data?.itemId;
                if (typeof id === 'string' && fileItems.has(id) && Array.isArray(event.data?.changes)) {
                  await onFileChanges?.({
                    itemId: id,
                    status: 'inProgress',
                    changes: codexFileChanges({ changes: event.data.changes }),
                  });
                }
              } else if (event.type === 'item/commandExecution/outputDelta') {
                const id = event.data?.itemId ?? event.data?.id;
                const tool = tools.get(id);
                if (tool && typeof event.data?.delta === 'string') {
                  tool.output = `${tool.output ?? ''}${event.data.delta}`;
                }
              } else if (event.type === 'item/completed') {
                const item = event.data?.item;
                const id = typeof item?.id === 'string' ? item.id : event.data?.itemId;
                if (item?.type === 'fileChange' && typeof id === 'string' && fileItems.has(id)) {
                  await onFileChanges?.({
                    itemId: id,
                    status: codexFileChangeStatus(item.status),
                    changes: codexFileChanges(item),
                  });
                  fileItems.delete(id);
                }
                const tool = tools.get(id);
                if (tool) {
                  tools.delete(id);
                  const isError = item?.status === 'failed' || item?.status === 'cancelled' ||
                    (typeof item?.exitCode === 'number' && item.exitCode !== 0);
                  const output = typeof item?.aggregatedOutput === 'string'
                    ? item.aggregatedOutput
                    : typeof item?.output === 'string' ? item.output : tool.output ?? '';
                  await onToolResult({ callId: id, output, isError });
                }
              } else if (event.type === 'server/request') {
                // The native event queue must stay free to receive cancellation and terminal events.
                const task = handleInteraction(event.data);
                pendingInteractions.add(task);
                void task.finally(() => pendingInteractions.delete(task)).catch(() => {});
              }
            });
            await Promise.allSettled([...pendingInteractions]);
            if (unsupportedInteraction) {
              const detail = unsupportedInteraction instanceof Error ? unsupportedInteraction.message : String(unsupportedInteraction);
              throw driverError('WORKBENCH_INTERACTION_UNSUPPORTED', `Codex interaction could not be completed: ${detail}`);
            }
            if (outcome.status === 'failed') return {
              status: 'failed',
              error: { code: 'WORKBENCH_CODEX_FAILED', message: 'Codex reported a failed turn' },
            };
            const status = outcome.status === 'cancelled' || turnSignal?.aborted ? 'cancelled' : 'completed';
            return { status, ...(status === 'completed' ? { usage: usage.snapshot() } : {}) };
          } finally {
            interactionLifetime.abort(driverError('WORKBENCH_INTERACTION_CLOSED', 'The native execution ended'));
            await Promise.allSettled([...pendingInteractions]);
            pendingInteractions.clear();
            seenInteractions.clear();
            interactionLifetime = undefined;
            active = false;
            cancellation = undefined;
          }
        },
        cancel() {
          if (!active) return Promise.resolve();
          interactionLifetime?.abort(driverError('WORKBENCH_INTERACTION_CANCELLED', 'The native turn was cancelled'));
          cancellation ??= native.cancel();
          return cancellation;
        },
        async close() {
          if (closed) return;
          closed = true;
          interactionLifetime?.abort(driverError('WORKBENCH_INTERACTION_CLOSED', 'The native session closed'));
          await native.close();
        },
      };
    },
    async selectModel(agent, selection) {
      backendAdapter.validateSelection(selection);
      if (typeof agent?.backend?.selectModel !== 'function') {
        throw driverError('WORKBENCH_MODEL_SELECTION_UNSUPPORTED', 'The Codex Session cannot confirm model settings');
      }
      await agent.backend.selectModel(selection);
    },
  };
  return backendAdapter;
}

export { emptyCatalog as EMPTY_CODEX_CATALOG };

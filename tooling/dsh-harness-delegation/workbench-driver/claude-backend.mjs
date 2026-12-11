/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import path from 'node:path';
import { driverError } from './protocol.mjs';

function claudeFileDiffMeta(toolName, value, cwd) {
  if (!['Edit', 'Write'].includes(toolName) || !value || typeof value !== 'object' ||
      typeof value.filePath !== 'string' || !value.filePath.trim() ||
      /[\0\r\n]/u.test(value.filePath) || !Array.isArray(value.structuredPatch) ||
      value.structuredPatch.length === 0 || value.structuredPatch.length > 100) return undefined;
  if (toolName === 'Write' && !['create', 'update'].includes(value.type)) return undefined;

  const resolvedCwd = path.resolve(cwd);
  const resolvedFile = path.isAbsolute(value.filePath)
    ? path.resolve(value.filePath)
    : path.resolve(resolvedCwd, value.filePath);
  const relative = path.relative(resolvedCwd, resolvedFile);
  const selected = relative && relative !== '..' && !relative.startsWith(`..${path.sep}`)
    ? relative
    : resolvedFile;
  const filePath = selected.replaceAll('\\', '/');
  const diffs = [];

  for (const hunk of value.structuredPatch) {
    if (!hunk || !Number.isSafeInteger(hunk.oldLines) || hunk.oldLines < 0 ||
        !Number.isSafeInteger(hunk.newLines) || hunk.newLines < 0 ||
        !Array.isArray(hunk.lines) || !hunk.lines.length ||
        hunk.lines.some(line => typeof line !== 'string' || !line.length || ![' ', '+', '-', '\\'].includes(line[0]))) {
      return undefined;
    }
    const oldLines = hunk.lines.filter(line => line[0] === ' ' || line[0] === '-').map(line => line.slice(1));
    const newLines = hunk.lines.filter(line => line[0] === ' ' || line[0] === '+').map(line => line.slice(1));
    if (oldLines.length !== hunk.oldLines || newLines.length !== hunk.newLines ||
        !hunk.lines.some(line => line[0] === '+' || line[0] === '-')) return undefined;
    const oldText = oldLines.join('\n');
    const newText = newLines.join('\n');
    if (oldText.length + newText.length > 200000) return undefined;
    diffs.push({
      path: filePath,
      oldText: hunk.oldLines === 0 ? null : oldText,
      newText: hunk.newLines === 0 ? null : newText,
    });
  }
  return { diffs };
}

const models = {
  groups: [{ id: 'claude', name: 'Claude Code', models: [
    { id: 'configured', name: 'Claude CLI default', available: true },
  ] }],
  failures: [],
};
const defaultSelection = { provider: 'claude', model: 'configured' };
const referencePrefix = 'claude-cli:';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function linkedInteraction(requestSignal, turnSignal, callback) {
  const controller = new AbortController();
  const sources = [requestSignal, turnSignal].filter(Boolean);
  const abort = () => controller.abort();
  for (const source of sources) {
    if (source.aborted) abort();
    else source.addEventListener('abort', abort, { once: true });
  }
  let rejectOnAbort;
  const aborted = new Promise((_, reject) => { rejectOnAbort = reject; });
  const onAbort = () => rejectOnAbort(new Error('Claude interaction cancelled'));
  controller.signal.addEventListener('abort', onAbort, { once: true });
  if (controller.signal.aborted) {
    controller.signal.removeEventListener('abort', onAbort);
    for (const source of sources) source.removeEventListener('abort', abort);
    return Promise.reject(new Error('Claude interaction cancelled'));
  }
  return Promise.race([
    Promise.resolve().then(() => callback(controller.signal)),
    aborted,
  ]).finally(() => {
    controller.signal.removeEventListener('abort', onAbort);
    for (const source of sources) source.removeEventListener('abort', abort);
  });
}

function encodeReference(nativeRef, initialized) {
  return `${referencePrefix}${initialized ? 'ready' : 'fresh'}:${nativeRef}`;
}

function decodeReference(reference) {
  const match = typeof reference === 'string' && reference.match(/^claude-cli:(fresh|ready):([0-9a-f-]{36})$/i);
  if (!match) throw driverError('WORKBENCH_REFERENCE_INVALID', 'Stored Claude session reference is invalid');
  return { initialized: match[1] === 'ready', nativeRef: match[2] };
}

export function createClaudeWorkbenchBackend({ backend, permissionFor, policyFor }) {
  if (backend?.id !== 'claude' || typeof backend.inspect !== 'function' ||
      typeof backend.create !== 'function' || typeof backend.resume !== 'function' ||
      typeof permissionFor !== 'function') {
    throw new TypeError('Claude Workbench requires the configured native Claude backend and a permission resolver');
  }

  const adapter = {
    id: 'claude',
    sessionImport: backend.sessionImport,
    models,
    defaultSelection,
    validateSelection(selection) {
      if (selection?.provider !== 'claude' || selection.model !== 'configured') {
        throw driverError('WORKBENCH_MODEL_UNAVAILABLE', 'Select the model configured in Claude Code');
      }
    },
    async preflight() {
      const result = await backend.inspect();
      if (result?.available !== true) {
        throw driverError('WORKBENCH_CLAUDE_UNAVAILABLE', 'The configured Claude Code launcher is unavailable');
      }
    },
    async open({ cwd, reference, importReference, storedPermission, session, selection, signal }) {
      signal?.throwIfAborted();
      const permission = permissionFor(session);
      if (!['read-only', 'workspace-write'].includes(permission)) {
        throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', 'The DSH permission mode cannot be represented by Claude Code');
      }
      if (reference && storedPermission === 'read-only' && permission === 'workspace-write') {
        throw driverError('WORKBENCH_PERMISSION_WIDENING', 'A restored Claude Session cannot receive broader permissions');
      }
      adapter.validateSelection(selection ?? defaultSelection);
      const input = { cwd, permission, model: 'configured',
        ...(typeof policyFor === 'function' ? { policyFor: () => policyFor(session) } : {}),
      };
      const previous = reference ? decodeReference(reference) : undefined;
      const imported = importReference === undefined ? undefined : importReference;
      if (imported && (imported.harnessId !== 'claude' || !uuid.test(imported.nativeSessionId))) {
        throw driverError('WORKBENCH_IMPORT_INVALID', 'The imported Claude session reference is invalid');
      }
      if (previous && imported && previous.nativeRef !== imported.nativeSessionId) {
        throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'The imported reference differs from the stored Claude session');
      }
      const native = previous
        ? await backend.resume({ ...input, ...previous })
        : imported
          ? await backend.resume({ ...input, nativeRef: imported.nativeSessionId, initialized: true })
          : await backend.create(input);
      let initialized = previous?.initialized ?? Boolean(imported);
      let closed = false;
      let active = false;
      return {
        get reference() { return encodeReference(native.nativeRef, initialized); },
        permission: native.permission ?? input.permission,
        async run({ text, selection: chosen, signal: turnSignal, onText, onReasoning, onToolStart, onToolResult, onInteraction }) {
          if (closed || active) throw driverError('WORKBENCH_BACKEND_BUSY', 'Claude session is closed or busy');
          adapter.validateSelection(chosen);
          active = true;
          let streamed = false;
          const cancelNative = () => { void Promise.resolve().then(() => native.cancel()).catch(() => {}); };
          turnSignal?.addEventListener('abort', cancelNative, { once: true });
          try {
            turnSignal?.throwIfAborted();
            const outcome = await native.execute({
              text, model: chosen.model === 'configured' ? undefined : chosen.model,
              ...(typeof onInteraction === 'function' ? {
                onInteraction: (request, requestSignal) => linkedInteraction(
                  requestSignal,
                  turnSignal,
                  signal => onInteraction(request, signal),
                ),
              } : {}),
            }, async event => {
              if (event.type === 'claude/init' || event.type === 'claude/result') initialized = true;
              if (event.type === 'claude/delta') {
                if (typeof event.data?.delta !== 'string') throw driverError('WORKBENCH_CLAUDE_FAILED', 'Claude Code returned an invalid text delta');
                streamed ||= event.data.delta.length > 0;
                if (event.data.delta) await onText(event.data.delta);
              } else if (event.type === 'claude/reasoning') {
                if (typeof event.data?.delta !== 'string') throw driverError('WORKBENCH_CLAUDE_FAILED', 'Claude Code returned an invalid reasoning delta');
                if (event.data.delta) await onReasoning(event.data.delta);
              } else if (event.type === 'claude/tool-start') {
                await onToolStart({
                  callId: event.data?.callId,
                  name: event.data?.name,
                  arguments: event.data?.arguments,
                });
              } else if (event.type === 'claude/tool-result') {
                await onToolResult({
                  callId: event.data?.callId,
                  output: event.data?.output,
                  isError: event.data?.isError === true,
                  meta: claudeFileDiffMeta(event.data?.toolName, event.data?.nativeResult, cwd),
                });
              }
            });
            if (outcome.status === 'completed') initialized = true;
            if (outcome.status === 'failed') return {
              status: 'failed',
              error: {
                code: 'WORKBENCH_CLAUDE_FAILED',
                message: typeof outcome.text === 'string' && outcome.text ? outcome.text : 'Claude Code reported a failed turn',
              },
            };
            if (outcome.status === 'cancelled' || turnSignal?.aborted) return { status: 'cancelled' };
            if (outcome.status !== 'completed' || typeof outcome.text !== 'string') {
              throw driverError('WORKBENCH_UNKNOWN_OUTCOME', 'Claude Code did not return a terminal result');
            }
            if (outcome.text && !streamed) await onText(outcome.text);
            return {
              status: 'completed',
              ...(outcome.usage && typeof outcome.usage === 'object' ? { usage: outcome.usage } : {}),
            };
          } finally {
            turnSignal?.removeEventListener('abort', cancelNative);
            active = false;
          }
        },
        async cancel() { if (active) await native.cancel(); },
        async close() { if (closed) return; closed = true; await native.close(); },
      };
    },
  };
  return adapter;
}

export { defaultSelection as DEFAULT_CLAUDE_SELECTION, models as CLAUDE_MODELS };

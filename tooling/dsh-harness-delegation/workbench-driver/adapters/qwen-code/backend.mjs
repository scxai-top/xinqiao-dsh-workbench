/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { hasAcceptedConfinement } from '../../../platform-runtime.js';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { encodeNativeReference, decodeNativeReference } from '../../native-reference.mjs';
import { loadOptionalSdk } from '../../optional-sdk.mjs';
import { acquire, persistence, UUID } from './native-state.mjs';
import { classify, fault, ID, nonempty, record } from './protocol.mjs';
import { QwenTransport } from './transport.mjs';

export function createQwenCodeBackend({
  argv = ['qwen'], environment = {}, execution, subprocess,
  loadSdk = loadOptionalSdk, timeoutMs = 30000,
} = {}) {
  if (!Array.isArray(argv) || !argv.length || argv.some(value => !nonempty(value) || /[\0\r\n]/u.test(value)) ||
      !record(environment) || Object.values(environment).some(value => typeof value !== 'string') ||
      typeof execution?.prepare !== 'function' || typeof loadSdk !== 'function' ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) {
    throw new TypeError('Qwen requires trusted argv/environment, execution and an optional SDK loader');
  }
  // subprocess is part of the frozen construction input. The pinned SDK owns
  // process creation; it receives only execution.prepare's confined launcher.
  void subprocess;
  argv = [...argv];
  environment = { ...environment };
  const models = { groups: [], failures: [] }, defaultSelection = {};
  const live = new Map();
  function publish(catalog) {
    models.groups.splice(0, models.groups.length, { id: ID, name: 'Qwen Code', models: catalog.models });
    for (const key of Object.keys(defaultSelection)) delete defaultSelection[key];
    Object.assign(defaultSelection, { provider: ID, model: catalog.currentModel });
  }
  async function create(input, inspect = false) {
    const { sessionId, cwd, session, storedPermission, reference, signal } = input;
    if (!nonempty(sessionId) || !isAbsolute(cwd ?? '')) throw fault('IDENTITY', 'A DSH Session and absolute cwd are required');
    if (!session) throw fault('TRUSTED_SESSION_REQUIRED', 'Qwen discovery/open requires the actual trusted DSH Session');
    signal?.throwIfAborted();
    const canonicalCwd = await realpath(cwd);
    const bound = reference ? decodeNativeReference(ID, reference, { sessionId, cwd }) : null;
    const nativeSessionId = bound?.nativeSessionId ?? randomUUID();
    if (!UUID.test(nativeSessionId)) throw fault('IDENTITY', 'Stored Qwen SDK Session identity is not a UUID');
    const release = acquire([`dsh:${sessionId}`, `native:${canonicalCwd}:${nativeSessionId}`]);
    let prepared, transport;
    try {
      prepared = await execution.prepare({ session, cwd, argv, storedPermission, signal });
      if (!hasAcceptedConfinement(prepared) || !['read-only', 'workspace-write'].includes(prepared.permission) ||
          typeof prepared.assertCurrent !== 'function') throw fault('PERMISSION', 'Qwen requires full DSH confinement');
      prepared.assertCurrent();
      const state = await persistence({ cwd: canonicalCwd, environment: { ...process.env, ...environment }, policy: prepared.policy });
      const initial = await state.snapshot(nativeSessionId, Boolean(reference));
      if (!reference && initial.content) throw fault('IDENTITY', 'New Qwen identity already has native history');
      const sdk = await loadSdk('@qwen-code/sdk');
      if (typeof sdk?.query !== 'function') throw fault('SDK_SHAPE', 'The pinned Qwen SDK query export is missing');
      transport = new QwenTransport({ sdk, cwd: canonicalCwd, nativeSessionId, resume: Boolean(reference),
        model: inspect ? undefined : input.selection?.model, environment, prepared, timeoutMs });
      const catalog = await transport.open(signal);
      publish(catalog);
      if (!inspect && input.selection) {
        definition.validateSelection(input.selection);
        if (catalog.currentModel !== input.selection.model) await transport.select(input.selection.model);
      } else transport.model = catalog.currentModel;
      let closed = false;
      let closing;
      let running = false;
      const handle = {
        reference: reference ?? encodeNativeReference(ID, { sessionId, cwd, nativeSessionId }),
        permission: prepared.permission,
        async selectModel(selection) {
          if (closed || running) throw fault('BUSY', 'Qwen handle is closed or running');
          definition.validateSelection({ provider: ID, ...selection });
          try { await transport.select(selection.model); }
          catch (error) { await handle.close(); throw error; }
        },
        async run(callbacks) {
          if (closed) throw fault('CLOSED', 'Qwen handle is closed');
          if (running) throw fault('BUSY', 'Qwen handle already has a native turn');
          definition.validateSelection(callbacks.selection);
          running = true;
          try {
            prepared.assertCurrent();
            const before = await state.snapshot(nativeSessionId, Boolean(reference));
            const outcome = await transport.run(callbacks);
            if (outcome.status === 'completed') {
              const after = await state.snapshot(nativeSessionId, true);
              if (!after.content.startsWith(before.content)) throw fault('HISTORY', 'Qwen replaced native history during a turn');
              const added = after.records.slice(before.records.length);
              const persistedPrompt = added.some(row => row?.type === 'user' && row.message?.role === 'user' &&
                (row.message.content === callbacks.text ||
                 Array.isArray(row.message.parts) && row.message.parts.map(part => part?.text ?? '').join('') === callbacks.text));
              if (!persistedPrompt) throw fault('HISTORY', 'Qwen result did not persist this prompt to the bound native transcript');
            }
            return outcome;
          } catch (error) {
            transport.fail(error);
            await handle.close();
            throw classify(error);
          } finally { running = false; }
        },
        cancel: () => running && !transport.active ? handle.close() : transport.cancel(),
        close() {
          if (closing) return closing;
          closed = true;
          closing = (async () => {
            // Keep the writer lease and launcher if process death is unconfirmed.
            await transport.close();
            await prepared.close();
            release();
            if (live.get(sessionId)?.handle === handle) live.delete(sessionId);
          })();
          return closing;
        },
      };
      if (!inspect) live.set(sessionId, { handle, cwd, transport, catalog });
      return handle;
    } catch (error) {
      try {
        await transport?.close();
        await prepared?.close();
        release();
      } catch (cleanup) {
        throw fault('CLEANUP', `Qwen cleanup is unconfirmed: ${cleanup.message}`);
      }
      throw classify(error, true);
    }
  }
  const definition = {
    id: ID, models, defaultSelection,
    validateSelection(selection) {
      if (selection?.provider !== ID || !models.groups.some(group => group.models.some(model => model.id === selection.model)) ||
          selection.reasoningEffort !== undefined || selection.serviceTier != null) {
        throw fault('MODEL_UNAVAILABLE', 'Qwen model selection is unavailable or has unsupported Thinking/Fast settings');
      }
    },
    async preflight(input) {
      if (!input?.session) throw fault('TRUSTED_SESSION_REQUIRED', 'Qwen discovery/open requires the actual trusted DSH Session');
      const existing = live.get(input.sessionId);
      if (existing) {
        if (existing.cwd !== input.cwd) throw fault('IDENTITY', 'Qwen discovery cwd differs from the open Session');
        try {
          existing.transport.check();
          publish({ ...existing.catalog, currentModel: existing.transport.model });
          return;
        } catch (error) { await existing.handle.close(); throw error; }
      }
      const handle = await create(input, true);
      await handle.close();
    },
    open: input => create(input),
    async selectModel(agent, selection) {
      definition.validateSelection(selection);
      if (typeof agent?.backend?.selectModel !== 'function') throw fault('MODEL_UNAVAILABLE', 'Qwen handle cannot confirm model selection');
      await agent.backend.selectModel(selection);
    },
  };
  return definition;
}

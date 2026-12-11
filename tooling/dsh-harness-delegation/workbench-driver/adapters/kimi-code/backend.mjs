/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { realpath } from 'node:fs/promises';
import { encodeNativeReference, decodeNativeReference } from '../../native-reference.mjs';
import { loadOptionalSdk } from '../../optional-sdk.mjs';
import { bounded, deferred, fault, requireText } from './util.mjs';
import { assertIdle, confinedHome, confirmTurn, inspectNative, kimiHome } from './native-state.mjs';
import { nativeCatalog, selectConfig } from './models.mjs';
import { createSessionCatalogs } from './session-catalog.mjs';
import { elicit, permission } from './interactions.mjs';
import { createProjection, kimiUsage, wireUsage } from './projection.mjs';
import { connectKimi } from './transport.mjs';

// Failed teardown remains owned across factory instances. An open retries
// abandoned cleanup in the same native home before admitting another process.
const writers = new Map();

export function createKimiCodeBackend({ argv = ['kimi'], environment = {}, execution, subprocess, loadSdk = loadOptionalSdk, timeoutMs = 30000 } = {}) {
  if (!Array.isArray(argv) || !argv.length || argv.some(value => typeof value !== 'string' || !value || /[\0\r\n]/u.test(value)) ||
      typeof execution?.prepare !== 'function' || typeof subprocess?.spawn !== 'function' ||
      !Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) throw new TypeError('Kimi requires trusted argv, execution and DSH subprocess services');
  argv = [...argv];
  environment = { ...environment };
  const home = kimiHome(environment);
  const live = new Map();
  const preparing = new Set();
  const catalogs = createSessionCatalogs();
  // Compatibility metadata stays empty. Scoped consumers must supply a trusted
  // target; there is no meaningful backend-wide native default or Thinking list.
  const models = { groups: [], failures: [] }, defaultSelection = {};
  const description = (source, view) => ({ models: view.models, defaultSelection: view.defaultSelection, handshake: 'verified', source });
  const read = context => {
    if (!['describe', 'create', 'resume'].includes(context?.phase)) throw fault('TRUSTED_SESSION_REQUIRED', 'Kimi model facts require a trusted inspection phase');
    const view = catalogs.read(context);
    live.get(context.sessionId)?.assertCatalog();
    return view;
  };
  const adapter = {
    id: 'kimi-code', models, defaultSelection,
    modelState(context) {
      const view = read(context);
      return { models: view.models, defaultSelection: view.defaultSelection };
    },
    validateSelection(selection, context) {
      read(context).validateSelection(selection);
    },
    async preflight(input) {
      const { sessionId, cwd, session, reference, storedPermission, signal, phase } = input ?? {};
      requireText(sessionId); requireText(cwd);
      if (!session || session.id !== sessionId || session.header?.cwd !== cwd ||
          typeof session.snapshotEvents !== 'function' || !['describe', 'create', 'resume'].includes(phase)) {
        throw fault('TRUSTED_SESSION_REQUIRED', 'Kimi preflight requires the trusted DSH Session, exact cwd and phase');
      }
      signal?.throwIfAborted();
      if (reference !== undefined) decodeNativeReference('kimi-code', reference, { sessionId, cwd });
      if (storedPermission !== undefined && !['read-only', 'workspace-write'].includes(storedPermission)) throw fault('PERMISSION', 'Invalid stored Kimi permission');
      const existing = live.get(sessionId);
      let catalogOwner, claimed = false;
      try {
        if (existing) {
          if (existing.session !== session || existing.cwd !== cwd || existing.reference !== reference) {
            throw fault('IDENTITY', 'Kimi live ownership differs from the trusted preflight identity');
          }
          const inspection = await existing.inspect({ storedPermission, signal });
          signal?.throwIfAborted();
          inspection.assertCurrent();
          return description('live', catalogs.read({ ...input, storedPermission: existing.permission }));
        }
        if (preparing.has(sessionId)) throw fault('BUSY', 'Kimi Session inspection or open is already pending');
        preparing.add(sessionId);
        claimed = true;
        catalogOwner = catalogs.begin(input);
        if (!reference && session.snapshotEvents().some(event => event.type === 'turn/start')) {
          throw fault('IDENTITY', 'Nonempty Kimi Session has no native reference; a probe cannot replace its identity');
        }
        const inspection = await openOwned({ sessionId, cwd, session, reference, storedPermission, signal }, true, catalogOwner);
        await inspection.handle.close();
        signal?.throwIfAborted();
        inspection.assertCurrent();
        return description(reference ? 'session/load' : 'session/new', catalogOwner.commit());
      } catch (error) { catalogOwner?.invalidate(error); throw error; }
      finally { if (claimed) preparing.delete(sessionId); }
    },
    async open(input) {
      requireText(input?.sessionId);
      if (preparing.has(input.sessionId)) throw fault('BUSY', 'Kimi Session inspection or open is already pending');
      preparing.add(input.sessionId);
      try { return await openOwned(input); }
      finally { preparing.delete(input.sessionId); }
    },
  };
  async function openOwned({ sessionId, cwd, session, selection, storedPermission, reference, signal }, inspectOnly = false, catalogOwner) {
      requireText(sessionId); requireText(cwd);
      signal?.throwIfAborted();
      const previous = reference ? decodeNativeReference('kimi-code', reference, { sessionId, cwd }) : undefined;
      const writerHome = await realpath(home);
      for (const lease of new Set(writers.values())) {
        if (lease.home === writerHome && lease.recover) await lease.recover();
      }
      signal?.throwIfAborted();
      if (live.has(sessionId)) throw fault('BUSY', 'This DSH Session already owns a live Kimi writer');
      // One writer per native identity in this backend, including multiple DSH IDs.
      let key = previous ? `${writerHome}\0${previous.nativeSessionId}` : `${writerHome}\0new:${sessionId}`;
      if (writers.has(key) || [...writers.values()].some(lease => lease.home === writerHome && lease.provisional)) {
        throw fault('BUSY', 'This native Kimi Session already has a writer or an identity claim pending');
      }
      const lease = { home: writerHome, provisional: !previous, recover: undefined };
      catalogOwner ??= catalogs.begin({ sessionId, cwd, session, reference, storedPermission });
      writers.set(key, lease);
      let record;
      const releaseWriter = () => {
        if (writers.get(key) === lease) writers.delete(key);
        if (record && live.get(sessionId) === record) live.delete(sessionId);
      };
      let nativeSessionId = previous?.nativeSessionId, processHandle, prepared, configOptions, currentCatalog, checkPolicy;
      let connectionGeneration = 0;
      const remember = options => {
        const result = nativeCatalog(options);
        currentCatalog = result;
        catalogOwner.confirm(options);
        return result;
      };
      let active, admitting = false, closed = false, broken, closePromise, cleanupPromise, starting;
      const lifetime = new AbortController();
      const processSignal = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
      const assertCurrent = () => {
        if (closed || broken) throw broken ?? fault('CLOSED', 'Kimi Session is closed');
        try { prepared.assertCurrent(); processHandle.assertLive(); }
        catch (error) {
          broken = error;
          catalogOwner.invalidate(error);
          active?.abort.abort(error);
          processHandle?.fail(error);
          void processHandle?.close().catch(() => {});
          throw error;
        }
      };
      function cleanup() {
        if (cleanupPromise) return cleanupPromise;
        cleanupPromise = (async () => {
          await processHandle?.close();
          processHandle = undefined;
          await prepared?.close();
          prepared = undefined;
        })();
        const attempt = cleanupPromise;
        const settled = () => { if (cleanupPromise === attempt) cleanupPromise = undefined; };
        void attempt.then(settled, settled);
        return attempt;
      }
      async function start() {
        const generation = ++connectionGeneration;
        // Inspection verifies policy again after its intentional process close.
        // That close ends transport lifetime, not the caller's inspection scope.
        prepared = await execution.prepare({ session, cwd, argv: [...argv, 'acp'], storedPermission, signal: inspectOnly ? signal : processSignal });
        const policyOwner = prepared;
        checkPolicy = () => policyOwner.assertCurrent();
        const policyGuard = setInterval(() => {
          try { prepared.assertCurrent(); }
          catch (error) {
            catalogOwner.invalidate(error);
            processHandle?.fail(error);
            void processHandle?.close().catch(() => {});
          }
        }, 100);
        try {
        const actualHome = await confinedHome(home, prepared);
        if (nativeSessionId) assertIdle(await inspectNative(actualHome, nativeSessionId, cwd));
        processHandle = await connectKimi({ prepared, subprocess, environment: { ...environment, KIMI_CODE_HOME: actualHome }, cwd, loadSdk, timeoutMs, signal: processSignal,
          onCreated: handle => { processHandle = handle; },
          onUpdate(params) {
            if (generation !== connectionGeneration || params.sessionId !== nativeSessionId ||
                !processHandle || closed || broken || cleanupPromise) return;
            if (!active) {
              if (params.update.sessionUpdate !== 'config_option_update') return;
              try {
                assertCurrent();
                configOptions = params.update.configOptions;
                if (configOptions.find(option => option.id === 'mode')?.currentValue !== 'default') throw fault('MODE_CHANGED', 'Native approval mode changed outside the turn');
                remember(configOptions);
              } catch (error) {
                broken = error;
                catalogOwner.invalidate(error);
                processHandle.fail(error);
                void processHandle.close().catch(() => {});
              }
              return;
            }
            if (!active.accepting) return;
            const owner = active;
            owner.queue = owner.queue.then(async () => {
              if (generation !== connectionGeneration || owner !== active || owner.error) return;
              assertCurrent();
              if (params.update.sessionUpdate === 'config_option_update') {
                configOptions = params.update.configOptions;
                if (configOptions.find(option => option.id === 'mode')?.currentValue !== 'default') throw fault('MODE_CHANGED', 'Native approval mode changed during the turn');
                remember(configOptions);
              }
              if (params.update.sessionUpdate === 'current_mode_update' && params.update.currentModeId !== 'default') throw fault('MODE_CHANGED', 'Native approval mode changed during the turn');
              await owner.projection.update(params.update);
            }).catch(error => { owner.error ??= error; owner.failure.reject(error); });
          },
          onPermission: params => interaction(params, permission, true),
          onElicitation: params => interaction(params, elicit, false),
        });
        if (nativeSessionId && !processHandle.initialized.agentCapabilities?.loadSession) throw fault('LOAD_UNSUPPORTED', 'Kimi did not advertise session/load');
        const response = nativeSessionId
          ? await processHandle.request(processHandle.connection.loadSession({ sessionId: nativeSessionId, cwd, mcpServers: [] }), 'Kimi session/load')
          : await processHandle.request(processHandle.connection.newSession({ cwd, mcpServers: [] }), 'Kimi session/new');
        if (!nativeSessionId) {
          nativeSessionId = requireText(response.sessionId);
          const actualKey = `${writerHome}\0${nativeSessionId}`;
          if (writers.has(actualKey)) throw fault('BUSY', 'Kimi returned a native identity already owned by another Session');
          releaseWriter(); writers.set(actualKey, lease); key = actualKey;
          lease.provisional = false;
        } else if (response.sessionId !== undefined && response.sessionId !== nativeSessionId) throw fault('IDENTITY', 'Kimi load returned another native Session');
        assertIdle(await inspectNative(actualHome, nativeSessionId, cwd));
        configOptions = response.configOptions;
        prepared.assertCurrent();
        processHandle.assertLive();
        const result = remember(configOptions);
        if (inspectOnly) return;
        const chosen = selection ?? result.selection;
        if (!chosen) throw fault('MODEL', 'Kimi did not advertise a configured model');
        configOptions = await selectConfig(processHandle.connection, nativeSessionId, configOptions, chosen, processHandle.request);
        remember(configOptions);
        } finally { clearInterval(policyGuard); }
      }
      async function interaction(params, project, isPermission) {
        const owner = active;
        const matches = params.sessionId === nativeSessionId ||
          params.sessionId === undefined && params.requestId !== undefined && params.requestId === processHandle?.promptRequestId;
        if (!owner || !owner.accepting || owner.abort.signal.aborted || !matches) return isPermission ? { outcome: { outcome: 'cancelled' } } : { action: 'cancel' };
        const task = (async () => {
          try {
            await owner.queue;
            return await project(params, { onInteraction: owner.callbacks.onInteraction, signal: owner.abort.signal, assertCurrent, timeoutMs,
              active: () => active === owner && owner.accepting });
          } catch (error) {
            if (!owner.abort.signal.aborted) { owner.error ??= error; owner.failure.reject(error); }
            return isPermission ? { outcome: { outcome: 'cancelled' } } : { action: 'cancel' };
          }
        })();
        owner.pending.add(task);
        try { return await task; } finally { owner.pending.delete(task); }
      }
      let boundReference;
      try {
        starting = start(); await starting;
        boundReference = encodeNativeReference('kimi-code', { sessionId, cwd, nativeSessionId });
        if (!inspectOnly) {
          catalogOwner.bindReference(boundReference);
          catalogOwner.bindPermission(prepared.permission);
          catalogOwner.commit();
        }
      }
      catch (error) {
        catalogOwner.invalidate(error);
        try { await cleanup(); }
        catch (cleanupError) {
          lease.recover = async () => { await cleanup(); releaseWriter(); };
          throw new AggregateError([error, cleanupError], 'Kimi open failed and cleanup is unconfirmed; a later open retries cleanup');
        }
        releaseWriter();
        throw error;
      }
      const handle = {
        reference: boundReference, permission: prepared.permission,
        async run(callbacks) {
          if (closed || broken || active || admitting) throw broken ?? fault('BUSY', 'Kimi Session is closed or busy');
          if (typeof callbacks.text !== 'string' || !callbacks.text.trim() || callbacks.text.length > 100000) throw fault('INPUT', 'A bounded text prompt is required');
          callbacks.signal?.throwIfAborted();
          admitting = true;
          if (!processHandle) {
            try { starting = start(); await starting; }
            catch (error) {
              broken = error;
              catalogOwner.invalidate(error);
              try { await cleanup(); }
              catch (cleanupError) {
                lease.recover = () => handle.close();
                throw new AggregateError([error, cleanupError], 'Kimi reconnect and cleanup failed');
              } finally { admitting = false; }
              throw error;
            }
          }
          const owner = { callbacks, accepting: true, abort: new AbortController(), pending: new Set(), queue: Promise.resolve(), failure: deferred(), finished: deferred(), projection: createProjection(callbacks, loadSdk) };
          active = owner;
          admitting = false;
          let cancelRequested = false, cancelPromise, turnError;
          const cancel = () => {
            if (cancelPromise) return cancelPromise;
            cancelRequested = true;
            owner.abort.abort(fault('INTERACTION_CANCELLED', 'Kimi turn cancellation requested'));
            cancelPromise = (async () => {
              try {
                assertCurrent();
                await processHandle.request(processHandle.connection.cancel({ sessionId: nativeSessionId }), 'Kimi cancel notification');
                await bounded(owner.terminal.promise, timeoutMs, 'Kimi cancelled prompt terminal');
              } catch (error) { owner.failure.reject(error); throw error; }
            })();
            void cancelPromise.catch(() => {});
            return cancelPromise;
          };
          owner.terminal = deferred();
          owner.cancel = cancel;
          const abort = () => { void cancel().catch(() => {}); };
          callbacks.signal?.addEventListener('abort', abort, { once: true });
          const policyTimer = setInterval(() => {
            try { assertCurrent(); } catch (error) { owner.failure.reject(error); }
          }, 100);
          try {
            assertCurrent();
            configOptions = await selectConfig(processHandle.connection, nativeSessionId, configOptions, callbacks.selection ?? selection ?? currentCatalog.selection, processHandle.request);
            remember(configOptions);
            const baseline = await inspectNative(home, nativeSessionId, cwd);
            assertIdle(baseline);
            assertCurrent();
            if (callbacks.signal?.aborted || cancelRequested) throw fault('ABORTED_BEFORE_PROMPT', 'Turn was cancelled before native prompt admission');
            const response = await Promise.race([
              processHandle.wait(processHandle.connection.prompt({ sessionId: nativeSessionId, prompt: [{ type: 'text', text: callbacks.text }] })),
              owner.failure.promise,
            ]);
            // No more notifications may be admitted after the native response.
            owner.accepting = false;
            owner.abort.abort();
            await owner.queue;
            await Promise.all([...owner.pending]);
            if (owner.error) throw owner.error;
            const nativeTurn = await confirmTurn({ home, nativeSessionId, cwd, baseline: baseline.turns, text: callbacks.text, timeoutMs, assertCurrent });
            const status = response.stopReason === 'cancelled' ? 'cancelled' : nativeTurn.reason;
            if (response.stopReason === 'cancelled' && nativeTurn.reason !== 'cancelled' ||
                !['end_turn', 'max_tokens', 'max_turn_requests', 'refusal', 'cancelled'].includes(response.stopReason) ||
                !['completed', 'failed', 'cancelled'].includes(status) ||
                cancelRequested && response.stopReason !== 'cancelled' && nativeTurn.reason === 'cancelled') throw fault('TERMINAL', 'Native prompt and persisted terminal facts disagree');
            await owner.projection.finish(status);
            const usage = wireUsage(nativeTurn) ?? kimiUsage(response.usage) ?? owner.projection.usage;
            owner.terminal.resolve();
            if (cancelPromise) await cancelPromise;
            return { status, ...(usage ? { usage } : {}), ...(status === 'failed' ? { error: { code: 'KIMI_NATIVE_FAILED', message: 'Kimi persisted a failed native turn' } } : {}) };
          } catch (error) {
            broken = error;
            catalogOwner.invalidate(error);
            turnError = error;
            owner.terminal.reject(error);
            throw error;
          } finally {
            clearInterval(policyTimer);
            callbacks.signal?.removeEventListener('abort', abort);
            owner.accepting = false;
            owner.abort.abort();
            await owner.queue;
            await Promise.all([...owner.pending]);
            try { await cleanup(); }
            catch (error) {
              broken = error;
              catalogOwner.invalidate(error);
              lease.recover = () => handle.close();
              if (turnError) throw new AggregateError([turnError, error], 'Kimi turn failed and cleanup is unconfirmed');
              throw error;
            }
            finally { active = undefined; owner.finished.resolve(); }
          }
        },
        async cancel() {
          if (active) return active.cancel();
          if (admitting) {
            broken = fault('ABORTED_BEFORE_PROMPT', 'Turn was cancelled during native preparation');
            catalogOwner.invalidate(broken);
            lifetime.abort(broken);
            await starting?.catch(() => {});
            try { await cleanup(); }
            catch (error) { lease.recover = () => handle.close(); throw error; }
            throw broken;
          }
        },
        close() {
          if (closePromise) return closePromise;
          lease.recover = () => handle.close();
          closePromise = (async () => {
            closed = true;
            if (!inspectOnly) catalogOwner.invalidate(fault('CLOSED', 'Kimi Session closed'));
            lifetime.abort(fault('CLOSED', 'Kimi Session closed'));
            const owner = active;
            owner?.abort.abort();
            owner?.failure.reject(fault('CLOSED', 'Kimi Session closed without a confirmed terminal'));
            await starting?.catch(() => {});
            try { await cleanup(); } finally { await owner?.finished.promise; }
            releaseWriter();
            if (!inspectOnly) catalogOwner.release();
          })();
          const attempt = closePromise;
          void attempt.catch(() => { if (closePromise === attempt) closePromise = undefined; });
          return attempt;
        },
      };
      if (inspectOnly) {
        const inspected = prepared;
        return { handle, result: currentCatalog, assertCurrent: () => inspected.assertCurrent() };
      }
      record = {
        session, cwd, reference: boundReference, permission: handle.permission,
        assertCatalog() {
          if (closed || broken) throw broken ?? fault('CLOSED', 'Kimi Session is closed');
          // Model hooks may reject cached facts, but never drive teardown or
          // send native operations. The lifecycle/turn guard owns process stop.
          try { checkPolicy?.(); processHandle?.assertLive(); }
          catch (error) { catalogOwner.invalidate(error); throw error; }
        },
        async inspect({ storedPermission: savedPermission, signal: inspectionSignal }) {
          inspectionSignal?.throwIfAborted();
          if (savedPermission === 'read-only' && handle.permission !== 'read-only') throw fault('PERMISSION', 'A live Kimi writer cannot exceed its saved permission cap');
          if (closed || broken) throw broken ?? fault('CLOSED', 'Kimi Session is closed');
          if (admitting || cleanupPromise) throw fault('BUSY', 'Kimi lifecycle is changing; retry inspection after it settles');
          const snapshot = () => {
            const checked = prepared, transport = processHandle;
            return { result: currentCatalog, assertCurrent() {
              if (closed || broken || live.get(sessionId) !== record) throw broken ?? fault('CLOSED', 'Kimi inspection lost its live owner');
              if (processHandle !== transport) throw fault('BUSY', 'Kimi lifecycle changed during inspection');
              if (transport) assertCurrent();
              else checked.assertCurrent();
            } };
          };
          // Running inspection is synchronous and read-only: do not await the
          // callback queue, whose approval may be waiting for this very UI.
          if (processHandle) { assertCurrent(); return snapshot(); }
          admitting = true;
          try {
            starting = (async () => {
              const checkSignal = inspectionSignal ? AbortSignal.any([processSignal, inspectionSignal]) : processSignal;
              prepared = await execution.prepare({ session, cwd, argv: [...argv, 'acp'], storedPermission: savedPermission ?? handle.permission, signal: checkSignal });
              const actualHome = await confinedHome(home, prepared);
              assertIdle(await inspectNative(actualHome, nativeSessionId, cwd));
              prepared.assertCurrent();
              if (closed || broken) throw broken ?? fault('CLOSED', 'Kimi Session is closed');
            })();
            await starting;
            return snapshot();
          } finally {
            try { await cleanup(); }
            catch (error) { broken = error; catalogOwner.invalidate(error); lease.recover = () => handle.close(); throw error; }
            finally { admitting = false; }
          }
        },
      };
      live.set(sessionId, record);
      return handle;
  }
  return adapter;
}

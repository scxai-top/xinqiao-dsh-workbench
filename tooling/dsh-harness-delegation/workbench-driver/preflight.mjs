/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { driverError } from './protocol.mjs';

// The host supplies its native model defaults to every Agent factory. They are
// not an external CLI selection: even a leftover reasoningEffort can invalidate
// an otherwise valid target model. Keep other Agent settings, not model fields.
export function externalAgentOptions(options = {}, defaultSelection) {
  const { provider, model, reasoningEffort, serviceTier, ...shared } = options;
  return { ...shared, ...defaultSelection };
}

export function modelBelongs(catalog, selection) {
  const model = catalog?.groups?.find(group => group.id === selection?.provider)?.models.find(row => row.id === selection.model);
  return Boolean(model && model.available !== false &&
    (selection.reasoningEffort === undefined || model.reasoning?.efforts.some(row => row.id === selection.reasoningEffort)) &&
    (selection.serviceTier === undefined || selection.serviceTier === null || selection.serviceTier === model.fastServiceTier));
}

// This hook reads already confirmed facts; synchronous Model.select must never
// trigger another native inspection or fall back to another Session's catalog.
export function backendModelState(backend, context) {
  const scoped = typeof backend.modelState === 'function';
  const state = scoped ? backend.modelState(context) : backend;
  if (scoped && (!state || typeof state.then === 'function' || !Array.isArray(state.models?.groups))) {
    throw driverError('WORKBENCH_MODEL_UNAVAILABLE', 'The target Session has no confirmed model state');
  }
  const models = state?.models === undefined ? undefined : structuredClone(state.models);
  const defaultSelection = state?.defaultSelection === undefined ? undefined : structuredClone(state.defaultSelection);
  return { models, defaultSelection, scoped, validateSelection(value) {
    if (scoped && !modelBelongs(models, value)) {
      throw driverError('WORKBENCH_MODEL_UNAVAILABLE', 'The target Session does not offer this model selection');
    }
    const result = backend.validateSelection?.(value, context);
    if (result && typeof result.then === 'function') throw new TypeError('Backend selection validation must be synchronous');
  } };
}

// The factory must first prove exact handle/registry ownership. This function
// validates its live record without treating an owned active turn as recovery.
export function assertLivePreflightState(backendId, records, agent) {
  const stored = records.get(agent.id), owned = agent.record;
  if (agent.blocked || agent.closing || agent.disposed ||
      !['idle', 'running'].includes(agent.status) ||
      !stored || !owned || !['ready', 'running'].includes(stored.state) ||
      !['ready', 'running'].includes(owned.state) ||
      ([stored.state, owned.state].includes('running') &&
        !(agent.status === 'running' && agent.activity && agent.abort))) {
    throw driverError('WORKBENCH_RECONCILIATION_REQUIRED', 'The live Harness owner is not healthy');
  }
  if (stored.backendId !== backendId || owned.backendId !== backendId ||
      stored.cwd !== agent.session.header.cwd || owned.cwd !== stored.cwd ||
      !stored.reference || ![owned.reference, agent.backend.reference].includes(stored.reference) ||
      stored.permission !== owned.permission) {
    throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Live Harness identity differs from its saved reference');
  }
}

// Only Host/Driver code supplies the Session; persisted native facts belong to
// this backend's table, never to a controller request or model tool input.
export function trustedPreflightContext(backendId, records, { session, signal, phase = 'describe' }) {
  signal?.throwIfAborted();
  if (!session || typeof session.id !== 'string' || !session.id ||
      typeof session.header?.cwd !== 'string' || typeof session.snapshotEvents !== 'function' ||
      !['describe', 'create', 'resume'].includes(phase)) {
    throw new TypeError('A prepared DSH Session and valid preflight phase are required');
  }
  const sessionId = session.id, cwd = session.header.cwd;
  const previous = records.get(sessionId);
  if (previous && (previous.backendId !== backendId || previous.cwd !== cwd)) {
    throw driverError('WORKBENCH_REFERENCE_MISMATCH', 'Stored backend identity differs from the selected backend');
  }
  if (previous && previous.state !== 'ready') {
    throw driverError('WORKBENCH_RECONCILIATION_REQUIRED', 'An interrupted external operation needs reconciliation before inspection or another prompt');
  }
  if (previous && (typeof previous.reference !== 'string' || !previous.reference)) {
    throw driverError('WORKBENCH_REFERENCE_MISSING', 'The saved native Session reference is missing');
  }
  if (!previous && session.snapshotEvents().some(event => event.type === 'turn/start')) {
    throw driverError('WORKBENCH_REFERENCE_MISSING', 'A nonempty external Session has no backend reference');
  }
  return { sessionId, cwd, session, signal, phase,
    ...(previous ? { reference: previous.reference } : {}),
    ...(previous?.permission ? { storedPermission: previous.permission } : {}) };
}

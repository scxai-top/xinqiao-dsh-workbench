/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { decodeNativeReference } from '../../native-reference.mjs';
import { nativeCatalog, validateShape } from './models.mjs';
import { fault, requireText } from './util.mjs';

function identity(input) {
  const { sessionId, cwd, session, reference, storedPermission } = input ?? {};
  requireText(sessionId); requireText(cwd);
  if (session?.id !== sessionId || session.header?.cwd !== cwd ||
      typeof session.snapshotEvents !== 'function') {
    throw fault('TRUSTED_SESSION_REQUIRED', 'Kimi catalog requires the exact trusted Session and cwd');
  }
  if (reference !== undefined) decodeNativeReference('kimi-code', reference, { sessionId, cwd });
  if (storedPermission !== undefined && !['read-only', 'workspace-write'].includes(storedPermission)) {
    throw fault('PERMISSION', 'Invalid stored Kimi permission');
  }
  return { sessionId, cwd, session, reference, storedPermission };
}

// Only the native lifecycle owner may confirm/commit. Reads require its exact
// trusted Session generation; display metadata cannot grant execution authority.
export function createSessionCatalogs() {
  const owners = new Map();
  function begin(input) {
    const bound = identity(input);
    const previous = owners.get(bound.sessionId);
    let confirmed, ready = false, invalid;
    const models = { groups: [], failures: [] }, defaultSelection = {};
    const write = result => {
      models.groups.splice(0, models.groups.length, ...structuredClone(result?.groups ?? []));
      models.failures.splice(0, models.failures.length);
      for (const key of Object.keys(defaultSelection)) delete defaultSelection[key];
      Object.assign(defaultSelection, structuredClone(result?.selection));
    };
    const current = () => {
      if (owners.get(bound.sessionId) !== owner || invalid) {
        throw invalid ?? fault('CATALOG_STALE', 'Kimi catalog owner was replaced or released');
      }
    };
    const available = () => {
      current();
      if (!ready || !confirmed) throw fault('CATALOG_UNAVAILABLE', 'Kimi Session has no confirmed model catalog');
    };
    const view = { models, defaultSelection, validateSelection(selection) {
      available();
      validateShape(selection);
      const model = confirmed.groups.flatMap(group => group.models).find(row => row.id === selection.model);
      if (!model || selection.serviceTier !== undefined && selection.serviceTier !== null ||
          selection.reasoningEffort !== undefined &&
          !model.reasoning?.efforts.some(row => row.id === selection.reasoningEffort)) {
        throw fault('MODEL', 'Select a model and thinking option advertised by this Kimi Session');
      }
    } };
    const owner = {
      confirm(configOptions) {
        current();
        confirmed = nativeCatalog(structuredClone(configOptions));
        if (ready) write(confirmed);
      },
      bindReference(reference) {
        current();
        decodeNativeReference('kimi-code', reference, bound);
        if (bound.reference !== undefined && bound.reference !== reference) {
          throw fault('IDENTITY', 'Kimi catalog cannot change its native identity');
        }
        bound.reference = reference;
      },
      bindPermission(permission) {
        current();
        if (!['read-only', 'workspace-write'].includes(permission) ||
            bound.storedPermission === 'read-only' && permission !== 'read-only') {
          throw fault('PERMISSION', 'Kimi catalog cannot exceed its saved permission');
        }
        bound.storedPermission = permission;
      },
      commit() {
        current();
        if (!confirmed) throw fault('CATALOG_UNAVAILABLE', 'Kimi Session did not confirm a model catalog');
        ready = true;
        write(confirmed);
        return view;
      },
      invalidate(error) {
        // Late teardown must not remove another generation's confirmed catalog.
        if (owners.get(bound.sessionId) !== owner) return;
        invalid = error ?? fault('CATALOG_UNAVAILABLE', 'Kimi Session catalog inspection failed');
        ready = false;
        confirmed = undefined;
        write();
      },
      release() {
        owner.invalidate(fault('CATALOG_STALE', 'Kimi catalog owner was released'));
        if (owners.get(bound.sessionId) === owner) owners.delete(bound.sessionId);
      },
      read(input) {
        const requested = identity(input);
        available();
        if (requested.session !== bound.session || requested.cwd !== bound.cwd ||
            requested.reference !== bound.reference || requested.storedPermission !== bound.storedPermission) {
          throw fault('IDENTITY', 'Kimi model catalog belongs to another Session or native reference');
        }
        return view;
      },
    };
    // Clear superseded references as well as rejecting their validation closure.
    previous?.invalidate(fault('CATALOG_STALE', 'Kimi catalog owner was superseded'));
    owners.set(bound.sessionId, owner);
    return owner;
  }
  return {
    begin,
    read(input) {
      const bound = identity(input);
      const owner = owners.get(bound.sessionId);
      if (!owner) throw fault('CATALOG_UNAVAILABLE', 'Kimi Session has no catalog owner');
      return owner.read(bound);
    },
  };
}

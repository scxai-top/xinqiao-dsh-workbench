/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeNativeReference } from '../../native-reference.mjs';
import { modelId } from './models.mjs';
import { createSessionCatalogs } from './session-catalog.mjs';

const selected = (model, effort) => ({ provider: 'kimi-code', model: modelId(model), reasoningEffort: effort });
function context(id, nativeId = `native-${id}`) {
  const cwd = process.cwd(), session = { id, header: { cwd }, snapshotEvents: () => [] };
  return { sessionId: id, cwd, session,
    ...(nativeId ? { reference: encodeNativeReference('kimi-code', { sessionId: id, cwd, nativeSessionId: nativeId }) } : {}) };
}
function options(model, effort = 'off') {
  return [
    { id: 'model', currentValue: model, options: [{ value: 'relay', name: 'Relay' }, { value: 'second', name: 'Second' }] },
    { id: 'thinking', currentValue: effort,
      options: (model === 'relay' ? ['off', 'high'] : ['off']).map(value => ({ value, name: value })) },
  ];
}
function confirm(store, input, config) {
  const owner = store.begin(input);
  owner.confirm(config);
  return { owner, view: owner.commit() };
}

test('private catalogs isolate alternating Session reads/validation and independent defaults', () => {
  const store = createSessionCatalogs(), a = context('a'), b = context('b');
  const first = confirm(store, a, options('relay', 'high')), second = confirm(store, b, options('second'));
  for (let iteration = 0; iteration < 3; iteration++) {
    for (const [input, expected, choice, other] of [
      [a, first, selected('relay', 'high'), selected('second', 'off')],
      [b, second, selected('second', 'off'), selected('relay', 'high')],
    ]) {
      assert.equal(store.read(input), expected.view);
      assert.deepEqual(expected.view.defaultSelection, choice);
      expected.view.validateSelection(choice);
      assert.throws(() => expected.view.validateSelection(other), { code: 'WORKBENCH_KIMI_MODEL' });
    }
  }
  const group = second.view.models.groups[0].models;
  assert.equal(group.find(row => row.id === modelId('relay')).reasoning, undefined);
});

test('failed third Session invalidates only itself and cannot clear healthy defaults or validators', () => {
  const store = createSessionCatalogs(), a = context('a'), b = context('b'), c = context('c');
  const first = confirm(store, a, options('relay', 'high')), second = confirm(store, b, options('second'));
  const third = confirm(store, c, options('relay'));
  const denied = Object.assign(new Error('saved permission is read-only'), { code: 'WORKBENCH_PERMISSION_WIDENING' });
  third.owner.invalidate(denied);
  assert.throws(() => store.read(c), error => error === denied);
  assert.throws(() => third.view.validateSelection(selected('relay', 'off')), error => error === denied);
  assert.deepEqual(third.view.models.groups, []);
  assert.deepEqual(third.view.defaultSelection, {});
  assert.deepEqual(first.view.defaultSelection, selected('relay', 'high'));
  assert.deepEqual(second.view.defaultSelection, selected('second', 'off'));
  first.view.validateSelection(selected('relay', 'high'));
  second.view.validateSelection(selected('second', 'off'));
});

test('native updates mutate only the same owner stable objects and do not infer another model thinking', () => {
  const store = createSessionCatalogs(), a = context('a'), b = context('b');
  const first = confirm(store, a, options('relay')), second = confirm(store, b, options('relay', 'high'));
  const models = first.view.models, groups = models.groups, defaults = first.view.defaultSelection;
  first.owner.confirm(options('second'));
  assert.equal(first.view.models, models);
  assert.equal(models.groups, groups);
  assert.equal(first.view.defaultSelection, defaults);
  assert.deepEqual(defaults, selected('second', 'off'));
  assert.deepEqual(second.view.defaultSelection, selected('relay', 'high'));
  assert.throws(() => first.view.validateSelection(selected('relay', 'high')), { code: 'WORKBENCH_KIMI_MODEL' });
  second.view.validateSelection(selected('relay', 'high'));
});

test('catalog reads require exact trusted Session/cwd/reference and cannot claim a missing owner', () => {
  const store = createSessionCatalogs(), a = context('a');
  assert.throws(() => store.read(a), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  confirm(store, a, options('relay'));
  assert.throws(() => store.read({ ...a, session: { ...a.session }, live: true }), { code: 'WORKBENCH_KIMI_IDENTITY' });
  assert.throws(() => store.read({ ...a, reference: undefined }), { code: 'WORKBENCH_KIMI_IDENTITY' });
  assert.throws(() => store.read({ ...a, cwd: '/foreign' }), { code: 'WORKBENCH_KIMI_TRUSTED_SESSION_REQUIRED' });
  assert.throws(() => store.read({ ...a, reference: context('b').reference }));
  assert.throws(() => store.read({ sessionId: a.sessionId, cwd: a.cwd }), { code: 'WORKBENCH_KIMI_TRUSTED_SESSION_REQUIRED' });
  assert.throws(() => store.read(context('b')), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
});

test('new owner cannot publish until confirmed and committed; reference binds once to exact identity', () => {
  const store = createSessionCatalogs(), a = context('a', null), bound = context('a').reference;
  const owner = store.begin(a);
  assert.throws(() => store.read(a), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  assert.throws(() => owner.commit(), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  owner.confirm(options('relay'));
  assert.throws(() => store.read(a), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  owner.commit();
  store.read(a).validateSelection(selected('relay', 'off'));
  owner.bindReference(bound);
  assert.throws(() => store.read(a), { code: 'WORKBENCH_KIMI_IDENTITY' });
  store.read({ ...a, reference: bound }).validateSelection(selected('relay', 'off'));
  assert.throws(() => owner.bindReference(encodeNativeReference('kimi-code', {
    sessionId: a.sessionId, cwd: a.cwd, nativeSessionId: 'different',
  })), { code: 'WORKBENCH_KIMI_IDENTITY' });
});

test('a replacement Session generation rejects stale readers, updates and delayed teardown', () => {
  const store = createSessionCatalogs(), a = context('a');
  const first = confirm(store, a, options('relay', 'high'));
  const resumed = { ...a, session: { ...a.session } };
  const next = confirm(store, resumed, options('second'));
  assert.throws(() => first.view.validateSelection(selected('relay', 'high')), { code: 'WORKBENCH_KIMI_CATALOG_STALE' });
  assert.deepEqual(first.view.models.groups, []);
  assert.throws(() => first.owner.confirm(options('relay')), { code: 'WORKBENCH_KIMI_CATALOG_STALE' });
  first.owner.invalidate(new Error('late inspection failure'));
  first.owner.release();
  assert.equal(store.read(resumed), next.view);
  assert.throws(() => store.read(a), { code: 'WORKBENCH_KIMI_IDENTITY' });
  next.view.validateSelection(selected('second', 'off'));
  next.owner.release();
  assert.throws(() => store.read(resumed), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  assert.throws(() => next.view.validateSelection(selected('second', 'off')), { code: 'WORKBENCH_KIMI_CATALOG_STALE' });
});

test('caller mutations of source or read metadata cannot widen private native validation', () => {
  const store = createSessionCatalogs(), a = context('a');
  const native = options('second');
  const { view } = confirm(store, a, native);
  native[1].options.push({ value: 'high', name: 'High' });
  view.models.groups[0].models.find(row => row.id === modelId('relay')).reasoning = { efforts: [{ id: 'high' }] };
  view.models.groups[0].models.find(row => row.id === modelId('second')).reasoning.efforts.push({ id: 'high' });
  view.defaultSelection.reasoningEffort = 'high';
  assert.throws(() => view.validateSelection(selected('relay', 'high')), { code: 'WORKBENCH_KIMI_MODEL' });
  assert.throws(() => view.validateSelection(selected('second', 'high')), { code: 'WORKBENCH_KIMI_MODEL' });
  view.validateSelection(selected('second', 'off'));
  assert.throws(() => view.validateSelection({ ...selected('second', 'off'), serviceTier: 'priority' }), { code: 'WORKBENCH_KIMI_MODEL' });
});

test('malformed native confirmation never invents models or makes an uncommitted owner readable', () => {
  const store = createSessionCatalogs(), a = context('a');
  const owner = store.begin(a);
  for (const config of [undefined, [], options('missing'), options('second', 'high')]) {
    assert.throws(() => owner.confirm(config), { code: 'WORKBENCH_KIMI_CONFIG' });
  }
  assert.throws(() => owner.commit(), { code: 'WORKBENCH_KIMI_CATALOG_UNAVAILABLE' });
  owner.confirm(options('relay'));
  owner.commit().validateSelection(selected('relay', 'off'));
});

test('permission binding is exact and cannot widen a saved read-only catalog', () => {
  const store = createSessionCatalogs(), a = context('a');
  const { owner } = confirm(store, a, options('relay'));
  owner.bindPermission('workspace-write');
  assert.throws(() => store.read(a), { code: 'WORKBENCH_KIMI_IDENTITY' });
  store.read({ ...a, storedPermission: 'workspace-write' });
  const b = { ...context('b'), storedPermission: 'read-only' };
  const other = confirm(store, b, options('second'));
  assert.throws(() => other.owner.bindPermission('workspace-write'), { code: 'WORKBENCH_KIMI_PERMISSION' });
  assert.throws(() => store.read({ ...b, storedPermission: 'workspace-write' }), { code: 'WORKBENCH_KIMI_IDENTITY' });
  other.view.validateSelection(selected('second', 'off'));
});

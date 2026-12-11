import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readlink, writeFile, readFile, access, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createGrokRuntimeExecution } from './grok-runtime.mjs';

test('Grok private state preserves config and signed policies without copying credentials or widening sandbox', async t => {
  const root = await mkdtemp(join(tmpdir(), 'grok-state-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'original');
  await mkdir(home);
  for (const name of ['config.toml', 'auth.json', 'requirements.toml', 'requirements.signature', 'future-policy.toml']) {
    await writeFile(join(home, name), 'fixture-' + name);
  }
  for (const name of ['sessions', 'logs']) await mkdir(join(home, name));
  await writeFile(join(home, 'agent_id'), 'original-id');
  let closed = 0;
  const execution = { async prepare() { return { enforcement: 'full', permission: 'read-only',
    argv: ['unchanged', 'sandbox'], launchEnvironment: { KEEP: 'value' },
    async close() { closed++; } }; } };
  const runtime = createGrokRuntimeExecution(execution, { home, temporaryRoot: root });
  const prepared = await runtime.prepare({});
  const state = prepared.launchEnvironment.GROK_HOME;
  assert.notEqual(state, home);
  assert.equal(prepared.permission, 'read-only');
  assert.deepEqual(prepared.argv, ['unchanged', 'sandbox']);
  assert.equal(prepared.launchEnvironment.KEEP, 'value');
  for (const name of ['config.toml', 'auth.json', 'requirements.toml', 'requirements.signature', 'future-policy.toml']) {
    assert.equal(await readlink(join(state, name)), join(home, name));
  }
  await assert.rejects(access(join(state, 'sessions')));
  await mkdir(join(state, 'sessions'));
  await writeFile(join(state, 'sessions', 'new'), 'private session');
  await prepared.close();
  await prepared.close();
  assert.equal(closed, 1);
  await assert.rejects(access(state));
  assert.equal(await readFile(join(home, 'agent_id'), 'utf8'), 'original-id');
  assert.equal(await readFile(join(home, 'auth.json'), 'utf8'), 'fixture-auth.json');
});

test('missing original Grok home is not created and unavailable state never falls back to unrestricted execution', async t => {
  const root = await mkdtemp(join(tmpdir(), 'grok-state-missing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, 'missing');
  let closed = 0;
  const execution = { async prepare() { return { enforcement: 'full', async close() { closed++; } }; } };
  const prepared = await createGrokRuntimeExecution(execution, { home, temporaryRoot: root }).prepare({});
  await assert.rejects(access(home));
  await prepared.close();
  await assert.rejects(createGrokRuntimeExecution(execution, { home, temporaryRoot: home }).prepare({}),
    { code: 'WORKBENCH_GROK_STATE_UNAVAILABLE' });
  assert.equal(closed, 2);
});

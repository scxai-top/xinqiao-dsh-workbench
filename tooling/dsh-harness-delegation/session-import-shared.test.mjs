import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { validNativeImportId } from './session-import-id.mjs';
import { bindCodexSessionImport } from './workbench-driver/codex-import-binding.mjs';

test('native import validators preserve legacy UUID and only Codex accepts opaque IDs', () => {
  for (const harness of ['claude', 'legacy-fixture']) {
    assert.equal(validNativeImportId(harness, '11111111-1111-4111-8111-111111111111'), true);
    assert.equal(validNativeImportId(harness, 'opaque-id'), false);
  }
  for (const id of ['opaque-id', '01x_y.z', 'a'.repeat(200)]) assert.equal(validNativeImportId('codex', id), true);
  for (const id of ['.', '..', '-a', 'x/y', 'a\n', '', null, 'a'.repeat(201)]) assert.equal(validNativeImportId('codex', id), false);
});

test('bound discovery fails closed without trusted cwd/home/roots and closes permanently', async () => {
  let scope = { cwd: 'relative', allowedRoots: ['/trusted'] }, spawns = 0;
  const binding = bindCodexSessionImport({ spawn: () => { spawns++; throw Error('must not launch'); },
    scope: () => scope, codexHome: '/native-home', timeoutMs: 1000, maxFrameBytes: 1024 });
  assert.equal(binding.available, false);
  await assert.rejects(binding.listCandidates(), /scope/);
  assert.equal(spawns, 0);
  scope = { cwd: '/trusted', allowedRoots: ['/trusted'] };
  assert.equal(binding.available, true);
  await binding.close();
  assert.equal(binding.available, false);
  await assert.rejects(binding.resolveCandidate('opaque-id'), { code: 'SESSION_IMPORT_CLOSED' });
  assert.equal(spawns, 0);
});

test('native import runtime closure is explicitly allowlisted with compatible endpoint versions', async () => {
  const manifest = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
  for (const file of ['session-import-id.mjs', 'workbench-driver/codex-session-import.mjs',
    'workbench-driver/codex-import-binding.mjs', 'workbench-driver/harness-session-import.mjs']) {
    assert.ok(manifest.files.includes(file), file);
    assert.ok((await readFile(new URL(file, import.meta.url))).length);
  }
  assert.equal(manifest.files.some(file => file.includes('import-native-peer') || file.includes('import-installed-probe')), false);
  const management = await readFile(new URL('./management.js', import.meta.url), 'utf8');
  assert.match(management, /contractVersion:'2\.0\.0'/);
  assert.match(management, /contractVersion:'2\.1\.0'/);
  const contract = await readFile(new URL('../../docs/development/session-import.md', import.meta.url), 'utf8');
  for (const path of ['/api/local-harness-session-import-sources', '/api/local-harness-session-import']) {
    assert.ok(contract.includes(path)); assert.ok(management.includes(path));
  }
});

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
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

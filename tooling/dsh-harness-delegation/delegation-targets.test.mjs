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
import { CLI_CATALOG, executionTargets } from './cli-catalog.js';
import { assertConfiguredDelegationTarget, assertLiveDelegationTarget } from './delegation-targets.js';

test('all CLI adapters exist independently of local installation, but only configured supported targets may dispatch', async () => {
  for (const row of CLI_CATALOG) {
    const config = { cli: { [row.id]: { argv: ['fixture-cli', '--configured'] } } };
    const pending = row.adapter === 'generic-stdio' && row.adapterConfig?.pendingReason;
    if (!row.implemented || pending) {
      assert.ok(!executionTargets(config).includes(row.id));
      assert.throws(() => assertConfiguredDelegationTarget(config, row.id),
        { code: !row.implemented ? 'CLI_ADAPTER_UNAVAILABLE' : 'CLI_PROTOCOL_PENDING' });
      continue;
    }
    assert.equal(assertConfiguredDelegationTarget(config, row.id).id, row.id);
    assert.ok(executionTargets(config).includes(row.id));
    assert.throws(() => assertConfiguredDelegationTarget({}, row.id), { code: 'CLI_NOT_CONFIGURED' });
    assert.throws(() => assertConfiguredDelegationTarget({ cli: { [row.id]: { ...config.cli[row.id], enabled: false } } }, row.id), { code: 'CLI_DISABLED' });
    assert.equal((await assertLiveDelegationTarget(config, row.id,
      { describe: async () => ({ harnesses: [{ id: row.id, available: true, presets: [{id:row.presetId,available:true}] }] }) })).id, row.id);
    await assert.rejects(assertLiveDelegationTarget(config, row.id,
      {describe:async()=>({harnesses:[{id:row.id,available:true,presets:[]}]})}), {code:'CLI_PRESET_UNAVAILABLE'});
    await assert.rejects(assertLiveDelegationTarget(config, row.id,
      {describe:async()=>({harnesses:[{id:row.id,available:true,presets:[{id:row.presetId,available:true}]}]})},
      {resolveExecutable:async()=>{throw Error('PRIVATE')}}), {code:'CLI_NOT_INSTALLED'});
    for (const workbench of [undefined, {}, { describe: async () => ({ harnesses: [] }) },
      { describe: async () => ({ harnesses: [{ id: row.id, available: false, reason: 'PRIVATE path/token' }] }) }]) {
      await assert.rejects(assertLiveDelegationTarget(config, row.id, workbench), error => {
        assert.equal(error.code, 'CLI_DRIVER_UNAVAILABLE');
        assert.doesNotMatch(error.message, /PRIVATE/);
        return true;
      });
    }
  }
});

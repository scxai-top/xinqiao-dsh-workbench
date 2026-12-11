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
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeNativeReference, decodeNativeReference } from './native-reference.mjs';
import { createTrustedCliExecution } from './trusted-execution.mjs';
import { adapterTestSdkLoader, loadOptionalSdk } from './optional-sdk.mjs';
import { CLI_CONTRACT_VERSION, executionTargets, mergeCliConfig } from '../cli-catalog.js';
import { validatePreference, changedPreference, preferences, connectionDisplay } from '../cli-preferences.js';

test('1.1 owner preference request examples preserve launch identity and shared display order', () => {
  assert.equal(CLI_CONTRACT_VERSION,'1.4.0');
  const inherited = { argv:['node','/old/codex.cjs','--tail'],claudeArgv:['claude'],
    cli:{ claude:{enabled:false,unknown:'keep'},'qwen-code':{enabled:false,custom:'keep'} } };
  const raw = { cli:{codex:{current:'keep'}} };
  const request = validatePreference({ action:'set-launch',harness:'codex',expectedRevision:'a'.repeat(64),
    confirmReload:true,changes:{cliEntry:'/selected/codex.cjs'} });
  const saved = changedPreference(raw,inherited,request);
  assert.deepEqual(saved.argv,['node','/selected/codex.cjs','--tail']);
  assert.equal(saved.cli.codex.current,'keep');
  assert.equal(saved.cli.claude.enabled,false);
  assert.equal(saved.cli['qwen-code'].custom,'keep');
  const move = validatePreference({action:'move',harness:'kimi-code',section:'main',beforeHarness:'codex',
    expectedRevision:'b'.repeat(64),confirmReload:true});
  const moved = changedPreference(saved,inherited,move);
  const rows = ['codex','claude','qwen-code','kimi-code'].map(id=>({id,status:id==='codex'?'configured':'missing'}));
  assert.deepEqual(connectionDisplay(moved,rows).items,[{id:'kimi-code',section:'main'},{id:'codex',section:'main'},
    {id:'claude',section:'more'},{id:'qwen-code',section:'more'}]);
  assert.deepEqual(preferences(mergeCliConfig(inherited,moved)).display,preferences(moved).display);
  assert.deepEqual(executionTargets(moved),['codex']);
  assert.throws(()=>validatePreference({...request,harness:'native'}));
});

test('candidate references bind opaque native IDs to the exact DSH identity and cwd', () => {
  const input = { sessionId:'dsh-child',cwd:'/workspace',nativeSessionId:'native/opaque-id' };
  const reference = encodeNativeReference('kimi-code', input);
  assert.deepEqual(decodeNativeReference('kimi-code', reference, input), input);
  assert.throws(() => decodeNativeReference('qwen-code', reference, input), { code:'WORKBENCH_REFERENCE_INVALID' });
  for (const change of [{ sessionId:'other' }, { cwd:'/other' }]) {
    assert.throws(() => decodeNativeReference('kimi-code', reference, { ...input,...change }), { code:'WORKBENCH_REFERENCE_MISMATCH' });
  }
});

test('trusted execution caps full access, requires full enforcement and detects changed live policy', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'trusted-execution-'));
  t.after(() => rm(cwd, { recursive:true,force:true }));
  let policy = { mode:'danger-full-access',workspaceRoot:cwd,additionalWritableRoots:[],network:'fixture-unknown-field' };
  const calls = [];
  let enforcement = 'full';
  const execution = createTrustedCliExecution({
    sandboxPolicy:{ resolve:({ session }) => { assert.equal(session.id,'child'); return policy; } },
    sandbox:{ confine:async(argv,policy) => { calls.push({ argv,policy }); return { argv:['/sandbox',...argv],enforcement }; } },
  });
  const input = { session:{ id:'child' },cwd,argv:['/trusted/kimi','acp'] };
  const prepared = await execution.prepare(input);
  assert.equal(prepared.permission,'workspace-write');
  assert.deepEqual(prepared.argv,['/sandbox','/trusted/kimi','acp']);
  assert.equal(calls[0].policy.network,'fixture-unknown-field');
  await assert.rejects(execution.prepare({ ...input,storedPermission:'read-only' }), { code:'WORKBENCH_PERMISSION_WIDENING' });
  policy = { ...policy,mode:'read-only' };
  assert.throws(() => prepared.assertCurrent(), { code:'WORKBENCH_POLICY_CHANGED' });
  enforcement = 'partial';
  await assert.rejects(execution.prepare(input), { code:'WORKBENCH_PERMISSION_UNAVAILABLE' });
  enforcement = 'full';
  const outside = await mkdtemp(join(tmpdir(), 'outside-workspace-'));
  t.after(() => rm(outside, { recursive:true,force:true }));
  await assert.rejects(execution.prepare({ ...input,cwd:outside }), { code:'WORKBENCH_PERMISSION_UNAVAILABLE' });
});

test('untrusted SDK names fail before resolution; the locked baseline imports without a CLI turn', async () => {
  await assert.rejects(loadOptionalSdk('model-invented-package'), TypeError);
  const load = adapterTestSdkLoader();
  const qwen = await load('@qwen-code/sdk');
  const acp = await load('@agentclientprotocol/sdk');
  assert.equal(typeof qwen.query,'function');
  assert.equal(typeof acp.ClientSideConnection,'function');
  assert.equal(typeof acp.ndJsonStream,'function');
  assert.equal(typeof (await load('diff')).diffLines,'function');
  assert.equal(typeof (await load('smol-toml')).parse,'function');
  assert.throws(() => load('model-invented-package'), TypeError);
});

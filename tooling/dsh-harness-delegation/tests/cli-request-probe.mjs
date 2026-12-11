/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Packaged backends, real DSH sandbox/subprocess, local protocol fixtures only. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export const inject = ['appReady', 'appExit', 'agents', 'sessions', 'sandbox', 'sandboxPolicy', 'subprocess'];
export function apply(ctx) {
  let pending;
  ctx.effect(() => async () => { await pending; });
  ctx.appReady.onReady(() => {
    pending = probe(ctx);
    void pending.then(() => ctx.appExit(0), error => { process.stderr.write(error.stack + '\n'); ctx.appExit(1); });
  });
}
async function probe(ctx) {
  const root = process.env.MODEL_PROBE_ROOT, plugin = process.env.MODEL_PROBE_PLUGIN;
  const load = path => import(pathToFileURL(join(plugin, path)).href);
  const { CLI_CATALOG } = await load('cli-catalog.js');
  const { createGenericCliBackend } = await load('workbench-driver/adapters/generic-cli/backend.mjs');
  const { createCliRuntimeExecution } = await load('workbench-driver/adapters/generic-cli/runtime-state.mjs');
  const { createTrustedCliExecution } = await load('workbench-driver/trusted-execution.mjs');
  const script = join(process.cwd(), 'local-cli-fixture.mjs');
  await writeFile(script, `
import assert from 'node:assert/strict';
import {readFile,writeFile,access} from 'node:fs/promises';
import {join} from 'node:path';
let input='';for await(const chunk of process.stdin)input+=chunk;
const args=process.argv.slice(2), expected=JSON.parse(process.env.EXPECTED_ARGS);
assert.deepEqual(args.slice(0,expected.length),expected);
if(process.env.INPUT_FORMAT==='file')input=await readFile(args[args.indexOf('--prompt-file')+1],'utf8');
assert.ok(input.includes('fixture question'));
assert.ok(!args.some(arg=>arg.includes('fixture question')));
const home=process.env.PRIVATE_HOME;
await assert.rejects(writeFile(join(home,'must-remain-unwritable'),'no'));
const variable=process.env.STATE_VARIABLE;
if(variable){await writeFile(join(process.env[variable],'fixture-runtime-file'),'yes');}
const format=process.env.OUTPUT_FORMAT;
const reply=process.env.FIXTURE_ID+':OK';
const emit=row=>console.log(JSON.stringify(row));
if(format==='text')console.log(reply);
else if(format==='grok-json')emit({text:reply,stopReason:'end_turn'});
else if(format==='gemini-json')emit({response:reply,stats:{}});
else if(format==='result-json')emit({type:'result',subtype:'success',result:reply});
else if(format==='pi-jsonl'){
emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:reply}],stopReason:'stop'}});
emit({type:'agent_end',willRetry:false});emit({type:'agent_settled'});
}else if(format==='opencode-jsonl'){
emit({type:'text',part:{text:reply}});emit({type:'step_finish',part:{reason:'stop'}});
}else throw Error('unexpected format');
`);
  const parent = await ctx.agents.create({ sessionId: 'cli-request-parent', meta: { cwd: process.cwd() },
    agentOptions: { provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'high' } });
  const before = parent.agent.model.current();
  const report = { passed: false, cases: [], pending: [], runs: 0, realModelCalls: 0, fixtureProcesses: 0 };
  const variables = { pi:'PI_CODING_AGENT_DIR', omp:'PI_CODING_AGENT_DIR', grok:'GROK_HOME', codebuddy:'CODEBUDDY_CONFIG_DIR',
    qoder:'QODER_CONFIG_DIR','qoder-cn':'QODERCN_CONFIG_DIR',copilot:'COPILOT_HOME',hermes:'HERMES_HOME',opencode:'XDG_DATA_HOME','gemini-cli':'GEMINI_CLI_HOME' };
  try {
    for (const row of CLI_CATALOG.filter(row => row.adapter === 'generic-stdio')) {
      if (row.adapterConfig.pendingReason) { report.pending.push(row.id); continue; }
      const session = ctx.sessions.prepare('fixture-' + row.id, { meta: { cwd: process.cwd() } });
      const execution = createTrustedCliExecution({ sandboxPolicy: ctx.sandboxPolicy, sandbox: ctx.sandbox,
        subprocess: ctx.subprocess, directory: join(root, 'launchers', row.id), cli: row });
      const backend = createGenericCliBackend({ id: row.id, name: row.name, argv: [process.execPath, script],
        ...row.adapterConfig, timeoutMs: 8000, subprocess: ctx.subprocess,
        execution: createCliRuntimeExecution(execution, row.id, { environment: {}, home: join(root, 'user') }),
        environment: { ELECTRON_RUN_AS_NODE:'1', PATH:'/usr/bin:/bin', EXPECTED_ARGS:JSON.stringify(row.adapterConfig.promptArgs),
          INPUT_FORMAT:row.adapterConfig.inputFormat, OUTPUT_FORMAT:row.adapterConfig.outputFormat,
          FIXTURE_ID:row.id, PRIVATE_HOME:join(root,'user'), STATE_VARIABLE:variables[row.id] ?? '' },
      });
      const input = { sessionId:session.id, cwd:process.cwd(), session };
      await backend.preflight(input);
      const handle = await backend.open(input);
      try {
        const replies = [];
        const result = await handle.run({ text:'fixture question & $(never execute)', selection:backend.defaultSelection,
          onText:text=>replies.push(text) });
        assert.equal(result.status,'completed',JSON.stringify({id:row.id,result}));
        assert.equal(replies.join('').trim(), row.id+':OK');
        report.fixtureProcesses++;
        report.cases.push({id:row.id,passed:true,realDshSandbox:true,originalHomeWriteDenied:true});
      } finally { await handle.close(); }
    }
    assert.deepEqual(parent.agent.model.current(),before);
    assert.ok(!parent.agent.session.snapshotEvents().some(e=>e.type==='turn/start'));
    report.passed = true;
  } finally {
    await parent.dispose();
    await writeFile(join(root,'result.json'),JSON.stringify(report,null,2));
  }
}

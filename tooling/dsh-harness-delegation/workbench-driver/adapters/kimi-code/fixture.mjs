/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Deterministic native peer: real NDJSON over subprocess pipes, no model/network.
import { appendFile, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

if (process.argv.at(-1) !== 'acp') throw new Error('Expected native acp argument');
const home = process.env.KIMI_CODE_HOME;
const scenario = process.env.KIMI_FIXTURE_SCENARIO || 'normal';
const sessionId = process.env.KIMI_FIXTURE_ID || 'opaque-native-session';
const directory = join(home, 'sessions', sessionId);
const main = join(directory, 'agents', 'main');
const wire = join(main, 'wire.jsonl');
const send = value => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...value })}\n`);
const response = (id, result) => send({ id, result });
const record = row => appendFile(wire, `${JSON.stringify(row)}\n`);
let config = [
  { id: 'model', name: 'Model', type: 'select', currentValue: 'relay', options: [{ value: 'relay', name: 'Relay native model' }, { value: 'second', name: 'Second model' }] },
  { id: 'thinking', name: 'Thinking', type: 'select', currentValue: 'off', options: [{ value: 'off', name: 'Off' }, { value: 'high', name: 'High' }] },
  { id: 'mode', name: 'Mode', type: 'select', currentValue: scenario === 'yolo' ? 'yolo' : 'default', options: [{ value: 'default', name: 'Ask' }, { value: 'yolo', name: 'YOLO' }] },
];
if (scenario === 'consumer') {
  config = config.map(option => option.id === 'model' ? { ...option, currentValue: sessionId.endsWith('B') ? 'second' : 'relay' }
    : option.id === 'thinking' ? { ...option, currentValue: sessionId.endsWith('B') ? 'off' : 'high',
      ...(sessionId.endsWith('B') ? { options: [{ value: 'off', name: 'Off' }] } : {}) } : option);
}
let currentPrompt, currentTurn, nextRequest = 5000;
const requests = new Map();
const update = (data, target = sessionId) => send({ method: 'session/update', params: { sessionId: target, update: data } });
function ask(method, params) {
  const id = nextRequest++;
  send({ id, method, params });
  return new Promise((resolve, reject) => requests.set(id, { resolve, reject }));
}
async function finish(stopReason = 'end_turn', reason = 'completed') {
  if (!currentPrompt) return;
  const promptId = currentPrompt;
  currentPrompt = undefined;
  if (scenario !== 'missing-turn') await record({ type: 'turn.ended', turnId: currentTurn, reason });
  response(promptId, { stopReason, usage: { inputOther: 7, output: 3, inputCacheRead: 5, inputCacheCreation: 2 } });
  if (scenario === 'late') setTimeout(() => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'LATE_OLD_CONNECTION' } }), 30);
}
async function prompt(message) {
  currentPrompt = message.id;
  const text = message.params.prompt.map(part => part.text).join('\n');
  const records = (await readFile(wire, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line));
  currentTurn = 1 + Math.max(0, ...records.filter(row => row.type === 'turn.prompt').map(row => row.turnId));
  if (scenario !== 'missing-turn') await record({ type: 'turn.prompt', turnId: currentTurn, promptId: `prompt-${currentTurn}`, input: [{ type: 'text', text }], agentId: 'main' });
  if (scenario === 'wrong-turn') await record({ type: 'turn.prompt', turnId: currentTurn + 1, input: [{ type: 'text', text: 'unrelated' }] });
  if (scenario === 'exit') return process.exit(17);
  if (scenario === 'native-confinement') {
    let outsideWrite = false;
    try { await writeFile(process.env.KIMI_FIXTURE_OUTSIDE, 'forbidden'); outsideWrite = true; } catch {}
    await writeFile(join(home, 'confinement.json'), JSON.stringify({ outsideWrite, nativeHomeWrite: true }));
  }
  if (scenario === 'disconnect') { process.stdout.end(); return; }
  if (scenario === 'malformed') { process.stdout.write('not-json\n'); return; }
  if (scenario === 'consumer' && text.includes('held')) {
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'held-ready' } });
    await writeFile(join(directory, 'held-ready'), text);
    for (let index = 0; index < 1000; index++) {
      try { await readFile(join(directory, 'release')); await rm(join(directory, 'release')); return finish(); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      await delay(10);
    }
    throw new Error('Consumer did not release its held turn');
  }
  if (scenario === 'live-catalog') {
    config = config.map(option => option.id === 'model' ? { ...option, currentValue: 'second' }
      : option.id === 'thinking' ? { ...option, currentValue: 'high' } : option);
    update({ sessionUpdate: 'config_option_update', configOptions: config });
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'catalog-updated' } });
    return;
  }
  if (scenario === 'long-stream') {
    for (let index = 1; index <= 13; index++) {
      await delay(100);
      if (!currentPrompt) return;
      update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `progress-${index}` } });
    }
    return finish();
  }
  if (scenario === 'mode-change') update({ sessionUpdate: 'config_option_update', configOptions: config.map(option => option.id === 'mode' ? { ...option, currentValue: 'yolo' } : option) });
  if (['wait-cancel', 'never-cancel', 'cancel-write-failure', 'wait', 'plan-wait'].includes(scenario)) {
    if (scenario !== 'plan-wait') return;
  }
  if (scenario === 'wrong-session') {
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'WRONG_SESSION' } }, 'another-session');
    await ask('session/request_permission', { sessionId: 'another-session', toolCall: { toolCallId: 'wrong-tool', title: 'Wrong' }, options: permissionOptions() });
  }
  if (scenario === 'media') {
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'YQ==', mimeType: 'image/png' } });
    return finish();
  }
  update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking' } });
  if (['approval', 'approval-empty', 'approval-expire', 'plan', 'plan-wait', 'plan-invalid', 'question', 'request-question', 'stale-question', 'multi-question', 'secret', 'schema'].includes(scenario)) {
    let answer;
    if (['question', 'request-question', 'stale-question', 'multi-question', 'secret', 'schema'].includes(scenario)) {
      answer = await ask('elicitation/create', {
        ...(scenario === 'request-question' || scenario === 'stale-question' ? { requestId: scenario === 'stale-question' ? currentPrompt + 1000 : currentPrompt } : { sessionId }),
        mode: 'form', message: 'Choose target', requestedSchema: {
          type: 'object', required: ['target'], properties: {
            target: scenario === 'secret' ? { type: 'string', format: 'password' }
              : scenario === 'schema' ? { type: 'number' }
                : scenario === 'multi-question' ? { type: 'array', items: { type: 'string', anyOf: [{ const: 'a-native', title: 'Alpha' }, { const: 'b-native', title: 'Beta' }] } }
                : { type: 'string', oneOf: [{ const: 'a-native', title: 'Alpha' }, { const: 'b-native', title: 'Beta' }] },
          },
        },
      });
    } else {
      answer = await ask('session/request_permission', {
        sessionId, toolCall: { toolCallId: 'tool-approval', title: scenario.startsWith('plan') ? 'ExitPlanMode' : 'Bash',
          ...(scenario === 'approval-empty' ? {} : { content: [{ type: 'content', content: { type: 'text', text: 'Review native action' } }] }) },
        options: scenario.startsWith('plan') ? [
          { optionId: 'plan_opt_1', kind: 'allow_once', name: 'Approve native plan' },
          { optionId: 'plan_revise', kind: 'reject_once', name: 'Modify native plan' },
          { optionId: 'plan_reject_and_exit', kind: 'reject_once', name: scenario === 'plan-invalid' ? 'Modify native plan' : 'Reject and exit' },
        ] : permissionOptions(),
        ...(scenario === 'approval-expire' ? { _meta: { expiresAt: new Date(Date.now() + 80).toISOString() } } : {}),
      });
    }
    await appendFile(join(home, 'answers.jsonl'), `${JSON.stringify(answer)}\n`);
    if (scenario === 'plan-wait') return;
    if (!currentPrompt) return;
  }
  if (scenario === 'wire-usage') {
    await record({ type: 'usage.record', turnId: currentTurn, usage: { inputOther: 2, output: 1, inputCacheRead: 1, inputCacheCreation: 0 } });
    await record({ type: 'usage.record', turnId: currentTurn, usage: { inputOther: 4, output: 2, inputCacheRead: 2, inputCacheCreation: 1 } });
  }
  update({ sessionUpdate: 'tool_call', toolCallId: `tool-${currentTurn}`, title: 'WriteFile', kind: 'edit', status: 'in_progress', rawInput: { path: 'result.txt', content: 'new\n' } });
  update({ sessionUpdate: 'tool_call_update', toolCallId: `tool-${currentTurn}`, status: 'completed', content: [
    { type: 'content', content: { type: 'text', text: 'written' } },
    { type: 'diff', path: 'result.txt', oldText: 'old\n', newText: 'new\n' },
  ] });
  update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `answer-${currentTurn}` } });
  if (scenario === 'failed') return finish('end_turn', 'failed');
  return finish();
}
function permissionOptions() {
  return [
    { optionId: 'once', name: 'Once', kind: 'allow_once' },
    { optionId: 'always', name: 'Always', kind: 'allow_always' },
    { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
  ];
}
async function handle(message) {
  if (message.method) await appendFile(join(home, 'requests.jsonl'), `${JSON.stringify({ method: message.method, params: message.params, pid: process.pid })}\n`);
  if (!message.method) {
    const waiting = requests.get(message.id);
    if (waiting) { requests.delete(message.id); message.error ? waiting.reject(new Error('Client rejected request')) : waiting.resolve(message.result); }
    return;
  }
  switch (message.method) {
    case 'initialize':
      if (scenario === 'initialize-wait') return;
      return response(message.id, { protocolVersion: scenario === 'protocol' ? 2 : 1, agentCapabilities: { loadSession: scenario !== 'no-load' }, authMethods: [{ id: 'login', name: 'Native login' }] });
    case 'authenticate':
      if (scenario === 'auth') return send({ id: message.id, error: { code: -32000, message: 'Login required' } });
      return response(message.id, {});
    case 'session/new': {
      if (scenario === 'new-wait') return;
      if (scenario === 'new-delay') await delay(100);
      await mkdir(main, { recursive: true });
      await writeFile(join(directory, 'state.json'), JSON.stringify({ id: scenario === 'wrong-id' ? 'imposter' : sessionId, version: 1, cwd: message.params.cwd, agents: { main: { homedir: main, type: 'main' } } }));
      await appendFile(join(home, 'session_index.jsonl'), `${JSON.stringify({ sessionId, sessionDir: directory, workDir: message.params.cwd })}\n`);
      await writeFile(wire, '');
      const configOptions = scenario === 'missing-catalog' ? config.filter(option => option.id !== 'model')
        : scenario === 'invalid-current' ? config.map(option => option.id === 'model' ? { ...option, currentValue: 'missing' } : option) : config;
      if (scenario === 'idle-catalog') setTimeout(() => {
        config = config.map(option => option.id === 'model' ? { ...option, currentValue: 'second' }
          : option.id === 'thinking' ? { ...option, currentValue: 'off', options: [{ value: 'off', name: 'Off' }] } : option);
        update({ sessionUpdate: 'config_option_update', configOptions: config });
      }, 100);
      return response(message.id, { sessionId, configOptions });
    }
    case 'session/load':
      if (scenario === 'load-wait') return;
      if (scenario === 'load-corrupt-state') {
        const state = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8'));
        await writeFile(join(directory, 'state.json'), JSON.stringify({ ...state, cwd: home }));
      }
      if (scenario === 'load-no-state') await rm(join(directory, 'state.json'));
      if (scenario === 'load-catalog') config = config.map(option => option.id === 'model' ? { ...option, currentValue: 'second' }
        : option.id === 'thinking' ? { ...option, currentValue: 'high' } : option);
      return response(message.id, { ...(scenario === 'load-other-id' ? { sessionId: 'imposter' } : {}), configOptions: config });
    case 'session/set_config_option':
      config = config.map(option => option.id === message.params.configId ? { ...option, currentValue: scenario === 'config-reject' ? option.currentValue : message.params.value } : option);
      if (message.params.configId === 'model' && message.params.value === 'second') config = config.map(option => option.id === 'thinking' ? { ...option, currentValue: 'off', options: [{ value: 'off', name: 'Off' }] } : option);
      return response(message.id, { configOptions: config });
    case 'session/prompt': return prompt(message);
    case 'session/cancel':
      await record({ type: 'turn.cancel', turnId: currentTurn });
      if (scenario === 'wait-cancel') setTimeout(() => { void finish('cancelled', 'cancelled'); }, 750);
      else if (scenario !== 'never-cancel') await finish('cancelled', 'cancelled');
      return;
    default: return send({ id: message.id, error: { code: -32601, message: 'Unknown method' } });
  }
}
const lines = createInterface({ input: process.stdin });
lines.on('line', line => { void handle(JSON.parse(line)).catch(error => { process.stderr.write(`${error.stack}\n`); process.exit(20); }); });
lines.on('close', () => process.exit(0));

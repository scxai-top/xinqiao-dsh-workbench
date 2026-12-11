/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Deterministic native-protocol peer for the real SDK. It is not Qwen CLI and
// performs no model/network work. Shapes come from SDK 0.1.26 index.d.ts.
import { createInterface } from 'node:readline';
import { appendFile, mkdir } from 'node:fs/promises';
import { closeSync } from 'node:fs';
import { join } from 'node:path';
import { assistant, init, result } from './sdk-events.mjs';

const option = name => process.argv[process.argv.indexOf(name) + 1];
const id = process.argv.includes('--resume') ? option('--resume') : option('--session-id');
let model = process.argv.includes('--model') ? option('--model') : 'qwen-max';
let pending;
let scenario;
let firstResult;
const responses = new Map();
const send = message => {
  if (message.type === 'result') firstResult ??= message;
  return process.stdout.write(`${JSON.stringify(message)}\n`);
};
const permission = (number = 1) => send({
  type: 'control_request', request_id: `native-permission-${number}`,
  request: { subtype: 'can_use_tool', tool_name: 'run_shell_command', input: { command: `git status ${number}` } },
});
const withdraw = request_id => send({ type: 'control_cancel_request', request_id });
const output = text => send(assistant(id, [{ type: 'text', text }]));
const controls = createInterface({ input: process.stdin });
const project = (process.platform === 'win32' ? process.cwd().toLowerCase() : process.cwd()).replace(/[^a-zA-Z0-9]/gu, '-');
const dir = join(process.env.QWEN_RUNTIME_DIR, 'projects', project, 'chats');
async function persist(text) {
  await mkdir(dir, { recursive: true });
  await appendFile(join(dir, `${id}.jsonl`), `${JSON.stringify({
    type: 'user', sessionId: id, cwd: process.cwd(), message: { role: 'user', parts: [{ text }] },
  })}\n`);
}
if (process.env.QWEN_TEST_DELAY_EXIT === '1') process.on('SIGTERM', () => setTimeout(() => process.exit(0), 80));
for await (const line of controls) {
  const message = JSON.parse(line);
  if (message.type === 'control_request') {
    let response = {};
    const type = message.request.subtype;
    if (type === 'fixture_cancel_outgoing') {
      withdraw(message.request_id);
      continue;
    }
    if (type === 'initialize') send(init(id, process.cwd()));
    if (type === 'get_available_models') response = { models: [{ id: 'qwen-max', label: 'Qwen Max' }, { id: 'qwen-other' }] };
    if (type === 'get_context_usage') response = { modelName: model };
    if (type === 'set_model') model = message.request.model;
    send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response } });
    if (type === 'fixture_release_held' && scenario === 'wait') send(result(id));
    // Interrupt ACK intentionally emits no terminal; fixture release is explicit.
  } else if (message.type === 'user') {
    const text = message.message.content;
    scenario = text;
    await persist(text);
    if (text === 'epipe') {
      controls.close();
      process.stdin.destroy();
      try { closeSync(0); } catch {}
      send(assistant(id, [{ type: 'text', text: 'stdin closed' }]));
      setInterval(() => {}, 1000);
      break;
    }
    if (text === 'eof') { process.exit(0); }
    if (text === 'approval') {
      pending = 'native-permission-1';
      send({ type: 'control_request', request_id: pending,
        request: { subtype: 'can_use_tool', tool_name: 'run_shell_command', input: { command: 'git status' } } });
    } else if (text === 'approval-withdraw') {
      pending = 'native-permission-1';
      send({ type: 'control_request', request_id: pending,
        request: { subtype: 'can_use_tool', tool_name: 'run_shell_command', input: { command: 'git status' } } });
      setTimeout(() => {
        withdraw('native-permission-1');
        output('withdrawn');
        setTimeout(() => { send(result(id)); pending = undefined; }, 100);
      }, 40);
    } else if (text === 'approval-isolation') {
      permission(1);
      permission(2);
      setTimeout(() => {
        withdraw('unknown-request');
        output('unknown');
        setTimeout(() => {
          withdraw('native-permission-1');
          withdraw('native-permission-1');
          output('withdrawn:1');
        }, 80);
      }, 40);
    } else if (text === 'approval-mcp' || text === 'approval-mcp-withdraw') {
      pending = 'native-permission-1';
      permission();
      send({ type: 'control_request', request_id: 'native-mcp-1',
        request: { subtype: 'mcp_message', server_name: 'fixture',
          message: { jsonrpc: '2.0', method: 'fixture/method', id: 7 } } });
      if (text.endsWith('withdraw')) setTimeout(() => {
        withdraw('native-mcp-1');
        output('mcp:withdrawn');
      }, 40);
    } else if (text.startsWith('approval-')) {
      pending = 'native-permission-1';
      permission();
      if (text === 'approval-eof') setTimeout(() => process.exit(0), 60);
      if (text === 'approval-terminal') setTimeout(() => send(result(id)), 60);
      if (text === 'approval-duplicate') setTimeout(() => permission(), 60);
      if (text === 'approval-previous-result') setTimeout(() => {
        send(firstResult);
        output('previous-result-replayed');
      }, 60);
    } else if (text === 'wait') {
      send(assistant(id, [{ type: 'text', text: 'waiting' }]));
    } else {
      send(assistant(id, [{ type: 'text', text: `native:${text}` }]));
      send(result(id));
    }
  } else if (message.type === 'control_response') {
    const requestId = message.response.request_id;
    responses.set(requestId, message.response);
    if (scenario === 'approval-isolation') {
      output(`approval:${requestId}:${message.response.response?.behavior}`);
      if (requestId === 'native-permission-2') setTimeout(() => send(result(id)), 40);
    } else if (requestId === 'native-mcp-1') {
      output(`mcp:${JSON.stringify(message.response.response?.mcp_response)}`);
      if (responses.has('native-permission-1')) send(result(id));
    } else if (requestId === pending) {
      output(`approval:${message.response.response.behavior}`);
      if (scenario !== 'approval-mcp' || responses.has('native-mcp-1')) send(result(id));
      pending = undefined;
    }
  }
}

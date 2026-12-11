/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Protocol-shaped fixtures, not a captured model session. Source:
// @qwen-code/sdk 0.1.26 dist/index.d.ts SDK{System,Assistant,Result,User}Message
// and CodexHost 646151b packages/adapters/qwen-code/test/sdk-transport.test.ts.
import { randomUUID } from 'node:crypto';

export const init = (session_id, cwd) => ({
  type: 'system', subtype: 'init', uuid: randomUUID(), session_id, cwd,
  model: 'qwen-max', qwen_code_version: '0.1.0', permission_mode: 'default',
});
export const result = (session_id, fields = {}) => ({
  type: 'result', subtype: 'success', uuid: randomUUID(), session_id, is_error: false,
  duration_ms: 1, duration_api_ms: 1, num_turns: 1, result: 'ok',
  usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 }, permission_denials: [],
  ...fields,
});
export const assistant = (session_id, content, id = randomUUID()) => ({
  type: 'assistant', uuid: randomUUID(), session_id, parent_tool_use_id: null,
  message: { id, type: 'message', role: 'assistant', model: 'qwen-max', content, usage: {} },
});
export const stream = (session_id, event) => ({
  type: 'stream_event', uuid: randomUUID(), session_id, parent_tool_use_id: null, event,
});
export const toolResult = (session_id, callId, content = 'ok', is_error = false) => ({
  type: 'user', uuid: randomUUID(), session_id, parent_tool_use_id: null,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: callId, content, is_error }] },
});

// Host-owned contracts, reviewed against official docs on 2026-12-11.
// A successful install is not evidence of a supported request protocol.
const contract = (promptArgs, outputFormat, extra = {}) => Object.freeze({
  promptArgs: Object.freeze(promptArgs), outputFormat, inputFormat: 'text', ...extra,
});
const pending = reason => Object.freeze({ pendingReason: reason });
export const CLI_PROTOCOLS = Object.freeze({
  pi: contract(['--print', '--mode', 'json', '--no-session', '--no-tools'], 'pi-jsonl'),
  omp: contract(['--print', '--mode', 'json', '--no-session', '--no-tools'], 'pi-jsonl'),
  opencode: contract(['--standalone', 'run', '--format', 'json'], 'opencode-jsonl'),
  grok: contract(['--no-memory', '--no-subagents', '--permission-mode', 'dontAsk', '--output-format', 'json', '--single'], 'grok-json'),
  // Gemini and Copilot explicitly document piped stdin as headless input. In
  // Copilot, supplying -p would *replace* stdin, so never add an empty -p.
  'gemini-cli': contract(['--output-format', 'json'], 'gemini-json'),
  copilot: contract(['--silent'], 'text'),
  antigravity: pending('Antigravity 的流式输入协议需与所安装版本核对（兼容待验证）'),
  'kiro-cli': contract(['chat', '--no-interactive'], 'text'),
  codebuddy: contract(['--print', '--output-format', 'json'], 'result-json'),
  qoder: contract(['--print', '--output-format', 'text'], 'text'),
  'qoder-cn': contract(['--print', '--output-format', 'text'], 'text'),
  hermes: contract(['chat', '--query-file', '-', '--oneshot', '--format', 'text'], 'text'),
  // Devin documents a prompt file, not a stdin prompt contract. A private file
  // avoids putting conversation text in process argv or shell commands.
  devin: contract(['--print'], 'text', { inputFormat: 'file', promptFileFlag: '--prompt-file' }),
  'cursor-cli': pending('Cursor CLI 的当前官方文档已迁移；需核对所安装版本的无界面协议，不能直接套用 Grok 参数（兼容待验证）'),
  workbuddy: pending('WorkBuddy 是桌面入口，尚未确认独立的无界面对话协议（兼容待验证）'),
  zcode: pending('ZCode 桌面入口的独立无界面协议尚未确认（兼容待验证）'),
});

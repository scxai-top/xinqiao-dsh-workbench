/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Classify only known error signatures. Never expose arbitrary CLI diagnostics,
// environment values, auth URLs, JSON objects or configuration paths in errors.
export function cliFailure(name, diagnostics = '') {
  const error = (code, message) => ({ status: 'failed', error: { code, message } });
  const fatal = diagnostics.split(/\r?\n/u).filter(line => !/\b(?:WARN|INFO|DEBUG|TRACE)\b/u.test(line)).join('\n');
  if (/device not configured|not a (?:tty|terminal)|requires? (?:an? )?(?:interactive )?(?:tty|terminal)|raw mode.*not supported/iu.test(fatal)) {
    return error('CLI_TERMINAL_REQUIRED', `${name} attempted to open an interactive terminal; check its non-interactive launch arguments`);
  }
  if (/unexpected argument|unrecognized (?:argument|option)|unknown (?:argument|option)|invalid value.*(?:output-format|permission-mode)/iu.test(fatal)) {
    return error('CLI_ARGUMENTS_UNSUPPORTED', `${name} rejected its launch arguments; check the installed CLI version and configuration`);
  }
  if (/FS_PERMISSION_DENIED|EACCES|EPERM|permission denied|operation not permitted|read-only file system/iu.test(fatal)) {
    return error('CLI_STATE_PERMISSION_DENIED', `${name} could not access its required runtime files within the current sandbox`);
  }
  if (/not authenticated|authentication required|no auth credentials|please (?:run .*login|log in|sign in)|(?:invalid|expired|missing) (?:api[ _-]?key|access token)|\b(?:401 Unauthorized|403 Forbidden)\b/iu.test(fatal)) {
    return error('CLI_AUTH_REQUIRED', `${name} authentication is missing or expired; sign in using its official CLI or configure its provider credentials`);
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|certificate verify failed|unable to verify.*certificate/iu.test(fatal)) {
    return error('CLI_NETWORK_FAILED', `${name} could not reach its provider; check its network and certificate configuration`);
  }
  return error('CLI_EXITED', `${name} exited before completing the request`);
}

export function completedCliOutput(format, raw, name) {
  const invalid = () => ({ error: { code: 'CLI_OUTPUT_INVALID', message: `${name} did not return a valid structured response` } });
  const incomplete = () => ({ error: { code: 'CLI_RESPONSE_INCOMPLETE', message: `${name} did not confirm a completed response` } });
  const reply = text => typeof text === 'string' && text.trim() ? { text }
    : { error: { code: 'CLI_EMPTY_RESPONSE', message: `${name} returned no reply text` } };
  if (['pi-jsonl', 'opencode-jsonl'].includes(format)) {
    let events;
    try {
      events = raw.split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
      if (events.some(row => !row || typeof row !== 'object' || Array.isArray(row))) return invalid();
    } catch { return invalid(); }
    if (!events.length) return invalid();
    if (events.some(row => row.type === 'error' || row.is_error || row.error)) return incomplete();
    if (format === 'pi-jsonl') {
      const settled = events.findLast(row => row.type === 'agent_settled');
      const ended = events.findLast(row => row.type === 'agent_end');
      if (!ended || ended.willRetry === true || settled?.aborted) return incomplete();
      const message = events.findLast(row => row.type === 'message_end' && row.message?.role === 'assistant')?.message;
      if (!message || message.errorMessage || !['stop', 'end_turn'].includes(message.stopReason)) return incomplete();
      if (events.indexOf(ended) < events.findLastIndex(row => row.type === 'message_end')) return incomplete();
      return reply(Array.isArray(message.content) ? message.content.filter(row => row.type === 'text').map(row => row.text).join('') : undefined);
    }
    const finish = events.findLast(row => row.type === 'step_finish');
    if (!finish || !['stop', 'end_turn'].includes(finish.part?.reason)) return incomplete();
    const lastText = events.findLastIndex(row => row.type === 'text');
    if (events.indexOf(finish) < lastText) return incomplete();
    return reply(events.filter(row => row.type === 'text').map(row => row.part?.text ?? '').join(''));
  }
  if (!['grok-json', 'gemini-json', 'result-json'].includes(format)) throw new TypeError('Unsupported structured CLI output');
  let result;
  try { result = JSON.parse(raw); } catch {}
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return { error: { code: 'CLI_OUTPUT_INVALID', message: `${name} did not return a valid structured response` } };
  }
  if (format === 'gemini-json') {
    if (result.error || result.is_error) return incomplete();
    return reply(result.response);
  }
  if (format === 'result-json') {
    if (result.error || result.is_error || result.type !== 'result' || result.subtype !== 'success') return incomplete();
    return reply(result.result);
  }
  // Older bundled docs say EndTurn; installed Grok 1.0.106 emits end_turn.
  if (result.error || result.is_error || !['EndTurn', 'end_turn'].includes(result.stopReason)) {
    return { error: { code: 'CLI_RESPONSE_INCOMPLETE', message: `${name} did not confirm a completed response` } };
  }
  if (typeof result.text !== 'string' || !result.text.trim()) {
    return { error: { code: 'CLI_EMPTY_RESPONSE', message: `${name} returned no reply text` } };
  }
  return { text: result.text };
}

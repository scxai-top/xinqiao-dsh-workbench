/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { count, fault, record, requireText } from './util.mjs';

export function kimiUsage(value) {
  if (!record(value)) return undefined;
  const take = names => {
    const name = names.find(key => value[key] !== undefined);
    if (!name) return undefined;
    if (!count(value[name])) throw fault('USAGE', 'Invalid native token count');
    return value[name];
  };
  const uncached = take(['inputTokens', 'inputOther']);
  const outputTokens = take(['outputTokens', 'output']);
  const cachedInputTokens = take(['cachedInputTokens', 'cachedReadTokens', 'inputCacheRead']);
  const cacheWriteInputTokens = take(['cacheWriteInputTokens', 'cachedWriteTokens', 'inputCacheCreation']);
  const totalTokens = take(['totalTokens']);
  const sparse = {};
  for (const [field, names] of Object.entries({ contextUsedTokens: ['used', 'tokens'], contextWindowTokens: ['size'] })) {
    const number = take(names);
    if (number !== undefined) sparse[field] = number;
  }
  // Kimi inputOther/inputTokens excludes cache buckets. The shared Driver
  // expects inclusive input, unlike Kimi's original HostUsage projection.
  if (uncached === undefined || outputTokens === undefined) return Object.keys(sparse).length ? sparse : undefined;
  const inputTokens = uncached + (cachedInputTokens ?? 0) + (cacheWriteInputTokens ?? 0);
  if (!count(inputTokens) || !count(inputTokens + outputTokens) || totalTokens !== undefined && totalTokens !== inputTokens + outputTokens) throw fault('USAGE', 'Inconsistent native token total');
  return { ...sparse, inputTokens, outputTokens, totalTokens: inputTokens + outputTokens,
    ...(cachedInputTokens === undefined ? {} : { cachedInputTokens }),
    ...(cacheWriteInputTokens === undefined ? {} : { cacheWriteInputTokens }) };
}
export function wireUsage(turn) {
  const rows = turn.records.filter(row => row.type === 'usage.record').map(row => kimiUsage(row.usage));
  if (!rows.length || rows.some(row => row?.inputTokens === undefined || row.outputTokens === undefined)) return undefined;
  const result = {};
  for (const field of ['inputTokens', 'outputTokens', 'totalTokens', 'cachedInputTokens', 'cacheWriteInputTokens']) {
    if (rows.every(row => row[field] !== undefined)) {
      const total = rows.reduce((sum, row) => sum + row[field], 0);
      if (!count(total)) throw fault('USAGE', 'Native usage exceeds the supported integer limit');
      result[field] = total;
    }
  }
  return result;
}
export function canonicalTool(title, kind, input) {
  const lower = (title || '').toLowerCase();
  if (kind === 'execute' || /^(bash|shell|run)/u.test(lower)) return 'Bash';
  if (/^writ/u.test(lower) || kind === 'edit') return record(input) && ('old_string' in input || 'oldText' in input) ? 'Edit' : 'Write';
  if (/^edit/u.test(lower)) return 'Edit';
  if (kind === 'read' || /^read/u.test(lower)) return 'Read';
  if (/^(grep|search)/u.test(lower)) return 'Grep';
  if (/^(glob|find)/u.test(lower)) return 'Glob';
  return requireText(title || 'Tool', 256);
}
function jsonValue(value) {
  const serialized = JSON.stringify(value);
  if (typeof serialized !== 'string' || serialized.length > 200000) throw fault('TOOL', 'Native tool data exceeds the supported limit');
  const media = item => {
    if (!item || typeof item !== 'object') return;
    if (['image', 'audio', 'video', 'resource_link', 'resource', 'terminal'].includes(item.type)) throw fault('MEDIA_UNSUPPORTED', 'Native tool media is unsupported');
    for (const nested of Object.values(item)) media(nested);
  };
  media(value);
  return serialized;
}
export function createProjection(callbacks, loadSdk) {
  const tools = new Map();
  let chars = 0, fileBytes = 0, fileCount = 0, usage;
  const emitText = async (callback, value) => {
    if (typeof value !== 'string' || (chars += value.length) > 2000000) throw fault('OUTPUT_LIMIT', 'Native output exceeds the supported text limit');
    await callback?.(value);
  };
  return {
    get usage() { return usage; },
    async update(update) {
      const kind = update.sessionUpdate;
      if (['agent_message_chunk', 'agent_thought_chunk'].includes(kind)) {
        const part = update.content;
        if (!record(part) || !['text', 'thought', 'think'].includes(part.type)) throw fault('MEDIA_UNSUPPORTED', 'Native message content is not supported text');
        await emitText(kind === 'agent_message_chunk' ? callbacks.onText : callbacks.onReasoning, part.text ?? part.thought ?? part.think);
      } else if (kind === 'usage_update') {
        usage = kimiUsage(update);
      } else if (['tool_call', 'tool_call_update'].includes(kind)) {
        const callId = requireText(update.toolCallId, 256);
        let tool = tools.get(callId);
        if (!tool) {
          if (tools.size >= 100) throw fault('TOOL', 'Too many native tools in one turn');
          if (kind !== 'tool_call') throw fault('TOOL', 'Native tool result has no matching call');
          const args = update.rawInput ?? {};
          if (!(typeof args === 'string' || record(args))) throw fault('TOOL', 'Unsupported native tool arguments');
          jsonValue(args);
          tool = { callId, name: canonicalTool(update.title, update.kind, args), args, text: '', diffs: new Map(), ended: false };
          tools.set(callId, tool);
          await callbacks.onToolStart?.({ callId, name: tool.name, arguments: args });
        } else if (tool.ended) {
          // Exact repeated terminal snapshots are harmless; a new mutation is not.
          if (JSON.stringify(update) === tool.last) return;
          throw fault('TOOL', 'Native update changed an already terminal tool');
        } else if (kind === 'tool_call') throw fault('TOOL', 'Duplicate native tool start');
        if (update.rawInput !== undefined) jsonValue(update.rawInput);
        if (update.rawOutput !== undefined) tool.output = typeof update.rawOutput === 'string' ? update.rawOutput : jsonValue(update.rawOutput);
        if (update.content !== undefined) {
          if (!Array.isArray(update.content)) throw fault('MEDIA_UNSUPPORTED', 'Malformed native tool content');
          for (const part of update.content) {
            if (part?.type === 'diff') {
              requireText(part.path, 2048);
              if ((part.oldText !== null && typeof part.oldText !== 'string') ||
                  (part.newText !== null && typeof part.newText !== 'string') ||
                  part.oldText === null && part.newText === null ||
                  (part.oldText?.length ?? 0) + (part.newText?.length ?? 0) > 200000) throw fault('DIFF', 'Unsupported native file diff');
              tool.diffs.set(part.path, { path: part.path, oldText: part.oldText, newText: part.newText });
              if (tool.diffs.size > 100) throw fault('DIFF', 'Too many native file diffs');
            } else {
              const nested = part?.type === 'content' ? part.content : part;
              if (nested?.type !== 'text' || typeof nested.text !== 'string') throw fault('MEDIA_UNSUPPORTED', 'Native tool content contains unsupported media');
              tool.text += nested.text;
              if (tool.text.length > 200000) throw fault('OUTPUT_LIMIT', 'Native tool text exceeds the supported limit');
            }
          }
        }
        if (['completed', 'failed'].includes(update.status)) {
          tool.ended = true;
          tool.last = JSON.stringify(update);
          const diffs = [...tool.diffs.values()];
          const isError = update.status === 'failed';
          await callbacks.onToolResult?.({ callId, output: tool.output ?? tool.text, isError, ...(!isError && diffs.length ? { meta: { diffs } } : {}) });
          if (!isError && diffs.length) {
            const { createTwoFilesPatch } = await loadSdk('diff');
            const changes = diffs.map(diff => ({
              path: diff.path, kind: diff.oldText === null ? 'add' : diff.newText === null ? 'delete' : 'update',
              diff: createTwoFilesPatch(diff.path, diff.path, diff.oldText ?? '', diff.newText ?? '', '', ''),
            }));
            for (const change of changes) {
              fileBytes += change.diff.length;
              if (change.diff.length > 200000 || ++fileCount > 100 || fileBytes > 1500000) throw fault('DIFF', 'Native file changes exceed the turn limit');
            }
            await callbacks.onFileChanges?.({ itemId: callId, status: 'completed', changes });
          }
        } else if (update.status !== undefined && !['pending', 'in_progress'].includes(update.status)) {
          throw fault('TOOL', 'Unknown native tool status');
        }
      } else if (!['config_option_update', 'current_mode_update', 'available_commands_update', 'user_message_chunk', 'plan'].includes(kind)) {
        throw fault('EVENT_UNSUPPORTED', 'Unsupported native ACP session event');
      }
    },
    async finish(status) {
      for (const tool of tools.values()) {
        if (tool.ended) continue;
        if (status === 'completed') throw fault('TOOL', 'Kimi completed with an unconfirmed tool result');
        tool.ended = true;
        await callbacks.onToolResult?.({ callId: tool.callId, output: 'Native turn ended before this tool completed', isError: true });
      }
    },
  };
}

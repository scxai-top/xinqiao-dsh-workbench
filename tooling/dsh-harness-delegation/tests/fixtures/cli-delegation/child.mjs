// Controlled CLI protocol peer. No SDK, provider, network or personal state.
import assert from 'node:assert/strict';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
globalThis.fetch = () => { throw Error('Network forbidden in fixture'); };
const [id, root, ...args] = process.argv.slice(2);
const protocol = JSON.parse(await readFile(join(root, 'contracts.json'), 'utf8'))[id];
assert.deepEqual(args.slice(0, protocol.promptArgs.length), protocol.promptArgs);
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
if (protocol.inputFormat === 'file') prompt = await readFile(args[args.indexOf('--prompt-file') + 1], 'utf8');
assert.ok(prompt.trim());
assert.ok(!args.some(value => value.includes('INITIAL_TOKEN') || value.includes('FOLLOWUP_TOKEN')));
const current = prompt.split('User:\n').at(-1).trim();
const action = current.split(/\s/u)[0];
await appendFile(join(root, 'workspace', 'dispatch.jsonl'), JSON.stringify({ id, action,
  hasInitial: prompt.includes('INITIAL_TOKEN'), hasFollowup: prompt.includes('FOLLOWUP_TOKEN') }) + '\n');
if (action === 'WAIT_FOR_CANCEL') {
  await new Promise(() => setInterval(() => {}, 1000));
} else if (action === 'FORCE_AUTH_FAILURE') {
  process.stderr.write('Authentication required. Please sign in. SECRET diagnostic must not leak\n');
  process.exitCode = 1;
} else {
  const text = `${id}:OK:${action}`;
  const emit = row => process.stdout.write(JSON.stringify(row) + '\n');
  switch (protocol.outputFormat) {
    case 'text': process.stdout.write(text); break;
    case 'grok-json': emit({ text, stopReason: 'end_turn' }); break;
    case 'gemini-json': emit({ response: text, stats: {} }); break;
    case 'result-json': emit({ type: 'result', subtype: 'success', result: text }); break;
    case 'pi-jsonl':
      emit({ type: 'message_end', message: { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text }] } });
      emit({ type: 'agent_end', willRetry: false }); emit({ type: 'agent_settled' }); break;
    case 'opencode-jsonl':
      emit({ type: 'text', part: { text } }); emit({ type: 'step_finish', part: { reason: 'stop' } }); break;
    default: throw Error('Unknown fixture contract');
  }
}

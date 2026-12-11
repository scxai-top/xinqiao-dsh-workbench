/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { hasAcceptedConfinement } from '../../../platform-runtime.js';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeNativeReference, decodeNativeReference } from '../../native-reference.mjs';
import { driverError } from '../../protocol.mjs';
import { cliFailure, completedCliOutput } from './output.mjs';

const MODEL_ID = 'default';
const MAX_PROMPT_CHARS = 300000;
const MAX_OUTPUT_CHARS = 2000000;
const MAX_STDERR_BYTES = 65536;

const validText = value => typeof value === 'string' && value.length > 0 && !/[\0\r\n]/u.test(value);

function messageText(message) {
  return Array.isArray(message?.content)
    ? message.content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('\n')
    : '';
}

function replayPrompt(session, currentText) {
  const events = typeof session?.snapshotEvents === 'function' ? session.snapshotEvents() : [];
  const lines = [];
  let lastUserText;
  for (const event of events) {
    if (event?.type !== 'user/message' && event?.type !== 'assistant/message') continue;
    const message = event.data?.message ?? event.data;
    const text = messageText(message).trim();
    if (!text) continue;
    if (event.type === 'user/message') lastUserText = text;
    lines.push(`${event.type === 'user/message' ? 'User' : 'Assistant'}:\n${text}`);
  }
  if (lastUserText !== currentText.trim()) lines.push(`User:\n${currentText}`);
  const prompt = lines.join('\n\n');
  if (!prompt) return currentText;
  if (prompt.length <= MAX_PROMPT_CHARS) return prompt;
  return `[Earlier context omitted]\n${prompt.slice(-(MAX_PROMPT_CHARS - 27))}`;
}

function safeFailure(code, message) {
  return { status: 'failed', error: { code, message } };
}

function chunkText(chunk) {
  if (typeof chunk === 'string') return chunk;
  if (Buffer.isBuffer(chunk)) return chunk.toString('utf8');
  return '';
}

async function drainStderr(stream) {
  if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') return '';
  let bytes = 0;
  const chunks = [];
  try {
    for await (const chunk of stream) {
      const value = Buffer.from(chunkText(chunk));
      if (bytes < MAX_STDERR_BYTES) chunks.push(value.subarray(0, MAX_STDERR_BYTES - bytes));
      bytes += value.length;
    }
  } catch {
    // Raw diagnostics never cross the Workbench boundary.
  }
  return Buffer.concat(chunks).toString('utf8');
}

function abortReason(signal, fallback) {
  return signal?.reason ?? fallback;
}

function requireSession(input, id) {
  if (!validText(input?.sessionId) || !validText(input?.cwd) || !input.session ||
      input.session.id !== input.sessionId || input.session.header?.cwd !== input.cwd) {
    throw driverError('TRUSTED_SESSION_REQUIRED', `${id} requires the exact trusted DSH Session and cwd`);
  }
}

function modelState(id, name) {
  const selection = Object.freeze({ provider: id, model: MODEL_ID });
  const models = Object.freeze({
    groups: Object.freeze([{ id, name, models: Object.freeze([{ id: MODEL_ID, name: 'Default', available: true }]) }]),
    failures: Object.freeze([]),
  });
  return Object.freeze({
    models,
    defaultSelection: selection,
    validateSelection(value) {
      if (!value || value.provider !== id || value.model !== MODEL_ID) {
        throw driverError('WORKBENCH_MODEL_UNAVAILABLE', `${name} exposes only its default CLI route`);
      }
    },
  });
}

/**
 * Fallback for CLIs that accept a headless request on stdin and return text or
 * a declared structured response. It exposes only the common text path. A CLI
 * with a native protocol can replace this backend without changing Workbench.
 */
export function createGenericCliBackend({
  id, name = id, argv = [id], environment = {}, execution, subprocess,
  promptArgs = [], outputFormat = 'text', inputFormat = 'text', promptFileFlag,
  timeoutMs = 120000,
} = {}) {
  if (!validText(id) || !/^[a-z0-9][a-z0-9-]*$/.test(id) || !validText(name) ||
      !Array.isArray(argv) || !argv.length || argv.some(value => !validText(value)) ||
      !Array.isArray(promptArgs) || promptArgs.some(value => !validText(value)) ||
      !['text', 'grok-json', 'gemini-json', 'result-json', 'pi-jsonl', 'opencode-jsonl'].includes(outputFormat) ||
      !['text', 'file'].includes(inputFormat) ||
      (inputFormat === 'file' && !/^--[a-z][a-z-]*$/u.test(promptFileFlag ?? '')) ||
      !execution || typeof execution.prepare !== 'function' ||
      !subprocess || typeof subprocess.spawn !== 'function' ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 3600000) {
    throw new TypeError('Generic CLI requires trusted argv, execution, subprocess and timeout settings');
  }

  argv = [...argv];
  promptArgs = [...promptArgs];
  environment = { ...environment };
  const state = modelState(id, name);
  const live = new Map();
  const opening = new Set();

  function validateSelection(selection) { state.validateSelection(selection); }

  async function prepare(input, signal) {
    requireSession(input, id);
    signal?.throwIfAborted();
    if (typeof subprocess.resolveExecutable === 'function') {
      try { await subprocess.resolveExecutable(argv[0]); }
      catch { throw driverError('WORKBENCH_CLI_NOT_FOUND', `${name} executable could not be resolved`); }
    }
    const prepared = await execution.prepare({
      session: input.session,
      cwd: input.cwd,
      argv,
      storedPermission: input.storedPermission,
      signal,
    });
    if (!hasAcceptedConfinement(prepared) || !['read-only', 'workspace-write'].includes(prepared.permission) ||
        typeof prepared.assertCurrent !== 'function' || typeof prepared.launcher !== 'function') {
      try { await prepared?.close?.(); } catch {}
      throw driverError('WORKBENCH_PERMISSION_UNAVAILABLE', `${name} does not have a fully confined launcher`);
    }
    return prepared;
  }

  const backend = {
    id,
    name,
    models: state.models,
    defaultSelection: state.defaultSelection,
    modelState() { return state; },
    validateSelection,
    async preflight(input) {
      requireSession(input, id);
      if (input.reference !== undefined) decodeNativeReference(id, input.reference, input);
      const prepared = await prepare(input, input.signal);
      try { input.signal?.throwIfAborted(); }
      finally { await prepared.close(); }
    },
    async open(input) {
      requireSession(input, id);
      input.signal?.throwIfAborted();
      const nativeReference = input.reference === undefined
        ? undefined
        : decodeNativeReference(id, input.reference, input);
      if (!nativeReference && input.session.snapshotEvents().some(event => event?.type === 'turn/start')) {
        throw driverError('WORKBENCH_REFERENCE_MISSING', 'A nonempty DSH Session has no stored CLI reference');
      }
      validateSelection(input.selection ?? state.defaultSelection);
      if (live.has(input.sessionId) || opening.has(input.sessionId)) {
        throw driverError('WORKBENCH_BUSY', `${name} already owns this DSH Session`);
      }
      opening.add(input.sessionId);
      let prepared;
      try {
        prepared = await prepare(input, input.signal);
        const nativeSessionId = nativeReference?.nativeSessionId ?? `generic-${randomUUID()}`;
        const reference = input.reference ?? encodeNativeReference(id, {
          sessionId: input.sessionId,
          cwd: input.cwd,
          nativeSessionId,
        });
        const lifetime = new AbortController();
        let active;
        let closed = false;
        let broken;

        const cancel = async () => {
          const current = active;
          if (!current) return;
          current.controller.abort({ kind: 'user' });
          current.handle?.terminate?.();
          current.handle?.stdout?.destroy?.();
          current.handle?.stderr?.destroy?.();
          await current.promise?.catch(() => {});
        };
        const close = async () => {
          if (closed) return;
          closed = true;
          const errors = [];
          try { await cancel(); } catch (error) { errors.push(error); }
          try { lifetime.abort({ kind: 'disposed' }); } catch {}
          try { await prepared.close(); } catch (error) { errors.push(error); }
          if (live.get(input.sessionId)?.reference === reference) live.delete(input.sessionId);
          if (errors.length) throw new AggregateError(errors, `${name} cleanup failed`);
        };
        const execute = async (current, { text, selection, signal, onText }) => {
          if (typeof text !== 'string' || !text.trim() || text.length > 100000) {
            throw driverError('WORKBENCH_INPUT_INVALID', `${name} requires a bounded text prompt`);
          }
          if (typeof onText !== 'function') throw driverError('WORKBENCH_OUTPUT_INVALID', 'A text callback is required');
          validateSelection(selection);
          prepared.assertCurrent();
          const signals = [lifetime.signal, current.controller.signal];
          if (signal) signals.unshift(signal);
          const combined = AbortSignal.any(signals);
          combined.throwIfAborted();
          let timer;
          let timedOut = false;
          let outputLimit = false;
          let handle;
          let promptDirectory;
          const ignoreInputError = () => {}; // write callback/exit determines the outcome
          const stop = () => {
            handle?.terminate?.();
            handle?.stdout?.destroy?.();
            handle?.stderr?.destroy?.();
          };
          timer = setTimeout(() => {
            timedOut = true;
            current.controller.abort({ kind: 'timeout' });
            stop();
          }, timeoutMs);
          try {
            const launchArgv = prepared.launchArgv ?? [await prepared.launcher()];
            const prompt = `${replayPrompt(input.session, text)}\n`;
            let extraArgs = [];
            if (inputFormat === 'file') {
              promptDirectory = await mkdtemp(join(tmpdir(), 'dsh-cli-prompt-'));
              await chmod(promptDirectory, 0o700);
              const file = join(promptDirectory, 'prompt.txt');
              await writeFile(file, prompt, { mode: 0o600, flag: 'wx' });
              extraArgs = [promptFileFlag, file];
            }
            combined.throwIfAborted();
            try {
              handle = subprocess.spawn({
                argv: [...launchArgv, ...promptArgs, ...extraArgs],
                cwd: input.cwd,
                env: {...environment,...prepared.launchEnvironment},
                signal: combined,
                graceMs: 1000,
                stdio: { stdin: 'pipe', stdout: 'pipe', stderr: { maxBytes: MAX_STDERR_BYTES } },
              });
            } catch {
              return safeFailure('CLI_SPAWN_FAILED', `${name} process could not be started`);
            }
            current.handle = handle;
            if (!handle || !handle.stdin || !handle.stdout || !handle.done || typeof handle.done.then !== 'function') {
              stop();
              return safeFailure('WORKBENCH_PROCESS_INVALID', `${name} did not expose valid text process streams`);
            }
            handle.stdin.on?.('error', ignoreInputError);
            handle.stdout.setEncoding?.('utf8');
            const diagnostics = drainStderr(handle.stderr);
            const processResult = Promise.resolve(handle.done).then(
              outcome => ({ kind: 'exit', outcome }),
              () => {
                handle.stdout.destroy?.();
                return { kind: 'error' };
              },
            );
            let outputChars = 0;
            let hasText = false;
            const structuredOutput = [];
            const output = (async () => {
              try {
                for await (const chunk of handle.stdout) {
                  combined.throwIfAborted();
                  const value = chunkText(chunk);
                  if (!value) continue;
                  outputChars += value.length;
                  hasText ||= value.trim().length > 0;
                  if (outputChars > MAX_OUTPUT_CHARS) {
                    outputLimit = true;
                    current.controller.abort({ kind: 'output-limit' });
                    stop();
                    return safeFailure('WORKBENCH_OUTPUT_TOO_LARGE', `${name} output exceeds the text limit`);
                  }
                  // Keep failures and terminal/control output out of assistant
                  // messages. Emit only after a confirmed successful exit.
                  structuredOutput.push(value);
                }
                return undefined;
              } catch (error) {
                stop();
                throw error;
              }
            })();
            const abort = new Promise((_, reject) => {
              if (combined.aborted) reject(abortReason(combined, new Error('aborted')));
              else combined.addEventListener('abort', () => reject(abortReason(combined, new Error('aborted'))), { once: true });
            });
            if (inputFormat === 'text') {
              const write = new Promise((resolve, reject) => handle.stdin.write(prompt, error => error ? reject(error) : resolve()));
              try { await Promise.race([write, abort]); }
              catch (error) {
                // A CLI may reject flags/auth before reading stdin. Preserve
                // its confirmed exit/diagnostics instead of masking it as a
                // pipe error (and never retry the prompt).
                if (combined.aborted || !['EPIPE', 'ERR_STREAM_DESTROYED'].includes(error?.code)) throw error;
              }
            }
            handle.stdin.end?.();
            const [outputResult, process] = await Promise.race([Promise.all([output, processResult]), abort]);
            const diagnosticText = await diagnostics;
            if (timedOut) return safeFailure('WORKBENCH_TIMEOUT', `${name} request timed out`);
            if (combined.aborted) return { status: 'cancelled' };
            if (outputResult?.status === 'failed') return outputResult;
            if (process?.kind === 'error') return safeFailure('CLI_PROCESS_FAILED', `${name} process failed before completing the request`);
            if (!Number.isSafeInteger(process?.outcome?.exitCode)) return safeFailure('CLI_PROCESS_UNKNOWN', `${name} did not provide a confirmed exit status`);
            if (process.outcome.exitCode !== 0) return cliFailure(name, diagnosticText + '\n' + structuredOutput.join(''));
            if (!hasText) return safeFailure('CLI_EMPTY_RESPONSE', `${name} exited without a response`);
            if (outputFormat !== 'text') {
              const parsed = completedCliOutput(outputFormat, structuredOutput.join(''), name);
              if (parsed.error) return { status: 'failed', error: parsed.error };
              onText(parsed.text);
            } else {
              const text = structuredOutput.join('');
              if (/\x1b\[[?0-9;]*[A-HJKhl]|\x1b\][^\x07]*\x07/u.test(text)) {
                return safeFailure('CLI_TERMINAL_OUTPUT', `${name} returned terminal control output instead of a headless reply`);
              }
              onText(text);
            }
            return { status: 'completed' };
          } catch (error) {
            if (timedOut) return safeFailure('WORKBENCH_TIMEOUT', `${name} request timed out`);
            if (outputLimit) return safeFailure('WORKBENCH_OUTPUT_TOO_LARGE', `${name} output exceeds the text limit`);
            if (combined.aborted) return { status: 'cancelled' };
            if (error?.code === 'WORKBENCH_OUTPUT_TOO_LARGE') return safeFailure(error.code, error.message);
            if (error?.code?.startsWith?.('WORKBENCH_')) throw error;
            return safeFailure('CLI_PROCESS_FAILED', `${name} process failed before completing the request`);
          } finally {
            clearTimeout(timer);
            if (handle && typeof handle.waitForExit === 'function') {
              try { current.cleanupConfirmed = await handle.waitForExit(); }
              catch { current.cleanupConfirmed = false; }
            }
            current.handle = undefined;
            handle?.stdin?.removeListener?.('error', ignoreInputError);
            if (promptDirectory && current.cleanupConfirmed !== false) {
              await rm(promptDirectory, { recursive: true, force: true });
            }
          }
        };
        const run = async options => {
          if (closed) throw driverError('WORKBENCH_CLOSED', `${name} Session is closed`);
          if (broken) throw broken;
          if (active) throw driverError('WORKBENCH_BUSY', `${name} Session already has an active request`);
          const current = { controller: new AbortController(), handle: undefined, promise: undefined, cleanupConfirmed: true };
          active = current;
          current.promise = execute(current, options);
          try {
            const result = await current.promise;
            if (current.cleanupConfirmed === false) {
              broken = driverError('WORKBENCH_RECONCILIATION_REQUIRED', `${name} process cleanup was not confirmed`);
              return safeFailure('CLI_CLEANUP_UNCONFIRMED', `${name} process cleanup was not confirmed`);
            }
            return result;
          } catch (error) {
            if (current.cleanupConfirmed === false) {
              broken = driverError('WORKBENCH_RECONCILIATION_REQUIRED', `${name} process cleanup was not confirmed`);
            }
            throw error;
          }
          finally { if (active === current) active = undefined; }
        };
        const remote = { reference, permission: prepared.permission, run, cancel, close, hasBackgroundWork: () => false };
        live.set(input.sessionId, remote);
        return remote;
      } catch (error) {
        try { await prepared?.close?.(); } catch {}
        throw error;
      } finally {
        opening.delete(input.sessionId);
      }
    },
  };
  return backend;
}

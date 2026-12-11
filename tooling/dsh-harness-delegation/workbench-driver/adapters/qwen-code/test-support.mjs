/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { appendFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { InputStream } from './protocol.mjs';
import { createQwenCodeBackend } from './backend.mjs';
import { init } from './fixtures/sdk-events.mjs';
import { adapterTestSdkLoader } from '../../optional-sdk.mjs';
import { controlMethods } from './incoming-controls.mjs';

const temporaryBase = fileURLToPath(new URL('../../../artifacts/qwen-code-tests/', import.meta.url));

export async function setup(t, options = {}) {
  const temporary = temporaryBase;
  await mkdir(temporary, { recursive: true });
  const root = await mkdtemp(join(temporary, 'case-'));
  const cleanup = () => rm(root, { recursive: true, force: true });
  if (!options.deferCleanup) t.after(cleanup);
  const cwd = join(root, 'workspace');
  await mkdir(cwd);
  const runtime = join(cwd, '.qwen');
  const policy = { mode: 'workspace-write', workspaceRoot: cwd, additionalWritableRoots: [] };
  const session = { id: 'dsh-session' };
  const environment = { QWEN_RUNTIME_DIR: runtime };
  const queries = [], prepares = [];
  const sdk = await adapterTestSdkLoader()('@qwen-code/sdk');
  for (const name of controlMethods) FakeQuery.prototype[name] = sdk.Query.prototype[name];
  const execution = {
    async prepare(input) {
      prepares.push(input);
      if (!input.session) throw Error('missing Session');
      if (input.storedPermission === 'read-only' && policy.mode !== 'read-only') throw Object.assign(Error('widening'), { code: 'WORKBENCH_PERMISSION_WIDENING' });
      const fingerprint = JSON.stringify(policy);
      return {
        policy: structuredClone(policy), permission: policy.mode, enforcement: 'full', argv: input.argv,
        assertCurrent() {
          if (JSON.stringify(policy) !== fingerprint) throw Object.assign(Error('policy changed'), { code: 'WORKBENCH_POLICY_CHANGED' });
        },
        launcher: async () => '/confined/qwen',
        close: async () => {},
      };
    },
  };
  const loadSdk = async () => ({
    query(input) {
      const query = new FakeQuery(input, environment, options);
      queries.push(query);
      return query;
    },
  });
  const backend = createQwenCodeBackend({ execution, environment, loadSdk, timeoutMs: options.timeoutMs ?? 200 });
  return { root, cwd, runtime, policy, session, environment, queries, prepares, execution, loadSdk, backend, cleanup,
    input: { sessionId: session.id, cwd, session, selection: { provider: 'qwen-code', model: 'qwen-max' } } };
}

export class FakeQuery {
  constructor({ prompt, options }, environment, config = {}) {
    this.options = options;
    this.config = config;
    this.nativeSessionId = options.resume ?? options.sessionId;
    this.output = new InputStream();
    this.prompts = [];
    this.model = options.model ?? 'qwen-max';
    const childProcess = new EventEmitter();
    childProcess.kill = () => { this.end(); queueMicrotask(() => childProcess.emit('close', null, 'SIGTERM')); return true; };
    this.transport = { childProcess, childStdin: new PassThrough(), write: () => {} };
    this.pendingControlRequests = new Map();
    this.pendingMcpResponses = new Map();
    this.sdkMcpTransports = new Map();
    this.initialized = config.initializeError ? Promise.reject(config.initializeError) : Promise.resolve();
    this.initialized.catch(() => {});
    this.reader = (async () => {
      for await (const message of prompt) {
        if (config.persist !== false) {
          await this.persist(message.message.content, environment, options.cwd);
        }
        this.prompts.push(message);
        if (this.onPrompt) await this.onPrompt(message);
      }
    })();
    this.reader.catch(() => {});
    if (config.init !== false) queueMicrotask(() => this.emit({ ...init(this.nativeSessionId, options.cwd), ...config.initFields }));
  }
  async persist(text, environment, cwd) {
    const project = cwd.replace(/[^a-zA-Z0-9]/gu, '-');
    const dir = join(environment.QWEN_RUNTIME_DIR, 'projects', project, 'chats');
    await mkdir(dir, { recursive: true });
    await appendFile(join(dir, `${this.nativeSessionId}.jsonl`),
      `${JSON.stringify({ type: 'user', sessionId: this.nativeSessionId, cwd, message: { role: 'user', parts: [{ text }] } })}\n`);
  }
  emit(message) { this.output.push(message); }
  end() { this.output.close(); }
  getSessionId() { return this.config.getterId ?? this.nativeSessionId; }
  getAvailableModels() { return Promise.resolve({ models: [{ id: 'catalog-first', label: 'First' }, { id: 'qwen-max', label: 'Qwen Max', contextWindowSize: 1000000 }] }); }
  getContextUsage() { return Promise.resolve({ modelName: this.model }); }
  async setModel(model) { if (!this.config.ignoreModel) this.model = model; }
  async interrupt() { this.interrupts = (this.interrupts ?? 0) + 1; await this.onInterrupt?.(); }
  async close() { if (this.didClose) return; this.didClose = true; this.end(); this.transport.childProcess.emit('close', 0); }
  [Symbol.asyncIterator]() { return this.output[Symbol.asyncIterator](); }
}

export async function waitFor(check) {
  const deadline = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > deadline) throw Error('test condition timed out');
    await new Promise(resolve => setTimeout(resolve, 2));
  }
}

export function callbacks(text = 'hello', extras = {}) {
  const events = [];
  return {
    text, turn: 'turn-1', selection: { provider: 'qwen-code', model: 'qwen-max' }, events,
    onText: async value => { events.push(['text', value]); },
    onReasoning: async value => { events.push(['reasoning', value]); },
    onToolStart: async value => { events.push(['tool-start', value]); },
    onToolResult: async value => { events.push(['tool-result', value]); },
    onFileChanges: async value => { events.push(['file', value]); },
    onInteraction: async () => ({ decision: 'deny' }),
    ...extras,
  };
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { Readable, Writable } from 'node:stream';
import { bounded, deferred, fault } from './util.mjs';

// One connection serves one prompt. Re-load the same persisted native Session
// for another prompt: ACP updates have no mandatory turn ID to isolate late data.
export async function connectKimi({ prepared, subprocess, environment, cwd, loadSdk, timeoutMs, signal, onCreated, onUpdate, onPermission, onElicitation }) {
  const { ClientSideConnection, ndJsonStream } = await loadSdk('@agentclientprotocol/sdk');
  prepared.assertCurrent();
  const child = subprocess.spawn({
    argv: prepared.argv, cwd, graceMs: 1000, signal,
    env: { ...environment,...prepared.launchEnvironment, KIMI_CODE_NO_AUTO_UPDATE: '1' },
    stdio: { stdin: 'pipe', stdout: 'pipe', stderr: { maxBytes: 8192 } },
  });
  let closing = false, closePromise, failure, promptRequestId;
  const failed = deferred();
  const fail = error => {
    if (closing || failure) return;
    failure = error;
    failed.reject(error);
  };
  void child.done.then(() => fail(fault('DISCONNECTED', 'Kimi process exited without a confirmed prompt outcome')), fail);
  const abort = () => {
    const error = fault('CLOSED', 'Kimi process lifetime ended');
    fail(error);
    try { child.terminate(); } catch (cause) { error.cause = cause; }
  };
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  let connection, initialized;
  // Model work has no command deadline, but still loses to transport failure.
  const wait = promise => Promise.race([promise, failed.promise]);
  const request = (promise, operation) => bounded(wait(promise), timeoutMs, operation);
  const close = () => {
    if (closePromise) return closePromise;
    fail(fault('CLOSED', 'Kimi connection closed without a confirmed prompt outcome'));
    closing = true;
    closePromise = (async () => {
      let stopError;
      try {
        try { child.stdin?.end(); child.terminate(); } catch (error) { stopError = error; }
        // done only describes the direct command. DSH's managed range is the
        // authority for release, including descendants after the command exits.
        if (await bounded(child.waitForExit(AbortSignal.timeout(timeoutMs)), timeoutMs, 'Kimi managed range exit') !== true) {
          throw fault('CLEANUP', 'Kimi managed process range exit is unconfirmed; retry cleanup before reopening');
        }
      } catch (error) {
        if (stopError) throw new AggregateError([stopError, error], 'Kimi stop failed and managed range exit is unconfirmed');
        throw error;
      } finally {
        child.stdout?.destroy();
        child.stdin?.destroy();
      }
      if (connection) await bounded(connection.closed, timeoutMs, 'ACP stream close');
      signal?.removeEventListener('abort', abort);
    })();
    const attempt = closePromise;
    void attempt.catch(() => { if (closePromise === attempt) closePromise = undefined; });
    return attempt;
  };
  const handle = { get connection() { return connection; }, get initialized() { return initialized; },
    request, wait, close, fail, failed: failed.promise,
    get promptRequestId() { return promptRequestId; },
    assertLive() { if (closing || failure) throw failure ?? fault('CLOSED', 'Kimi connection is closed'); } };
  // Transfer cleanup ownership before handshake can fail. The backend retains
  // this handle until trusted managed-range cleanup succeeds.
  onCreated(handle);
  try {
    if (!child.stdin || !child.stdout) throw fault('TRANSPORT', 'DSH did not provide the required ACP pipes');
    child.stdin.on('error', error => fail(fault('STDIN', `Kimi ACP input failed: ${error.code || 'write error'}`)));
    child.stdout.on('error', () => fail(fault('DISCONNECTED', 'Kimi ACP output failed')));
    let pending = new Uint8Array();
    const checked = new TransformStream({
      transform(chunk, controller) {
        pending = Buffer.concat([pending, chunk]);
        let end;
        while ((end = pending.indexOf(10)) !== -1) {
          const line = pending.subarray(0, end);
          if (line.length > 8000000) throw fault('FRAME_LIMIT', 'Native ACP frame exceeds the byte limit');
          if (line.toString().trim()) {
            let message;
            try { message = JSON.parse(line.toString()); } catch { throw fault('PROTOCOL', 'Malformed native ACP JSON frame'); }
            if (!message || typeof message !== 'object' || Array.isArray(message)) throw fault('PROTOCOL', 'Native ACP frame must be a JSON-RPC object');
          }
          controller.enqueue(pending.subarray(0, end + 1));
          pending = pending.subarray(end + 1);
        }
        if (pending.length > 8000000) throw fault('FRAME_LIMIT', 'Native ACP frame exceeds the byte limit');
      },
      flush() {
        if (pending.length) throw fault('PROTOCOL', 'Native ACP stream ended with an incomplete frame');
      },
    });
    const stream = ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout).pipeThrough(checked));
    const writer = stream.writable.getWriter();
    const trackedWritable = new WritableStream({
      async write(message) {
        if (message.method === 'session/prompt') promptRequestId = message.id;
        await writer.write(message);
      },
    });
    connection = new ClientSideConnection(() => ({
      sessionUpdate: params => { if (!closing && !failure) onUpdate(params); },
      requestPermission: params => onPermission(params),
      unstable_createElicitation: params => onElicitation(params),
      extMethod: (method, params) => {
        if (method === 'elicitation/create') return onElicitation(params);
        if (method === 'session/request_permission') return onPermission(params);
        throw fault('METHOD_UNSUPPORTED', 'Unsupported native ACP client method');
      },
      extNotification: () => {},
    }), { readable: stream.readable, writable: trackedWritable });
    void connection.closed.then(() => fail(fault('DISCONNECTED', 'Kimi ACP stream closed before native terminal confirmation')), fail);
    initialized = await request(connection.initialize({
      protocolVersion: 1, clientCapabilities: { elicitation: { form: {} } },
      clientInfo: { name: 'deepseek-harness', version: '1.0.0' },
    }), 'Kimi initialize');
    if (initialized.protocolVersion !== 1) throw fault('PROTOCOL', 'Kimi requires ACP protocol 1');
    if (initialized.authMethods?.some(method => method.id === 'login')) {
      await request(connection.authenticate({ methodId: 'login' }), 'Kimi authentication');
    }
    return handle;
  } catch (error) {
    fail(error);
    throw error;
  }
}

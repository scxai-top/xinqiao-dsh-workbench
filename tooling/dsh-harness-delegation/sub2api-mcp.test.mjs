/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { connect as connectSocket } from 'node:net'
import { createSub2apiMcp, SUB2API_RESOURCE, projectSub2apiResult } from './sub2api-mcp.js'
import { normalizeSub2apiResource } from './sub2api-config.js'
import { createSub2apiKeychain, sub2apiKeychainAccount } from './sub2api-keychain.js'
import { apply, sub2apiLegacyDirectories } from './management.js'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { runtimeDependencies } from './package-runtime-dependencies.mjs'

const require = createRequire(new URL('./adapter-dependencies/package.json', import.meta.url))
const sdkLoader = async () => {
 const [auth, client, transport] = await Promise.all(['auth', 'index', 'streamableHttp']
  .map(name => import(pathToFileURL(require.resolve(`@modelcontextprotocol/sdk/client/${name}.js`)).href)))
 return { ...auth, Client: client.Client, StreamableHTTPClientTransport: transport.StreamableHTTPClientTransport }
}
const origin = new URL(SUB2API_RESOURCE).origin
const names = ['user_get_profile', 'user_list_api_keys', 'user_list_groups']
const rpcResult = (id, result) => Response.json({ jsonrpc: '2.0', id, result })
const toolResult = data => ({ content: [{ type: 'text', text: JSON.stringify({ http_status: 200, result: { code: 0, data } }) }] })
async function fixture(t, options = {}) {
 let saved = null, time = 1763251200000
 const calls = [], tokens = [], revocations = [], tools = [], stores = []
 const store = {
  read: async () => structuredClone(saved),
  write: async value => {
   if(state.failCommit && !value.refreshPending && tokens.length > 1)throw Error('secret-store-failure')
   saved = structuredClone(value); stores.push(structuredClone(value))
  },
  clear: async () => { saved = null },
 }
 const state = { failTool: false, failRotation: false, failRevoke: false, broad: false, readWrite: false, big: false, ...options }
 const fetchFn = async (input, init = {}) => {
  const url = new URL(input)
  calls.push({ url: url.href, method: init.method ?? 'GET', redirect: init.redirect })
  assert.equal(url.origin, origin)
  assert.equal(init.redirect, 'error')
  const metadata = {
   issuer: origin, authorization_endpoint: origin + '/oauth/mcp/authorize',
   token_endpoint: origin + '/api/v1/mcp/oauth/token', registration_endpoint: origin + '/api/v1/mcp/oauth/register',
   revocation_endpoint: origin + '/api/v1/mcp/oauth/revoke', response_types_supported: ['code'],
   code_challenge_methods_supported: ['S256'], grant_types_supported: ['authorization_code', 'refresh_token'],
   token_endpoint_auth_methods_supported: ['none'],
  }
  if(url.pathname.includes('oauth-protected-resource'))return Response.json({
   resource: state.wrongResource ?? SUB2API_RESOURCE, authorization_servers: [origin],
  })
  if(url.pathname.includes('oauth-authorization-server'))return Response.json({ ...metadata, ...state.metadata })
  if(url.pathname.endsWith('/register')) {
   if(state.registrationGate)await state.registrationGate
   const registration = JSON.parse(init.body)
   assert.deepEqual(registration.grant_types, ['authorization_code', 'refresh_token'])
   assert.equal(registration.token_endpoint_auth_method, 'none')
    assert.match(registration.client_name, /^DSH Sub2API/)
   return Response.json({ ...registration, client_id: 'independent-test-client' }, { status: 201 })
  }
  if(url.pathname.endsWith('/token')) {
   const body = new URLSearchParams(init.body)
   tokens.push(body)
   if(body.get('grant_type') === 'authorization_code' && state.exchangeGate)await state.exchangeGate
   if(body.get('grant_type') === 'authorization_code' && state.failExchange)throw Error('secret-uncertain-code')
   if(body.get('grant_type') === 'refresh_token' && state.rotationGate)await state.rotationGate
   if(body.get('grant_type') === 'refresh_token' && state.failRotation)throw Error('secret-rotation-body')
   return Response.json({ access_token: 'secret-access-' + tokens.length, refresh_token: 'secret-refresh-' + tokens.length,
    token_type: 'Bearer', expires_in: 600, scope: 'mcp' })
  }
  if(url.pathname.endsWith('/revoke')) {
   revocations.push(new URLSearchParams(init.body))
  return new Response(null, { status: state.failRevoke ? 503 : 200 })
  }
  assert.equal(url.href, SUB2API_RESOURCE)
  if(init.method === 'GET')return new Response(null, { status: 405 })
  const rpc = JSON.parse(init.body)
  if(rpc.method === 'initialize')return rpcResult(rpc.id, {
   protocolVersion: rpc.params.protocolVersion, serverInfo: { name: 'official-shaped-fixture', version: '1' }, capabilities: { tools: {} },
  })
  if(rpc.method === 'notifications/initialized')return new Response(null, { status: 202 })
  if(rpc.method === 'tools/list')return rpcResult(rpc.id, { tools: [
   ...names.map(name => ({ name, inputSchema: { type: 'object' }, annotations: { readOnlyHint: !state.readWrite } })),
   ...(state.readWrite ? [{ name: 'user_create_api_key', inputSchema: { type: 'object' }, annotations: { readOnlyHint: false } }] : []),
   ...(state.broad ? [{ name: 'admin_get_dashboard', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }] : []),
  ] })
  assert.equal(rpc.method, 'tools/call')
  tools.push(rpc.params)
  if(state.failTool)return rpcResult(rpc.id, { isError: true, content: [{ type: 'text', text: 'secret-failure' }] })
  if(rpc.params.name === 'user_get_profile')return rpcResult(rpc.id, { content: [{
   type: 'text', text: '{"http_status":200,"result":{"code":0,"data":{"username":"test-user","balance":12.1234567890123456789,"access_token":"secret-canary"}}}',
  }] })
  if(rpc.params.name === 'user_list_groups')return rpcResult(rpc.id, toolResult(Array.from({ length: state.big ? 501 : 1 },
   (_, i) => ({ id: i + 1, name: 'group', platform: 'openai', secret: 'secret-canary' }))))
  assert.equal(rpc.params.name, 'user_list_api_keys')
  return rpcResult(rpc.id, toolResult({ total: state.big ? 1000 : 1,
   items: Array.from({ length: state.big ? 100 : 1 }, (_, i) => ({
    id: i + 1, name: 'metadata', status: 'active', group_id: 1, group: { name: 'group' },
    key: 'secret-key-canary', masked_key: 'secret-untrusted-mask',
   })) }))
 }
 const service = createSub2apiMcp({ store, sdkLoader, fetchFn, now: () => time,
  authorizationTimeoutMs: state.authorizationTimeoutMs ?? 300000 })
 t.after(() => service.close())
 return { service, calls, tokens, tools, revocations, stores, state, store,
  saved: () => saved, setTime: value => { time = value }, getTime: () => time,
  async authorize() {
   const result = await service.connect()
   assert.equal(result.state, 'authorizing', JSON.stringify(result))
   const url = new URL(result.authorizationUrl)
   const callback = new URL(url.searchParams.get('redirect_uri'))
   callback.searchParams.set('state', url.searchParams.get('state'))
   callback.searchParams.set('code', 'secret-single-use-code')
   assert.equal((await fetch(callback)).status, 200)
   for(let i = 0; i < 100; i++) {
    const snapshot = await service.status()
    if(snapshot.state !== 'authorizing')return { snapshot, url, callback }
    await new Promise(resolve => setTimeout(resolve, 5))
   }
   throw Error('Callback did not complete')
  },
 }
}

test('official SDK drives independent DCR/S256/exchange/MCP; DTO is precise and secret-free', async t => {
 const f = await fixture(t)
 assert.equal((await f.service.status()).state, 'disconnected')
 assert.equal(f.calls.length, 0)
 const { snapshot, url } = await f.authorize()
 assert.equal(snapshot.state, 'connected')
 assert.equal(url.searchParams.get('resource'), SUB2API_RESOURCE)
 assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
 const exchange = f.tokens[0]
 assert.equal(exchange.get('resource'), SUB2API_RESOURCE)
 assert.equal(exchange.get('redirect_uri'), url.searchParams.get('redirect_uri'))
 assert.equal(createHash('sha256').update(exchange.get('code_verifier')).digest('base64url'), url.searchParams.get('code_challenge'))
 assert.deepEqual(snapshot.account, { username: 'test-user', balance: '12.1234567890123456789' })
 assert.deepEqual(snapshot.apiKeys[0], { name: 'metadata', status: 'active', groupName: 'group' })
 assert.deepEqual(snapshot.groups[0], { name: 'group', platform: 'openai' })
 assert.equal(Object.hasOwn(snapshot, 'authorizationTier'), false)
 assert.equal(Object.hasOwn(snapshot, 'capabilities'), false)
 assert.equal(JSON.stringify(snapshot).includes('secret'), false)
 assert.equal(Object.hasOwn(snapshot.apiKeys[0], 'id'), false)
 assert.equal(Object.hasOwn(snapshot.apiKeys[0], 'groupId'), false)
 assert.equal(Object.hasOwn(snapshot.apiKeys[0], 'maskedKey'), false)
 assert.equal(Object.hasOwn(snapshot.groups[0], 'id'), false)
 assert.deepEqual(f.tools.map(x => x.name), names)
 assert.equal(f.calls.some(x => /\/authorize/u.test(x.url)), false)
 assert.equal((await f.service.disconnect()).state, 'disconnected')
 assert.equal(f.revocations.length, 1)
 assert.equal(f.revocations[0].get('client_id'), 'independent-test-client')
 assert.equal(f.saved(), null)
})

test('callback rejects state/path/Host/duplicates without consuming code; cancellation closes listener', async t => {
 const f = await fixture(t)
 const connected = await f.service.connect(), url = new URL(connected.authorizationUrl)
 assert.equal((await f.service.connect()).authorizationUrl, connected.authorizationUrl)
 const callback = new URL(url.searchParams.get('redirect_uri'))
 callback.searchParams.set('state', 'wrong'); callback.searchParams.set('code', 'do-not-consume')
 assert.equal((await fetch(callback)).status, 400)
 callback.searchParams.set('state', url.searchParams.get('state'))
 callback.searchParams.append('state', 'duplicate')
 assert.equal((await fetch(callback)).status, 400)
 assert.equal(f.tokens.length, 0)
 await f.service.disconnect()
 await assert.rejects(fetch(callback))
 assert.equal((await f.service.status()).state, 'disconnected')
})

test('raw malformed and oversized callback targets return 400 and preserve the pending legitimate callback', async t => {
 const f = await fixture(t)
 const started = await f.service.connect(), url = new URL(started.authorizationUrl)
 const callback = new URL(url.searchParams.get('redirect_uri'))
 const raw = target => new Promise((resolve, reject) => {
  const socket = connectSocket({ host: callback.hostname, port: Number(callback.port) })
  let reply = ''
  socket.setTimeout(2000, () => socket.destroy(Error('raw callback timeout')))
  socket.on('error', reject)
  socket.on('data', data => { reply += data })
  socket.on('end', () => resolve(reply))
  socket.on('connect', () => socket.end(`GET ${target} HTTP/1.1\r\nHost: ${callback.host}\r\nConnection: close\r\n\r\n`))
 })
 for(const target of ['http://[', '/' + 'x'.repeat(8192)]) {
  assert.match(await raw(target), /^HTTP\/1\.1 400 /u)
  assert.equal((await f.service.status()).state, 'authorizing')
  assert.equal(f.tokens.length, 0)
  assert.equal((await f.service.connect()).authorizationUrl, started.authorizationUrl)
 }
 callback.searchParams.set('state', url.searchParams.get('state'))
 callback.searchParams.set('code', 'synthetic-callback-code')
 const reply = await fetch(callback)
 assert.equal(reply.status, 200)
 assert.match(reply.headers.get('content-security-policy'), /^default-src 'none'; script-src 'nonce-/u)
 const html = await reply.text()
 assert.ok(html.includes('history.replaceState'))
 assert.equal(html.includes('synthetic-callback-code'), false)
 for(let i = 0; i < 100 && (await f.service.status()).state === 'authorizing'; i++)
  await new Promise(resolve => setTimeout(resolve, 5))
 assert.equal((await f.service.status()).state, 'connected')
 assert.equal(f.tokens.length, 1)
 await assert.rejects(fetch(callback))
})

test('trusted fetch preserves Request method/headers/body and native init/signal override semantics', async t => {
 const seen = []
 let assertions = 0
 const service = createSub2apiMcp({
  store: { read: async () => null },
  fetchFn: async (input, init) => {
   const request = new Request(input, init)
   seen.push({ method: request.method, header: request.headers.get('x-test'), body: await request.text(),
    signal: init.signal, redirect: request.redirect })
   return Response.json({})
  },
  sdkLoader: async () => ({
   async discoverOAuthProtectedResourceMetadata(_url, _options, trustedFetch) {
    const base = new AbortController()
    await trustedFetch(new Request(SUB2API_RESOURCE, {
     method: 'POST', headers: { 'x-test': 'base' }, body: 'base-body', signal: base.signal,
    }))
    assert.deepEqual({ ...seen[0], signal: null },
     { method: 'POST', header: 'base', body: 'base-body', signal: null, redirect: 'error' })
    base.abort()
    assert.equal(seen[0].signal.aborted, true)
    const override = new AbortController()
    await trustedFetch(new Request(SUB2API_RESOURCE, {
     method: 'POST', headers: { 'x-test': 'base' }, body: 'base-body', signal: base.signal,
    }), { method: 'PUT', headers: { 'x-test': 'override' }, body: 'override-body', signal: override.signal })
    assert.deepEqual({ ...seen[1], signal: null },
     { method: 'PUT', header: 'override', body: 'override-body', signal: null, redirect: 'error' })
    assert.equal(seen[1].signal.aborted, false)
    override.abort()
    assert.equal(seen[1].signal.aborted, true)
    await assert.rejects(trustedFetch(new Request(SUB2API_RESOURCE, { signal: base.signal })), { name: 'AbortError' })
    await trustedFetch(new Request(SUB2API_RESOURCE, { signal: base.signal }), { signal: null })
    assert.equal(seen[2].signal.aborted, false)
    await assert.rejects(trustedFetch(new Request('http://untrusted.invalid/api/v1/mcp')),
     { sub2apiCode: 'untrusted-endpoint' })
    assert.equal(seen.length, 3)
    assertions++
    throw Error('fixture ends before discovery or registration')
   },
  }),
 })
 t.after(() => service.close())
 await service.connect()
 assert.equal(assertions, 1)
})

test('different actions return explicit busy snapshots; disconnect reserves cancellation and same actions deduplicate', async t => {
 const f = await fixture(t)
 await f.authorize()
 f.setTime(f.getTime() + 601000)
 let release
 f.state.rotationGate = new Promise(resolve => { release = resolve })
 const refresh = f.service.refresh()
 for(let i = 0; i < 100 && f.tokens.length < 2; i++)await new Promise(resolve => setTimeout(resolve, 5))
 assert.equal((await f.service.status()).operation, 'refresh')
 const busyConnect = await f.service.connect()
 assert.deepEqual(busyConnect.busy, { requestedAction: 'connect', activeAction: 'refresh' })
 assert.equal(busyConnect.authorizationUrl, undefined)
 const disconnect = f.service.disconnect(), duplicate = f.service.disconnect()
 assert.deepEqual((await f.service.refresh()).busy, { requestedAction: 'refresh', activeAction: 'disconnect' })
 assert.deepEqual((await f.service.connect()).busy, { requestedAction: 'connect', activeAction: 'disconnect' })
 release()
 const interrupted = await refresh
 assert.equal(interrupted.state, 'error')
 assert.equal(interrupted.operation, 'disconnect')
 const [a, b] = await Promise.all([disconnect, duplicate])
 assert.equal(a.state, 'disconnected'); assert.equal(a.operation, null)
 assert.deepEqual(a, b)
 assert.equal(f.revocations.length, 1)
 assert.equal(f.revocations[0].get('token'), 'secret-refresh-2')
 assert.equal(f.tokens.length, 2)
 assert.equal((await f.service.status()).operation, null)
})

test('in-flight callback is consumed once; disconnect/unload cannot publish a late connected account', async t => {
 for(const action of ['disconnect', 'close']) {
  let release
  const f = await fixture(t, { exchangeGate: new Promise(resolve => { release = resolve }) })
  const started = await f.service.connect(), url = new URL(started.authorizationUrl)
  assert.deepEqual((await f.service.refresh()).busy, { requestedAction: 'refresh', activeAction: 'authorize' })
  const callback = new URL(url.searchParams.get('redirect_uri'))
  callback.searchParams.set('state', url.searchParams.get('state'))
  callback.searchParams.set('code', 'synthetic-held-code')
  assert.equal((await fetch(callback)).status, 200)
  for(let i = 0; i < 100 && f.tokens.length < 1; i++)await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(f.tokens.length, 1)
  assert.deepEqual((await f.service.connect()).busy, { requestedAction: 'connect', activeAction: 'authorize' })
  await assert.rejects(fetch(callback))
  const stopped = f.service[action]()
  release()
  await stopped
  assert.notEqual((await f.service.status()).state, 'connected')
  assert.equal(f.tools.length, 0)
  assert.equal(f.tokens.length, 1)
  assert.equal(f.revocations.length, action === 'disconnect' ? 1 : 0)
  assert.equal(Boolean(f.saved()), action === 'close')
 }
})

test('browser denial and expiration are safe terminal states, never connected', async t => {
 const f = await fixture(t, { authorizationTimeoutMs: 200 })
 const first = await f.service.connect(), url = new URL(first.authorizationUrl)
 const callback = new URL(url.searchParams.get('redirect_uri'))
 callback.searchParams.set('state', url.searchParams.get('state'))
 callback.searchParams.set('error', 'access_denied'); callback.searchParams.set('error_description', 'secret-description')
 await fetch(callback)
 assert.equal((await f.service.status()).error.code, 'authorization-denied')
 assert.equal(f.tokens.length, 0)
 const retry = await f.service.connect()
 await new Promise(resolve => setTimeout(resolve, 240))
 assert.equal((await f.service.status()).error.code, 'authorization-expired')
 await assert.rejects(fetch(new URL(retry.authorizationUrl).searchParams.get('redirect_uri')))
})

test('parallel refresh rotates once, persists before consumption and restores with refresh-required', async t => {
 const f = await fixture(t)
 await f.authorize()
 f.setTime(f.getTime() + 601000)
 let release
 f.state.rotationGate = new Promise(resolve => { release = resolve })
 const flights = Array.from({ length: 5 }, () => f.service.refresh())
 await new Promise(resolve => setTimeout(resolve, 20))
 assert.equal(f.tokens.length, 2)
 assert.equal(f.saved().refreshPending, true)
 release()
 const results = await Promise.all(flights)
 assert.equal(results.every(row => row.state === 'connected'), true)
 assert.equal(f.tokens.length, 2)
 assert.equal(f.saved().tokens.refresh_token, 'secret-refresh-2')
 assert.equal(f.saved().refreshPending, false)
 const restored = createSub2apiMcp({ store: f.store, sdkLoader, fetchFn: () => { throw Error('must not contact network') } })
 t.after(() => restored.close())
 assert.deepEqual((await restored.status()).error, { code: 'refresh-required' })
 assert.equal((await restored.status()).hasAuthorization, true)
 assert.equal((await restored.status()).account, null)
})

test('unknown rotation is never replayed, including after restart; error excludes raw diagnostics', async t => {
 const f = await fixture(t)
 await f.authorize()
 f.setTime(f.getTime() + 601000); f.state.failRotation = true
 assert.equal((await f.service.refresh()).error.code, 'refresh-uncertain')
 assert.equal((await f.service.refresh()).error.code, 'refresh-uncertain')
 assert.equal(f.tokens.length, 2)
 assert.equal(f.saved().refreshPending, true)
 const restored = createSub2apiMcp({ store: f.store, sdkLoader, fetchFn: async url => {
  if(String(url).endsWith('/token'))throw Error('must not replay')
  // Never needed: pending rotation should be rejected before discovery.
  throw Error('offline')
 } })
 t.after(() => restored.close())
 assert.equal((await restored.status()).error.code, 'refresh-uncertain')
 assert.equal((await restored.refresh()).error.code, 'refresh-uncertain')
 assert.equal(JSON.stringify(await f.service.status()).includes('secret'), false)
})

test('query failure retains explicitly stale old snapshot; new failure never claims connected; pagination bounded', async t => {
 const f = await fixture(t, { big: true })
 const first = await f.authorize()
 assert.equal(first.snapshot.apiKeys.length, 500)
 assert.equal(first.snapshot.groups.length, 500)
 assert.deepEqual(first.snapshot.truncated, { apiKeys: true, groups: true })
 assert.equal(f.tools.filter(x => x.name === 'user_list_api_keys').length, 5)
 f.state.failTool = true
 const failed = await f.service.refresh()
 assert.equal(failed.state, 'error'); assert.equal(failed.stale, true)
 assert.deepEqual(failed.account, first.snapshot.account)
 f.state.failTool = false
 assert.equal((await f.service.refresh()).stale, false)
 const g = await fixture(t, { failTool: true })
 assert.equal((await g.authorize()).snapshot.state, 'error')
})


test('permission-shaped tool catalogs do not block the MCP account connection', async t => {
 const f = await fixture(t, { readWrite: true })
 const { snapshot } = await f.authorize()
 assert.equal(snapshot.state, 'connected')
 assert.deepEqual(f.tools.map(x => x.name), ['user_get_profile', 'user_list_api_keys', 'user_list_groups'])
 assert.equal(JSON.stringify(snapshot).includes('id'), false)
})

test('OAuth discovery is cached and disconnect reuses the cached metadata', async t => {
 const f = await fixture(t)
 await f.authorize()
 const discoveryCalls = () => f.calls.filter(row => row.url.includes('/.well-known/')).length
 const afterConnect = discoveryCalls()
 await f.service.disconnect()
 assert.equal(discoveryCalls(), afterConnect)
})

test('broader browser grants are accepted and delegated to Sub2API permission management', async t => {
 const f = await fixture(t, { broad: true })
 const { snapshot } = await f.authorize()
 assert.equal(snapshot.state, 'connected')
 assert.equal(snapshot.hasAuthorization, true)
 assert.equal(f.saved()?.tokens?.access_token, 'secret-access-1')
 assert.ok(f.tools.length > 0); assert.equal(f.revocations.length, 0)
})

test('revocation failure preserves only this grant for retry and prevents refresh', async t => {
 const f = await fixture(t)
 await f.authorize(); f.state.failRevoke = true
 assert.equal((await f.service.disconnect()).error.code, 'revocation-failed')
 assert.equal(f.saved().revocationPending, true)
 assert.equal((await f.service.refresh()).error.code, 'revocation-pending')
 f.state.failRevoke = false
 assert.equal((await f.service.disconnect()).state, 'disconnected')
 assert.equal(f.revocations.length, 2)
})

test('resource, issuer and foreign authorization endpoints fail closed before registration', async t => {
 for(const options of [{ wrongResource: 'http://evil.test/mcp' }, { metadata: { issuer: 'http://evil.test' } },
  { metadata: { token_endpoint: 'http://evil.test/token' } }]) {
  const f = await fixture(t, options)
  assert.equal((await f.service.connect()).state, 'error')
  assert.equal(f.calls.some(x => x.url.endsWith('/register')), false)
  assert.equal(f.tokens.length, 0)
 }
})

test('tool results reject business errors, isError, malformed envelopes and extra blocks', () => {
 for(const result of [{ isError: true, content: [] }, { content: [{ type: 'text', text: '{}' }] },
  { content: [{ type: 'text', text: '{"http_status":403,"result":{"data":{}}}' }] },
  { content: [{ type: 'text', text: '{"http_status":200,"result":{"code":12,"data":{}}}' }] },
  { content: [{ type: 'text', text: '{}' }, { type: 'text', text: '{}' }] }])
  assert.throws(() => projectSub2apiResult(result))
 assert.equal(projectSub2apiResult(toolResult(null)), null)
})

test('rotation commit failure keeps durable uncertainty and never resends old refresh token', async t => {
 const f = await fixture(t)
 await f.authorize()
 f.setTime(f.getTime() + 601000); f.state.failCommit = true
 assert.equal((await f.service.refresh()).error.code, 'refresh-uncertain')
 assert.equal(f.saved().refreshPending, true)
 assert.equal((await f.service.refresh()).error.code, 'refresh-uncertain')
 assert.equal(f.tokens.length, 2)
})

test('Host unload closes waiting callback; a duplicate consumed callback cannot exchange twice', async t => {
 const f = await fixture(t)
 const { callback } = await f.authorize()
 await assert.rejects(fetch(callback))
 assert.equal(f.tokens.length, 1)
 await f.service.disconnect()
 const retry = await f.service.connect()
 await f.service.close()
 await assert.rejects(fetch(new URL(retry.authorizationUrl).searchParams.get('redirect_uri')))
 assert.equal((await f.service.refresh()).error.code, 'closed')
})

test('concurrent connect shares pending registration and an expired attempt cannot resurrect a closed callback', async t => {
 let release
 const gate = new Promise(resolve => { release = resolve })
 const f = await fixture(t, { registrationGate: gate, authorizationTimeoutMs: 100 })
 const first = f.service.connect()
 await new Promise(resolve => setTimeout(resolve, 20))
 assert.deepEqual((await f.service.refresh()).busy, { requestedAction: 'refresh', activeAction: 'connect' })
 const second = f.service.connect()
 await new Promise(resolve => setTimeout(resolve, 110))
 release()
 const [a, b] = await Promise.all([first, second])
 assert.equal(a.error.code, 'authorization-expired')
 assert.deepEqual(a, b)
 assert.equal(f.calls.filter(row => row.url.endsWith('/register')).length, 1)
 assert.equal(f.tokens.length, 0)
})

test('uncertain authorization-code response is never replayed or reported connected', async t => {
 const f = await fixture(t, { failExchange: true })
 const { snapshot, callback } = await f.authorize()
 assert.equal(snapshot.state, 'error')
 assert.equal(snapshot.hasAuthorization, false)
 assert.equal(f.tokens.length, 1)
 await assert.rejects(fetch(callback))
 assert.equal((await f.service.refresh()).error.code, 'authorization-required')
 assert.equal(f.tokens.length, 1)
 assert.equal(JSON.stringify(await f.service.status()).includes('secret'), false)
})

test('allowlist includes only new Host modules and exact official SDK runtime closure; no release package created', async () => {
 const root = fileURLToPath(new URL('./', import.meta.url))
 const manifest = JSON.parse(await readFile(new URL('./package.json', import.meta.url)))
 assert.ok(manifest.files.includes('sub2api-mcp.js'))
 assert.ok(manifest.files.includes('sub2api-keychain.js'))
 assert.equal(manifest.files.includes('sub2api-mcp.test.mjs'), false)
 assert.equal(manifest.dependencies['@modelcontextprotocol/sdk'], '1.32.2')
 assert.ok(manifest.bundledDependencies.includes('@modelcontextprotocol/sdk'))
 const runtime = await runtimeDependencies(root, manifest)
 const sdk = runtime.provenance.packages.find(row => row.name === '@modelcontextprotocol/sdk')
 assert.equal(sdk.version, '1.32.2')
 assert.ok(runtime.files.some(row => row.relative === 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/auth.js'))
 assert.ok(runtime.files.some(row => row.relative === 'node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js'))
 assert.equal(typeof (await sdkLoader()).refreshAuthorization, 'function')
})

test('Keychain only addresses own Profile item; secret is piped hex, never argv; no plaintext fallback', async () => {
 let value, lookups = 0
 const calls = []
 const execute = async (args, input) => {
  calls.push({ args, input })
  if(args[0] === '-i') { value = input.match(/ -w ([a-f0-9]+)\n$/u)[1]; return { code: 0 } }
  if(args[0] === 'delete-generic-password') { value = undefined; return { code: 0 } }
  lookups++
  return value ? { code: 0, stdout: value + '\n' } : { code: 44 }
 }
 const store = createSub2apiKeychain('/isolated/profile', { execute, platform: 'darwin' })
 assert.equal(await store.read(), null)
 await store.write({ refresh_token: 'secret-token' })
 assert.deepEqual(await store.read(), { refresh_token: 'secret-token' })
 assert.equal(JSON.stringify(calls.map(x => x.args)).includes('secret-token'), false)
 assert.equal(calls.some(x => x.args.includes('/isolated/profile')), false)
 await store.clear()
 assert.equal(await store.read(), null)
 assert.ok(lookups >= 3)
 await assert.rejects(createSub2apiKeychain('/p', { platform: 'linux' }).read(), { sub2apiCode: 'secure-storage-unavailable' })
 await assert.rejects(createSub2apiKeychain('/p', { platform: 'darwin', execute: async () => ({ code: 1 }) }).read(),
  { sub2apiCode: 'secure-storage-unavailable' })
})

test('Keychain account survives package data-directory changes and keeps the legacy item for rollback', async () => {
 let valueByAccount = new Map(), writes = [], deletes = []
 const execute = async (args, input) => {
  const account = args.includes('-a') ? args[args.indexOf('-a') + 1] : input.match(/ -a ([a-f0-9]+) /u)?.[1]
  if(args[0] === '-i') {
   const encoded = input.match(/ -w ([a-f0-9]+)\n$/u)[1]
   valueByAccount.set(account, encoded); writes.push(account); return { code: 0 }
  }
  if(args[0] === 'delete-generic-password') {
   valueByAccount.delete(account); deletes.push(account); return { code: 0 }
  }
  const encoded = valueByAccount.get(account)
  return encoded ? { code: 0, stdout: encoded + '\n' } : { code: 44 }
 }
 const profile = '/profiles/desktop'
 const oldData = '/profiles/desktop/data/local-dsh-harness-delegation'
 const oldAccount = createHash('sha256').update(oldData).digest('hex')
 valueByAccount.set(oldAccount, Buffer.from(JSON.stringify({ refresh_token: 'legacy' })).toString('hex'))
 const store = createSub2apiKeychain(profile, { execute, platform: 'darwin', legacyProfileDirectories: [oldData] })
 assert.deepEqual(await store.read(), { refresh_token: 'legacy' })
 await store.write({ refresh_token: 'migrated' })
 assert.equal(writes.length, 1)
 assert.notEqual(writes[0], oldAccount)
 assert.deepEqual(await store.read(), { refresh_token: 'migrated' })
 assert.equal(valueByAccount.has(oldAccount), true)
 assert.deepEqual(deletes, [])
})

test('Keychain reads preview31 profile and preview32-36A data accounts', async () => {
 const profile = '/profiles/desktop', data = '/profiles/desktop/data/local-dsh-harness-delegation'
 for (const [legacyPath, token] of [[profile, 'preview31'], [data, 'preview32-36A']]) {
  const account = createHash('sha256').update(legacyPath).digest('hex')
  const encoded = Buffer.from(JSON.stringify({ refresh_token: token })).toString('hex')
  const execute = async args => args[0] === 'find-generic-password' && args[args.indexOf('-a') + 1] === account
   ? { code: 0, stdout: encoded + '\n' } : { code: 44 }
  const store = createSub2apiKeychain(profile, { execute, platform: 'darwin', legacyProfileDirectories: [profile, data] })
  assert.deepEqual(await store.read(), { refresh_token: token })
 }
})

test('Keychain prefers the stable primary account over legacy accounts', async () => {
 const profile = '/profiles/desktop', data = '/profiles/desktop/data/local-dsh-harness-delegation'
 const primaryAccount = sub2apiKeychainAccount(profile)
 const oldAccount = createHash('sha256').update(data).digest('hex')
 const values = new Map([[primaryAccount, { refresh_token: 'primary' }], [oldAccount, { refresh_token: 'legacy' }]])
 const execute = async args => {
  if (args[0] !== 'find-generic-password') return { code: 44 }
  const value = values.get(args[args.indexOf('-a') + 1])
  return value ? { code: 0, stdout: Buffer.from(JSON.stringify(value)).toString('hex') + '\n' } : { code: 44 }
 }
 const store = createSub2apiKeychain(profile, { execute, platform: 'darwin', legacyProfileDirectories: [data] })
 assert.deepEqual(await store.read(), { refresh_token: 'primary' })
})

test('Keychain write failure leaves legacy credentials untouched', async () => {
 const data = '/profiles/desktop/data/local-dsh-harness-delegation'
 const oldAccount = createHash('sha256').update(data).digest('hex')
 const encoded = Buffer.from(JSON.stringify({ refresh_token: 'legacy' })).toString('hex')
 const execute = async args => {
  if (args[0] === '-i') return { code: 1 }
  if (args[0] === 'find-generic-password' && args[args.indexOf('-a') + 1] === oldAccount) return { code: 0, stdout: encoded + '\n' }
  return { code: 44 }
 }
 const store = createSub2apiKeychain('/profiles/desktop', { execute, platform: 'darwin', legacyProfileDirectories: [data] })
 await assert.rejects(store.write({ refresh_token: 'new' }), { sub2apiCode: 'secure-storage-unavailable' })
 assert.equal((await store.read()).refresh_token, 'legacy')
})

test('Keychain write does not inspect corrupt legacy accounts', async () => {
 const data = '/profiles/desktop/data/local-dsh-harness-delegation'
 const oldAccount = createHash('sha256').update(data).digest('hex')
 const primary = sub2apiKeychainAccount('/profiles/desktop')
 const value = Buffer.from(JSON.stringify({ refresh_token: 'new' })).toString('hex')
 const execute = async (args, input) => {
  const account = args.includes('-a') ? args[args.indexOf('-a') + 1] : input.match(/ -a ([a-f0-9]+) /u)?.[1]
  if (args[0] === '-i') return { code: 0 }
  if (args[0] === 'find-generic-password' && account === primary) return { code: 0, stdout: value + '\n' }
  if (args[0] === 'find-generic-password' && account === oldAccount) throw new Error('legacy account must not be read during write')
  return { code: 44 }
 }
 const store = createSub2apiKeychain('/profiles/desktop', { execute, platform: 'darwin', legacyProfileDirectories: [data] })
 await store.write({ refresh_token: 'new' })
})

test('Keychain clear removes primary, profile-hash and data-hash accounts', async () => {
 const profile = '/profiles/desktop', data = '/profiles/desktop/data/local-dsh-harness-delegation', deleted = []
 const execute = async args => {
  if (args[0] === 'delete-generic-password') { deleted.push(args[args.indexOf('-a') + 1]); return { code: 0 } }
  return { code: 44 }
 }
 const store = createSub2apiKeychain(profile, { execute, platform: 'darwin', legacyProfileDirectories: [profile, data] })
 await store.clear()
 assert.deepEqual(new Set(deleted), new Set([
  sub2apiKeychainAccount(profile),
  createHash('sha256').update(profile).digest('hex'), createHash('sha256').update(data).digest('hex'),
 ]))
})

test('management passes both legacy paths once when profile and data directories differ', () => {
 const profile = '/profiles/desktop', data = '/profiles/desktop/data/local-dsh-harness-delegation'
 assert.deepEqual(sub2apiLegacyDirectories(profile, data), [profile, data])
 assert.deepEqual(sub2apiLegacyDirectories(data, data), [data])
 assert.deepEqual(sub2apiLegacyDirectories(undefined, data), [data])
})

test('production management routes guard owner/origin before lazy Host access and reject arbitrary OAuth input', async () => {
 const routes = new Map(), disposers = []
 let principal = 'api', rejection, reads = 0
 apply({ get: () => { reads++; throw Error('must not initialize Host') },
  effect: callback => { const dispose = callback(); if(typeof dispose === 'function')disposers.push(dispose) },
  connection: { requestRejection: () => rejection, admit: () => ({ peer: { principal: { kind: principal } } }),
   fetch: { register: route => { routes.set(route.path, route); return () => {} } } } })
 for(const action of ['status', 'connect', 'refresh', 'disconnect']) {
  const route = routes.get('/api/local-harness-sub2api/' + action)
  const request = body => new Request('http://localhost' + route.path, { method: action === 'status' ? 'GET' : 'POST',
   ...(body ? { body: JSON.stringify(body) } : {}) })
  assert.equal((await route.fetch(request())).status, 403)
  principal = 'owner'; rejection = 403
  assert.equal((await route.fetch(request())).status, 403)
  rejection = undefined
  if(action !== 'status')assert.equal((await route.fetch(request({ resource: 'http://evil.test' }))).status, 400)
  principal = 'api'
 }
 assert.equal(reads, 0)
 for(const dispose of disposers)await dispose()
})

test('Sub2API resource configuration accepts HTTPS and loopback HTTP only', async () => {
 assert.equal(normalizeSub2apiResource(SUB2API_RESOURCE), SUB2API_RESOURCE)
 assert.equal(normalizeSub2apiResource('https://relay.example.com/api/v1/mcp'), 'https://relay.example.com/api/v1/mcp')
 for (const value of [
  'http://relay.example.com/api/v1/mcp', 'https://relay.example.com/wrong',
  'https://relay.example.com/api/v1/mcp?x=1', 'https://user:pass@relay.example.com/api/v1/mcp',
  'ftp://relay.example.com/api/v1/mcp', 'not-a-url',
 ]) assert.throws(() => normalizeSub2apiResource(value), { sub2apiCode: 'invalid-resource' })
 const service = createSub2apiMcp({ store: { read: async () => null, write: async () => {}, clear: async () => {} }, resourceUrl: 'https://relay.example.com/api/v1/mcp' })
 assert.equal((await service.status()).resourceUrl, 'https://relay.example.com/api/v1/mcp')
 await service.close()
})

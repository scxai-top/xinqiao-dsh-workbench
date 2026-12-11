/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { DEFAULT_SUB2API_RESOURCE, normalizeSub2apiResource } from './sub2api-config.js'

export const SUB2API_RESOURCE = DEFAULT_SUB2API_RESOURCE
const requiredTools = ['user_get_profile', 'user_list_api_keys', 'user_list_groups']
const codeError = code => Object.assign(new Error(code), { sub2apiCode: code })
const check = (condition, code = 'protocol-invalid') => { if(!condition)throw codeError(code) }
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const text = x => typeof x === 'string' && x.length <= 256 && !/[\u0000-\u001f\u007f]/u.test(x) ? x : null
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' &&
 Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export async function loadSub2apiSdk() {
 const [auth, client, transport] = await Promise.all([
  import('@modelcontextprotocol/sdk/client/auth.js'),
  import('@modelcontextprotocol/sdk/client/index.js'),
  import('@modelcontextprotocol/sdk/client/streamableHttp.js'),
 ])
 return { ...auth, Client: client.Client, StreamableHTTPClientTransport: transport.StreamableHTTPClientTransport }
}

export function projectSub2apiResult(result) {
 check(!result?.isError && Array.isArray(result?.content) && result.content.length === 1 &&
  result.content[0].type === 'text' && typeof result.content[0].text === 'string', 'tool-failed')
 check(Buffer.byteLength(result.content[0].text) <= 2 * 1024 * 1024, 'result-too-large')
 // Preserve the server's decimal lexical value rather than rounding its balance.
 const value = JSON.parse(result.content[0].text, (key, item, context) =>
  key === 'balance' && typeof item === 'number' ? context.source : item)
 check(value.http_status >= 200 && value.http_status < 300 && object(value.result), 'tool-failed')
 check(value.result.code === undefined || value.result.code === 0, 'tool-failed')
 check(Object.hasOwn(value.result, 'data'))
 return value.result.data
}

export function createSub2apiMcp({ store, sdkLoader = loadSub2apiSdk, fetchFn = fetch,
 now = Date.now, authorizationTimeoutMs = 300000, resourceUrl = SUB2API_RESOURCE,
 clientName = 'DSH Sub2API account' } = {}) {
 resourceUrl = normalizeSub2apiResource(resourceUrl)
 const origin = new URL(resourceUrl).origin
 let state = 'disconnected', account = null, apiKeys = [], groups = [], updatedAt = null
 let error = null, truncated = { apiKeys: false, groups: false }, record = null
 let manualRevocationRequired = false
 let initialized, discoveryCache, flight, pending, closed = false, controller
 const authorizationMatches = () => Boolean(record?.tokens && record.resource === resourceUrl && record.issuer === origin)
 const snapshot = () => ({ state, resourceUrl, account, apiKeys, groups,
  updatedAt, error, stale: updatedAt !== null && state !== 'connected', truncated,
  hasAuthorization: authorizationMatches(),
  manualRevocationRequired, operation: flight?.action ?? null })
 const busy = action => ({ ...snapshot(), busy: { requestedAction: action,
  activeAction: flight?.action ?? 'authorize' } })
 const publishError = failure => {
  state = 'error'
  error = { code: failure?.sub2apiCode ?? 'connection-failed' }
  return snapshot()
 }
 const live = () => check(!closed, 'closed')
 async function initialize() {
  live()
  return initialized ??= (async () => {
   record = await store.read()
   if(record) {
    check(record.format === 1 && typeof record.resource === 'string' && typeof record.issuer === 'string' &&
     object(record.client) && typeof record.client.client_id === 'string' && object(record.tokens), 'stored-authorization-invalid')
    if(record.resource !== resourceUrl || record.issuer !== origin) {
     state = 'error'
     error = { code: 'authorization-resource-changed' }
     return
    }
    state = 'error'
    error = { code: record.refreshPending ? 'refresh-uncertain' : record.revocationPending ? 'revocation-pending' : 'refresh-required' }
   }
  })().catch(e => { initialized = undefined; throw e })
 }
 const safeStatus = async () => { try { await initialize() } catch(e) { publishError(e) } return snapshot() }
 function single(action, work, cancel = false) {
  if(flight?.action === action)return flight.promise
  if(flight && !cancel)return Promise.resolve(busy(action))
  const previous = flight
  if(cancel) { stopPending(); controller?.abort() }
  const current = { action }
  flight = current
  current.promise = (async () => {
   if(previous)await previous.promise
   controller = new AbortController()
   const result = value => ({ ...value, operation: flight === current ? null : flight?.action ?? null })
   try { await initialize(); live(); return result(await work()) }
   catch(e) { return result(publishError(e)) }
   finally { if(flight === current) { flight = undefined; controller = undefined } }
  })()
  return current.promise
 }
 async function trustedFetch(input, options = {}) {
  live()
  const url = new URL(input instanceof Request ? input.url : String(input))
  const allowed = ['/.well-known/oauth-protected-resource/api/v1/mcp', '/.well-known/oauth-protected-resource',
   '/.well-known/oauth-authorization-server', '/api/v1/mcp/oauth/register', '/api/v1/mcp/oauth/token',
   '/api/v1/mcp/oauth/revoke', '/api/v1/mcp']
  check(url.origin === origin && !url.username && !url.password && !url.search && !url.hash &&
   allowed.includes(url.pathname), 'untrusted-endpoint')
  const inputSignal = options.signal === undefined && input instanceof Request ? input.signal : options.signal
  const signal = AbortSignal.any([AbortSignal.timeout(15000), ...(controller ? [controller.signal] : []),
   ...(inputSignal ? [inputSignal] : [])])
  signal.throwIfAborted()
  const response = await fetchFn(input, { ...options, signal, redirect: 'error' })
  check(response.status < 300 || response.status >= 400, 'redirect-rejected')
  const reader = response.body?.getReader()
  let size = 0
  const chunks = []
  try {
   if(reader)for(;;) {
    const { value, done } = await reader.read()
    if(done)break
    size += value.byteLength
    check(size <= 2 * 1024 * 1024, 'result-too-large')
    chunks.push(value)
   }
  } finally { if(reader){ await reader.cancel().catch(() => {}); reader.releaseLock() } }
  return new Response([204, 205, 304].includes(response.status) ? null : Buffer.concat(chunks), {
   status: response.status, headers: response.headers,
  })
 }
 async function discover(sdk) {
  if(discoveryCache)return discoveryCache
  const pendingDiscovery = (async () => {
   const resource = await sdk.discoverOAuthProtectedResourceMetadata(resourceUrl, {
    resourceMetadataUrl: new URL('/.well-known/oauth-protected-resource/api/v1/mcp', origin),
   }, trustedFetch)
   check(resource.resource === resourceUrl && resource.authorization_servers?.length === 1 &&
    resource.authorization_servers[0] === origin, 'resource-mismatch')
   const metadata = await sdk.discoverAuthorizationServerMetadata(origin, { fetchFn: trustedFetch })
   check(metadata?.issuer === origin, 'issuer-mismatch')
   for(const [key, path] of Object.entries({ authorization_endpoint: '/oauth/mcp/authorize',
    token_endpoint: '/api/v1/mcp/oauth/token', registration_endpoint: '/api/v1/mcp/oauth/register',
    revocation_endpoint: '/api/v1/mcp/oauth/revoke' }))check(metadata[key] === origin + path, 'untrusted-endpoint')
   check(metadata.code_challenge_methods_supported?.includes('S256') &&
    metadata.token_endpoint_auth_methods_supported?.includes('none'), 'protocol-invalid')
   return metadata
  })()
  discoveryCache = pendingDiscovery
  try { return await pendingDiscovery } catch(error) {
   if(discoveryCache === pendingDiscovery)discoveryCache = undefined
   throw error
  }
 }
 function stopPending() {
  if(!pending)return
  clearTimeout(pending.timer)
  pending.server.close()
  pending.server.closeIdleConnections()
  pending = undefined
 }
 async function saveTokens(tokens, client) {
  check(typeof tokens.access_token === 'string' && typeof tokens.refresh_token === 'string' &&
   tokens.token_type?.toLowerCase() === 'bearer' && (tokens.scope === undefined || tokens.scope === 'mcp') &&
   Number.isFinite(tokens.expires_in) && tokens.expires_in > 0 && tokens.expires_in <= 600, 'token-invalid')
  record = { format: 1, resource: resourceUrl, issuer: origin, client,
   tokens, expiresAt: now() + tokens.expires_in * 1000, refreshPending: false, revocationPending: false }
  try { await store.write(record) } catch(e) { record.refreshPending = true; throw e }
 }
 async function refreshToken(sdk, metadata) {
  check(authorizationMatches(), 'authorization-required')
  check(!record.refreshPending && !record.revocationPending,
   record.refreshPending ? 'refresh-uncertain' : 'revocation-pending')
  if(now() < record.expiresAt - 30000)return
  // Write the intent before rotation. A lost response or failed commit must not
  // reuse the consumed refresh token on retry or after Host restart.
  record.refreshPending = true
  await store.write(record)
  try {
   const tokens = await sdk.refreshAuthorization(origin, { metadata, clientInformation: record.client,
    refreshToken: record.tokens.refresh_token, resource: new URL(resourceUrl), fetchFn: trustedFetch })
   await saveTokens(tokens, record.client)
  } catch { if(record)record.refreshPending = true; throw codeError('refresh-uncertain') }
 }
 async function readAccount(sdk) {
  const client = new sdk.Client({ name: clientName, version: '1.0.0' })
  const transport = new sdk.StreamableHTTPClientTransport(new URL(resourceUrl), {
   fetch: trustedFetch, requestInit: { headers: { Authorization: `Bearer ${record.tokens.access_token}` } },
  })
  try {
   await client.connect(transport, { timeout: 15000 })
   const call = async (name, args = {}) => {
    check(requiredTools.includes(name))
    return projectSub2apiResult(await client.callTool({ name, arguments: args }, undefined, { timeout: 15000 }))
   }
   // These independent reads are deliberately started together. Additional key
   // pages, when present, are fetched only after the first page is available.
   const [profile, firstKeyPage, groupData] = await Promise.all([
    call('user_get_profile'),
    call('user_list_api_keys', { query: { page: 1, page_size: 100 } }),
    call('user_list_groups'),
   ])
   check(object(profile))
   const nextAccount = { username: text(profile.username), balance:
    typeof profile.balance === 'string' && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/u.test(profile.balance) ? profile.balance : null }
   check(nextAccount.username !== null, 'account-invalid')
   check(object(firstKeyPage) && Array.isArray(firstKeyPage.items) && firstKeyPage.items.length <= 100, 'keys-invalid')
   check(Number.isSafeInteger(firstKeyPage.total) && firstKeyPage.total >= 0, 'keys-invalid')
   const keys = [...firstKeyPage.items]
   let keysTruncated = firstKeyPage.total > 100
   for(let page = 2; page <= 5 && keysTruncated; page++) {
    const data = await call('user_list_api_keys', { query: { page, page_size: 100 } })
    check(object(data) && Array.isArray(data.items) && data.items.length <= 100, 'keys-invalid')
    keys.push(...data.items)
    check(Number.isSafeInteger(data.total) && data.total >= 0, 'keys-invalid')
    keysTruncated = page * 100 < data.total
   }
   check(Array.isArray(groupData), 'groups-invalid')
   const nextGroups = groupData.slice(0, 500).map(row => ({
    name: text(row.name), platform: text(row.platform),
   }))
   const nextKeys = keys.map(row => ({
    name: text(row.name), status: text(row.status), groupName: text(row.group?.name ?? row.group_name),
   }))
   live()
   account = nextAccount; apiKeys = nextKeys; groups = nextGroups
   truncated = { apiKeys: keysTruncated, groups: groupData.length > 500 }
   state = 'connected'; updatedAt = new Date(now()).toISOString(); error = null
   try { await store.write(record) } catch { throw codeError('secure-storage-unavailable') }
   return snapshot()
  } finally { await client.close().catch(() => {}); await transport.close().catch(() => {}) }
 }
 async function refresh() {
  if(pending && !flight)return busy('refresh')
  return single('refresh', async () => {
   check(authorizationMatches(), 'authorization-required')
   check(!record.refreshPending && !record.revocationPending,
    record.refreshPending ? 'refresh-uncertain' : 'revocation-pending')
   const sdk = await sdkLoader(), metadata = await discover(sdk)
   await refreshToken(sdk, metadata)
   return readAccount(sdk)
  })
 }
 async function connect() {
  if(!flight && pending?.url)return { ...snapshot(), authorizationUrl: pending.url, expiresAt: pending.expiresAt }
  return single('connect', async () => {
   check(!authorizationMatches(), 'disconnect-required')
   const sdk = await sdkLoader(), metadata = await discover(sdk)
   const csrf = randomBytes(32).toString('base64url'), path = '/callback/' + randomBytes(24).toString('hex')
   const server = createServer()
   server.requestTimeout = 10000
   server.headersTimeout = 10000
   server.maxHeadersCount = 32
   await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
   if(closed || controller?.signal.aborted) {
    server.close()
    throw codeError('closed')
   }
   const redirectUrl = `http://127.0.0.1:${server.address().port}${path}`
   const redirectTarget = new URL(redirectUrl)
   const attempt = { server, csrf, redirectUrl, consumed: false, expiresAt: new Date(now() + authorizationTimeoutMs).toISOString() }
   pending = attempt
   state = 'authorizing'; error = null
   attempt.timer = setTimeout(() => {
    if(pending !== attempt || attempt.consumed)return
    stopPending(); publishError(codeError('authorization-expired'))
   }, authorizationTimeoutMs)
   attempt.timer.unref()
   try {
    const client = await sdk.registerClient(origin, { metadata, fetchFn: trustedFetch, clientMetadata: {
     client_name: clientName, redirect_uris: [redirectUrl],
     grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
     token_endpoint_auth_method: 'none', scope: 'mcp',
    } })
    check(!client.client_secret && typeof client.client_id === 'string', 'client-invalid')
    const start = await sdk.startAuthorization(origin, { metadata, clientInformation: client, redirectUrl,
     scope: 'mcp', state: csrf, resource: new URL(resourceUrl) })
    live()
    check(pending === attempt, 'authorization-expired')
    check(start.authorizationUrl.origin === origin && start.authorizationUrl.pathname === '/oauth/mcp/authorize')
    attempt.url = start.authorizationUrl.href
    server.on('request', (request, response) => {
     response.setHeader('Cache-Control', 'no-store')
     response.setHeader('Referrer-Policy', 'no-referrer')
     response.setHeader('Content-Type', 'text/plain; charset=utf-8')
     if(typeof request.url !== 'string' || request.url.length > 8192) {
      response.writeHead(400); response.end('Invalid authorization callback.'); return
     }
     let url
     try { url = new URL(request.url, redirectUrl) } catch {
      response.writeHead(400); response.end('Invalid authorization callback.'); return
     }
     if(pending !== attempt || attempt.consumed || request.method !== 'GET' || request.headers.host !== redirectTarget.host ||
      url.origin !== redirectTarget.origin || url.pathname !== path ||
      !equal(url.searchParams.get('state'), csrf) ||
      [...url.searchParams.keys()].some(key => !['state', 'code', 'error', 'error_description'].includes(key) || url.searchParams.getAll(key).length !== 1)) {
      response.writeHead(400); response.end('Invalid authorization callback.'); return
     }
     const code = url.searchParams.get('code')
     const denied = url.searchParams.has('error')
     if(!denied && (!code || code.length > 4096)) { response.writeHead(400); response.end('Invalid authorization callback.'); return }
     attempt.consumed = true
     const nonce = randomBytes(24).toString('base64')
     response.setHeader('Content-Type', 'text/html; charset=utf-8')
     response.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`)
     response.end(`<!doctype html><meta charset="utf-8"><script nonce="${nonce}">history.replaceState(null,'',location.pathname)</script><p>Authorization response received. Return to DSH.</p>`)
     stopPending()
     if(denied) { publishError(codeError('authorization-denied')); return }
     void single('authorize', async () => {
      const tokens = await sdk.exchangeAuthorization(origin, { metadata, clientInformation: client,
       authorizationCode: code, codeVerifier: start.codeVerifier, redirectUri: redirectUrl,
       resource: new URL(resourceUrl), fetchFn: trustedFetch })
      await saveTokens(tokens, client)
      return readAccount(sdk)
     })
    })
    state = 'authorizing'; error = null
    return { ...snapshot(), authorizationUrl: attempt.url, expiresAt: attempt.expiresAt }
   } catch(e) { stopPending(); throw e }
  })
 }
 async function revokeStored(sdk, { clearLocalOnFailure = false } = {}) {
  if(!authorizationMatches()) {
   await store.clear()
   record = null
   return
  }
  if(clearLocalOnFailure) {
   let remoteFailure
   try { record.revocationPending = true; await store.write(record) } catch {}
   try {
    const metadata = await discover(sdk)
    const response = await trustedFetch(metadata.revocation_endpoint, { method: 'POST',
     headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
     body: new URLSearchParams({ client_id: record.client.client_id, token: record.tokens.refresh_token, token_type_hint: 'refresh_token' }) })
    check(response.ok, 'revocation-failed')
   } catch(error) { remoteFailure = error }
   await store.clear()
   record = null
   if(remoteFailure) {
    manualRevocationRequired = true
    throw codeError('revocation-failed')
   }
   return
  }
  record.revocationPending = true
  await store.write(record)
  const metadata = await discover(sdk)
  const response = await trustedFetch(metadata.revocation_endpoint, { method: 'POST',
   headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
   body: new URLSearchParams({ client_id: record.client.client_id, token: record.tokens.refresh_token, token_type_hint: 'refresh_token' }) })
  check(response.ok, 'revocation-failed')
  await store.clear()
  record = null
 }
 async function disconnect() {
  return single('disconnect', async () => {
   account = null; apiKeys = []; groups = []; updatedAt = null
   manualRevocationRequired = false
   await revokeStored(await sdkLoader())
   state = 'disconnected'; error = null
   truncated = { apiKeys: false, groups: false }
   return snapshot()
  }, true)
 }
 return {
  status: safeStatus, connect, refresh, disconnect,
  async close() { closed = true; stopPending(); controller?.abort(); await flight?.promise },
 }
}

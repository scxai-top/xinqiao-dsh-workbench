/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { join } from 'node:path'
import { createWindowsSecureStorage } from './windows-secure-storage.js'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'

const service = 'com.local.dsh-harness-delegation.sub2api-test.v1'
const namespace = 'dsh-harness-delegation/sub2api'
const failure = () => Object.assign(new Error('Secure storage unavailable'), { sub2apiCode: 'secure-storage-unavailable' })

async function run(args, input) {
 return new Promise((resolve, reject) => {
  const child = spawn('/usr/bin/security', args, { stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = '', stderr = ''
  const timer = setTimeout(() => child.kill('SIGKILL'), 15000)
  child.stdout.on('data', data => { stdout += data; if(stdout.length > 262144)child.kill('SIGKILL') })
  child.stderr.on('data', data => { stderr += data; if(stderr.length > 262144)child.kill('SIGKILL') })
  child.once('error', () => { clearTimeout(timer); reject(failure()) })
  child.once('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
  child.stdin.on('error', () => {})
  child.stdin.end(input)
 })
}

export function sub2apiKeychainAccount(profileIdentity) {
 if(typeof profileIdentity !== 'string' || !profileIdentity)throw failure()
 return createHash('sha256').update(namespace).update('\0').update(profileIdentity).digest('hex')
}

// Only this plugin/Profile/resource's item is addressed. Secrets travel through a
// pipe, never command-line arguments, environment variables or plaintext files.
// The primary account is derived from the stable DSH Profile identity. Older
// releases hashed the plugin data directory; those accounts remain readable for
// rollback and are removed only by an explicit clear() (migration方案 A).
export function createSub2apiKeychain(profileIdentity, {
 execute = run, platform = process.platform, legacyProfileDirectories = [], secureDirectory, crypt,
} = {}) {
 if(platform==='win32')return createWindowsSecureStorage(secureDirectory??join(profileIdentity,'data','local-dsh-harness-delegation','secure-storage'),sub2apiKeychainAccount(profileIdentity),{crypt})
 const accounts = [sub2apiKeychainAccount(profileIdentity),
  ...legacyProfileDirectories.filter(value => typeof value === 'string' && value)
   .map(value => createHash('sha256').update(value).digest('hex'))]
  .filter((value, index, all) => all.indexOf(value) === index)
 const args = account => ['-s', service, '-a', account]
 const supported = () => { if(platform !== 'darwin')throw failure() }
 async function readEncoded(account) {
  const result = await execute(['find-generic-password', ...args(account), '-w'])
  if(result.code === 44)return null
  if(result.code !== 0)throw failure()
  const encoded = result.stdout.trim()
  if(!/^(?:[a-f0-9]{2})+$/u.test(encoded) || encoded.length > 131072)throw failure()
  try { return JSON.parse(Buffer.from(encoded, 'hex').toString('utf8')) } catch { throw failure() }
 }
 async function read() {
  supported()
  for(const account of accounts) {
   const value = await readEncoded(account)
   if(value !== null)return value
  }
  return null
 }
 return {
  read,
  async write(value) {
   supported()
   const encoded = Buffer.from(JSON.stringify(value)).toString('hex')
   if(encoded.length > 131072)throw failure()
   // security's interactive parser receives only fixed words and hexadecimal
   // values; no shell is involved. Read-back detects interactive command errors.
   const result = await execute(['-i'], `add-generic-password -U -s ${service} -a ${accounts[0]} -w ${encoded}\n`)
   if(result.code !== 0 || JSON.stringify(await readEncoded(accounts[0])) !== JSON.stringify(value))throw failure()
  },
  async clear() {
   supported()
   for(const account of accounts) {
    const result = await execute(['delete-generic-password', ...args(account)])
    if(result.code !== 0 && result.code !== 44)throw failure()
   }
  },
 }
}

/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

// Restricted Claude ignores settings files. Bridge only connection/model env,
// never hooks, permission rules, shell initialization, or arbitrary settings.
const supported = key => [
 'ANTHROPIC_AUTH_TOKEN','ANTHROPIC_API_KEY','ANTHROPIC_BASE_URL','ANTHROPIC_MODEL',
 'CLAUDE_CODE_SUBAGENT_MODEL',
].includes(key) || /^ANTHROPIC_DEFAULT_(?:HAIKU|SONNET|OPUS|FABLE)_MODEL(?:_NAME)?$/.test(key)
const unsafe = key => /^(?:BASH_FUNC_|__BASH_FUNC<|LD_|DYLD_)/.test(key) || [
 'BASH_ENV','ENV','SHELLOPTS','BASHOPTS','CDPATH','GLOBIGNORE','PROMPT_COMMAND','PS4',
 'NODE_OPTIONS','NODE_PATH','BUN_OPTIONS','CLAUDE_CODE_SHELL_PREFIX','CLAUDE_CODE_SHELL_LAUNCHER_SCRIPT',
].includes(key)

export async function claudeRestrictedEnvironment(environment = process.env, signal) {
 signal?.throwIfAborted()
 const root = environment.CLAUDE_CONFIG_DIR || join(environment.HOME || environment.USERPROFILE || homedir(), '.claude')
 if (!isAbsolute(root) || root.includes('\0')) throw Error('Claude configuration root must be absolute')
 let file, settings
 try {
  file = await open(join(root, 'settings.json'), 'r')
  const stat = await file.stat()
  if (!stat.isFile() || stat.size > 262144) throw Error('Unsupported Claude settings file')
  settings = JSON.parse(await file.readFile({ encoding:'utf8', signal }))
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw Error('Invalid Claude settings')
 } catch (error) {
  if (error.code !== 'ENOENT') throw Error('Claude connection settings could not be loaded')
 } finally { await file?.close() }
 signal?.throwIfAborted()
 const configured = settings?.env
 if (configured !== undefined && (!configured || typeof configured !== 'object' || Array.isArray(configured))) {
  throw Error('Claude connection settings must contain an environment object')
 }
 const result = {}
 for (const [key,value] of Object.entries(configured ?? {})) {
  if (!supported(key)) continue
  if (typeof value !== 'string' || value.length > 32768 || /[\0\r\n]/.test(value)) {
   throw Error('Claude connection settings contain an invalid supported value')
  }
  result[key] = value
 }
 // Explicit process environment wins, including an intentional empty value.
 for (const [key,value] of Object.entries(environment)) {
  if (supported(key) && value !== undefined) {
   if (typeof value !== 'string' || value.length > 32768 || /[\0\r\n]/.test(value)) throw Error('Invalid Claude connection environment')
   result[key] = value
  }
  if (unsafe(key)) result[key] = undefined
 }
 return {
  ...result, CLAUDE_CONFIG_DIR:root, BASH_ENV:undefined, ENV:undefined,
  ...(process.platform==='win32'?{}:{SHELL:'/bin/bash', CLAUDE_CODE_SHELL:'/bin/bash'}),
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS:'1', CLAUDE_AUTO_BACKGROUND_TASKS:'0',
 }
}

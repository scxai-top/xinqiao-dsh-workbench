/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Platform boundaries shared by launchers; never route user argv through cmd.exe. */
import { stat, readFile } from 'node:fs/promises'
import path from 'node:path'

export const pathWithin = (root, target, paths = path) => {
 const relative = paths.relative(root, target)
 return relative === '' || relative !== '..' && !relative.startsWith(`..${paths.sep}`) && !paths.isAbsolute(relative)
}
export const shellQuote = value => `'${value.replaceAll("'", "'\\''")}'`
export const bashPath = value => value.replaceAll('\\', '/')
const exists = async file => { try { return (await stat(file)).isFile() } catch { return false } }
const json = async file => JSON.parse(await readFile(file, 'utf8'))

export async function resolveWindowsBash({ env = process.env, resolveExecutable, fileExists = exists } = {}) {
 const paths = path.win32
 const explicit = env.CLAUDE_CODE_GIT_BASH_PATH
 const candidates = explicit ? [explicit] : [
  ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && paths.join(env.LOCALAPPDATA, 'Programs')]
   .filter(Boolean).flatMap(root => [paths.join(root, 'Git', 'bin', 'bash.exe'), paths.join(root, 'Git', 'usr', 'bin', 'bash.exe')]),
 ]
 if (!explicit && resolveExecutable) {
  try { const git = await resolveExecutable('git.exe'); candidates.push(paths.resolve(paths.dirname(git), '../bin/bash.exe')) } catch {}
 }
 for (const file of candidates) if (paths.isAbsolute(file) && !/[\0\r\n]/u.test(file) && await fileExists(file)) return file
 throw Error('Windows Claude requires Git for Windows. Set CLAUDE_CODE_GIT_BASH_PATH to an absolute bash.exe path, then restart DSH.')
}

/** Resolve npm Windows shims to their declared JS bin. No shell interpretation. */
export async function resolveCliLaunch({ argv, command, packageName, subprocess, profileContext,
 platform = process.platform, env = process.env, execPath = process.execPath, fileExists = exists, readJson = json }) {
 if (platform !== 'win32') return { argv: [...argv] }
 const paths = path.win32
 const found = await subprocess.resolveExecutable(argv[0])
 const extension = paths.extname(found).toLowerCase()
 const manager = profileContext?.packageManager
 const runtime = async () => {
  if (manager?.env?.ELECTRON_RUN_AS_NODE === '1' && manager.command) return { node: manager.command, env: { ELECTRON_RUN_AS_NODE: '1' } }
  for (const candidate of [paths.basename(execPath).toLowerCase() === 'node.exe' ? execPath : null, 'node.exe']) {
   if (!candidate) continue
   try { return { node: await subprocess.resolveExecutable(candidate) } } catch {}
  }
  throw Error('Windows CLI launcher needs Node.js 22+ or the DSH package-manager runtime.')
 }
 if (['.js', '.mjs', '.cjs'].includes(extension)) { const node = await runtime(); return { argv: [node.node, found, ...argv.slice(1)], env: node.env } }
 if (!['.cmd', '.bat', '.ps1'].includes(extension)) return { argv: [found, ...argv.slice(1)] }
 if (!packageName) throw Error('Windows shell shims are not executable directly. Configure the CLI .exe or [node.exe, cli.js] argv instead.')
 const roots = [paths.join(paths.dirname(found), 'node_modules'), env.APPDATA && paths.join(env.APPDATA, 'npm', 'node_modules')].filter(Boolean)
 for (const root of roots) {
  const directory = paths.join(root, packageName)
  try {
   const manifest = await readJson(paths.join(directory, 'package.json'))
   if (manifest.name !== packageName) continue
   const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[command]
   if (typeof bin !== 'string' || paths.isAbsolute(bin) || /[\0\r\n]/u.test(bin)) continue
   const entry = paths.resolve(directory, bin)
   if (!pathWithin(directory, entry, paths) || !await fileExists(entry) || !/\.[cm]?js$/iu.test(entry)) continue
   const node = await runtime()
   return { argv: [node.node, entry, ...argv.slice(1)], env: node.env }
  } catch (error) { if (/needs Node/u.test(error.message)) throw error }
 }
 throw Error(`Cannot resolve ${command || 'CLI'} Windows shim. Configure its .exe or Node.js entry explicitly.`)
}

const accepted = new WeakSet()
/** Preserve 'partial' honestly. Only explicit opt-in to the official Windows ACL runner is accepted. */
export function acceptConfinement(wrapped, { platform = process.platform, windowsSandbox = 'strict', warn } = {}) {
 if (!Array.isArray(wrapped?.argv) || !wrapped.argv.length || wrapped.argv.some(value => typeof value !== 'string' || !value || /[\0\r\n]/u.test(value))) return false
 if (wrapped.enforcement === 'full') return true
 if (platform !== 'win32' || windowsSandbox !== 'native-acl' || wrapped.enforcement !== 'partial' ||
  !wrapped.runnerFailureRules?.some(rule => rule.fatalSignatures?.includes('windows-acl-run: '))) return false
 accepted.add(wrapped)
 warn?.('Windows native ACL sandbox is partial: reads and NTFS hard-link aliases are not fully confined. Explicit windowsSandbox=native-acl is enabled.')
 return true
}
export const hasAcceptedConfinement = value => value?.enforcement === 'full' || accepted.has(value)
export function transferConfinement(source, target) { if (accepted.has(source)) accepted.add(target); return target }

/** Use the OS tar without macOS PATH assumptions or leaking credential env. */
export function archiveTool({platform=process.platform,env=process.env}={}) {
 if(platform!=='win32')return {command:'tar',env:{PATH:'/usr/bin:/bin',LANG:'C',COPYFILE_DISABLE:'1'}}
 const root=env.SystemRoot||env.SYSTEMROOT||'C:\\Windows'
 return {command:path.win32.join(root,'System32','tar.exe'),env:{SystemRoot:root,WINDIR:root,
  PATH:path.win32.join(root,'System32'),...(env.TEMP?{TEMP:env.TEMP}:{}),...(env.TMP?{TMP:env.TMP}:{}),COPYFILE_DISABLE:'1'}}
}

/** execFile is asynchronous: explicitly close its stdin after feeding tar bytes. */
export async function executeArchive(command,args,options) {
 const {execFile}=await import('node:child_process')
 const {input,...rest}=options
 return new Promise((resolve,reject)=>{
  const child=execFile(command,args,{windowsHide:true,...rest},(error,stdout,stderr)=>error?reject(error):resolve({stdout,stderr}))
  if(input!==undefined){child.stdin.on('error',()=>{});child.stdin.end(input)}
 })
}

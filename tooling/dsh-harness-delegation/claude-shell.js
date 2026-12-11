import { pathWithin, acceptConfinement, transferConfinement } from './platform-runtime.js'
import { mkdir,mkdtemp,realpath,rename,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute,join,relative,win32 } from 'node:path'

const within=pathWithin
const quote=value=>`'${value.replaceAll("'","'\\''")}'`

// Claude's startup snapshot and tool shell both enter here. The CLI itself
// retains its native state directories. No credential or model command is saved.
export async function createClaudeShellLauncher({directory,confine,signal,platform=process.platform,bash,windowsSandbox='strict',warn}) {
 if(!(platform==='win32'?win32.isAbsolute(directory):isAbsolute(directory))||typeof confine!=='function')throw Error('A private Claude shell directory and DSH sandbox are required')
 signal?.throwIfAborted()
 if(platform==='win32')return windowsShell({confine,bash,windowsSandbox,warn,signal})
 await mkdir(directory,{recursive:true,mode:0o700})
 const root=await realpath(await mkdtemp(join(directory,'turn-')))
 const path=join(root,'dsh-bash')
 let previous,closed=false,ordinal=0,queue=Promise.resolve()
 async function prepare(policy,requestSignal) {
   if(closed)throw Error('Claude shell launcher is closed')
   requestSignal?.throwIfAborted()
   const workspaceRoot=await realpath(policy.workspaceRoot)
   const roots=await Promise.all((policy.additionalWritableRoots??[]).map(root=>realpath(root)))
   const temporary=await realpath(tmpdir())
   const systemTemporary=await realpath('/tmp')
   if([workspaceRoot,...roots,temporary,systemTemporary].some(grant=>within(grant,root))) {
    throw Error('Claude shell launcher must be outside every writable workspace and temporary root')
   }
   if(previous&&previous.workspaceRoot!==workspaceRoot)throw Error('Claude shell workspace changed')
   // A turn can only narrow its outer shell. A new turn re-resolves grants.
   const extra=previous?roots.flatMap(current=>previous.additionalWritableRoots.flatMap(old=>
    within(old,current)?[current]:within(current,old)?[old]:[])):roots
   const current={...policy,workspaceRoot,
    mode:previous?.mode==='read-only'?'read-only':policy.mode,
    additionalWritableRoots:[...new Set(extra)].sort()}
   previous=current
   const wrapped=await confine(['/bin/bash','--noprofile','--norc'],current,requestSignal)
   requestSignal?.throwIfAborted()
   if(wrapped?.enforcement!=='full'||!Array.isArray(wrapped.argv)||!wrapped.argv.length||
    wrapped.argv.some(arg=>typeof arg!=='string'||arg.includes('\0')))throw Error('DSH did not provide a fully enforced Claude shell')
   const temporaryFile=join(root,`launcher-${++ordinal}`)
   await writeFile(temporaryFile,`#!/bin/sh\nexec ${wrapped.argv.map(quote).join(' ')} "$@"\n`,{mode:0o700,flag:'wx'})
   requestSignal?.throwIfAborted()
   if(closed)throw Error('Claude shell launcher is closed')
   await rename(temporaryFile,path)
   return {enforcement:wrapped.enforcement}
 }
 return {
  path,
  prepare(policy,signal){
   const operation=queue.then(()=>prepare(policy,signal))
   queue=operation.catch(()=>{})
   return operation
  },
  async close(){closed=true;await queue;await rm(root,{recursive:true,force:true})},
 }
}

// Windows cannot execute a POSIX shebang launcher. Confine the whole native
// Claude process instead; Bash inherits its restricted token and Job ownership.
function windowsShell({confine,bash,windowsSandbox,warn,signal}) {
 if(typeof bash!=='string'||!win32.isAbsolute(bash)||/[\0\r\n]/u.test(bash)||!bash.toLowerCase().endsWith('bash.exe'))throw Error('An absolute Git for Windows bash.exe is required')
 let policy,closed=false,prepared
 const options={platform:'win32',windowsSandbox,warn}
 const checked=wrapped=>{
  if(!acceptConfinement(wrapped,options))throw Error('Windows Claude sandbox unavailable: full confinement is required by default. See WINDOWS.md for explicit native-acl opt-in and limitations.')
  return wrapped
 }
 return {
  path:bash,
  async prepare(current,requestSignal){
   requestSignal?.throwIfAborted();signal?.throwIfAborted()
   if(closed)throw Error('Claude shell launcher is closed')
   if(policy&&JSON.stringify(policy)!==JSON.stringify(current))throw Error('Windows Claude policy changed; cancel and reopen the turn')
   if(!policy){policy=structuredClone(current);prepared=checked(await confine([bash,'--noprofile','--norc'],policy,requestSignal))}
   return transferConfinement(prepared,{enforcement:prepared.enforcement})
  },
  async confineProcess(argv,requestSignal){
   requestSignal?.throwIfAborted();signal?.throwIfAborted()
   if(closed||!policy)throw Error('Windows Claude policy is not prepared')
   return checked(await confine(argv,policy,requestSignal)).argv
  },
  async close(){closed=true},
 }
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { installationSources } from './installation-sources.js'

const descriptor={kind:'native',base:'https://code.kimi.com/kimi-code'}
test('Kimi uses the official CDN redirect, including origin-reset fallback',async()=>{
 for(const reset of [false,true]) {
  const calls=[]
  const sources=installationSources({fetch:async url=>{
   calls.push(url)
   if(url.startsWith('https://code.kimi.com')) {
    if(reset)throw Error('controlled origin reset')
    return new Response(null,{status:302,headers:{location:'https://cdn.kimi.com/kimi-code/latest'}})
   }
   return new Response('2.5.3\n')
  }})
  assert.equal(await sources.latest(descriptor),'2.5.3')
  assert.deepEqual(calls,['https://code.kimi.com/kimi-code/latest','https://cdn.kimi.com/kimi-code/latest'])
 }
})
test('untrusted redirect targets and redirect loops fail without reaching arbitrary origins',async()=>{
 for(const location of ['https://untrusted.invalid/payload','http://cdn.kimi.com/kimi-code/latest','https://user:secret@cdn.kimi.com/kimi-code/latest','https://code.kimi.com/kimi-code/latest']) {
  const calls=[]
  const sources=installationSources({fetch:async url=>{calls.push(url);return new Response(null,{status:302,headers:{location}})}})
  await assert.rejects(sources.latest(descriptor),{managementCode:'version-check-failed'})
  assert.ok(calls.every(url=>url==='https://code.kimi.com/kimi-code/latest'))
  assert.ok(calls.length<=12)
 }
})
test('npm metadata must identify the fixed official package and a strict version',async()=>{
 for(const metadata of [{name:'untrusted',version:'1.2.3'},{name:'@qwen-code/qwen-code',version:'latest'}]) {
  const sources=installationSources({fetch:async()=>Response.json(metadata)})
  await assert.rejects(sources.latest({kind:'npm',packageName:'@qwen-code/qwen-code'}),{managementCode:'version-check-failed'})
 }
})

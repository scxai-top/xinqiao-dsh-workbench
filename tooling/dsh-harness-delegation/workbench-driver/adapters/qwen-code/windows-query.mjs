/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Pinned SDK Query + DSH-owned process transport. No SDK rewrite or shell shim. */
import { EventEmitter } from 'node:events';
import { bounded } from './protocol.mjs';

export function createDshQwenQuery({ sdk, prompt, options, prepared }) {
  if (typeof sdk.Query !== 'function' || typeof prepared.spawnNative !== 'function') throw Error('Windows Qwen requires the pinned SDK Query and DSH subprocess transport');
  prepared.assertCurrent();
  const args=['--input-format','stream-json','--output-format','stream-json','--channel=SDK','--approval-mode','default','--include-partial-messages'];
  if(options.model)args.push('--model',options.model);
  if(options.resume)args.push('--resume',options.resume);else args.push('--session-id',options.sessionId);
  const child=prepared.spawnNative({argv:[...prepared.launchArgv,...args],cwd:options.cwd,env:options.env,
    signal:options.abortController.signal,graceMs:1000,stdio:{stdin:'pipe',stdout:'pipe',stderr:{maxBytes:8192}}});
  if(!child.stdin||!child.stdout) { child.terminate();throw Error('Windows Qwen requires piped stdin and stdout'); }
  const processEvents=new EventEmitter();processEvents.exitCode=null;processEvents.signalCode=null;
  processEvents.kill=()=>{child.terminate();return true};
  const stopped=Promise.resolve(child.done).catch(error=>{
    if(!options.abortController.signal.aborted)transport.exitError=error;
    return {exitCode:null,signal:null};
  }).then(async result=>{
    if(!await child.waitForExit())throw Error('Windows Qwen process death is unconfirmed');
    processEvents.exitCode=result.exitCode;processEvents.signalCode=result.signal??null;
    processEvents.emit('close',result.exitCode,result.signal??null);
    return result;
  });
  const transport={childProcess:processEvents,childStdin:child.stdin,inputClosed:false,exitError:null,
    async write(value){
      if(this.inputClosed)throw Error('Qwen input is closed');
      await new Promise((resolve,reject)=>child.stdin.write(value,error=>error?reject(error):resolve()));
    },
    endInput(){this.inputClosed=true;child.stdin.end()},
    async *readMessages(){
      let buffer='';child.stdout.setEncoding('utf8');
      for await(const chunk of child.stdout){
        buffer+=chunk;
        if(buffer.length>1024*1024)throw Error('Qwen protocol frame limit exceeded');
        for(let end;(end=buffer.indexOf('\n'))!==-1;){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(line.trim())yield JSON.parse(line)}
      }
      if(buffer.trim())throw Error('Qwen ended with an incomplete protocol frame');
    },
    async close(){this.inputClosed=true;child.stdin.end();child.terminate();await bounded(stopped,10000,'Windows Qwen process close')},
    async waitForExit(){await bounded(stopped,10000,'Windows Qwen process close')},
  };
  stopped.catch(error=>{transport.exitError=error;child.stdout.destroy(error)});
  child.stdin.on('error',()=>{});
  const query=new sdk.Query(transport,options,false);
  query.streamInput(prompt).catch(error=>{transport.exitError=error;child.terminate();child.stdout.destroy(error)});
  return query;
}

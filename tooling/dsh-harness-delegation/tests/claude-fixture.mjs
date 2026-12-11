/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Offline CLI protocol fixture: performs no model calls.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
const args=process.argv.slice(2), value=key=>args[args.indexOf(key)+1]
for(const flag of ['--include-partial-messages','--strict-mcp-config','--disable-slash-commands','--no-chrome'])if(!args.includes(flag))process.exit(90)
const restricted=args.includes('--restricted')
try{const settings=JSON.parse(value('--settings'));if(settings.disableAllHooks!==true||
 (restricted?!settings.permissions.ask?.includes('Bash'):!settings.permissions?.deny?.includes('Bash')))process.exit(90)}catch{process.exit(90)}
const interactive=value('--input-format')==='stream-json'
if(value('--permission-prompts')!==(interactive?'host':'none')||
 !(['Read,Glob,Grep','Read,Write,Edit,Glob,Grep',
  'Read,Glob,Grep,AskUserQuestion','Read,Write,Edit,Glob,Grep,AskUserQuestion',
  'Read,Glob,Grep,Bash,AskUserQuestion','Read,Write,Edit,Glob,Grep,Bash,AskUserQuestion'].includes(value('--tools')))||
 !(['dontAsk','manual','acceptEdits'].includes(value('--permission-mode'))))process.exit(91)
if(interactive&&value('--permission-prompt-tool')!=='stdio')process.exit(91)
if(value('--permission-mode')==='dontAsk'&&!value('--tools').startsWith('Read,Glob,Grep'))process.exit(91)
if(value('--permission-mode')==='acceptEdits'&&!value('--tools').startsWith('Read,Write,Edit,Glob,Grep'))process.exit(91)
const id=value(args.includes('--resume')?'--resume':'--session-id')
const path=join(process.cwd(),id+'.json')
let saved=[]
if(args.includes('--resume')){try{saved=JSON.parse(await readFile(path,'utf8'))}catch{process.exit(92)}}
const emit=value=>process.stdout.write(JSON.stringify(value)+'\n')
let prompt=''
let input
if(interactive) {
 input=createInterface({input:process.stdin,crlfDelay:Infinity})[Symbol.asyncIterator]()
 const first=await input.next()
 let initialize
 try{initialize=JSON.parse(first.value)}catch{process.exit(93)}
 if(first.done||initialize?.type!=='control_request'||initialize.request?.subtype!=='initialize')process.exit(93)
 emit({type:'system',subtype:'ui_invalidate'})
 emit({type:'control_response',response:{subtype:'success',request_id:initialize.request_id,response:{}}})
 const message=await input.next()
 try{const frame=JSON.parse(message.value);if(frame?.type!=='user'||frame.session_id!==id)process.exit(94);prompt=frame.message.content}catch{process.exit(94)}
} else for await(const chunk of process.stdin)prompt+=chunk
emit({type:'system',subtype:'init',session_id:prompt==='wrong-id'?'wrong':id})
if(interactive&&['bash-once','bash-deny','bash-background'].includes(prompt)) {
 const toolInput={command:'node --test',...(prompt==='bash-background'?{run_in_background:true}:{})}
 emit({type:'control_request',request_id:'bash-control',request:{
  subtype:'can_use_tool',tool_name:'Bash',tool_use_id:'bash-tool',input:toolInput,
 }})
 const reply=JSON.parse((await input.next()).value)
 const response=reply.response?.response
 if(reply.response?.request_id!=='bash-control'||response?.toolUseID!=='bash-tool')process.exit(98)
 if(prompt==='bash-once') {
  if(response.behavior!=='allow'||!response.updatedInput?.command.startsWith("exec '/usr/bin/env' '-i'")||
   response.updatedInput.command===toolInput.command)process.exit(98)
 }else if(response.behavior!=='deny')process.exit(98)
 emit({type:'result',subtype:'success',is_error:false,session_id:id,result:'bash request correctly bound'})
}
else if(interactive&&['question-roundtrips','cancel-then-question'].includes(prompt)) {
 const question=(text,multiSelect=false)=>({question:text,header:'Path',options:[{label:'Alpha',description:'First'},{label:'Beta',description:'Second'}],multiSelect})
 const request=(requestId,toolId,questions)=>({type:'control_request',request_id:requestId,request:{
  subtype:'can_use_tool',tool_name:'AskUserQuestion',tool_use_id:toolId,input:{questions},
 }})
 const readResponse=async(requestId,toolId,answers)=>{
  const reply=JSON.parse((await input.next()).value)
  if(reply.type!=='control_response'||reply.response?.request_id!==requestId||reply.response?.subtype!=='success'||
   reply.response.response?.behavior!=='allow'||reply.response.response?.toolUseID!==toolId||
   JSON.stringify(reply.response.response?.updatedInput?.answers)!==JSON.stringify(answers))process.exit(98)
 }
 if(prompt==='question-roundtrips') {
  emit(request('question-first','tool-first',[question('Choose multiple paths?',true),question('Custom path?')]))
  await readResponse('question-first','tool-first',{'Choose multiple paths?':'Alpha, Beta','Custom path?':'Custom value'})
  emit(request('question-second','tool-second',[question('Second question?')]))
  await readResponse('question-second','tool-second',{'Second question?':'Beta'})
 } else {
  emit(request('question-old','tool-old',[question('Old question?')]))
  emit({type:'control_cancel_request',request_id:'question-old'})
  emit(request('question-current','tool-current',[question('Current question?')]))
  await readResponse('question-current','tool-current',{'Current question?':'Beta'})
 }
 emit({type:'result',subtype:'success',is_error:false,session_id:id,result:'question requests correctly bound',usage:{input_tokens:4,output_tokens:2}})
}
else if(interactive&&['ask-question','approve-tool','deny-tool','cancel-native','cancel-host','finish-pending','duplicate-request','secret-question','invalid-answer','forbidden-tool'].includes(prompt)) {
 const question=prompt==='ask-question'||prompt==='secret-question'
 const requestId=prompt==='duplicate-request'?'duplicate-native':'native-control'
 const request=question?{subtype:'can_use_tool',tool_name:'AskUserQuestion',tool_use_id:'question-tool',
  input:{questions:[{question:'Choose a path?',header:'Path',options:[{label:'Alpha',description:'First option'},{label:'Beta',description:'Second option'}],multiSelect:false,
   ...(prompt==='secret-question'?{secret:true}:{})}]}}
  :{subtype:'can_use_tool',tool_name:prompt==='forbidden-tool'?'Bash':'Edit',tool_use_id:'edit-tool',input:{file_path:'src/example.txt',old_string:'old',new_string:'new'}}
 const frame={type:'control_request',request_id:requestId,request}
 emit(frame)
 if(prompt==='duplicate-request')emit(frame)
 else if(prompt==='cancel-native') {
  emit({type:'control_cancel_request',request_id:requestId})
  emit({type:'result',subtype:'success',is_error:false,session_id:id,result:'cancelled request'})
 } else if(prompt==='cancel-host') {
  setInterval(()=>{},1000)
 } else if(prompt==='finish-pending') {
  emit({type:'result',subtype:'success',is_error:false,session_id:id,result:'finished'})
 } else {
  let reply
  try{reply=JSON.parse((await input.next()).value)}catch{process.exit(95)}
  if(reply?.type!=='control_response'||reply.response?.request_id!==requestId)process.exit(95)
  if(prompt==='deny-tool'&&reply.response.response?.behavior!=='deny')process.exit(96)
  if(prompt==='secret-question'&&reply.response.response?.behavior!=='deny')process.exit(96)
  if(['invalid-answer','forbidden-tool'].includes(prompt)&&reply.response.response?.behavior!=='deny')process.exit(96)
  if(reply.response.response?.behavior==='deny'&&
   (reply.response.response.toolUseID!==(question?'question-tool':'edit-tool')||
    reply.response.response.decisionClassification!=='user_reject'))process.exit(96)
  if(prompt==='ask-question') {
   const answers=reply.response.response?.updatedInput?.answers
   if(answers?.['Choose a path?']!=='Alpha')process.exit(97)
  }
  emit({type:'result',subtype:'success',is_error:false,session_id:id,result:'interaction complete',usage:{input_tokens:4,output_tokens:2}})
 }
}
else if(prompt==='hang'){setInterval(()=>{},1000)}
else if(prompt==='missing'){process.exit(0)}
else if(prompt==='oversized'){process.stdout.write('x'.repeat(10000));process.exit(0)}
else if(prompt==='protocol-events'){
 emit({type:'stream_event',event:{type:'content_block_delta',delta:{type:'thinking_delta',thinking:'Inspecting the request.'}}})
 const assistantToolUse={type:'assistant',session_id:id,parent_tool_use_id:null,message:{id:'assistant-1',content:[
  {type:'tool_use',id:'tool-1',name:'Read',input:{file_path:'README.md'}}
 ]}}
 emit(assistantToolUse);emit(assistantToolUse)
 const toolResult={type:'user',session_id:id,parent_tool_use_id:null,message:{content:[
  {type:'tool_result',tool_use_id:'tool-1',content:[{type:'text',text:'Project readme'},{type:'text',text:'second line'}]}
 ]},tool_use_result:{type:'update',filePath:'README.md',structuredPatch:[]}}
 emit(toolResult);emit(toolResult)
 emit({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'Done.'}}})
 saved.push(prompt);await writeFile(path,JSON.stringify(saved))
 emit({type:'result',subtype:'success',is_error:false,session_id:id,result:'Done.',total_cost_usd:0,usage:{input_tokens:4,output_tokens:2}})
}
else if(prompt==='unsupported-tool-media'){
 emit({type:'assistant',session_id:id,parent_tool_use_id:null,message:{id:'assistant-media',content:[
  {type:'tool_use',id:'tool-media',name:'Read',input:{file_path:'image.png'}}
 ]}})
 emit({type:'user',session_id:id,parent_tool_use_id:null,message:{content:[
  {type:'tool_result',tool_use_id:'tool-media',content:[
   {type:'text',text:'The image is attached.'},
   {type:'image',source:{type:'base64',media_type:'image/png',data:'AA=='}}
  ]}
 ]}})
}
else {
 saved.push(prompt);await writeFile(path,JSON.stringify(saved))
 emit({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:prompt==='oversized-delta'?'x'.repeat(2049):prompt}}})
 emit({type:'result',subtype:prompt==='fail'?'error_during_execution':'success',is_error:prompt==='fail'||prompt==='auth-fail',session_id:id,result:prompt==='auth-fail'?'Not logged in · Please run /login':saved.join('|'),total_cost_usd:0,usage:{input_tokens:4,output_tokens:2}})
}

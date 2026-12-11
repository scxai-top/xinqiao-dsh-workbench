/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createProductionApi } from './tests/fixtures/management/production-api.mjs'
import { sharedNativeId } from './tests/fixtures/management/import-host.mjs'
import { createUsageApi, withCostFixture } from './tests/fixtures/management/usage-api.mjs'
import { fileURLToPath } from 'node:url'

// The VM replaces only the browser/React boundary; component logic and async handlers are real.
async function fixture(language='en',options={}) {
 const hooks=[], effects=[], registrations=new Map(), disposers=[], requests=[], ownerRequests=[], dictionaries={}
 let activeLocale=language
 let cursor=0, tree, Component, module, dirty=false
 const listeners=new Map(), eventListeners=new Map(), focused=[], selectedPanels=[], browserOpens=[]
 const timers=new Map();let timerId=0
 let activePanelId=null,modalOpen=false
 const browser={
  addEventListener(name,fn){const entries=eventListeners.get(name)??new Set();entries.add(fn);eventListeners.set(name,entries);listeners.set(name,event=>{for(const listener of [...entries])listener(event)})},
  removeEventListener(name,fn){const entries=eventListeners.get(name);entries?.delete(fn);if(!entries?.size){eventListeners.delete(name);listeners.delete(name)}},
  setTimeout(fn){timers.set(++timerId,fn);return timerId},
  clearTimeout(id){timers.delete(id)},
  navigator:{clipboard:options.clipboard},
  open(...args){browserOpens.push(args);return options.open?.(...args)??null},
 }
 const panelNode={querySelector(){return null}}
 const openerNode={isConnected:true,focus(options){focused.push({target:this,options})}}
 const react={
  createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),
  useState(initial){const i=cursor++;hooks[i]??={value:typeof initial==='function'?initial():initial};return [hooks[i].value,value=>{hooks[i].value=typeof value==='function'?value(hooks[i].value):value;dirty=true}]},
  useRef(value){const i=cursor++;return (hooks[i]??={current:value})},
  useEffect(fn,deps){const i=cursor++,old=hooks[i];if(!old||deps.some((v,j)=>!Object.is(v,old.deps[j]))){effects.push(()=>{old?.cleanup?.();hooks[i]={deps,cleanup:fn()}})}}
 }
 const document={visibilityState:'visible',addEventListener:browser.addEventListener,removeEventListener:browser.removeEventListener,body:{id:'document-body'},activeElement:openerNode,querySelector(selector){assert.equal(selector,'dialog[open]:modal');return modalOpen?{open:true}:null}}
 const source=await readFile(new URL('./client.js',import.meta.url),'utf8')
 const modules={}
 browser.__ModuleLoader__={load(value){module=value.factory(name=>{if(name==='react-dom')return{createPortal:(child,container)=>({type:'portal',props:{container},children:[child]})};if(name==='@deepseek-ai/dsh-client-ui-primitives')return new Proxy({},{get:(_target,name)=>String(name)});if(name in modules)return modules[name];assert.equal(name,'react');return react});modules[value.id]=module}}
 const fetcher=(url,requestOptions)=>new Promise((resolve,reject)=>{
  const entry={url,options:requestOptions,resolve,reject}
  // Existing unrelated page tests use a disconnected contract fixture; Sub2API tests opt out.
  if(url.startsWith('/api/local-harness-sub2api/')&&!options.manualSub2api){
   ownerRequests.push(entry);resolve({ok:true,status:200,json:async()=>relayStatus});return
  }
  // Explicit legacy-test catalog fixture. API integration opts out to exercise the real route.
  if(url==='/api/local-harness-session-import-sources'&&!options.manualImportSources){
   ownerRequests.push(entry);resolve({ok:true,status:200,json:async()=>({harnesses:[{harnessId:'claude',name:'Claude Code'}]})});return
  }
  if(options.api&&url!=='/api/local-harness-console?offset=0'){
   requests.push(entry);options.api.fetch(new Request(`http://fixture${url}`,requestOptions)).then(response=>{entry.response=response.clone();resolve(response)},reject);return
  }
  if(!options.manualManagement&&['/api/local-harness-general','/api/local-harness-plugin-updates'].includes(url)){
   ownerRequests.push(entry);resolve({ok:false,status:503,json:async()=>({error:{code:'unavailable'}})});return
  }
  if(url==='/api/local-harness-preferences'&&!options.manualPreferences){
   ownerRequests.push(entry);resolve({ok:true,json:async()=>preferences})
  }else requests.push(entry)
 })
 vm.runInNewContext(await readFile(new URL('./workbench-client/client.js',import.meta.url),'utf8'),{window:browser,fetch:fetcher})
 vm.runInNewContext(source,{document,AbortController,URL,URLSearchParams,Intl,fetch:fetcher,window:browser})
 function unmount(){for(const hook of hooks)hook?.cleanup?.();hooks.length=0;effects.length=0}
 const layout={selectPanel(id){selectedPanels.push(id);if(id!==activePanelId)unmount();activePanelId=id;dirty=true}}
 module.apply({layout,sessions:options.sessions,conversation:options.conversation,uiWorkspace:options.uiWorkspace,effect(fn){disposers.push(fn())},locale:{getLocale(){return {active:activeLocale}},bind(){return key=>(dictionaries[activeLocale]??dictionaries.en)[key]},register(namespace,lang,dict){dictionaries[lang]=dict;return ()=>delete dictionaries[lang]}},slots:{inject(name,fn){disposers.push(fn())},register(options,component){registrations.set(options.name,{options,component});return ()=>registrations.delete(options.name)}}})
 Component=registrations.get('main')?.component
 function render(){
  if(!Component)return null
  cursor=0;dirty=false
  const entry=registrations.get('sidebar.panellist')
  const label=entry.options.label()
  const sidebar=react.createElement('button',{'aria-label':label,onClick:()=>layout.selectPanel(entry.options.id)},label)
  const content=activePanelId===entry.options.id?Component({t:key=>dictionaries[language][key],...registrations.get('main').options.inject()}):null
  tree=react.createElement('host',null,sidebar,content)
  for(const node of walk(tree)){if(node.props.ref)node.props.ref.current??=panelNode}
  effects.splice(0).forEach(fn=>fn());return tree
 }
 async function flush(){for(let i=0;i<4;i++){await new Promise(resolve=>setImmediate(resolve));if(dirty)render()}return tree}
 render()
 return {registrations,requests,ownerRequests,listeners,selectedPanels,focused,browserOpens,openerNode,document,timers,visible(value){document.visibilityState=value?'visible':'hidden';listeners.get('visibilitychange')?.();render()},fireTimer(which='first'){const entries=[...timers.entries()], [id,fn]=which==='last'?entries.at(-1):entries[0];timers.delete(id);return fn()},get tree(){return tree},render,flush,setLocale(value){activeLocale=value},setModal(value){modalOpen=value},navigateAway(){layout.selectPanel(null);render()},keydown(extra={}){const event={key:'Escape',defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...extra};listeners.get('keydown')?.(event);render();return event},click(label){const node=[...walk(tree)].find(n=>n.type==='button'&&(text(n)===label||n.props['aria-label']===label));assert.ok(node,`button ${label}`);node.props.onClick?.();render()},dispose(){unmount();disposers.reverse().forEach(fn=>fn?.())}}
}
function* walk(node){if(!node||typeof node!=='object')return;yield node;for(const child of node.children??[])yield*walk(child)}
function text(node){if(node==null||node===false)return '';if(typeof node!=='object')return String(node);return (node.children??[]).map(text).join('')}
function managementPage(f){return [...walk(f.tree)].find(node=>node.props.className==='local-native-console-page')}
const dto={backend:{id:'codex',available:true,detail:'Launcher entry exists; authentication not checked.'},configuration:{executable:'node',approvalPolicy:'never',maxListItems:2,maxSessions:8},sessions:{items:[{hostId:'host-one',backendId:'codex',state:'idle',cwd:'D:/work',permission:'workspace-write',parentId:'parent-one',attached:true}],total:3,nextOffset:2}}
async function respond(f,index,data){if(!f.requests[index])await f.flush();assert.ok(f.requests[index],`expected request ${index} to be issued`);data??=f.requests[index].url.includes('summary=1')?{...dto,sessions:{items:[],total:dto.sessions.total,nextOffset:null}}:dto;f.requests[index].resolve({ok:true,json:async()=>data});await f.flush()}
const information={plugin:{name:'@local/dsh-harness-delegation',version:'0.1.test',runtimeCompatibility:'>=0.2.2-rc.1 <0.3.0'},accounts:{dsh:{status:'credential-stored',loginPhase:null},codex:{status:'not-checked'}},capabilities:{configuration:true,sessionRecords:true,remoteConnections:true,remoteWorkbench:false,sessionImport:true,usageStatistics:true,accountDetails:true,accountSignIn:false},remoteConnections:{featureId:'remote-connections',state:'active',inactiveOwners:[]}}
const usageTotals={requests:2,inputTokens:160,outputTokens:40,cachedInputTokens:30,cacheWriteInputTokens:10,cacheKnownRequests:2,reasoningOutputTokens:0,totalTokens:200,uncachedTokens:160}
const usageData={
 range:'30d',from:'2026-10-11',to:'2026-11-09',
 filters:{harness:null,model:null,project:null,date:null},
 reading:{sources:2,read:2,complete:true},failures:[],
 options:{harnesses:['deepseek','codex'],models:['deepseek-v4-pro','codex-test-model',null],projects:['/work/app',null]},
 totals:{...usageTotals,requests:3,totalTokens:300,uncachedTokens:240},
 daily:[
  {date:'2026-11-08',harness:'deepseek',...usageTotals},
  {date:'2026-11-09',harness:'codex',...usageTotals},
 ],
 hourly:[
  {weekday:0,hour:10,...usageTotals},
  {weekday:1,hour:11,...usageTotals},
 ],
 byHarness:[{harness:'deepseek',...usageTotals},{harness:'codex',...usageTotals}],
 byModel:[{model:'deepseek-v4-pro',...usageTotals},{model:'codex-test-model',...usageTotals},{model:null,...usageTotals}],
 byProject:[{project:'/work/app',...usageTotals},{project:null,...usageTotals}],
 sessions:[{harness:'deepseek',sessionId:'session-one',project:'/work/app',title:'Fix usage page',models:['deepseek-v4-pro'],firstAtMs:1794180000000,lastAtMs:1794183600000,...usageTotals}],
}
const accountDetails={status:'credential-stored',loginPhase:null,profile:{status:'ready',name:'Test User',contact:'t***@example.com'},balance:{status:'ready',wallets:[{currency:'CNY',balance:'0.00000000000000001'}],bonusWallets:[{currency:'USD',balance:'5.0000'}]}}
const settings={revision:'rev-1',generation:'generation-1',reloadImpact:'closes-idle-handles',configuration:{executable:'node',graceMs:10,rpcTimeoutMs:20,maxFrameBytes:30,stderrMaxBytes:40,maxTaskChars:50,maxResultChars:60,maxOutputChars:70,maxListItems:2,maxWaitMs:80,toolTimeoutMs:90}}
const connections={revision:'a'.repeat(64),generation:'generation-one',operation:null,display:{entries:[],items:[{id:'codex',section:'main'},{id:'claude',section:'main'}]},items:[{id:'codex',status:'configured',version:'0.166.0',executable:'node',authentication:'not-checked',canInstall:true,diagnostic:null},{id:'claude',status:'found',version:'2.1.259',executable:'claude.exe',authentication:'not-checked',canInstall:true,diagnostic:null}]}
const preferences={revision:connections.revision,generation:connections.generation,operation:null,reloadImpact:'closes-idle-handles',display:{entries:[]},launchSettings:[
 {id:'codex',argv:['node','/cli/codex.cjs','--private'],launcherExecutable:'node',cliEntry:'/cli/codex.cjs',entryIndex:1,mode:'explicit'},
 {id:'claude',argv:['claude'],launcherExecutable:'claude',cliEntry:'claude',entryIndex:0,mode:'automatic'},
]}
const remoteConnections={revision:'a'.repeat(64),operation:null,items:[]}
const generalData={contractVersion:'2.0.0',revision:'c'.repeat(64),reloadImpact:'none',
 settings:{idleRelease:{enabled:false,timeoutMinutes:10}},
 capabilities:{idleRelease:{available:true,scope:'owned-external-handles'},loadedSessions:{available:true},reasoningSoftWrap:{available:false,reason:'renderer-control-unavailable'}}}
const loadedData={items:[{sessionId:'loaded-native',harnessId:'native',state:'idle',lastActivityAt:1794600000000,inactiveMs:60000,reason:'unsupported'}],total:1,offset:0,limit:50}
const pluginData={contractVersion:'2.0.0',revision:'d'.repeat(64),currentVersion:'0.1.9-preview.27',
 capabilities:{check:{available:false,reason:'source-unconfigured'},install:{available:false,reason:'source-unconfigured'}},
 latest:null,checkedAt:null,updateAvailable:false,operation:null}
const lastRequest=(f,path,method='GET')=>f.requests.findLast(r=>r.url.startsWith(path)&&(r.options?.method??'GET')===method);
async function resolveRequest(f,entry,data,status=200){assert.ok(entry);entry.resolve({ok:status<400,status,json:async()=>data});await f.flush()}
const informationPath='/api/local-harness-information', remoteConnectionsPath='/api/local-harness-remote-connections'
async function resolveRemotePage(f,data=remoteConnections){
 const infoRequest=lastRequest(f,informationPath)
 if(infoRequest)await resolveRequest(f,infoRequest,information)
 await resolveRequest(f,lastRequest(f,remoteConnectionsPath),data)
}
const informationForRemoteOwnership=ownership=>({...information,capabilities:{...information.capabilities,remoteConnections:ownership.state==='active'},remoteConnections:ownership})
function input(f,key){return [...walk(f.tree)].find(n=>n.type==='input'&&n.props.name===key)}
function select(f,key){return [...walk(f.tree)].find(n=>n.type==='select'&&n.props.name===key)}
function button(f,label){return [...walk(f.tree)].find(n=>n.type==='button'&&(text(n)===label||n.props['aria-label']===label))}
function usageMetric(f,label){return [...walk(f.tree)].find(n=>n.props.className==='local-usage-metric'&&text(n).startsWith(label))}
function change(f,key,value){input(f,key).props.onChange({target:{value,checked:value}});f.render()}
async function editor(){const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('General');await respond(f,1,settings);return f}

// Contract fixtures only: no OAuth login, MCP connection, or personal history is accessed.
const relayStatus={state:'disconnected',resourceUrl:'http://127.0.0.1:18528/api/v1/mcp',account:null,apiKeys:[],groups:[],
 updatedAt:null,error:null,stale:false,truncated:{apiKeys:false,groups:false},hasAuthorization:false}
const relayConnected={...relayStatus,state:'connected',hasAuthorization:true,authorizationTier:'personal-read-write',capabilities:{profile:true,balance:true,apiKeys:true,groups:true,apiKeyWrite:true,platformAdmin:false,limited:false},account:{username:'relay-user',balance:'0.00000000000000001'},
 apiKeys:[{id:2,name:'test-key',maskedKey:'sk-****abcd',status:'active',groupId:7,groupName:'test-group'}],
 groups:[{id:7,name:'test-group',platform:'openai'}],updatedAt:'2026-11-16T00:00:00.000Z'}
const relayUrl='http://127.0.0.1:18528/oauth/mcp/authorize?state=test-state&code_challenge=test-challenge'
const relaySection=f=>[...walk(f.tree)].find(n=>n.type==='section'&&['Relay (test)','Sub2API MCP','中转站（测试）'].includes(n.props['aria-label']))
const relayLink=f=>[...walk(relaySection(f))].find(n=>n.type==='a')
function followRelayLink(link){const event={defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};link.props.onClick(event);return event}
async function relayFixture(options={}){
 const f=await fixture('en',{manualSub2api:true,...options});f.click('Delegation management');await respond(f,0);f.click('Accounts');
 await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);return f
}

test('Sub2API account actions are independent and browser authorization alone never means connected',async()=>{
 const f=await relayFixture({uiWorkspace:{openSession(){assert.fail('account actions must not select a session')}}});
 try{
  await resolveRequest(f,lastRequest(f,'/api/local-harness-account-details'),accountDetails);
  assert.match(text(f.tree),/Test User/);assert.match(text(relaySection(f)),/Not signed in/);
  const nativeReads=f.requests.filter(r=>r.url==='/api/local-harness-account-details').length;
  const authorize=button(f,'Authorize connection');authorize.props.onClick();authorize.props.onClick();f.render();
  assert.equal(f.requests.filter(r=>r.url.endsWith('/connect')).length,1);
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{...relayStatus,state:'authorizing',authorizationUrl:relayUrl});
  assert.deepEqual(f.browserOpens,[[relayUrl,'_blank','noopener,noreferrer']]);
  assert.match(text(relaySection(f)),/Awaiting browser authorization/);
  assert.doesNotMatch(text(relaySection(f)),/Connected/);
  assert.equal(button(f,'Authorize connection').props.disabled,true);
  assert.doesNotMatch(text(f.tree),/test-state|test-challenge|authorizationUrl/);
  assert.equal(relayLink(f).props.href,relayUrl);
  f.click('Refresh Sub2API account');
  const refresh=lastRequest(f,'/api/local-harness-sub2api/refresh','POST');
  assert.equal(refresh.options.credentials,'same-origin');
  await resolveRequest(f,refresh,relayConnected);
  assert.match(text(relaySection(f)),/Connected/);assert.match(text(relaySection(f)),/relay-user/);
  assert.equal(relayLink(f),undefined);
  assert.match(text(relaySection(f)),/Balance \(USD\): 0\.00000000000000001/);
  f.click('Disconnect Sub2API');await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/disconnect','POST'),relayStatus);
  assert.match(text(relaySection(f)),/Not signed in/);assert.doesNotMatch(text(relaySection(f)),/relay-user|test-key/);
  assert.match(text(f.tree),/Test User/);
  assert.equal(f.requests.filter(r=>r.url==='/api/local-harness-account-details').length,nativeReads);
  assert.deepEqual(f.selectedPanels,['native-harness-console']);
 }finally{f.dispose()}
});

test('Sub2API authorization status refreshes without rendering permission choices',async()=>{
 const f=await relayFixture();
 try{
  assert.doesNotMatch(text(relaySection(f)),/授权目标|实际授权|允许修改|只读|Authorization target|Granted access|Allow modifications|Read-only/);
  f.click('Authorize connection');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{...relayStatus,state:'authorizing',authorizationUrl:relayUrl});
  assert.equal(f.requests.filter(r=>r.url==='/api/local-harness-sub2api/status').length,1);
  f.fireTimer('last'); await f.flush();
  const status=lastRequest(f,'/api/local-harness-sub2api/status');
  assert.ok(status);
  await resolveRequest(f,status,relayConnected);
  assert.doesNotMatch(text(relaySection(f)),/授权目标|实际授权|允许修改|只读|Authorization target|Granted access|Allow modifications|Read-only/);
  assert.equal(button(f,'Authorize connection').props.disabled,true);
  assert.equal(button(f,'Disconnect Sub2API').props.disabled,false);
 }finally{f.dispose()}
});

test('Sub2API account panel leaves permission management to the server',async()=>{
 const f=await relayFixture();
 try{
  assert.doesNotMatch(text(relaySection(f)),/授权目标|实际授权|允许修改|只读|Authorization target|Granted access|Allow modifications|Read-only/);
 }finally{f.dispose()}
});

test('Sub2API permission errors are not rendered by the account panel',async()=>{
 for(const language of ['en','zh']){
  const f=await fixture(language,{manualSub2api:true});
  try{
   f.click(language==='zh'?'委派管理':'Delegation management');await respond(f,0);f.click(language==='zh'?'账号':'Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);
   f.click(language==='zh'?'刷新 Sub2API 账号':'Refresh Sub2API account');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{...relayConnected,state:'error',stale:true,error:{code:'tools-unavailable'}});
   assert.doesNotMatch(text(relaySection(f)),/平台管理授权|只读|允许修改|Platform administration authorization|Read-only|Allow modifications/);
  }finally{f.dispose()}
 }
});

test('Sub2API reports manual revocation required after local credential cleanup',async()=>{
 for(const [language,expected] of [['en',/Local credentials were cleared/],['zh',/本地凭据已清理，服务器撤销未确认，请到 Sub2API 授权列表手动撤销/]]){
  const f=await fixture(language,{manualSub2api:true});
  try{
   f.click(language==='zh'?'委派管理':'Delegation management');await respond(f,0);f.click(language==='zh'?'账号':'Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);
   f.click(language==='zh'?'刷新 Sub2API 账号':'Refresh Sub2API account');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{...relayConnected,state:'error',stale:true,error:{code:'revocation-failed'},manualRevocationRequired:true});
   assert.match(text(relaySection(f)),expected);
  }finally{f.dispose()}
 }
});

test('Sub2API asks to retry ordinary revocation failures without claiming local cleanup',async()=>{
 for(const [language,expected,forbidden] of [['en',/Authorization revocation has not been confirmed\. Retry disconnecting\./,/Local credentials were cleared/],['zh',/授权撤销尚未确认，请重试断开/ ,/本地凭据已清理/]]){
  const f=await fixture(language,{manualSub2api:true});
  try{
   f.click(language==='zh'?'委派管理':'Delegation management');await respond(f,0);f.click(language==='zh'?'账号':'Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);
   f.click(language==='zh'?'刷新 Sub2API 账号':'Refresh Sub2API account');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{...relayConnected,state:'error',stale:true,error:{code:'revocation-failed'},manualRevocationRequired:false});
   assert.match(text(relaySection(f)),expected);
   assert.doesNotMatch(text(relaySection(f)),forbidden);
  }finally{f.dispose()}
 }
});

test('Sub2API localizes the API key Name header',async()=>{
 const f=await fixture('zh',{manualSub2api:true});
 try{
  f.click('委派管理');await respond(f,0);f.click('账号');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);
  f.click('刷新 Sub2API 账号');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),relayConnected);
  const keyTable=[...walk(relaySection(f))].find(n=>n.type==='table'&&n.props['aria-label']==='API Key 元数据');
  const headers=[...walk(keyTable)].filter(n=>n.type==='th').map(text);
  assert.equal(headers[0],'名称');
 }finally{f.dispose()}
});

test('Sub2API hides API key and group IDs and omits an empty masked-key column',async()=>{
 const f=await relayFixture();
 try{
  f.click('Refresh Sub2API account');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{
   ...relayConnected,apiKeys:[{...relayConnected.apiKeys[0],maskedKey:null}],
  });
  const keyTable=[...walk(relaySection(f))].find(n=>n.type==='table'&&n.props['aria-label']==='API key metadata');
  const groupTable=[...walk(relaySection(f))].find(n=>n.type==='table'&&n.props['aria-label']==='Available groups');
  assert.doesNotMatch(text(keyTable),/Masked key|ID|7/);
  assert.doesNotMatch(text(groupTable),/ID|7/);
  assert.match(text(keyTable),/test-key/);assert.match(text(groupTable),/test-group/);
 }finally{f.dispose()}
});

test('Sub2API projects metadata only and distinguishes zero, missing and exponent balances',async()=>{
 const f=await relayFixture();
 try{
  for(const [balance,expected] of [['0','0'],['1e-18','1e-18'],[null,'Unknown']]){
   f.click('Refresh Sub2API account');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{
    ...relayConnected,account:{username:'relay-user',balance,access_token:'SECRET-ACCOUNT'},
    access_token:'SECRET-ACCESS',refresh_token:'SECRET-REFRESH',code_verifier:'SECRET-VERIFIER',
    error:{message:'SECRET-ERROR'},apiKeys:[{...relayConnected.apiKeys[0],maskedKey:balance===null?'SECRET-UNMASKED':null,key:'SECRET-KEY'}],
   });
   const section=relaySection(f);assert.match(text(section),new RegExp(`Balance \\(USD\\): ${expected}`));
   assert.match(text(section),/test-key/);assert.match(text(section),/test-group/);
   assert.doesNotMatch(text(section),/Masked key/);assert.doesNotMatch(JSON.stringify(f.tree),/SECRET-/);
  }
 }finally{f.dispose()}
});

test('Sub2API bounds each metadata table and reports per-source truncation or unknown completeness',async()=>{
 const f=await relayFixture();
 try{
  f.click('Refresh Sub2API account');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{
   ...relayConnected,apiKeys:Array.from({length:501},(_,id)=>({...relayConnected.apiKeys[0],id,name:`key-${id}`})),
   truncated:{apiKeys:false,groups:false},
  });
  const table=[...walk(relaySection(f))].find(n=>n.type==='table'&&n.props['aria-label']==='API key metadata');
  assert.equal([...walk(table)].filter(n=>n.type==='tr').length,501);
  assert.match(text(relaySection(f)),/Results truncated/);assert.match(text(relaySection(f)),/All results returned/);
  assert.doesNotMatch(text(table),/key-500/);
  f.click('Refresh Sub2API account');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{...relayConnected,truncated:undefined});
  assert.match(text(relaySection(f)),/Result completeness unknown/);
 }finally{f.dispose()}
});

test('Sub2API read failures and safe authorization errors never replace the native account',async()=>{
 const f=await relayFixture();
 try{
  await resolveRequest(f,lastRequest(f,'/api/local-harness-account-details'),accountDetails);
  for(const [code,message] of [['refresh-required',/manual refresh/],['refresh-uncertain',/Token refresh outcome unknown/],
   ['revocation-pending',/revocation has not been confirmed/],
   ['authorization-denied',/Authorization was declined/],['authorization-expired',/Authorization expired/]]){
   f.click('Refresh Sub2API account');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{
    ...relayConnected,state:'error',stale:true,error:{code,message:'SECRET-DIAGNOSTIC'},
   });
   assert.match(text(relaySection(f)),message);assert.match(text(relaySection(f)),/Previously read details/);
   assert.equal(button(f,'Authorize connection').props.disabled,true);
   assert.match(button(f,'Authorize connection').props.title,/Disconnect the existing/);
   assert.match(text(f.tree),/Test User/);assert.doesNotMatch(JSON.stringify(f.tree),/SECRET-DIAGNOSTIC/);
  }
 }finally{f.dispose()}
});

test('Sub2API unknown POST outcomes require status reconciliation and never automatically repeat writes',async()=>{
 const f=await relayFixture();
 try{
  f.click('Authorize connection');
  lastRequest(f,'/api/local-harness-sub2api/connect','POST').reject(Error('SECRET-TRANSPORT'));await f.flush();
  assert.match(text(relaySection(f)),/Request outcome unknown/);
  assert.equal(button(f,'Authorize connection').props.disabled,true);
  assert.equal(button(f,'Disconnect Sub2API').props.disabled,true);
  f.click('Refresh Sub2API account');
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  assert.equal(button(f,'Disconnect Sub2API').props.disabled,false);
  assert.equal(f.browserOpens.length,0);assert.doesNotMatch(text(f.tree),/SECRET-TRANSPORT/);
 }finally{f.dispose()}
});

test('Sub2API failed or malformed status reads remain isolated, with no unsolicited account writes',async()=>{
 for(const data of [{error:{message:'SECRET-READ'}},{...relayConnected,resourceUrl:'https://evil.example/mcp'},
  {...relayConnected,state:'ready'},{...relayConnected,apiKeys:null}]){
  const f=await fixture('en',{manualSub2api:true});
  try{
   f.click('Delegation management');await respond(f,0);f.click('Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-account-details'),accountDetails);
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),data);
   assert.match(text(relaySection(f)),/Unable to read the relay account/);
   assert.match(text(f.tree),/Test User/);assert.equal(button(f,'Authorize connection').props.disabled,true);
   assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0);
   assert.doesNotMatch(JSON.stringify(f.tree),/SECRET-READ|evil.example/);
  }finally{f.dispose()}
 }
});

test('Sub2API timed out mutations reconcile without opening a late authorization URL or replaying POST',async()=>{
 const f=await relayFixture();
 try{
  f.click('Authorize connection');const post=lastRequest(f,'/api/local-harness-sub2api/connect','POST');
  f.fireTimer();await f.flush();assert.match(text(relaySection(f)),/Request outcome unknown/);
  await resolveRequest(f,post,{...relayStatus,state:'authorizing',authorizationUrl:relayUrl});
  assert.equal(f.browserOpens.length,0);
  f.click('Refresh Sub2API account');assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  assert.equal(button(f,'Disconnect Sub2API').props.disabled,false);
 }finally{f.dispose()}
});

test('Sub2API ignores late reads and POSTs across tabs, hiding, and native panel unmount',async()=>{
 for(const navigation of ['tab','hidden','unmount']){
  const f=await relayFixture();
  try{
   f.click('Authorize connection');const post=lastRequest(f,'/api/local-harness-sub2api/connect','POST');
   if(navigation==='tab'){f.click('Updates');f.click('Accounts')}
   else if(navigation==='hidden'){f.visible(false);f.visible(true)}
   else{f.navigateAway();f.click('Delegation management');f.click('Accounts')}
   const status=lastRequest(f,'/api/local-harness-sub2api/status');
   await resolveRequest(f,status,relayConnected);
   await resolveRequest(f,post,{...relayStatus,state:'authorizing',authorizationUrl:relayUrl});
   assert.equal(f.browserOpens.length,0);assert.match(text(relaySection(f)),/relay-user/);
   assert.equal(button(f,'Refresh Sub2API account').props.disabled,false);
   f.click('Refresh Sub2API account');
   assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayConnected);
   assert.doesNotMatch(text(relaySection(f)),/Request outcome unknown/);
  }finally{f.dispose()}
 }
 const f=await fixture('en',{manualSub2api:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Accounts');
  const stale=lastRequest(f,'/api/local-harness-sub2api/status');
  f.click('Updates');assert.equal(stale.options.signal.aborted,true);f.click('Accounts');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);
  await resolveRequest(f,stale,relayConnected);assert.doesNotMatch(text(relaySection(f)),/relay-user/);
 }finally{f.dispose()}
});

test('Sub2API opens only the fixed validated authorization destination and never raw error URLs',async()=>{
 for(const url of ['https://evil.example/oauth/mcp/authorize','http://127.0.0.1:18528/other',
  'javascript:alert(1)','http://user:password@127.0.0.1:18528/oauth/mcp/authorize',
  `${relayUrl}&access_token=SECRET-URL`,`${relayUrl}&code=SECRET-CODE`]){
  const f=await relayFixture();
  try{
   f.click('Authorize connection');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{...relayStatus,state:'authorizing',authorizationUrl:url});
   assert.equal(f.browserOpens.length,0);assert.match(text(relaySection(f)),/Unable to open the authorization page/);
   assert.doesNotMatch(JSON.stringify(f.tree),/SECRET-|evil.example|javascript:/);
  }finally{f.dispose()}
 }
 const f=await relayFixture({open(){throw Error('SECRET-BROWSER')}});
 try{
  f.click('Authorize connection');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{authorizationUrl:relayUrl});
  assert.match(text(relaySection(f)),/Automatic opening failed/);assert.doesNotMatch(text(f.tree),/SECRET-BROWSER/);
  assert.equal(relayLink(f).props.href,relayUrl);
 }finally{f.dispose()}
});

test('Sub2API accepts the configured remote HTTPS authorization origin',async()=>{
 const resourceUrl='https://88cf.scxai.top/api/v1/mcp';
 const authorizationUrl='https://88cf.scxai.top/oauth/mcp/authorize?state=test-state&code_challenge=test-challenge';
 const f=await relayFixture();
 try{
  f.click('Authorize connection');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{
   ...relayStatus,state:'authorizing',resourceUrl,authorizationUrl,
  });
  assert.deepEqual(f.browserOpens,[[authorizationUrl,'_blank','noopener,noreferrer']]);
 }finally{f.dispose()}
});

test('Sub2API pending authorization always offers a user-clicked link even when window.open returns null',async()=>{
 for(const language of ['en','zh']){
  const zh=language==='zh',f=await fixture(language,{manualSub2api:true,open(){return null}});
  try{
   f.click(zh?'委派管理':'Delegation management');await respond(f,0);f.click(zh?'账号':'Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayStatus);
   f.click(zh?'授权连接':'Authorize connection');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{
    ...relayStatus,state:'authorizing',authorizationUrl:relayUrl,expiresAt:new Date(Date.now()+60000).toISOString(),
   });
   const link=relayLink(f);assert.ok(link);
   assert.equal(text(link),zh?'打开授权页面':'Open authorization page');
   assert.equal(link.props.href,relayUrl);assert.equal(link.props.target,'_blank');
   assert.equal(link.props.rel,'noopener noreferrer');assert.equal(link.props.referrerPolicy,'no-referrer');
   for(let i=0;i<3;i++)assert.equal(followRelayLink(link).defaultPrevented,false);
   assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
   assert.equal(f.browserOpens.length,1); // Direct anchors use browser navigation, not another async popup.
   assert.equal(button(f,zh?'授权连接':'Authorize connection').props.disabled,true);
   assert.match(text(relaySection(f)),zh?/等待浏览器授权/:/Awaiting browser authorization/);
   assert.doesNotMatch(text(relaySection(f)),/test-state|test-challenge|http.*authorize|自动打开失败|Automatic opening failed/);
  }finally{f.dispose()}
 }
});

test('Sub2API authorization link survives an authorizing status read and panel remount without another connect',async()=>{
 const f=await relayFixture();
 try{
  f.click('Authorize connection');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{
   ...relayStatus,state:'authorizing',authorizationUrl:relayUrl,
  });
  const old=relayLink(f);
  f.visible(false);assert.equal(followRelayLink(old).defaultPrevented,true);
  f.visible(true);await f.flush();assert.equal(relayLink(f),undefined);
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  assert.equal(relayLink(f).props.href,relayUrl);
  f.navigateAway();assert.equal(followRelayLink(old).defaultPrevented,true);
  f.click('Delegation management');f.click('Accounts');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  const current=relayLink(f);assert.equal(current.props.href,relayUrl);
  assert.equal(followRelayLink(current).defaultPrevented,false);
  f.click('Refresh Sub2API account');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),relayConnected);
  assert.equal(relayLink(f),undefined);assert.equal(followRelayLink(current).defaultPrevented,true);
  assert.equal(f.requests.filter(r=>r.url.endsWith('/connect')).length,1);
 }finally{f.dispose()}
});

test('Sub2API authorization link is cleared on disconnect, expiration and terminal errors',async()=>{
 for(const outcome of ['disconnect','expiry','error']){
  const f=await relayFixture();
  try{
   f.click('Authorize connection');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{
    ...relayStatus,state:'authorizing',authorizationUrl:relayUrl,expiresAt:new Date(Date.now()+60000).toISOString(),
   });
   const old=relayLink(f);assert.ok(old);
   if(outcome==='disconnect'){
    f.click('Disconnect Sub2API');assert.equal(relayLink(f),undefined);
    await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/disconnect','POST'),relayStatus);
   }else if(outcome==='expiry'){f.fireTimer();await f.flush()}
   else{
    f.click('Refresh Sub2API account');
    await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),{
     ...relayStatus,state:'error',error:{code:'authorization-denied'},
    });
   }
   assert.equal(relayLink(f),undefined);assert.equal(followRelayLink(old).defaultPrevented,true);
   assert.equal(f.requests.filter(r=>r.url.endsWith('/connect')).length,1);
   assert.equal(f.browserOpens.length,1);
  }finally{f.dispose()}
 }
});

test('Sub2API pending status without a known URL never invents a link or reconnects, and expired URLs stay unopened',async()=>{
 const f=await fixture('en',{manualSub2api:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Accounts');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  assert.equal(relayLink(f),undefined);assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0);
 }finally{f.dispose()}
 const expired=await relayFixture();
 try{
  expired.click('Authorize connection');
  await resolveRequest(expired,lastRequest(expired,'/api/local-harness-sub2api/connect','POST'),{
   ...relayStatus,state:'authorizing',authorizationUrl:relayUrl,expiresAt:'2000-01-01T00:00:00.000Z',
  });
  assert.equal(relayLink(expired),undefined);assert.equal(expired.browserOpens.length,0);
 }finally{expired.dispose()}
});

test('Sub2API lost links after hidden or navigated connect responses are recovered only by an explicit pending action',async()=>{
 for(const navigation of ['hidden','tab','unmount']){
  const f=await relayFixture();
  try{
   f.click('Authorize connection');const original=lastRequest(f,'/api/local-harness-sub2api/connect','POST');
   if(navigation==='hidden')f.visible(false);
   else if(navigation==='tab')f.click('Updates');
   else f.navigateAway();
   const pending={...relayStatus,state:'authorizing',authorizationUrl:relayUrl,expiresAt:new Date(Date.now()+60000).toISOString()};
   await resolveRequest(f,original,pending);
   assert.equal(f.browserOpens.length,0);
   assert.equal(f.requests.filter(r=>r.url.endsWith('/connect')).length,1);
   if(navigation==='hidden')f.visible(true);
   else if(navigation==='tab')f.click('Accounts');
   else{f.click('Delegation management');f.click('Accounts')}
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
   assert.equal(relayLink(f),undefined);
   assert.equal(button(f,'Authorize connection').props.disabled,true);
   const recover=button(f,'Get current authorization link');assert.equal(recover.props.disabled,false);
   recover.props.onClick();recover.props.onClick();f.render();
   assert.equal(f.requests.filter(r=>r.url.endsWith('/connect')).length,2);
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),pending);
   assert.equal(relayLink(f).props.href,pending.authorizationUrl);
   assert.equal(followRelayLink(relayLink(f)).defaultPrevented,false);
   assert.equal(f.requests.filter(r=>r.url.endsWith('/connect')).length,2);
   assert.equal(f.browserOpens.length,1);
   assert.doesNotMatch(text(relaySection(f)),/Connected/);
  }finally{f.dispose()}
 }
});

test('Sub2API remounted pending without a memory URL offers same-attempt recovery in both languages',async()=>{
 for(const language of ['en','zh']){
  const zh=language==='zh',f=await fixture(language,{manualSub2api:true});
  try{
   f.click(zh?'委派管理':'Delegation management');await respond(f,0);f.click(zh?'账号':'Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
   f.navigateAway();f.click(zh?'委派管理':'Delegation management');f.click(zh?'账号':'Accounts');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
   assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0);
   f.click(zh?'获取当前授权链接':'Get current authorization link');
   const response={...relayStatus,state:'authorizing',authorizationUrl:relayUrl,expiresAt:new Date(Date.now()+60000).toISOString()};
   await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),response);
   assert.equal(relayLink(f).props.href,relayUrl);
   assert.equal(button(f,zh?'获取当前授权链接':'Get current authorization link'),undefined);
   assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
  }finally{f.dispose()}
 }
});

test('Sub2API pending link recovery handles exchange busy without an opener, automatic connect or a new flow',async()=>{
 const f=await fixture('en',{manualSub2api:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Accounts');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  f.click('Get current authorization link');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/connect','POST'),{
   ...relayStatus,state:'authorizing',operation:'authorize',busy:{requestedAction:'connect',activeAction:'authorize'},
  });
  assert.match(text(relaySection(f)),/Authorization is busy/);
  assert.equal(relayLink(f),undefined);assert.equal(f.browserOpens.length,0);
  assert.equal(button(f,'Get current authorization link').props.disabled,true);
  const count=f.requests.length;button(f,'Get current authorization link').props.onClick();await f.flush();
  assert.equal(f.requests.length,count);
  f.click('Refresh Sub2API account');
  assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),relayConnected);
  assert.equal(relayLink(f),undefined);assert.equal(button(f,'Get current authorization link'),undefined);
  assert.match(text(relaySection(f)),/Connected/);assert.equal(f.browserOpens.length,0);
 }finally{f.dispose()}
});

test('Sub2API Chinese account section retains native and CLI areas and explicit authorization state',async()=>{
 const f=await fixture('zh',{manualSub2api:true});
 try{
  f.click('委派管理');await respond(f,0);f.click('账号');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/status'),{...relayStatus,state:'authorizing'});
  await resolveRequest(f,lastRequest(f,'/api/local-harness-account-details'),accountDetails);
  assert.match(text(relaySection(f)),/Sub2API MCP.*等待浏览器授权/);
  assert.match(text(f.tree),/DeepSeek Harness/);assert.match(text(f.tree),/Test User/);
  assert.match(text(f.tree),/Codex/);assert.match(text(f.tree),/Claude Code/);
  assert.equal(button(f,'授权连接').props.disabled,true);assert.equal(button(f,'刷新 Sub2API 账号').props.disabled,false);
  f.click('刷新 Sub2API 账号');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-sub2api/refresh','POST'),relayConnected);
  assert.match(text(relaySection(f)),/余额（USD）: 0\.00000000000000001/);
  assert.match(text(f.tree),/CNY: 0\.00000000000000001/);
 }finally{f.dispose()}
});

test('General CAS writes validate idle minutes, retain saved values on failure and reconcile unknown outcomes',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('General');
 await resolveRequest(f,lastRequest(f,'/api/local-harness-settings'),settings);
 await resolveRequest(f,lastRequest(f,'/api/local-harness-general'),generalData);
 await resolveRequest(f,lastRequest(f,'/api/local-harness-loaded-sessions'),loadedData);
 assert.equal(input(f,'reasoningSoftWrap').props.disabled,true);assert.match(text(f.tree),/Release unsupported/);
 assert.equal([...walk(f.tree)].some(n=>n.type==='button'&&/force|release now/i.test(text(n))),false);
 change(f,'idleReleaseEnabled',true);change(f,'idleReleaseMinutes','4');assert.equal(button(f,'Save preferences').props.disabled,true);
 change(f,'idleReleaseMinutes','30');const save=button(f,'Save preferences');save.props.onClick();save.props.onClick();f.render();
 const post=lastRequest(f,'/api/local-harness-general','POST');
 assert.deepEqual(JSON.parse(post.options.body),{expectedRevision:generalData.revision,changes:{idleRelease:{enabled:true,timeoutMinutes:30}}});
 assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
 await resolveRequest(f,post,{error:{code:'invalid'}},400);assert.equal(input(f,'idleReleaseEnabled').props.checked,false);
 assert.match(text(f.tree),/saved values are unchanged/);change(f,'idleReleaseEnabled',true);f.click('Save preferences');
 lastRequest(f,'/api/local-harness-general','POST').reject(Error('SECRET'));await f.flush();
 assert.match(text(f.tree),/Save outcome unknown/);assert.equal(button(f,'Save preferences').props.disabled,true);assert.doesNotMatch(text(f.tree),/SECRET/);
 f.click('Refresh');const actual={...generalData,revision:'e'.repeat(64),settings:{idleRelease:{enabled:true,timeoutMinutes:30}}};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-settings'),settings);
 await resolveRequest(f,lastRequest(f,'/api/local-harness-general'),actual);
 assert.equal(input(f,'idleReleaseMinutes').props.value,'30');assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,2);f.dispose();
});

test('General ignores a late POST after tab navigation and leaves the newer saved snapshot intact',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('General');
 await resolveRequest(f,lastRequest(f,'/api/local-harness-settings'),settings);
 await resolveRequest(f,lastRequest(f,'/api/local-harness-general'),generalData);
 change(f,'idleReleaseEnabled',true);f.click('Save preferences');const post=lastRequest(f,'/api/local-harness-general','POST');
 f.click('Usage statistics');f.click('General');
 const newer={...generalData,revision:'e'.repeat(64),settings:{idleRelease:{enabled:true,timeoutMinutes:40}}};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-general'),newer);
 await resolveRequest(f,post,{...generalData,status:'applied',settings:{idleRelease:{enabled:true,timeoutMinutes:10}}});
 assert.equal(input(f,'idleReleaseMinutes').props.value,'40');assert.match(text(f.tree),/Save outcome unknown/);f.dispose();
});

test('loaded sessions distinguish unknown native activity from zero and numeric idle minutes',async()=>{
 const f=await fixture('en',{manualManagement:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('General');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-settings'),settings);
  await resolveRequest(f,lastRequest(f,'/api/local-harness-general'),generalData);
  const items=[
   {...loadedData.items[0],sessionId:'native-unknown',state:'blocked',lastActivityAt:null,inactiveMs:null},
   {...loadedData.items[0],sessionId:'external-zero',inactiveMs:0},
   {...loadedData.items[0],sessionId:'external-timed',inactiveMs:125000},
  ];
  await resolveRequest(f,lastRequest(f,'/api/local-harness-loaded-sessions'),{...loadedData,items,total:items.length});
  assert.doesNotMatch(text(f.tree),/Loaded sessions could not be read/);
  for(const [id,minutes] of [['native-unknown','—'],['external-zero','0'],['external-timed','2']]){
   const row=[...walk(f.tree)].find(n=>n.type==='tr'&&text(n).includes(id));
   assert.ok(row,id);
   assert.equal(text([...walk(row)].filter(n=>n.type==='td')[2]),minutes);
  }
 }finally{f.dispose()}
});

test('loaded sessions still reject malformed activity fields',async()=>{
 const invalid=[undefined,'60000',1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1];
 for(const field of ['lastActivityAt','inactiveMs']){
  for(const value of [...invalid,...(field==='inactiveMs'?[-1]:[])]){
   const f=await fixture('en',{manualManagement:true});
   try{
    f.click('Delegation management');await respond(f,0);f.click('General');
    await resolveRequest(f,lastRequest(f,'/api/local-harness-settings'),settings);
    await resolveRequest(f,lastRequest(f,'/api/local-harness-general'),generalData);
    await resolveRequest(f,lastRequest(f,'/api/local-harness-loaded-sessions'),
     {...loadedData,items:[{...loadedData.items[0],[field]:value}]});
    assert.match(text(f.tree),/Loaded sessions could not be read/,`${field}: ${String(value)}`);
    assert.equal([...walk(f.tree)].some(n=>n.type==='table'&&n.props['aria-label']==='Loaded sessions'),false);
   }finally{f.dispose()}
  }
 }
});

test('plugin Updates links to the original repository and releases without unrequested installs',async()=>{
 const f=await fixture('zh',{manualManagement:true});
 try{
  f.click('委派管理');await respond(f,0);f.click('更新');
  const links=[...walk(f.tree)].filter(n=>n.type==='a'&&n.props.href?.startsWith('https://github.com/scxai-top/'));
  assert.deepEqual(links.map(n=>n.props.href),['https://github.com/scxai-top/deepseek-harness-delegation','https://github.com/scxai-top/deepseek-harness-delegation/releases/latest']);
  for(const link of links){assert.equal(link.props.target,'_blank');assert.equal(link.props.rel,'noopener noreferrer')}
  await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...pluginData,operation:{id:'auth',action:'check',phase:'failed',startedAt:1,updatedAt:2,error:{code:'github-auth-required'}}});
  assert.match(text(f.tree),/gh auth login -h github.com/);
  assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,0);
 }finally{f.dispose()}
});

test('checking an older GitHub release reports local build status rather than an installation',async()=>{
 const f=await fixture('zh',{manualManagement:true});
 try{
  f.click('委派管理');await respond(f,0);f.click('更新');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...pluginData,checkedAt:1,
   latest:{version:'0.1.9-preview.26',releaseNotes:''},updateAvailable:false,
   operation:{id:'checked',action:'check',phase:'succeeded',startedAt:1,updatedAt:2}});
  assert.match(text(f.tree),/本机为较新的本地版本/);
  assert.doesNotMatch(text(f.tree),/插件更新已完成/);
  assert.equal(button(f,'安装插件更新'),undefined);
 }finally{f.dispose()}
});

test('plugin Updates explains unsupported HMR replacement without claiming a configured channel',async()=>{
 const f=await fixture('en',{manualManagement:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Updates');
  const unavailable={...pluginData,capabilities:{check:pluginData.capabilities.check,
   install:{available:false,reason:'host-hmr-replacement-unsupported'}}};
  await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),unavailable);
  assert.match(text(f.tree),/No trusted plugin release channel is configured/);
  assert.match(text(f.tree),/does not support replacing the plugin through hot module reload \(HMR\)/);
  assert.equal(button(f,'Check plugin updates').props.disabled,true);
  assert.equal(button(f,'Install plugin update'),undefined);
  assert.doesNotMatch(text(f.tree),/installed plugin is current/);
  f.click('Refresh');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...unavailable,
   checkedAt:2,latest:{version:'0.1.9-preview.28',releaseNotes:null},updateAvailable:true});
  assert.equal(button(f,'Install plugin update').props.disabled,true);
  assert.match(button(f,'Install plugin update').props.title,/does not support replacing the plugin through hot module reload \(HMR\)/);
  assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,0);
 }finally{f.dispose()}
});

test('plugin Updates uses capability reasons, handles checks once and pauses scoped progress reads while hidden',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('Updates');
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),pluginData);
 assert.match(text(f.tree),/No trusted plugin release channel/);assert.equal(button(f,'Check plugin updates').props.disabled,true);
 assert.equal(button(f,'Install plugin update'),undefined);assert.doesNotMatch(text(f.tree),/installed plugin is current/);
 f.click('Refresh');const supported={...pluginData,capabilities:{check:{available:true},install:{available:false,reason:'installer-unavailable'}}};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),supported);
 const check=button(f,'Check plugin updates');check.props.onClick();check.props.onClick();f.render();
 const operation={id:'check-1',action:'check',phase:'checking',startedAt:1,updatedAt:1};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates','POST'),{...supported,operation},202);
 assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);assert.equal(f.timers.size,1);
 f.visible(false);assert.equal(f.timers.size,0);const count=f.requests.length;f.visible(true);f.visible(true);assert.equal(f.requests.length,count+1);
 const checked={...supported,checkedAt:2,updateAvailable:true,latest:{version:'0.1.9-preview.28',releaseNotes:'<img src=x onerror=alert(1)>\\nRelease notes'},
  operation:{...operation,phase:'succeeded',updatedAt:2}};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),checked);
 assert.equal(f.timers.size,0);assert.equal(button(f,'Install plugin update').props.disabled,true);
 assert.match(button(f,'Install plugin update').props.title,/cannot install/);
 assert.equal([...walk(f.tree)].some(n=>n.type==='img'||n.props.dangerouslySetInnerHTML),false);
 assert.match(text(f.tree),/<img src=x/);f.dispose();assert.equal(f.timers.size,0);
});

test('lost plugin install response reconciles by GET without replaying start or accepting an old terminal result',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('Updates');
 const ready={...pluginData,capabilities:{check:{available:true},install:{available:true}},checkedAt:2,updateAvailable:true,
  latest:{version:'0.1.9-preview.28',releaseNotes:null},operation:{id:'old',action:'check',phase:'succeeded',startedAt:1,updatedAt:2}};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),ready);f.click('Install plugin update');
 lastRequest(f,'/api/local-harness-plugin-updates','POST').reject(Error('PRIVATE'));await f.flush();
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),ready);
 assert.equal(button(f,'Install plugin update').props.disabled,true);assert.match(text(f.tree),/Update outcome unknown/);
 assert.doesNotMatch(text(f.tree),/PRIVATE/);assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
 f.click('Refresh');await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...ready,operation:{id:'new',action:'start',phase:'restart-required',startedAt:3,updatedAt:4}});
 assert.match(text(f.tree),/Host restart required/);assert.equal(button(f,'Install plugin update').props.disabled,true);assert.equal(f.timers.size,0);f.dispose();
});

test('plugin cancellation targets the exact operation and reconciles a too-late response without replay',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('Updates');
 const operation={id:'install-1',action:'start',phase:'preparing',startedAt:1,updatedAt:1};
 const pending={...pluginData,operation};await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),pending);
 f.click('Cancel update');const post=lastRequest(f,'/api/local-harness-plugin-updates','POST');
 assert.deepEqual(JSON.parse(post.options.body),{action:'cancel',operationId:'install-1'});
 await resolveRequest(f,post,{error:{code:'too-late'}},409);
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...pending,operation:{...operation,phase:'installing',updatedAt:2}});
 assert.equal(button(f,'Cancel update').props.disabled,true);assert.match(button(f,'Cancel update').props.title,/Installation has started/);
 assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);f.dispose();assert.equal(f.timers.size,0);
});

test('plugin late mutation cannot overwrite a newer view after navigation',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('Updates');
 const ready={...pluginData,capabilities:{check:{available:true},install:{available:false}}};
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),ready);f.click('Check plugin updates');
 const post=lastRequest(f,'/api/local-harness-plugin-updates','POST');f.click('Usage statistics');f.click('Updates');
 await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...ready,currentVersion:'newer-view'});
 await resolveRequest(f,post,{...ready,currentVersion:'late-view'});
 assert.match(text(f.tree),/newer-view/);assert.doesNotMatch(text(f.tree),/late-view/);f.dispose();
});

test('plugin reads time out and discard a response arriving after timeout or tab leave',async()=>{
 const f=await fixture('en',{manualManagement:true});f.click('Delegation management');await respond(f,0);f.click('Updates');
 const pending=lastRequest(f,'/api/local-harness-plugin-updates');f.fireTimer();await f.flush();
 assert.equal(pending.options.signal.aborted,true);
 assert.match(text(f.tree),/Plugin updates are unavailable/);await resolveRequest(f,pending,pluginData);assert.doesNotMatch(text(f.tree),/0\.1\.9-preview\.27/);
 f.click('Refresh');const late=lastRequest(f,'/api/local-harness-plugin-updates');f.click('General');assert.equal(late.options.signal.aborted,true);
 await resolveRequest(f,late,{...pluginData,currentVersion:'LATE'});assert.doesNotMatch(text(f.tree),/LATE/);f.dispose();assert.equal(f.timers.size,0);
});

for(const [locale,copy] of [
 ['en',{manage:'Delegation management',nav:['Connections','Remote connections','Accounts','General','Updates'],
  refresh:'Refresh',retry:'Retry',add:'Add SSH connection',loading:'Checking remote-connections availability…',
  active:'Active',inactive:'Installed, currently owned by another package',unavailable:'Not installed or unavailable',
  failed:'Unable to load plugin information. Please retry.',storage:'Remote connection storage is unavailable.'}],
 ['zh',{manage:'委派管理',nav:['连接','远程连接','账号','通用','更新'],
  refresh:'刷新',retry:'重试',add:'添加 SSH 连接',loading:'正在检查远程连接可用性…',
  active:'已生效',inactive:'已安装，当前版本由其他包负责',unavailable:'未安装或不可用',
  failed:'无法加载账号与插件信息，请重试。',storage:'远程连接存储不可用。'}],
]) test(`remote owner checks and retries only read the directory after activation (${locale})`,async()=>{
 const f=await fixture(locale);f.click(copy.manage);await respond(f,0)
 const start=f.requests.length
 const assertRequests=(...paths)=>assert.deepEqual(f.requests.slice(start).map(r=>[r.url,r.options.method??'GET']),paths.map(path=>[path,'GET']))
 const assertUnavailable=()=>{
  assert.equal(button(f,copy.add),undefined)
  assert.equal(text(f.tree).includes(copy.storage),false)
  for(const label of [copy.refresh,copy.retry])assert.ok(!button(f,label).props.disabled,label)
 }
 f.click(copy.nav[1]);await f.flush()
 assertRequests(informationPath)
 assert.ok(text(f.tree).includes(copy.loading))
 assert.equal(button(f,copy.refresh).props.disabled,true)
 await resolveRequest(f,lastRequest(f,informationPath),null,503)
 assertRequests(informationPath)
 assert.ok([...walk(f.tree)].some(node=>node.props.role==='alert'&&text(node)===copy.failed))
 assertUnavailable()

 f.click(copy.retry)
 await resolveRequest(f,lastRequest(f,informationPath),informationForRemoteOwnership({featureId:'remote-connections',state:'inactive',inactiveOwners:['feature-package']}))
 assertRequests(informationPath,informationPath)
 assert.ok(text(f.tree).includes(copy.inactive))
 assertUnavailable()

 f.click(copy.refresh)
 await resolveRequest(f,lastRequest(f,informationPath),informationForRemoteOwnership({featureId:'remote-connections',state:'inactive',inactiveOwners:[]}))
 assertRequests(informationPath,informationPath,informationPath)
 assert.ok(text(f.tree).includes(copy.unavailable))
 assertUnavailable()
 for(const label of copy.nav)assert.ok(button(f,label),label)

 f.click(copy.retry)
 assertRequests(informationPath,informationPath,informationPath,informationPath)
 await resolveRemotePage(f)
 assertRequests(informationPath,informationPath,informationPath,informationPath,remoteConnectionsPath)
 assert.equal(text([...walk(f.tree)].find(node=>node.props.className?.includes('local-native-remote-ownership'))),copy.active)
 assert.equal(button(f,copy.add).props.disabled,false)
 assert.equal(button(f,copy.retry),undefined)
 f.dispose()
})

test('management and WorkbenchCore back General/SSH/Usage and both import sources, paging, search and navigation',async()=>{
 const api=await createProductionApi(fileURLToPath(new URL('../../artifacts/management-completion/CLI-1',import.meta.url)));
 const opened=[];const f=await fixture('en',{api,manualImportSources:true,uiWorkspace:{async openSession(id){await api.host.openSession(id);opened.push(id);throw Error('keep fixture visible')}}});
 const settle=async()=>{for(let i=0;i<3;i++){await api.settled();await f.flush()}};
 try{
  f.click('Delegation management');await respond(f,0);f.click('General');await settle();
  assert.ok(input(f,'maxWaitMs'));change(f,'maxWaitMs','900');change(f,'confirmReload',true);
  f.click('Save configuration');await settle();assert.equal(api.edits,1);assert.match(text(f.tree),/applied/i);
  f.click('Session import');await settle();
  assert.equal(f.ownerRequests.some(row=>row.url.includes('session-import-sources')),false);
  assert.ok(api.audit.some(row=>row.path==='/api/local-harness-session-import-sources'));
  assert.equal(button(f,'Codex').props['aria-pressed'],true);
  for(const source of ['codex','claude']){
   if(source==='claude'){f.click('Claude Code');await settle();searchImports(f,'');await settle()}
   assert.ok(button(f,`Import Isolated ${source} history 1`));
   assert.match(text(f.tree),/Activity unknown/);
   assert.equal(button(f,`Import Isolated ${source} history 3`).props.disabled,true);
   f.click('Next');await settle();assert.ok(button(f,`Import Isolated ${source} history 51`));
   const pageUrl=lastRequest(f,'/api/local-harness-session-import?').url;
   assert.match(pageUrl,new RegExp(`harnessId=${source}&offset=50`));
   searchImports(f,'history 51');await settle();
   assert.equal(button(f,'Next').props.disabled,true);
   f.click(`Import Isolated ${source} history 51`);await settle();
   assert.match(text(f.tree),/Imported successfully, but the conversation could not be opened/);
   const post=lastRequest(f,'/api/local-harness-session-import','POST');
   const body=JSON.parse(post.options.body);
   assert.equal(body.harnessId,source);
   if(source==='codex')assert.equal(body.nativeSessionId,'opaque.thread-51');
   const mapping=api.host.mappings.get(JSON.stringify([source,body.nativeSessionId]));
   assert.equal(mapping.state,'ready');assert.equal(opened.at(-1),mapping.sessionId);
   assert.equal(api.host.core.liveRoute(mapping.sessionId).harnessId,source);
   const factories=api.host.calls.filter(row=>row.action==='factory').length;
   const duplicate=await api.fetch(new Request('http://fixture/api/local-harness-session-import',{method:'POST',body:post.options.body}));
   assert.equal(duplicate.status,200);assert.deepEqual(await duplicate.json(),{harnessId:source,sessionId:mapping.sessionId,title:mapping.title,cwd:mapping.cwd,imported:true});
   assert.equal(api.host.calls.filter(row=>row.action==='factory').length,factories);
  }
  assert.equal(api.imports,2);assert.equal(opened.length,2);
  assert.deepEqual(api.host.parent.model.current(),{provider:'deepseek',model:'deepseek-fixture'});
  assert.deepEqual(api.host.parent.session.events,[]);
  f.click('Remote connections');await settle();change(f,'remoteName','Fixture target');change(f,'remoteHost','fixture.example');
  [...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render();await settle();
  assert.match(text(f.tree),/Fixture target/);const saved=await (await api.fetch(new Request('http://fixture/api/local-harness-remote-connections'))).json();
  assert.equal(saved.items[0].host,'fixture.example');assert.equal(saved.items[0].status,'unchecked');
  f.click('Check SSH and CLIs');await settle();assert.match(text(f.tree),/OpenSSH could not be found/);
  assert.match(text(f.tree),/Remote Harness sessions are not connected yet/);
  f.click('Usage statistics');await settle();assert.match(text(f.tree),/Usage statistics could not be loaded/);
  assert.equal(api.audit.some(row=>row.path==='/api/local-harness-usage-statistics'),true);
 }finally{f.dispose();await api.close()}
});

test('hidden management pages abort reads and recover with one read on visibility restoration',async()=>{
 for(const [tab,data] of [['Usage statistics',usageData],['Session import',{harnessId:'claude',candidates:[],total:0}],['General',settings]]){
  const f=await fixture();f.click('Delegation management');await respond(f,0);f.click(tab);await f.flush();
  const pending=f.requests[1];f.visible(false);
  assert.equal(pending.options.signal.aborted,true,tab);
  await resolveRequest(f,pending,data);assert.equal(f.requests.length,2,tab);
  f.visible(true);f.visible(true);assert.equal(f.requests.length,3,tab);
  await respond(f,2,data);f.dispose();assert.equal(f.listeners.has('visibilitychange'),false);
 }
});

test('hidden SSH page aborts ownership and directory reads without accepting late data',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Remote connections');await f.flush()
 const firstInformation=lastRequest(f,informationPath);f.visible(false)
 assert.equal(firstInformation.options.signal.aborted,true)
 await resolveRequest(f,firstInformation,information);assert.equal(lastRequest(f,remoteConnectionsPath),undefined)
 f.visible(true);f.visible(true)
 const nextInformation=lastRequest(f,informationPath);assert.notEqual(nextInformation,firstInformation)
 await resolveRequest(f,nextInformation,information)
 const firstDirectory=lastRequest(f,remoteConnectionsPath);f.visible(false)
 assert.equal(firstDirectory.options.signal.aborted,true)
 await resolveRequest(f,firstDirectory,null,503)
 f.visible(true);f.visible(true)
 assert.deepEqual(f.requests.slice(1).map(r=>r.url),[informationPath,informationPath,remoteConnectionsPath,remoteConnectionsPath])
 await resolveRequest(f,lastRequest(f,remoteConnectionsPath),remoteConnections)
 assert.equal(button(f,'Add SSH connection').props.disabled,false)
 assert.doesNotMatch(text(f.tree),/Remote connection storage is unavailable/)
 f.dispose()
})

test('SSH unknown writes require a settled directory read before retrying',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Remote connections');await resolveRemotePage(f);
 const form=[...walk(f.tree)].find(n=>n.type==='form');form.props.onSubmit({preventDefault(){}});
 form.props.onSubmit({preventDefault(){}});f.render();assert.equal(f.requests.length,4);
 lastRequest(f,'/api/local-harness-remote-connections','POST').reject(Error('private ssh detail'));await f.flush();
 assert.equal(button(f,'Add SSH connection').props.disabled,true);assert.match(button(f,'Add SSH connection').props.title,/unknown/);
 assert.doesNotMatch(text(f.tree),/private ssh detail/);
 form.props.onSubmit({preventDefault(){}});assert.equal(f.requests.length,4);
 f.click('Refresh');await resolveRemotePage(f);assert.equal(button(f,'Add SSH connection').props.disabled,false);
 f.dispose();
});

test('late SSH writes cannot clear a newer edit or overwrite a later directory read',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Remote connections');await resolveRemotePage(f);
 change(f,'remoteName','First');[...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render();
 f.click('Updates');f.click('Remote connections');await resolveRemotePage(f,remoteConnections);
 change(f,'remoteName','Second');await resolveRequest(f,lastRequest(f,'/api/local-harness-remote-connections','POST'),{...remoteConnections,revision:'b'.repeat(64)});
 assert.equal(input(f,'remoteName').props.value,'Second');assert.equal(button(f,'Add SSH connection').props.disabled,true);
 f.click('Refresh');await resolveRemotePage(f);assert.equal(button(f,'Add SSH connection').props.disabled,false);f.dispose();
});

test('SSH validation failures preserve the editable draft without an unnecessary retry lock',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Remote connections');await resolveRemotePage(f);
 change(f,'remoteName','Keep me');[...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render();
 lastRequest(f,'/api/local-harness-remote-connections','POST').resolve({ok:false,status:400,json:async()=>({error:{code:'invalid'}})});await f.flush();
 assert.equal(input(f,'remoteName').props.value,'Keep me');assert.equal(button(f,'Add SSH connection').props.disabled,false);f.dispose();
});

test('management opens in the native main panel and closes back to the existing Conversation',async()=>{
 const f=await fixture()
 assert.equal(managementPage(f),undefined)
 f.click('Delegation management')
 assert.ok(managementPage(f))
 assert.equal(managementPage(f).type,'section')
 assert.equal(managementPage(f).props['data-native-main'],true)
 assert.equal([...walk(f.tree)].some(node=>node.type==='portal'||node.type==='dialog'),false)
 assert.deepEqual(f.selectedPanels,['native-harness-console'])
 f.click('Close')
 assert.equal(managementPage(f),undefined)
 assert.deepEqual(f.selectedPanels,['native-harness-console',null])
 f.dispose()
})

test('connection setup sends only the chosen backend and revision, then displays verified applied state',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Connections');
 assert.equal(f.requests[1]?.url,'/api/local-harness-connections?refresh=1');await respond(f,1,connections);
 f.click('Claude CodeDetected · ready to configure');const action=button(f,'Configure automatically');assert.ok(action);action.props.onClick();f.render();
 await respond(f,2,connections);
 const req=f.requests[3];assert.equal(req.options.method,'POST');assert.deepEqual(JSON.parse(req.options.body),{action:'configure',harness:'claude',expectedRevision:connections.revision});
 const applied={...connections.items[1],status:'configured'};await respond(f,3,{status:'applied',revision:connections.revision,generation:connections.generation,item:applied});
 await respond(f,4,{...connections,items:[connections.items[0],applied]});
 assert.match(text(f.tree),/Connection configured and verified/);assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1);f.dispose();
});

test('connections report actual versions without claiming authentication and navigation never mutates',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);
 f.click('Connections');await respond(f,1,connections);assert.match(text(f.tree),/Codex/);assert.match(text(f.tree),/Claude Code/);
 assert.match(text(f.tree),/0\.166\.0/);f.click('Claude CodeDetected · ready to configure');assert.match(text(f.tree),/2\.1\.259/);
 assert.equal(f.requests.length,2);assert.equal(f.requests.some(r=>r.options.method==='POST'),false);
 f.click('Remote connections');await resolveRemotePage(f);assert.match(text(f.tree),/Remote Harness sessions are not connected yet/);assert.match(text(f.tree),/No SSH connections yet/);
 f.click('Session import');await f.flush();const importRequest=lastRequest(f,'/api/local-harness-session-import?');assert.equal(importRequest.url,'/api/local-harness-session-import?harnessId=claude&offset=0&query=&limit=50');await resolveRequest(f,importRequest,{harnessId:'claude',candidates:[],total:0});assert.match(text(f.tree),/No importable Claude Code sessions/);
 f.click('Usage statistics');const usageRequest=lastRequest(f,'/api/local-harness-usage-statistics');assert.equal(new URL(usageRequest.url,'http://local').pathname,'/api/local-harness-usage-statistics');
 await resolveRequest(f,usageRequest,usageData);assert.match(text(f.tree),/Fix usage page/);assert.equal(text(usageMetric(f,'Total tokens')),'Total tokens300');
 assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,0);f.dispose();
});

test('usage statistics render filters, token totals, rankings, history and a scoped CSV link',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Usage statistics');
 const initial=f.requests[1];const initialUrl=new URL(initial.url,'http://local');
 assert.equal(initialUrl.searchParams.get('range'),'30d');assert.ok(initialUrl.searchParams.get('timeZone'));
 assert.equal(initial.options.credentials,'same-origin');await respond(f,1,usageData);
 assert.equal(text(usageMetric(f,'Total tokens')),'Total tokens300');assert.match(text(f.tree),/By Harness/);assert.match(text(f.tree),/By model/);
 assert.match(text(f.tree),/By project/);assert.match(text(f.tree),/By time of day/);assert.match(text(f.tree),/Highest-usage sessions/);
 assert.match(text(f.tree),/Fix usage page/);assert.match(text(f.tree),/DeepSeek Harness/);
 const range=[...walk(f.tree)].find(n=>n.type==='button'&&text(n)==='7 days');range.props.onClick();f.render();
 const ranged=f.requests[2];assert.equal(new URL(ranged.url,'http://local').searchParams.get('range'),'7d');
 assert.equal(initial.options.signal.aborted,true);await respond(f,2,{...usageData,range:'7d'});
 select(f,'usageHarness').props.onChange({target:{value:'codex'}});f.render();
 const harnessRequest=f.requests[3];assert.equal(new URL(harnessRequest.url,'http://local').searchParams.get('harness'),'codex');
 await respond(f,3,{...usageData,range:'7d',filters:{...usageData.filters,harness:'codex'}});
 input(f,'usageDate').props.onChange({target:{value:'2026-11-08'}});f.render();
 const dateRequest=f.requests[4];assert.equal(new URL(dateRequest.url,'http://local').searchParams.get('date'),'2026-11-08');
 await respond(f,4,{...usageData,range:'7d',filters:{...usageData.filters,harness:'codex',date:'2026-11-08'}});
 const csv=[...walk(f.tree)].find(n=>n.type==='a'&&text(n)==='Export CSV');assert.ok(csv);
 const csvUrl=new URL(csv.props.href,'http://local');assert.equal(csvUrl.searchParams.get('format'),'csv');
 assert.equal(csvUrl.searchParams.get('range'),'7d');assert.equal(csvUrl.searchParams.get('harness'),'codex');
 assert.equal(csvUrl.searchParams.get('date'),'2026-11-08');assert.match(csv.props.download,/\.csv$/);f.dispose();
});

test('usage refresh bypasses cache, errors stay generic, and pending reads abort on tab leave and close',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Usage statistics');
 f.requests[1].reject(Error('private usage path'));await f.flush();
 assert.match(text(f.tree),/Usage statistics could not be loaded/);assert.doesNotMatch(text(f.tree),/private usage path/);
 f.click('Refresh');const refresh=f.requests[2];assert.equal(new URL(refresh.url,'http://local').searchParams.get('refresh'),'1');
 f.click('Updates');assert.equal(refresh.options.signal.aborted,true);
 refresh.resolve({ok:true,json:async()=>usageData});await f.flush();assert.doesNotMatch(text(f.tree),/Fix usage page/);
 f.click('Usage statistics');const pending=f.requests[3];f.click('Close');assert.equal(pending.options.signal.aborted,true);
 f.dispose();
});

test('real usage route and collector render nullable subtotals, source coverage and unconfigured costs with effective exports',async()=>{
 const api=await createUsageApi(fileURLToPath(new URL('../../artifacts/management-completion/CLI-1',import.meta.url)));
 const f=await fixture('en',{api});
 const settle=async()=>{await api.settled();await f.flush()};
 try{
  f.click('Delegation management');await respond(f,0);f.click('Usage statistics');await settle();
  assert.doesNotMatch(text(f.tree),/Usage statistics could not be loaded|private-fixture-path/);
  assert.match(text(f.tree),/Local history only: DeepSeek Harness, Codex, Claude Code/);
  assert.match(text(f.tree),/Excluded DSH mirrors: Codex, Claude Code, qwen-code, kimi-code/);
  assert.match(text(f.tree),/Source reads incomplete/);
  assert.match(text(f.tree),/Cost source unconfigured/);assert.match(text(f.tree),/Unknown cost/);
  assert.match(text(f.tree),/Unmetered requests: 1/);assert.match(text(f.tree),/Partial-input requests: 1/);
  assert.match(text(f.tree),/Token counts incomplete/);assert.match(text(f.tree),/Cache counts incomplete/);
  assert.equal(text([...walk(usageMetric(f,'Total tokens'))].find(n=>n.type==='strong')),'—');
  assert.equal(text([...walk(usageMetric(f,'Input excluding cache'))].find(n=>n.type==='strong')),'—');
  assert.match(text(f.tree),/Some chart totals are unknown/);
  const costAmount=[...walk(f.tree)].find(n=>n.type==='div'&&n.children?.some(child=>child?.type==='dt'&&text(child)==='Complete observed amount'));
  assert.equal(text([...walk(costAmount)].find(n=>n.type==='dd')),'—');
  assert.ok([...walk(f.tree)].some(n=>n.type==='a'&&text(n)==='Export cost CSV'));
  input(f,'usageDate').props.onChange({target:{value:'1900-01-01'}});f.render();await settle();
  assert.equal(input(f,'usageDate').props.value,'');
  const reads=api.audit.filter(row=>row.path==='/api/local-harness-usage-statistics').length;
  assert.equal(reads,2,'normalizing effective filters must not rescan');
  for(const format of ['csv','cost-csv']){
   const link=[...walk(f.tree)].find(n=>n.type==='a'&&text(n)===(format==='csv'?'Export CSV':'Export cost CSV'));
   const url=new URL(link.props.href,'http://fixture');
   assert.equal(url.searchParams.has('date'),false);
   assert.equal(url.searchParams.get('range'),'30d');
   const response=await api.fetch(new Request(url));
   assert.equal(response.status,200);
   const csv=await response.text();assert.match(csv,/2026-/);
   if(format==='cost-csv')assert.match(csv,/"unknown","",""/);
  }
  assert.equal(api.calls.list,1,'exports and filter normalization retain the real collection cache');
  select(f,'usageHarness').props.onChange({target:{value:'codex'}});f.render();await settle();
  select(f,'usageModel').props.onChange({target:{value:'fixture-model'}});f.render();await settle();
  select(f,'usageProject').props.onChange({target:{value:'/fixture/project'}});f.render();await settle();
  assert.equal(text([...walk(usageMetric(f,'Requests'))].find(n=>n.type==='strong')),'1');
  assert.equal(text([...walk(usageMetric(f,'Total tokens'))].find(n=>n.type==='strong')),'23');
  const scoped=[...walk(f.tree)].find(n=>n.type==='a'&&text(n)==='Export cost CSV');
  const scopedUrl=new URL(scoped.props.href,'http://fixture');
  assert.equal(scopedUrl.searchParams.get('harness'),'codex');assert.equal(scopedUrl.searchParams.get('model'),'fixture-model');
  assert.equal(scopedUrl.searchParams.get('project'),'/fixture/project');
  const scopedCsv=await (await api.fetch(new Request(scopedUrl))).text();
  assert.match(scopedCsv,/"codex"/);assert.doesNotMatch(scopedCsv,/"deepseek"|"claude"/);
  assert.equal(api.calls.list,1);
  const update=await (await api.fetch(new Request('http://fixture/api/local-harness-plugin-updates'))).json();
  assert.equal(update.capabilities.check.available,true);
  assert.equal(update.source.repository,'scxai-top/deepseek-harness-delegation');
  assert.equal(update.latest,null,'opening the panel must not request GitHub until Check is clicked');
  assert.equal(update.installation,null);
 }finally{f.dispose();await api.close()}
});

test('real usage cancellation pauses only the hidden UI waiter and restores one fresh read',async()=>{
 const api=await createUsageApi(fileURLToPath(new URL('../../artifacts/management-completion/CLI-1',import.meta.url)));
 let release;const gate=new Promise(resolve=>{release=resolve});api.delayReads(gate);
 const f=await fixture('en',{api});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Usage statistics');
  await f.flush();assert.equal(api.calls.list,1);
  const request=lastRequest(f,'/api/local-harness-usage-statistics');
  const other=api.fetch(new Request('http://fixture/api/local-harness-usage-statistics?range=30d'));
  f.visible(false);assert.equal(request.options.signal.aborted,true);
  release();assert.equal((await other).status,200);await api.settled();await f.flush();
  const count=f.requests.length;f.visible(true);f.visible(true);assert.equal(f.requests.length,count+1);
  await api.settled();await f.flush();
  assert.match(text(f.tree),/Unknown cost/);assert.equal(api.calls.list,1);
  assert.equal(f.timers.size,0);
 }finally{release();f.dispose();await api.close()}
});

test('cost fixtures keep partial, multiple currencies, reported estimates, provenance and trusted zero distinct',async()=>{
 const f=await fixture();
 try{
  f.click('Delegation management');await respond(f,0);f.click('Usage statistics');
  const partial=withCostFixture(usageData);
  partial.totals.cost.sourcesTruncated=true;
  await respond(f,1,partial);
  assert.match(text(f.tree),/Partial cost/);assert.match(text(f.tree),/USD 0\.00000000125/);
  assert.match(text(f.tree),/Reported requests1/);assert.match(text(f.tree),/Estimated requests1/);
  assert.match(text(f.tree),/Includes estimates; not a bill/);
  assert.match(text(f.tree),/Isolated receipt fixture · Reported · USD/);
  assert.match(text(f.tree),/fixture-provider \/ fixture-model/);
  assert.match(text(f.tree),/Effective from:.*Before \(exclusive\)/);
  assert.match(text(f.tree),/Further cost sources omitted/);
  for(const status of ['mixed-currency','complete','overflow']){
   f.click('Refresh');await respond(f,f.requests.length-1,withCostFixture(usageData,status));
   assert.match(text(f.tree),status==='mixed-currency'?/Multiple currencies/:status==='complete'?/Complete observed cost/:/Cost overflow/);
   if(status==='mixed-currency'){
    assert.match(text(f.tree),/EUR 2\.5/);assert.match(text(f.tree),/USD 0\.00000000125/);
   }else if(status==='complete')assert.match(text(f.tree),/Complete observed amountUSD 0/);
  }
 }finally{f.dispose()}
});

test('usage rejects invalid numeric counts and costs while retaining all-unmetered unknown displays',async()=>{
 const f=await fixture();
 try{
  f.click('Delegation management');await respond(f,0);f.click('Usage statistics');
  const allUnknown=withCostFixture(usageData);
  allUnknown.totals={...allUnknown.totals,unmeteredRequests:allUnknown.totals.requests,tokenCountsComplete:false,
   cacheCountsComplete:false,totalTokens:0,inputTokens:0,outputTokens:0,cacheKnownRequests:0};
  await respond(f,1,allUnknown);
  for(const label of ['Total tokens','Input excluding cache','Output','Cache read + write']){
   assert.equal(text([...walk(usageMetric(f,label))].find(n=>n.type==='strong')),'—');
  }
  for(const value of ['12',-1,1.5,Infinity,Number.MAX_SAFE_INTEGER+1]){
   f.click('Refresh');const invalid=withCostFixture(usageData);invalid.totals.inputTokens=value;
   await respond(f,f.requests.length-1,invalid);assert.match(text(f.tree),/Usage statistics could not be loaded/);
  }
  f.click('Refresh');const invalid=withCostFixture(usageData);invalid.totals.cost.byCurrency[0].amount='0';
  await respond(f,f.requests.length-1,invalid);assert.match(text(f.tree),/Usage statistics could not be loaded/);
 }finally{f.dispose()}
});

test('plugin installation facts survive later successful and failed checks without relabeling the running version',async()=>{
 const f=await fixture('en',{manualManagement:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Updates');
  const installation={version:'0.1.9-preview.28',application:'restart-required',appliedAt:2};
  const installed={...pluginData,installation,capabilities:{check:{available:true},install:{available:false,reason:'restart-required'}}};
  await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),installed);
  for(const phase of ['succeeded','failed']){
   f.click('Check plugin updates');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates','POST'),{...installed,
    operation:{id:`check-${phase}`,action:'check',phase,startedAt:3,updatedAt:4,...(phase==='failed'?{error:{code:'timeout'}}:{})}});
   assert.match(text(f.tree),/Update installed\. Host restart required/);
   assert.match(text(f.tree),/Running plugin version0\.1\.9-preview\.27/);
   assert.match(text(f.tree),/Confirmed installed version0\.1\.9-preview\.28/);
   assert.equal(button(f,'Install plugin update'),undefined);
   if(phase==='failed')assert.match(text(f.tree),/Plugin update request timed out/);
  }
  f.click('Refresh');await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...installed,
   installation:{...installation,application:'applied'},latest:{version:'0.1.9-preview.29',releaseNotes:null},updateAvailable:true,
   capabilities:{check:{available:true},install:{available:false,reason:'runtime-reload-required'}}});
  assert.match(text(f.tree),/Reload the Host runtime before another installation/);
  assert.equal(button(f,'Install plugin update').props.disabled,true);
  assert.match(button(f,'Install plugin update').props.title,/Reload the Host runtime/);
  assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,2);
  f.click('Refresh');await resolveRequest(f,lastRequest(f,'/api/local-harness-plugin-updates'),{...pluginData,
   capabilities:{check:{available:true},install:{available:false,reason:'reconciliation-required'}}});
  assert.match(text(f.tree),/Host reconciliation is required before another installation/);
 }finally{f.dispose()}
});

test('connection setup blocks duplicate submissions and recovers unknown outcome by explicit detection',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Connections');await respond(f,1,connections)
 f.click('Claude CodeDetected · ready to configure');const action=button(f,'Configure automatically')
 action.props.onClick();action.props.onClick();f.render();assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0)
 await respond(f,2,connections);assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1)
 f.requests[3].reject(Error('private transport detail'));await f.flush()
 assert.match(text(f.tree),/outcome is unknown/);assert.doesNotMatch(text(f.tree),/private transport detail/)
 assert.equal(button(f,'Configure automatically').props.disabled,true)
 f.click('Check connections');await respond(f,4,connections)
 assert.equal(button(f,'Configure automatically').props.disabled,false);assert.ok(f.ownerRequests.length>=2);f.dispose()
})

test('pending connection setup survives native page unmount and requires fresh detection before reuse',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Connections');await respond(f,1,connections)
 f.click('Claude CodeDetected · ready to configure');button(f,'Configure automatically').props.onClick();f.render();await respond(f,2,connections)
 const pending=f.requests[3];f.navigateAway();assert.equal(pending.options.signal,undefined)
 f.click('Delegation management');await respond(f,4);f.click('Connections');await f.flush()
 f.click('Claude CodeDetected · ready to configure');const action=button(f,'Configure automatically');assert.equal(action.props.disabled,true);action.props.onClick();f.render()
 assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1)
 const applied={...connections.items[1],status:'configured'}
 f.requests[3].reject(Error('lost response'));await f.flush()
 assert.match(text(f.tree),/outcome is unknown/);assert.doesNotMatch(text(f.tree),/Connection configured and verified/)
 assert.equal(f.requests.length,5)
 f.click('Check connections');await respond(f,5,{...connections,items:[connections.items[0],applied]})
 assert.doesNotMatch(text(f.tree),/outcome is unknown/);assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1);f.dispose()
})

test('connection install failure explains recovery without claiming configuration applied',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Connections');await respond(f,1,{...connections,items:[connections.items[0],{...connections.items[1],status:'missing',version:null}]})
 f.click('Claude CodeNot installed');const action=button(f,'Install and configure');action.props.onClick();f.render();await respond(f,2,{...connections,items:[connections.items[0],{...connections.items[1],status:'missing',version:null}]})
 assert.equal(JSON.parse(f.requests[3].options.body).action,'install')
 f.requests[3].resolve({ok:false,status:503,json:async()=>({error:{code:'command-failed'}})});await f.flush()
 assert.match(text(f.tree),/official download source/);assert.doesNotMatch(text(f.tree),/Connection configured and verified/);f.dispose()
})

test('old Node installation failure explains the runtime requirement without claiming success',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Connections');await respond(f,1,{...connections,items:[connections.items[0],{...connections.items[1],status:'missing',version:null}]})
 f.click('Claude CodeNot installed');const action=button(f,'Install and configure');action.props.onClick();f.render();await respond(f,2,{...connections,items:[connections.items[0],{...connections.items[1],status:'missing',version:null}]})
 f.requests[3].resolve({ok:false,status:503,json:async()=>({error:{code:'node-version'}})});await f.flush()
 assert.match(text(f.tree),/Node.*22/);assert.doesNotMatch(text(f.tree),/Connection configured and verified/);f.dispose()
})

test('advanced configuration stays collapsed while draft and save validation survive connection navigation',async()=>{
 const f=await editor();const advanced=[...walk(f.tree)].find(n=>n.type==='details'&&text(n).includes('Advanced settings'));
 assert.ok(advanced);assert.notEqual(advanced.props.open,true);
 change(f,'maxWaitMs','900');f.click('Connections');f.click('General');
 assert.equal(input(f,'maxWaitMs').props.value,'900');change(f,'confirmReload',true);
 assert.equal(button(f,'Save configuration').props.disabled,true);
 assert.equal(f.requests.length,3);assert.equal(f.requests[2].options.signal,undefined);f.dispose();
});

test('configured Claude availability is shown separately with DSH-inherited permission',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0,{...dto,backends:[{id:'codex',configured:true,available:true,mode:'inherit-dsh'},{id:'claude',configured:true,available:false,mode:'inherit-dsh'}]});f.click('Connections');
 await respond(f,1,{...connections,items:[connections.items[0],{...connections.items[1],status:'broken',version:null}]});
 f.click('Claude CodeConfigured command failed');assert.match(text(f.tree),/Configured command failed/);f.dispose();
});

test('account details are lazy, precise, refreshed on demand and separate from About',async()=>{
 const f=await editor();change(f,'graceMs','11');assert.equal(f.requests.length,2);
 f.click('Accounts');const accountRequest=f.requests[2];assert.equal(accountRequest.url,'/api/local-harness-account-details');assert.equal(accountRequest.options.credentials,'same-origin');
 assert.equal(accountRequest.options.headers['x-dsh-account-locale'],'en');assert.match(accountRequest.options.headers['x-dsh-account-timezone-offset'],/^-?\d+$/);
 await respond(f,2,accountDetails);assert.match(text(f.tree),/Test User/);assert.match(text(f.tree),/t\*\*\*@example\.com/);assert.match(text(f.tree),/0\.00000000000000001/);assert.match(text(f.tree),/5\.0000/);
 f.setLocale('zh-Hans-CN');f.click('Refresh');const refresh=f.requests[3];assert.equal(refresh.url,'/api/local-harness-account-details');assert.equal(refresh.options.headers['x-dsh-account-locale'],'zh-Hans-CN');await respond(f,3,accountDetails);
 f.click('About');assert.equal(f.requests[4].url,'/api/local-harness-information');
 const attribution=JSON.parse(await readFile(new URL('./package.json',import.meta.url),'utf8')).dshAttribution
 await respond(f,4,{...information,plugin:{...information.plugin,attribution}})
 assert.match(text(f.tree),/鑫桥 · DSH 委派工作台/);assert.match(text(f.tree),/单蔡鑫/);assert.match(text(f.tree),/3239004397@qq\.com/);assert.match(text(f.tree),/Apache-2\.0/);assert.match(text(f.tree),/第三方代码/)

 assert.match(text(f.tree),/0\.1\.test/);assert.match(text(f.tree),/>=0\.2\.2-rc\.1 <0\.3\.0/);assert.match(text(f.tree),/Implemented/);assert.match(text(f.tree),/Account identity and balance/);assert.match(text(f.tree),/Not yet migrated/);assert.match(text(f.tree),/Remote connections/);assert.match(text(f.tree),/Account sign-in/);
 f.click('Refresh');assert.equal(f.requests[5].url,'/api/local-harness-information');await respond(f,5,{...information,plugin:{...information.plugin,version:'0.1.refreshed'}});assert.match(text(f.tree),/0\.1\.refreshed/);
 f.click('General');assert.equal(input(f,'graceMs').props.value,'11');assert.equal(f.requests.length,6);f.dispose();
});
test('account profile and balance errors render independently; malformed DTO is retryable',async()=>{
 for(const [data,profileText,balanceText] of [
  [{...accountDetails,profile:{status:'failed'}},/Profile could not be refreshed/,/0\.00000000000000001/],
  [{...accountDetails,balance:{status:'failed'}},/Test User/,/Balance could not be refreshed/],
 ]){
  const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Accounts');await respond(f,1,data);
  assert.match(text(f.tree),profileText);assert.match(text(f.tree),balanceText);f.dispose();
 }
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Accounts');
 await respond(f,1,{...accountDetails,balance:{status:'ready',wallets:[{currency:'CNY',balance:'NaN'}],bonusWallets:[]}});
 assert.match(text(f.tree),/Unable to load account details/);assert.doesNotMatch(text(f.tree),/NaN/);
 f.click('Retry');await respond(f,2,accountDetails);assert.match(text(f.tree),/Test User/);assert.equal([...walk(f.tree)].some(n=>n.props.role==='alert'),false);f.dispose();
});
test('account requests abort on tab leave, close and unmount, ignoring stale responses and reloading on return',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Accounts');const first=f.requests[1];
 f.click('Updates');assert.equal(first.options.signal.aborted,true);f.click('Accounts');assert.equal(f.requests[2].url,'/api/local-harness-account-details');await respond(f,2,accountDetails);
 f.click('Refresh');const pending=f.requests[3];f.click('Close');assert.equal(pending.options.signal.aborted,true);
 f.click('Delegation management');await respond(f,4);f.click('Accounts');assert.equal(f.requests[5].url,'/api/local-harness-account-details');
 await respond(f,3,{...accountDetails,profile:{status:'ready',name:'STALE',contact:null}});assert.doesNotMatch(text(f.tree),/STALE/);
 f.dispose();assert.equal(f.requests[5].options.signal.aborted,true);
});
test('Claude Session import searches, paginates, imports once, refreshes, and hides source locators',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Session import');
 const firstId='11111111-1111-4111-8111-111111111111',secondId='22222222-2222-4222-8222-222222222222';
 await respond(f,1,{harnessId:'claude',total:51,candidates:[{
  nativeSessionId:firstId,title:'First conversation',cwd:'/workspace/one',updatedAt:123,running:false,
  transcriptPath:'/private/.claude/projects/secret.jsonl',
 }]});
 assert.match(text(f.tree),/First conversation/);assert.match(text(f.tree),/\/workspace\/one/);assert.doesNotMatch(text(f.tree),/secret\.jsonl|transcriptPath/);
 change(f,'sessionImportSearch','alpha');const form=[...walk(f.tree)].find(node=>node.type==='form');form.props.onSubmit({preventDefault(){}});f.render();
 assert.equal(f.requests[2].url,'/api/local-harness-session-import?harnessId=claude&offset=0&query=alpha&limit=50');assert.equal(f.requests[1].options.signal.aborted,true);
 await respond(f,2,{harnessId:'claude',total:51,candidates:[{
  nativeSessionId:firstId,title:'First conversation',cwd:'/workspace/one',updatedAt:123,running:false,
 }]});
 f.click('Next');assert.equal(f.requests[3].url,'/api/local-harness-session-import?harnessId=claude&offset=50&query=alpha&limit=50');
 await respond(f,3,{harnessId:'claude',total:51,candidates:[{
  nativeSessionId:secondId,title:'Second conversation',cwd:'/workspace/two',updatedAt:456,running:false,
 }]});
 const action=button(f,'Import');action.props.onClick();action.props.onClick();f.render();
 assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1);
 assert.equal(f.requests[4].options.method,'POST');assert.deepEqual(JSON.parse(f.requests[4].options.body),{harnessId:'claude',nativeSessionId:secondId});
 await respond(f,4,{harnessId:'claude',sessionId:`dsh-claude-import-${secondId}`,title:'Second conversation',cwd:'/workspace/two',imported:false});
 assert.match(text(f.tree),/Imported to DSH sessions/);assert.match(text(f.tree),/Second conversation/);
 assert.equal(f.requests[5].url,'/api/local-harness-session-import?harnessId=claude&offset=0&query=alpha&limit=50');
 await respond(f,5,{harnessId:'claude',total:0,candidates:[]});
 assert.match(text(f.tree),/No Claude Code sessions match this search/);assert.match(text(f.tree),/Imported to DSH sessions/);
 f.dispose();
});
test('Session import unknown outcomes are explicit, sanitized, and disable duplicate work',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Session import');
 const id='33333333-3333-4333-8333-333333333333';
 await respond(f,1,{harnessId:'claude',total:1,candidates:[{
  nativeSessionId:id,title:'Uncertain',cwd:'/workspace',updatedAt:1,running:null,
 }]});
 const action=button(f,'Import');action.props.onClick();action.props.onClick();f.render();
 assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1);
 f.requests[2].resolve({ok:false,status:409,json:async()=>({error:{code:'session-import-uncertain',message:'SECRET',sessionId:'dsh-claude-import-44444444-4444-4444-8444-444444444444'}})});await f.flush();
 assert.match(text(f.tree),/outcome is unknown/i);assert.match(text(f.tree),/dsh-claude-import-44444444-4444-4444-8444-444444444444/);assert.doesNotMatch(text(f.tree),/SECRET/);
 assert.equal(button(f,'Import').props.disabled,true);assert.match(button(f,'Import').props.title,/recorded outcome/);f.dispose();
});

// Synthetic DTOs from fixed IMPORT-CONTRACT 8ecb26d; these are not backend integration.
const importSources={harnesses:[{harnessId:'codex',name:'Codex'},{harnessId:'claude',name:'Claude Code'}]};
const importListPath='/api/local-harness-session-import?';
const importPostPath='/api/local-harness-session-import';
const importUuid='12345678-1234-4234-8234-123456789abc';
const importCandidate=(nativeSessionId='thread.alpha-7',extra={})=>({nativeSessionId,title:'Contract history',cwd:'/fixture/contract/project',updatedAt:1794600000000,running:null,...extra});
const importPage=(harnessId='codex',candidates=[importCandidate()],total=candidates.length)=>({harnessId,candidates,total});
const importResult=(harnessId='codex',extra={})=>({harnessId,sessionId:`dsh-${harnessId}-import-${importUuid}`,title:'Contract history',cwd:'/fixture/contract/project',imported:false,...extra});
async function importFixture(options={}){
 const language=options.language??'en';
 const f=await fixture(language,{manualImportSources:true,...options});
 f.click(language==='zh'?'委派管理':'Delegation management');await respond(f,0);f.click(language==='zh'?'会话导入':'Session import');
 await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);
 return f;
}
async function importList(f,page=importPage()){await resolveRequest(f,lastRequest(f,importListPath),page)}
function searchImports(f,value){change(f,'sessionImportSearch',value);[...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render()}

test('desktop import list errors describe read verification in both languages without implying a POST outcome',async()=>{
 for(const language of ['en','zh']){
  for(const code of ['session-import-identity-mismatch','session-import-read-failed','session-import-uncertain',
   'session-import-cancelled','session-import-invalid','session-import-configuration-unavailable',
   'session-import-permission-unavailable','durability-unavailable','session-import-unavailable','unavailable','unexpected']){
   const f=await importFixture({language});
   try{
    await resolveRequest(f,lastRequest(f,importListPath),{error:{code,sessionId:importResult().sessionId,message:'PRIVATE /native/rollout'}},503);
    const alert=[...walk(f.tree)].find(n=>n.props.className==='local-native-session-import-error');
    const unavailable=['session-import-unavailable','unavailable'].includes(code);
    const expected=language==='zh'
     ?code==='session-import-identity-mismatch'?'无法核实 Codex 原生会话列表，请检查来源连接并刷新。'
      :unavailable?'该来源的会话导入不可用，请检查连接并刷新。':'无法读取 Codex 会话，请刷新重试。'
     :code==='session-import-identity-mismatch'?'The Codex native session list could not be verified. Check the source connection and refresh.'
      :unavailable?'Session import is unavailable for this source. Verify the connection and refresh.':'Unable to load Codex sessions. Refresh to retry.';
    assert.equal(text(alert),expected,`${language}: ${code}`);
    assert.doesNotMatch(text(f.tree),/PRIVATE|\/native\/rollout|imported session identity|Check DSH sessions|outcome is unknown|导入后|DSH 会话列表|导入结果未知/);
    assert.equal([...walk(f.tree)].some(n=>n.props.className==='local-native-import-result'),false);
    assert.equal(f.requests.some(r=>r.options?.method==='POST'),false);
    assert.equal(button(f,language==='zh'?'刷新':'Refresh').props.disabled,false);
   }finally{f.dispose()}
  }
 }
});

test('desktop import catalog failures remain source-read errors in both languages without import actions',async()=>{
 for(const language of ['en','zh']){
  const f=await fixture(language,{manualImportSources:true});
  try{
   f.click(language==='zh'?'委派管理':'Delegation management');await respond(f,0);
   f.click(language==='zh'?'会话导入':'Session import');
   await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),
    {error:{code:'session-import-identity-mismatch',sessionId:importResult().sessionId,message:'PRIVATE'}},503);
   assert.match(text(f.tree),language==='zh'?/导入来源不可用，请刷新重新检查/:/Import sources are unavailable. Refresh to check again/);
   assert.doesNotMatch(text(f.tree),/PRIVATE|imported session identity|Check DSH sessions|导入后|DSH 会话列表/);
   assert.equal(f.requests.some(r=>r.url.startsWith(importListPath)||r.options?.method==='POST'),false);
   assert.equal([...walk(f.tree)].some(n=>n.props.className==='local-native-import-result'),false);
  }finally{f.dispose()}
 }
});

test('desktop import list failure preserves a recorded unknown and opening retries never repeat POST in either language',async()=>{
 for(const language of ['en','zh']){
  const opened=[];const f=await importFixture({language,uiWorkspace:{async openSession(id){opened.push(id);throw Error('PRIVATE navigation')}}});
  const labels=language==='zh'?{import:'导入',refresh:'刷新',open:'打开对话',retry:'重试打开'}
   :{import:'Import',refresh:'Refresh',open:'Open conversation',retry:'Retry opening'};
  try{
   await importList(f);f.click(labels.import);
   await resolveRequest(f,lastRequest(f,importPostPath,'POST'),{error:{code:'session-import-uncertain',sessionId:importResult().sessionId}},409);
   assert.equal(button(f,labels.import).props.disabled,true);
   f.click(labels.refresh);await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);
   await resolveRequest(f,lastRequest(f,importListPath),{error:{code:'session-import-identity-mismatch'}},503);
   assert.match(text(f.tree),language==='zh'?/导入结果未知/:/The import outcome is unknown/);
   assert.match(text(f.tree),language==='zh'?/无法核实 Codex 原生会话列表/:/Codex native session list could not be verified/);
   f.click(labels.open);await f.flush();f.click(labels.retry);await f.flush();
   assert.deepEqual(opened,[importResult().sessionId,importResult().sessionId]);
   assert.match(text(f.tree),language==='zh'?/无法打开此对话/:/Unable to open this conversation/);
   assert.match(text(f.tree),language==='zh'?/导入结果未知/:/The import outcome is unknown/);
   f.click(labels.refresh);await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);await importList(f);
   assert.equal(button(f,labels.import).props.disabled,true);button(f,labels.import).props.onClick();f.render();
   assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
   assert.doesNotMatch(text(f.tree),/PRIVATE/);
  }finally{f.dispose()}
 }
});

async function realImportFixture(options={}){
 const api=await createProductionApi(fileURLToPath(new URL('../../artifacts/management-completion/CLI-1',import.meta.url)));
 const opened=[],openErrors=[];let failOpen=options.failOpen??false;
 const f=await fixture('en',{api,manualImportSources:true,uiWorkspace:{async openSession(id){
  opened.push(id);
  try{await api.host.openSession(id)}catch(error){openErrors.push(error.code);throw error}
  if(failOpen)throw Error('Controlled workspace navigation failure');
 }}});
 const settle=async()=>{for(let i=0;i<3;i++){await api.settled();await f.flush()}};
 f.click('Delegation management');await respond(f,0);f.click('Session import');await settle();
 return {api,f,opened,openErrors,settle,setFailOpen(value){failOpen=value},
  posts:()=>api.audit.filter(row=>row.path==='/api/local-harness-session-import'&&row.method==='POST').length,
  async close(){f.dispose();await api.close()}};
}

test('real import API navigates the Host-minted ID and retries only opening after navigation failure',async()=>{
 const r=await realImportFixture({failOpen:true});const {api,f,settle}=r;
 try{
  f.click('Import Isolated codex history 1');await settle();
  assert.match(text(f.tree),/Imported successfully, but the conversation could not be opened/);
  const mapping=api.host.mappings.get(JSON.stringify(['codex',sharedNativeId]));
  assert.equal(mapping.state,'ready');assert.match(mapping.sessionId,/^dsh-codex-import-[0-9a-f-]{36}$/);
  assert.deepEqual(r.opened,[mapping.sessionId]);assert.equal(r.posts(),1);
  assert.ok(api.host.logs.get(mapping.sessionId).events.some(row=>row.data.text==='Synthetic historical answer'));
  r.setFailOpen(false);f.click('Retry opening');await settle();
  assert.deepEqual(r.opened,[mapping.sessionId,mapping.sessionId]);assert.equal(r.posts(),1);
  assert.equal(api.host.calls.filter(row=>row.action==='factory').length,1);
  assert.equal(f.selectedPanels.at(-1),null);
  assert.deepEqual(api.host.parent.session.events,[]);
 }finally{await r.close()}
});

test('real import API returns an existing ready mapping to a stale UI candidate without re-entering native factory',async()=>{
 const r=await realImportFixture({failOpen:true});const {api,f,settle}=r;
 try{
  const body=JSON.stringify({harnessId:'codex',nativeSessionId:sharedNativeId});
  const first=await (await api.fetch(new Request('http://fixture/api/local-harness-session-import',{method:'POST',body}))).json();
  assert.equal(first.imported,false);
  // The UI still has the original candidate; another owner request mapped it meanwhile.
  f.click('Import Isolated codex history 1');await settle();
  assert.match(text(f.tree),/already mapped to a DSH session/);
  assert.deepEqual(r.opened,[first.sessionId]);assert.equal(r.posts(),2);
  assert.equal(api.host.calls.filter(row=>row.action==='factory').length,1);
  const response=f.requests.findLast(row=>row.options?.method==='POST').response;
  assert.equal((await response.json()).imported,true);
  assert.match(text(f.tree),/Imported successfully, but the conversation could not be opened/);
  assert.equal(button(f,'Import Isolated codex history 1'),undefined);
 }finally{await r.close()}
});

test('real unknown mapping cannot open or recreate, while the same native ID on Claude remains independent',async()=>{
 const r=await realImportFixture({failOpen:true});const {api,f,settle}=r;
 try{
  api.host.control('codex',sharedNativeId,{failFactory:true});
  f.click('Import Isolated codex history 1');await settle();
  const mapping=api.host.mappings.get(JSON.stringify(['codex',sharedNativeId]));
  assert.equal(mapping.state,'unknown');assert.match(text(f.tree),/The import outcome is unknown/);
  assert.doesNotMatch(text(f.tree),/private locator|PRIVATE/);
  assert.equal(button(f,'Import Isolated codex history 1').props.disabled,true);
  f.click('Open conversation');await settle();f.click('Retry opening');await settle();
  assert.deepEqual(r.openErrors,['local-harness/session-import-uncertain','local-harness/session-import-uncertain']);
  assert.equal(r.posts(),1);assert.match(text(f.tree),/The import outcome is unknown/);
  assert.match(text(f.tree),/Unable to open this conversation/);assert.ok(managementPage(f));
  const duplicate=await api.fetch(new Request('http://fixture/api/local-harness-session-import',{method:'POST',body:JSON.stringify({harnessId:'codex',nativeSessionId:sharedNativeId})}));
  assert.equal(duplicate.status,409);assert.deepEqual(await duplicate.json(),{error:{code:'session-import-uncertain',sessionId:mapping.sessionId}});
  assert.equal(api.host.calls.filter(row=>row.action==='factory').length,1);
  f.click('Refresh');await settle();searchImports(f,sharedNativeId);await settle();
  assert.match(text(f.tree),/No Codex sessions match/);
  f.click('Claude Code');await settle();assert.ok(button(f,'Import Isolated claude history 1'));
  f.click('Import Isolated claude history 1');await settle();
  const claude=api.host.mappings.get(JSON.stringify(['claude',sharedNativeId]));
  assert.equal(claude.state,'ready');assert.notEqual(claude.sessionId,mapping.sessionId);
  assert.equal(api.host.mappings.get(JSON.stringify(['codex',sharedNativeId])).state,'unknown');
  assert.equal(api.host.core.liveRoute(claude.sessionId).harnessId,'claude');
  assert.deepEqual(api.host.parent.model.current(),{provider:'deepseek',model:'deepseek-fixture'});
 }finally{await r.close()}
});

test('real import API preserves legacy omitted Claude routing and pre-reservation failure codes in UI',async()=>{
 for(const [control,want,code,status] of [
  [{missing:true},/no longer exists/,'session-import-stale',409],
  [{busy:true},/still running/,'session-import-busy',409],
  [{error:'SESSION_IMPORT_CHANGED'},/changed/,'session-import-changed',409],
  [{error:'SESSION_IMPORT_IDENTITY'},/identity could not be verified/,'session-import-identity-mismatch',503],
  [{error:'SESSION_IMPORT_CONFIGURATION_UNAVAILABLE'},/configuration could not be verified/,'session-import-configuration-unavailable',503],
  [{error:'UNRECOGNIZED_PRIVATE'},/Native history could not be read/,'session-import-read-failed',503],
  ['unsupported',/unavailable for this source/,'session-import-unavailable',503],
  ['owner',/unavailable for this source/,'unavailable',403],
  ['cancelled',/cancelled before a DSH session was reserved/,'session-import-cancelled',499],
 ]){
  const r=await realImportFixture();const {api,f,settle}=r;
  try{
   if(control==='unsupported')api.host.core.adapters.get('codex').sessionImport.available=false;
   else if(control==='owner')api.setPrincipal('non-owner');
   else if(control==='cancelled')await api.host.core.dispose();
   else api.host.control('codex',sharedNativeId,control);
   f.click('Import Isolated codex history 1');await settle();
   assert.match(text(f.tree),want,code);assert.doesNotMatch(text(f.tree),/PRIVATE/);
   assert.equal(api.host.mappings.size,0,code);assert.equal(r.opened.length,0);
   const response=f.requests.findLast(row=>row.options?.method==='POST').response;
   assert.equal(response.status,status);assert.deepEqual(await response.json(),{error:{code}});
   assert.equal(r.posts(),1);
  }finally{await r.close()}
 }
 const r=await realImportFixture();
 try{
  const response=await r.api.fetch(new Request('http://fixture/api/local-harness-session-import'));
  assert.equal(response.status,200);const page=await response.json();assert.equal(page.harnessId,'claude');assert.equal(page.total,51);
  const request=()=>new Request('http://fixture/api/local-harness-session-import',{method:'POST',body:JSON.stringify({nativeSessionId:sharedNativeId})});
  const first=await (await r.api.fetch(request())).json();assert.equal(first.harnessId,'claude');assert.equal(first.imported,false);
  const duplicate=await (await r.api.fetch(request())).json();assert.equal(duplicate.imported,true);assert.equal(duplicate.sessionId,first.sessionId);
  assert.equal(r.api.host.calls.filter(row=>row.action==='factory').length,1);
 }finally{await r.close()}
});

test('real import API late native list and POST results respect source/tab ownership without duplicate POST',async()=>{
 const r=await realImportFixture();const {api,f,settle}=r;
 let release;const wait=new Promise(done=>{release=done});
 try{
  api.host.control('codex','list',{wait});f.click('Refresh');await f.flush();
  f.click('Claude Code');await f.flush();release();await settle();
  assert.equal(button(f,'Claude Code').props['aria-pressed'],true);
  assert.ok(button(f,'Import Isolated claude history 1'));assert.equal(button(f,'Import Isolated codex history 1'),undefined);
  api.host.control('codex','list',{});f.click('Codex');await settle();
  const pending=new Promise(done=>{release=done});api.host.control('codex',sharedNativeId,{wait:pending});
  const action=button(f,'Import Isolated codex history 1');action.props.onClick();action.props.onClick();f.render();
  await f.flush();assert.equal(r.posts(),1);
  f.click('Usage statistics');release();await settle();
  assert.deepEqual(r.opened,[]);assert.equal(button(f,'Usage statistics').props['aria-selected'],true);
  f.click('Session import');await settle();assert.match(text(f.tree),/Imported to DSH sessions/);
  assert.equal(r.posts(),1);assert.equal(api.host.calls.filter(row=>row.action==='factory').length,1);
  f.click('Open imported conversation');await settle();assert.equal(r.opened.length,1);assert.equal(r.posts(),1);
 }finally{release();await r.close()}
});

test('contract import catalog controls sources and distinguishes unavailable, no sources, empty history and no matches',async()=>{
 for(const [payload,status,want] of [
  [{harnesses:[]},200,/No native session import sources/],
  [{error:{code:'unavailable',message:'SECRET'}},404,/Import sources are unavailable/],
  [{harnesses:[{harnessId:'kimi',name:'Invented from installation'}]},200,/Import sources are unavailable/],
  [{harnesses:[importSources.harnesses[0],importSources.harnesses[0]]},200,/Import sources are unavailable/],
 ]){
  const f=await fixture('en',{manualImportSources:true});
  try{
   f.click('Delegation management');await respond(f,0);f.click('Session import');
   assert.equal(f.requests.some(r=>r.url.startsWith(importListPath)),false);
   await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),payload,status);
   assert.match(text(f.tree),want);assert.doesNotMatch(text(f.tree),/SECRET|No importable|Invented/);
   assert.equal(f.requests.some(r=>r.url.startsWith(importListPath)),false);
   assert.equal(button(f,'Refresh').props.disabled,false);
  }finally{f.dispose()}
 }
 const f=await importFixture();
 try{
  assert.equal(button(f,'Codex').props['aria-pressed'],true);
  assert.equal(button(f,'Claude Code').props['aria-pressed'],false);
  assert.equal(button(f,'Kimi Code'),undefined);
  assert.match(lastRequest(f,importListPath).url,/harnessId=codex/);
  await importList(f,importPage('codex',[]));assert.match(text(f.tree),/No importable Codex sessions/);
  searchImports(f,'missing');await importList(f,importPage('codex',[]));assert.match(text(f.tree),/No Codex sessions match/);
 }finally{f.dispose()}
});

test('contract import accepts opaque Codex IDs and Claude UUIDs, rejects invalid IDs and foreign response ownership',async()=>{
 for(const [harnessId,id,valid] of [
  ['codex','thread.alpha-7',true],['codex','a',true],['codex','a'.repeat(200),true],['codex',importUuid,true],['claude',importUuid,true],
  ...['.', '..','-option','/absolute','relative/path','relative\\path','name\u0000','name\n','a'.repeat(201),''].map(id=>['codex',id,false]),
  ['claude','opaque-id',false],['claude',`${importUuid}\n`,false],
 ]){
  const f=await importFixture();
  try{
   if(harnessId==='claude')f.click('Claude Code');
   await importList(f,importPage(harnessId,[importCandidate(id)]));
   if(!valid){assert.match(text(f.tree),/Unable to load/);assert.equal(button(f,'Import'),undefined);continue}
   assert.match(text(f.tree),/Activity unknown/);assert.equal(Boolean(button(f,'Import').props.disabled),false);
   f.click('Import');const post=lastRequest(f,importPostPath,'POST');
   assert.deepEqual(JSON.parse(post.options.body),{harnessId,nativeSessionId:id});
   await resolveRequest(f,post,importResult(harnessId));assert.match(text(f.tree),/Imported to DSH/);
  }finally{f.dispose()}
 }
 const f=await importFixture();
 try{await importList(f,importPage('claude',[importCandidate(importUuid)]));assert.match(text(f.tree),/Unable to load Codex/);assert.equal(button(f,'Import'),undefined)}finally{f.dispose()}
});

test('contract import aborts stale source/search/page reads, resets pagination and rejects a stale row action',async()=>{
 const f=await importFixture();
 try{
  await importList(f,importPage('codex',[importCandidate(importUuid)],51));
  const oldButton=button(f,'Import');f.click('Next');const next=lastRequest(f,importListPath);
  assert.match(next.url,/offset=50/);f.click('Claude Code');assert.equal(next.options.signal.aborted,true);
  assert.match(lastRequest(f,importListPath).url,/harnessId=claude&offset=0/);
  await importList(f,importPage('claude',[importCandidate(importUuid,{title:'Claude row'})]));
  await resolveRequest(f,next,importPage('codex',[importCandidate(importUuid,{title:'STALE PAGE'})]));
  oldButton.props.onClick();f.render();assert.equal(f.requests.some(r=>r.options?.method==='POST'),false);
  assert.doesNotMatch(text(f.tree),/STALE PAGE/);assert.match(text(f.tree),/Claude row/);
  searchImports(f,'first');const first=lastRequest(f,importListPath);
  searchImports(f,'second');assert.equal(first.options.signal.aborted,true);
  await importList(f,importPage('claude',[]));await resolveRequest(f,first,importPage('claude',[importCandidate(importUuid,{title:'STALE SEARCH'})]));
  assert.doesNotMatch(text(f.tree),/STALE SEARCH/);assert.match(text(f.tree),/No Claude Code sessions match/);
  const count=f.requests.length;searchImports(f,'bad\u0000query');assert.equal(f.requests.length,count);
 }finally{f.dispose()}
});

test('contract import isolates same native ID across sources and a late POST cannot navigate after switching away and back',async()=>{
 const opened=[];const f=await importFixture({uiWorkspace:{async openSession(id){opened.push(id);throw Error('fixture stays visible')}}});
 try{
  await importList(f,importPage('codex',[importCandidate(importUuid)]));
  const action=button(f,'Import');action.props.onClick();action.props.onClick();f.render();
  const post=lastRequest(f,importPostPath,'POST');assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
  f.click('Claude Code');await importList(f,importPage('claude',[importCandidate(importUuid)]));
  assert.equal(button(f,'Import').props.disabled,true);assert.match(button(f,'Import').props.title,/pending/);
  assert.equal(button(f,'Import').props['aria-busy'],false);
  f.click('Codex');await importList(f,importPage('codex',[importCandidate(importUuid)]));
  await resolveRequest(f,post,{error:{code:'session-import-uncertain',sessionId:importResult().sessionId}},409);
  assert.deepEqual(opened,[]);assert.equal(button(f,'Import').props.disabled,true);
  assert.ok(button(f,'Open conversation'));f.click('Claude Code');await importList(f,importPage('claude',[importCandidate(importUuid)]));
  assert.doesNotMatch(text(f.tree),/outcome is unknown/);assert.equal(Boolean(button(f,'Import').props.disabled),false);
  f.click('Import');await resolveRequest(f,lastRequest(f,importPostPath,'POST'),importResult('claude',{imported:true}));
  assert.deepEqual(opened,[importResult('claude').sessionId]);assert.match(text(f.tree),/already mapped/);
  assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,2);
 }finally{f.dispose()}
});

test('contract import retains cross-unmount POST guard and records the late outcome without forcing navigation',async()=>{
 const opened=[];const f=await importFixture({uiWorkspace:{async openSession(id){opened.push(id)}}});
 try{
  await importList(f);f.click('Import');const post=lastRequest(f,importPostPath,'POST');
  f.navigateAway();assert.equal(post.options.signal,undefined);
  f.click('Delegation management');await resolveRequest(f,lastRequest(f,'/api/local-harness-console'),dto);f.click('Session import');
  await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);await importList(f);
  const action=button(f,'Import Contract history');assert.equal(action.props.disabled,true);action.props.onClick();f.render();
  assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
  await resolveRequest(f,post,importResult());assert.deepEqual(opened,[]);assert.match(text(f.tree),/Imported to DSH/);
  assert.equal(button(f,'Import').props.disabled,true);assert.ok(button(f,'Open imported conversation'));
 }finally{f.dispose()}
});

test('contract import busy and unknown activity remain distinct and sources are keyboard buttons with brands',async()=>{
 const f=await importFixture();
 try{
  await importList(f,importPage('codex',[importCandidate('busy',{title:'Busy history',running:true}),importCandidate('unknown')]));
  const busy=button(f,'Import Busy history');assert.equal(busy.props.disabled,true);assert.match(busy.props.title,/running/);
  busy.props.onClick();f.render();assert.equal(f.requests.some(r=>r.options?.method==='POST'),false);
  assert.match(text(f.tree),/Activity unknown/);assert.doesNotMatch(text([...walk(f.tree)].find(n=>n.props.className==='local-native-session-import-list')),/Idle|exclusive/);
  for(const source of importSources.harnesses){
   const sourceButton=button(f,source.name);assert.equal(sourceButton.props.type,'button');
   assert.equal([...walk(sourceButton)].find(n=>n.props.harnessId===source.harnessId)?.props.size,18);
  }
 }finally{f.dispose()}
});

test('contract import maps all declared errors safely and uncertain sessions open without repeating POST',async()=>{
 const cases=[
  ['invalid',400,/request was rejected/],['session-import-invalid',400,/request was rejected/],
  ['session-import-stale',409,/no longer exists/],['session-import-busy',409,/still running/],
  ['session-import-changed',409,/conversation changed/],['session-import-uncertain',409,/outcome is unknown/],
  ['session-import-unavailable',503,/unavailable for this source/],['unavailable',503,/unavailable for this source/],
  ['session-import-read-failed',503,/history could not be read/],['session-import-identity-mismatch',503,/identity could not be verified/],
  ['session-import-configuration-unavailable',503,/configuration could not be verified/],
  ['session-import-permission-unavailable',503,/permission could not be verified/],
  ['durability-unavailable',503,/storage is unavailable/],['session-import-cancelled',499,/cancelled before.*reserved/],
  ['unexpected-private-error',500,/outcome is unknown/],
 ];
 for(const [code,status,want] of cases){
  const opened=[];const f=await importFixture({uiWorkspace:{async openSession(id){opened.push(id);throw Error('PRIVATE NAV')}}});
  try{
   await importList(f);f.click('Import');
   await resolveRequest(f,lastRequest(f,importPostPath,'POST'),{error:{code,sessionId:importResult().sessionId,message:'SECRET /private/native/rollout',stderr:'SECRET'}},status);
   assert.match(text(f.tree),want,code);assert.doesNotMatch(text(f.tree),/SECRET|\/private\/native/);
   if(code==='session-import-uncertain'){
    assert.ok(button(f,'Open conversation'));f.click('Open conversation');await f.flush();
    assert.deepEqual(opened,[importResult().sessionId]);assert.ok(button(f,'Retry opening'));
   }else{assert.equal(button(f,'Open conversation'),undefined)}
   assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
  }finally{f.dispose()}
 }
});

test('contract import rejects foreign success/session IDs and retains unknown network outcomes through refresh',async()=>{
 for(const payload of [importResult('claude'),importResult('codex',{sessionId:'native-thread-id'}),importResult('codex',{sessionId:`${importResult().sessionId}\n`})]){
  const opened=[];const f=await importFixture({uiWorkspace:{async openSession(id){opened.push(id)}}});
  try{await importList(f);f.click('Import');await resolveRequest(f,lastRequest(f,importPostPath,'POST'),payload);
   assert.match(text(f.tree),/outcome is unknown/);assert.equal(button(f,'Import').props.disabled,true);assert.deepEqual(opened,[]);
  }finally{f.dispose()}
 }
 const f=await importFixture();
 try{
  await importList(f);f.click('Import');lastRequest(f,importPostPath,'POST').reject(Error('SECRET'));await f.flush();
  assert.match(text(f.tree),/outcome is unknown/);assert.doesNotMatch(text(f.tree),/SECRET/);
  f.click('Refresh');await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);await importList(f);
  assert.equal(button(f,'Import').props.disabled,true);button(f,'Import').props.onClick();f.render();
  assert.equal(f.requests.filter(r=>r.options?.method==='POST').length,1);
 }finally{f.dispose()}
});

test('contract import catalog reads abort while hidden and old catalogs cannot replace a new selection',async()=>{
 const f=await fixture('en',{manualImportSources:true});
 try{
  f.click('Delegation management');await respond(f,0);f.click('Session import');const first=lastRequest(f,'/api/local-harness-session-import-sources');
  f.visible(false);assert.equal(first.options.signal.aborted,true);const count=f.requests.length;f.visible(false);assert.equal(f.requests.length,count);
  f.visible(true);await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);await importList(f);
  await resolveRequest(f,first,{harnesses:[]});assert.ok(button(f,'Codex'));assert.doesNotMatch(text(f.tree),/No native session import sources/);
  f.click('Updates');f.click('Session import');await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),{harnesses:[importSources.harnesses[1]]});
  assert.match(lastRequest(f,importListPath).url,/harnessId=claude&offset=0/);assert.equal(button(f,'Codex'),undefined);
 }finally{f.dispose()}
});

test('contract import late success after tab leave and return is recorded without automatic navigation',async()=>{
 const opened=[];const f=await importFixture({uiWorkspace:{async openSession(id){opened.push(id)}}});
 try{
  await importList(f);f.click('Import');const post=lastRequest(f,importPostPath,'POST');
  f.click('Updates');f.click('Session import');await resolveRequest(f,lastRequest(f,'/api/local-harness-session-import-sources'),importSources);await importList(f);
  await resolveRequest(f,post,importResult());assert.deepEqual(opened,[]);assert.match(text(f.tree),/Imported to DSH/);
 }finally{f.dispose()}
});
test('Chinese Accounts distinguish credential presence, login phase and signed-out state',async()=>{
 for(const phase of [null,'initializing','waiting-browser','exchanging','committing','succeeded','cancelled','expired','failed']){
  const f=await fixture('zh');f.click('委派管理');await respond(f,0);f.click('账号');await respond(f,1,{...accountDetails,loginPhase:phase});
  assert.match(text(f.tree),/凭据已保存（未校验有效性）/);assert.match(text(f.tree),/Test User/);assert.match(text(f.tree),/充值余额/);assert.match(text(f.tree),/赠金余额/);
  if(phase)assert.doesNotMatch(text([...walk(f.tree)].find(n=>n.props.role==='tabpanel')),new RegExp(phase));f.dispose();
 }
 for(const [status,want] of [['signed-out',/未保存凭据/],['unavailable',/账号状态不可用/]]){
  const f=await fixture('zh');f.click('委派管理');await respond(f,0);f.click('账号');
  await respond(f,1,status==='signed-out'?{status,loginPhase:null,profile:null,balance:null}:{...accountDetails,status,profile:{status:'unavailable'},balance:{status:'unavailable'}});
  assert.match(text(f.tree),want);f.dispose();
 }
});
test('management keyboard navigation wraps dynamically for both arrow axes plus Home and End',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);
 const last=[...walk(f.tree)].filter(n=>n.props.role==='tab').length-1
 for(const [from,key,want] of [[0,'ArrowUp',last],[last,'ArrowDown',0],[0,'ArrowLeft',last],[last,'ArrowRight',0],[2,'ArrowDown',3],[3,'ArrowRight',4],[last,'Home',0],[0,'End',last]]){const tabs=[...walk(f.tree)].filter(n=>n.props.role==='tab');let focused=-1;tabs[from].props.onKeyDown({key,preventDefault(){},currentTarget:{parentElement:{querySelectorAll(){return tabs.map((_,index)=>({focus(){focused=index}}))}}}});f.render();assert.equal(focused,want);assert.equal([...walk(f.tree)].filter(n=>n.props.role==='tab')[want].props['aria-selected'],true);}f.dispose();
});

test('settings edits are controlled, validated and require explicit reload consent before a changes-only POST',async()=>{
 const f=await editor();assert.equal(input(f,'executable'),undefined);assert.match(text(f.tree),/idle native handles/i);
 assert.equal(button(f,'Save configuration').props.disabled,true);change(f,'graceMs','');change(f,'confirmReload',true);assert.equal(button(f,'Save configuration').props.disabled,true);
 change(f,'graceMs','11');change(f,'toolTimeoutMs','80');assert.equal(button(f,'Save configuration').props.disabled,true);change(f,'toolTimeoutMs','91');assert.equal(button(f,'Save configuration').props.disabled,false);
 f.click('Save configuration');const req=f.requests[2];assert.equal(req.url,'/api/local-harness-settings');assert.equal(req.options.method,'POST');assert.deepEqual(JSON.parse(req.options.body),{expectedRevision:'rev-1',changes:{graceMs:11,toolTimeoutMs:91},confirmReload:true});assert.equal(button(f,'Save configuration').props.disabled,true);assert.doesNotMatch(text(f.tree),/Configuration applied/);
 await respond(f,2,{...settings,status:'applied',revision:'rev-2',configuration:{...settings.configuration,graceMs:11,toolTimeoutMs:91}});assert.equal(f.requests.some((r,i)=>i>2&&r.url.startsWith('/api/local-harness-console')),false);assert.ok(f.requests.some((r,i)=>i>2&&r.url==='/api/local-harness-settings'));f.dispose();
});
test('conflict preserves draft and revision until explicit reload, never retries POST',async()=>{
 const f=await editor();change(f,'graceMs','11');change(f,'confirmReload',true);f.click('Save configuration');f.requests[2].resolve({ok:false,status:409,json:async()=>({error:{code:'conflict'}})});await f.flush();assert.equal(input(f,'graceMs').props.value,'11');assert.match(text(f.tree),/reload.*revision/i);assert.equal(f.requests.length,3);assert.equal(button(f,'Save configuration').props.disabled,true);f.click('Reload configuration');await respond(f,3,{...settings,revision:'rev-2'});assert.equal(input(f,'graceMs').props.value,'10');assert.equal(button(f,'Save configuration').props.disabled,true);f.dispose();
});
test('network POST failure is unknown and reconciles by GET without resubmission; close does not pretend to abort POST',async()=>{
 const f=await editor();change(f,'maxListItems','3');change(f,'confirmReload',true);f.click('Save configuration')
 f.requests[2].reject(new Error('network secret'));await f.flush()
 assert.match(text(f.tree),/outcome.*unknown/i);assert.doesNotMatch(text([...walk(f.tree)].find(n=>n.props.role==='tabpanel')),/cancelled|not saved|secret/i)
 assert.equal(button(f,'Save configuration').props.disabled,true)
 f.click('Close');f.click('Delegation management');await respond(f,3);f.click('General')
 await respond(f,4,{...settings,revision:'rev-2',configuration:{...settings.configuration,maxListItems:3}})
 assert.equal(f.requests[5].url,'/api/local-harness-connections?refresh=1')
 await respond(f,5,connections);assert.equal(f.ownerRequests.filter(r=>r.url==='/api/local-harness-preferences').length,1)
 assert.equal(input(f,'maxListItems').props.value,'3');assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1)
 change(f,'maxListItems','4');change(f,'confirmReload',true);f.click('Save configuration')
 const pending=f.requests[6];f.click('Close');assert.equal(pending.options.signal,undefined)
 await respond(f,6,{...settings,status:'applied',revision:'rev-3',configuration:{...settings.configuration,maxListItems:4}})
 assert.equal(f.requests.length,7);assert.equal([...walk(f.tree)].some(n=>n.type==='dialog'),false);f.dispose()
});
test('settings GET aborts on close and late POST cannot write into a reopened editor',async()=>{
 const f=await editor();change(f,'maxListItems','3');change(f,'confirmReload',true);f.click('Save configuration');f.click('Close');f.click('Delegation management');await respond(f,3);f.click('General');const get=f.requests[4];await respond(f,4,{...settings,revision:'rev-2'});assert.match(text(f.tree),/outcome is unknown/);await respond(f,2,{...settings,status:'applied',revision:'rev-old',configuration:{...settings.configuration,maxListItems:3}});assert.equal(input(f,'maxListItems').props.value,'2');change(f,'maxListItems','4');change(f,'confirmReload',true);assert.equal(button(f,'Save configuration').props.disabled,true);assert.equal(f.requests.length,5);f.click('Reload configuration');const reload=f.requests[5];f.click('Close');assert.equal(reload.options.signal.aborted,true);assert.equal(get.options.signal.aborted,true);f.dispose();
});
test('tab navigation preserves user draft without refetch and successful refresh keeps applied acknowledgement',async()=>{
 const f=await editor();change(f,'graceMs','11');f.click('Updates');f.click('General');assert.equal(input(f,'graceMs').props.value,'11');assert.equal(f.requests.length,2);change(f,'confirmReload',true);f.click('Save configuration');await respond(f,2,{...settings,status:'applied',revision:'rev-2',configuration:{...settings.configuration,graceMs:11}});const index=f.requests.findIndex((r,i)=>i>2&&r.url==='/api/local-harness-settings');await respond(f,index,{...settings,revision:'rev-2',configuration:{...settings.configuration,graceMs:11}});assert.match(text(f.tree),/Configuration applied/);assert.equal(button(f,'Save configuration').props.disabled,true);f.dispose();
});
test('server errors and malformed POST success never masquerade as applied',async()=>{
 for(const [status,code,pattern] of [[400,'invalid',/invalid configuration/],[409,'busy',/Tasks are running/],[503,'unavailable',/unavailable/],[500,'unknown',/outcome is unknown/],[200,null,/outcome is unknown/]]){const f=await editor();change(f,'maxListItems','3');change(f,'confirmReload',true);f.click('Save configuration');f.requests[2].resolve({ok:status===200,status,json:async()=>code?{error:{code}}:{status:'pending'}});await f.flush();assert.match(text(f.tree),pattern);assert.doesNotMatch(text(f.tree),/Configuration applied/);assert.equal(input(f,'maxListItems').props.value,'3');assert.equal(f.requests.length,3);f.dispose();}
});
test('settings reject malformed DTO and invalid numeric ranges',async()=>{
 const f=await editor();change(f,'confirmReload',true);for(const [key,value] of [['graceMs','0'],['maxListItems','1001'],['rpcTimeoutMs','1.5'],['maxWaitMs','60001'],['maxTaskChars','NaN']]){change(f,key,value);assert.equal(button(f,'Save configuration').props.disabled,true,key);change(f,key,String(settings.configuration[key]));}f.click('Reload configuration');await respond(f,2,{...settings,generation:null});assert.ok([...walk(f.tree)].some(n=>n.props.role==='alert'));f.dispose();
});

test('management client adds a localized native panel entry; all registrations dispose',async()=>{const f=await fixture('zh');assert.equal(f.registrations.has('conversation.input.overlay'),false);assert.ok(f.registrations.has('sidebar.panellist'));assert.ok(f.registrations.has('main'));assert.equal(f.registrations.has('sidebar.footer.action'),false);assert.match(text(f.tree),/委派管理/);assert.equal(f.requests.length,0);f.dispose();assert.equal(f.registrations.size,0)})
test('opens Tasks in the native non-modal surface with summary and diagnostics merged',async()=>{
 const f=await fixture();f.click('Delegation management')
 const page=managementPage(f)
 assert.ok(page);assert.ok(page.props['aria-labelledby']);assert.equal(page.props['data-native-main'],true)
 assert.equal(page.props.style?.position,undefined)
 assert.equal([...walk(f.tree)].filter(n=>n.props.role==='tab').length,10)
 assert.ok([...walk(f.tree)].some(n=>n.props.role==='tablist'))
 assert.equal(f.requests[0].url,'/api/local-harness-console?offset=0')
 assert.equal(f.requests[0].options.credentials,'same-origin');await respond(f,0)
 assert.match(text(f.tree),/Total: 3/);assert.doesNotMatch(text(f.tree),/Launcher entry exists/)
 assert.equal([...walk(f.tree)].some(n=>n.props.className==='local-native-diagnostics'),false)
 for(const value of ['host-one','Workspace write','D:/work','parent-one'])assert.ok(text(f.tree).includes(value),value)
 f.click('General');assert.equal(f.requests[1].url,'/api/local-harness-settings');await respond(f,1,settings)
 assert.equal(input(f,'graceMs').props.value,'10');assert.match(text(f.tree),/Items per page/)
 assert.doesNotMatch(text(f.tree),/maxListItems/);assert.equal(button(f,'Save configuration').props.disabled,true)
 f.dispose()
})
test('task pages follow returned offsets, refresh the current page, and expose generic retryable errors',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Refresh')
 assert.equal(f.requests[1].url,'/api/local-harness-console?offset=0');await respond(f,1)
 f.click('Next');assert.equal(f.requests[2].url,'/api/local-harness-console?offset=2')
 await respond(f,2,{...dto,sessions:{items:[],total:3,nextOffset:null}});assert.match(text(f.tree),/No sessions/)
 f.click('Refresh');assert.equal(f.requests[3].url,'/api/local-harness-console?offset=2')
 f.requests[3].reject(new Error('SECRET endpoint details'));await f.flush()
 assert.ok([...walk(f.tree)].some(n=>n.props.role==='alert'));assert.doesNotMatch(text(f.tree),/SECRET/)
 f.click('Refresh');await respond(f,4,{...dto,sessions:{...dto.sessions,nextOffset:null}})
 assert.equal([...walk(f.tree)].some(n=>n.props.role==='alert'),false);f.dispose()
})
test('close, Escape, and unmount abort requests; stale responses cannot replace reopened state',async()=>{const f=await fixture();f.click('Delegation management');const old=f.requests[0];f.click('Close');assert.equal(old.options.signal.aborted,true);assert.equal(managementPage(f),undefined);f.click('Delegation management');await respond(f,1);old.resolve({ok:true,json:async()=>({...dto,backend:{...dto.backend,id:'STALE'}})});await f.flush();assert.doesNotMatch(text(f.tree),/STALE/);assert.equal(f.keydown().defaultPrevented,true);assert.equal(managementPage(f),undefined);f.click('Delegation management');const pending=f.requests.at(-1);f.dispose();assert.equal(pending.options.signal.aborted,true)})
test('non-modal Escape uses the installed key listener, aborts reads and restores the connected opener',async()=>{
 const f=await fixture();f.click('Delegation management');
 assert.equal(f.listeners.has('keydown'),true);
 const event=f.keydown();
 assert.equal(event.defaultPrevented,true);
 assert.equal(f.requests[0].options.signal.aborted,true);
 assert.equal(managementPage(f),undefined);
 assert.equal(f.listeners.has('keydown'),false);
 assert.equal(f.focused.length,1);
 assert.equal(f.focused[0].target,f.openerNode);
 assert.equal(f.focused[0].options.preventScroll,true);
 f.dispose();assert.equal(f.listeners.size,0);
})
test('Escape leaves handled keys, input composition and an active modal to their existing owners',async()=>{
 const f=await fixture();f.click('Delegation management');
 for(const event of [{key:'Enter'},{defaultPrevented:true},{isComposing:true}]){
  f.keydown(event);assert.ok(managementPage(f));
 }
 f.setModal(true);assert.equal(f.keydown().defaultPrevented,false);
 assert.ok(managementPage(f));
 assert.equal(f.requests[0].options.signal.aborted,false);
 assert.equal(f.focused.length,0);
 f.setModal(false);f.click('Close');assert.equal(f.focused.length,1);f.dispose();
})
test('reopening management keeps its original opener and closing skips a disconnected opener',async()=>{
 const f=await fixture();
 f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render();
 const other={isConnected:true,focus(){throw new Error('an already open panel must retain its opener')}};
 f.document.activeElement=other;
 f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render();
 f.click('Close');assert.equal(f.focused.length,1);assert.equal(f.focused[0].target,f.openerNode);
 f.document.activeElement=f.openerNode;f.click('Delegation management');
 f.openerNode.isConnected=false;f.click('Close');assert.equal(f.focused.length,1);
 f.click('Delegation management');f.dispose();assert.equal(f.listeners.has('keydown'),false);assert.equal(f.focused.length,1);
})
test('previous follows actual task page history and tabs support arrow navigation',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Refresh');await respond(f,1)
 f.click('Next');await respond(f,2,{...dto,sessions:{...dto.sessions,nextOffset:4}})
 f.click('Next');await respond(f,3,{...dto,sessions:{...dto.sessions,nextOffset:null}})
 f.click('Previous');assert.equal(f.requests[4].url,'/api/local-harness-console?offset=2');await respond(f,4)
 const tabs=[...walk(f.tree)].filter(n=>n.props.role==='tab');let prevented=false,focused=false
 tabs.at(-1).props.onKeyDown({key:'ArrowRight',preventDefault(){prevented=true},currentTarget:{parentElement:{querySelectorAll(){return [{focus(){focused=true}}, {}, {}, {}, {}, {}, {}, {}, {}]}}}})
 f.render();assert.equal(prevented,true);assert.equal(focused,true)
 assert.equal(text([...walk(f.tree)].find(n=>n.props.role==='tab'&&n.props['aria-selected'])),'Connections')
 assert.equal(f.requests[5].url,'/api/local-harness-connections?refresh=1');f.dispose()
})
test('malformed success data is a visible error rather than a component crash',async()=>{const f=await fixture();f.click('Delegation management');await respond(f,0,{...dto,configuration:null});assert.ok([...walk(f.tree)].some(n=>n.props.role==='alert'));f.dispose()})
test('invalid paging and row DTO fields are rejected before rendering',async()=>{for(const sessions of [{items:[null],total:1,nextOffset:null},{items:[],total:0,nextOffset:'two'},{items:[],total:-1,nextOffset:null},{items:[],total:1,nextOffset:0}]){const f=await fixture();f.click('Delegation management');await respond(f,0,{...dto,sessions});assert.ok([...walk(f.tree)].some(n=>n.props.role==='alert'));f.dispose()}})
test('non-OK responses produce no untrusted body and the native page has no dismissing backdrop',async()=>{const f=await fixture();f.click('Delegation management');f.requests[0].resolve({ok:false,json:async()=>{throw Error('must not parse')}});await f.flush();assert.ok([...walk(f.tree)].some(n=>n.props.role==='alert'));assert.ok(managementPage(f));assert.equal(managementPage(f).props.onClick,undefined);assert.equal([...walk(f.tree)].some(n=>n.type==='dialog'),false);f.dispose()})

test('Chinese console localizes limits, states and permissions without backend prose or identity headings',async()=>{
 const f=await fixture('zh');f.click('委派管理');await respond(f,0,{...dto,configuration:{...dto.configuration,graceMs:10,rpcTimeoutMs:20,maxFrameBytes:30,stderrMaxBytes:40,maxTaskChars:50,maxResultChars:60,maxOutputChars:70,maxWaitMs:80,toolTimeoutMs:90,unknownLimit:123},sessions:{items:['ready','running','reserved','unknown'].map((state,i)=>({...dto.sessions.items[0],hostId:`machine-${i}`,state,permission:i%2?'read-only':'workspace-write'})),total:4,nextOffset:null}});
 assert.doesNotMatch(text(f.tree),/Launcher entry exists/);assert.match(text(f.tree),/鑫桥 · DSH 委派工作台/);
 f.click('通用');await respond(f,1,settings);assert.match(text(f.tree),/每页记录上限/);assert.match(text(f.tree),/无需审批/);assert.doesNotMatch(text(f.tree),/maxListItems|rpcTimeoutMs|unknownLimit|never/);
 f.click('委派任务');await respond(f,2,{...dto,sessions:{items:['ready','running','reserved','unknown'].map((state,i)=>({...dto.sessions.items[0],hostId:`machine-${i}`,state,permission:i%2?'read-only':'workspace-write'})),total:4,nextOffset:null}});for(const label of ['就绪','运行中','已预留','未知','只读','工作区可写'])assert.ok(text(f.tree).includes(label),label);
 assert.equal([...walk(f.tree)].some(n=>/^h[1-6]$/.test(n.type)&&/machine-/.test(text(n))),false);assert.ok([...walk(f.tree)].some(n=>n.type==='code'&&text(n)==='machine-0'));f.dispose();
});
test('native management page keeps 184px navigation and independently scrolling content',async()=>{
 const f=await fixture();f.click('Delegation management');
 const nav=[...walk(f.tree)].find(n=>n.type==='nav');
 assert.equal(nav.props.style.flex,'0 0 184px');assert.equal(nav.props.style.overflow,'auto');
 assert.equal([...walk(f.tree)].find(n=>n.props.role==='tabpanel').props.style.overflow,'auto');
 assert.equal(f.listeners.has('resize'),false);
 for(const label of ['Maximize','Reset window','Compact window'])assert.equal(button(f,label),undefined);
 f.click('Close');assert.equal(f.listeners.has('local-native-harness-management:open'),true);
 f.dispose();assert.equal(f.listeners.size,0);
});
test('native header delegates window dragging and avoids the host window controls',async()=>{
 const f=await fixture();f.click('Delegation management');
 const header=[...walk(f.tree)].find(n=>n.type==='header');
 assert.equal(header.props['data-window-drag'],true);
 assert.equal(header.props.onPointerDown,undefined);assert.equal(header.props.onPointerMove,undefined);
 const css=text([...walk(f.tree)].find(n=>n.type==='style'));
 assert.match(css,/--dsh-frame-top-clearance/);assert.match(css,/--dsh-frame-leading-clearance/);
 assert.match(css,/local-native-console-content-header[^}]*max-width: 1080px/);
 f.dispose();
});
test('compact management CSS reserves one horizontal navigation row and a shrinking main scroll area',async()=>{
 const f=await fixture();f.click('Delegation management');
 const css=text([...walk(f.tree)].find(n=>n.type==='style'));
 const compact=css.slice(css.indexOf('@container native-console (max-width: 680px)'));
 assert.match(compact,/\.local-native-console-nav \{[^}]*overflow-x: auto !important;[^}]*overflow-y: hidden !important;/);
 assert.match(compact,/\.local-native-console-nav \[role="tablist"\] \{[^}]*flex-wrap: nowrap;[^}]*width: max-content;/);
 assert.match(compact,/\.local-native-console-nav \[role="tab"\] \{[^}]*flex: none;[^}]*white-space: nowrap;/);
 assert.match(compact,/\.local-native-console-main \{[^}]*flex: 1 1 auto !important;/);
 assert.doesNotMatch(compact,/max-height: 140px/);
 const header=[...walk(f.tree)].find(n=>n.type==='header');
 assert.equal(header.props.style.flexShrink,0);
 assert.notEqual(header.props.style.flexWrap,'wrap');
 const title=[...walk(header)].find(n=>n.props.id==='local-native-console-title');
 assert.equal(title.props.style.minWidth,0);
 assert.equal(title.props.style.textOverflow,'ellipsis');
 assert.equal(title.props.title,text(title));
 const controls=header.children[1];
 assert.equal(controls.props.style.flex,'none');
 assert.notEqual(controls.props.style.flexWrap,'wrap');
 for(const control of controls.children)assert.equal(control.props.style.whiteSpace,'nowrap');
 const main=[...walk(f.tree)].find(n=>n.type==='main');
 assert.equal(main.props.className,'local-native-console-main');
 assert.equal(main.props.style.minHeight,0);
 assert.equal([...walk(f.tree)].find(n=>n.props.role==='tabpanel').props.style.overflow,'auto');
 f.dispose();
})
test('native navigation away unmounts the management content and aborts reads without altering session state',async()=>{
 const f=await fixture();f.click('Delegation management')
 const pending=f.requests[0]
 f.navigateAway()
 assert.equal(managementPage(f),undefined);assert.equal(pending.options.signal.aborted,true)
 assert.equal(f.listeners.has('keydown'),false)
 f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 assert.ok(managementPage(f));assert.equal(f.requests[1].url,'/api/local-harness-connections?refresh=1')
 f.dispose()
})

test('current task list shows real states and opens the selected child without sending input',async()=>{
 const opened=[]
 const f=await fixture('en',{uiWorkspace:{async openSession(id){opened.push(id)}}})
 f.click('Delegation management')
 await respond(f,0)
 f.click('Refresh')
 await respond(f,1,{...dto,sessions:{source:'delegations',items:[{...dto.sessions.items[0],hostId:'child',taskName:'Fix parser',state:'completed',permission:'inherit-dsh',readable:true}],total:1,nextOffset:null}})
 assert.match(text(f.tree),/Fix parser/)
 assert.match(text(f.tree),/Completed/)
 assert.match(text(f.tree),/Follows DSH session/)
 assert.doesNotMatch(text(f.tree),/Legacy native-session/)
 f.click('Open conversation Fix parser');await f.flush()
 assert.deepEqual(opened,['child'])
 assert.equal([...walk(f.tree)].some(n=>n.type==='dialog'),false)
 assert.equal(f.requests.length,2)
 assert.equal(f.requests.some(request=>request.options.method==='POST'),false)
 f.dispose()
})

test('task navigation failures keep the panel open and never leak raw errors',async()=>{
 const f=await fixture('en',{uiWorkspace:{async openSession(){throw Error('SECRET')}}})
 f.click('Delegation management')
 await respond(f,0)
 f.click('Refresh')
 await respond(f,1,{...dto,sessions:{source:'delegations',items:[{...dto.sessions.items[0],taskName:'Unreadable task',state:'unknown',readable:false}],total:1,nextOffset:null}})
 const open=[...walk(f.tree)].find(n=>n.props['aria-label']==='Open conversation Unreadable task')
 assert.equal(open.props.disabled,true)
 f.click('Open parent Unreadable task');await f.flush()
 assert.match(text(f.tree),/Unable to open this conversation/)
 assert.doesNotMatch(text(f.tree),/SECRET/)
 assert.ok(managementPage(f))
 f.dispose()
})

test('task statuses identify the Harness and parent navigation sends no input',async()=>{
 for(const [language,manage,tasks,parent,approval,answer] of [
  ['en','Delegation management','Delegated tasks','Open parent','Waiting for approval','Waiting for answer'],
  ['zh','委派管理','委派任务','返回主对话','等待审批','等待答复'],
 ]){
  const opened=[]
  const f=await fixture(language,{uiWorkspace:{async openSession(id){opened.push(id)}}})
  f.click(manage)
  await respond(f,0)
  const states=['running','waiting-approval','waiting-answer','completed','failed','unknown']
  f.click(language==='zh'?'刷新':'Refresh')
  await respond(f,1,{...dto,sessions:{source:'delegations',items:states.map((state,index)=>({
   ...dto.sessions.items[0],hostId:`child-${index}`,backendId:index%2?'claude':'codex',taskName:`Task ${index}`,
   state,permission:'inherit-dsh',readable:true,
  })),total:states.length,nextOffset:null}})
  for(const label of [approval,answer,'Claude Code','Codex'])assert.ok(text(f.tree).includes(label),label)
  const panel=[...walk(f.tree)].find(n=>n.props.role==='tabpanel')
  assert.equal(panel.props.tabIndex,0)
  assert.equal(panel.props.style.overscrollBehavior,'contain')
  f.click(`${parent} Task 1`);await f.flush()
  assert.deepEqual(opened,['parent-one'])
  assert.equal(f.requests.length,2)
  assert.equal(f.requests.some(request=>request.options.method==='POST'),false)
  assert.equal([...walk(f.tree)].some(n=>n.type==='dialog'),false)
  f.dispose()
 }
})

test('configured connection verification is read-only and console failures do not obscure other pages',async()=>{
 const f=await fixture();f.click('Delegation management')
 f.requests[0].reject(Error('SECRET'));await f.flush()
 f.click('Connections');await respond(f,1,connections)
 assert.doesNotMatch(text(f.tree),/Unable to load delegation management/)
 f.click('Verify connection')
 assert.equal(f.requests[2].url,'/api/local-harness-connections?refresh=1&harness=codex')
 assert.notEqual(f.requests[2].options.method,'POST')
 await respond(f,2,connections)
 assert.match(text(f.tree),/Authentication.*Not checked/)
 assert.doesNotMatch(text(f.tree),/shell, MCP, Chrome and custom hooks remain disabled/)
 f.dispose()
})

test('opening Connections directly never reads tasks, and leaving tasks aborts and ignores the old page',async()=>{
 const f=await fixture()
 f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 assert.equal(f.requests.length,1)
 assert.equal(f.requests[0].url,'/api/local-harness-connections?refresh=1')
 assert.equal(f.requests.some(request=>request.url.startsWith('/api/local-harness-console')),false)
 await respond(f,0,connections)
 f.click('Delegated tasks')
 const pending=f.requests[1]
 assert.equal(pending.url,'/api/local-harness-console?offset=0')
 f.click('About')
 assert.equal(pending.options.signal.aborted,true)
 await respond(f,2,information)
 await respond(f,1,{...dto,sessions:{...dto.sessions,items:[{...dto.sessions.items[0],hostId:'STALE-CHILD'}]}})
 assert.doesNotMatch(text(f.tree),/STALE-CHILD/)
 f.click('Delegated tasks')
 assert.equal(f.requests[3].url,'/api/local-harness-console?offset=0')
 await respond(f,3)
 assert.match(text(f.tree),/host-one/)
 assert.equal(f.requests.some(request=>request.options.method==='POST'),false)
 f.dispose()
})

test('remote Refresh rechecks active ownership before reading the directory and drops stale store errors if inactive',async()=>{
 const f=await fixture()
 f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 await respond(f,0,connections)
 f.click('Remote connections')
 await resolveRemotePage(f)
 const start=f.requests.length
 f.click('Refresh')
 assert.deepEqual(f.requests.slice(start).map(r=>r.url),[informationPath])
 await resolveRequest(f,lastRequest(f,informationPath),information)
 assert.deepEqual(f.requests.slice(start).map(r=>r.url),[informationPath,remoteConnectionsPath])
 await resolveRequest(f,lastRequest(f,remoteConnectionsPath),null,503)
 assert.match(text(f.tree),/Remote connection storage is unavailable/)
 f.click('Refresh')
 await resolveRequest(f,lastRequest(f,informationPath),informationForRemoteOwnership({featureId:'remote-connections',state:'inactive',inactiveOwners:[]}))
 assert.deepEqual(f.requests.slice(start).map(r=>r.url),[informationPath,remoteConnectionsPath,informationPath])
 assert.doesNotMatch(text(f.tree),/Remote connection storage is unavailable/)
 assert.equal(button(f,'Add SSH connection'),undefined)
 assert.equal(f.requests.some(request=>request.url.startsWith('/api/local-harness-console')),false)
 assert.equal(f.requests.some(request=>request.options.method==='POST'),false)
 f.dispose()
})

test('returning to Tasks after an aborted read reloads both summary and diagnostics',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0)
 f.click('Refresh')
 const pending=f.requests[1]
 f.click('Connections');assert.equal(pending.options.signal.aborted,true);await respond(f,2,connections)
 f.click('Delegated tasks')
 assert.equal(f.requests[3].url,'/api/local-harness-console?offset=0')
 await respond(f,3)
 assert.match(text(f.tree),/host-one/);assert.match(text(f.tree),/Total: 3/)
 await respond(f,1,{...dto,sessions:{...dto.sessions,items:[{...dto.sessions.items[0],hostId:'STALE-DIAGNOSTIC'}]}})
 assert.doesNotMatch(text(f.tree),/STALE-DIAGNOSTIC/)
 f.dispose()
})

test('Claude import opens the returned DSH session after new or already-imported results',async()=>{
 for(const imported of [false,true]){
  const opened=[]
  const f=await fixture('en',{uiWorkspace:{async openSession(id){opened.push(id)}}})
  const id='55555555-5555-4555-8555-555555555555'
  const sessionId=`dsh-claude-import-${id}`
  f.click('Delegation management');await respond(f,0);f.click('Session import')
  await respond(f,1,{harnessId:'claude',total:1,candidates:[{nativeSessionId:id,title:'Import me',cwd:'/workspace',updatedAt:1,running:false}]})
  f.click('Import Import me')
  await respond(f,2,{harnessId:'claude',sessionId,title:'Import me',cwd:'/workspace',imported})
  await f.flush()
  assert.deepEqual(opened,[sessionId])
  assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1)
  assert.equal([...walk(f.tree)].some(node=>node.type==='dialog'),false)
  f.dispose()
 }
})

test('failed import navigation retries the same session once without importing again',async()=>{
 const opened=[]
 let finishOpen
 const f=await fixture('en',{uiWorkspace:{async openSession(id){
  opened.push(id)
  if(opened.length===1)throw Error('SECRET-NAVIGATION')
  await new Promise(resolve=>{finishOpen=resolve})
 }}})
 const id='66666666-6666-4666-8666-666666666666',sessionId=`dsh-claude-import-${id}`
 f.click('Delegation management');await respond(f,0);f.click('Session import')
 await respond(f,1,{harnessId:'claude',total:1,candidates:[{nativeSessionId:id,title:'Retry me',cwd:'/workspace',updatedAt:1,running:false}]})
 f.click('Import Retry me')
 await respond(f,2,{harnessId:'claude',sessionId,title:'Retry me',cwd:'/workspace',imported:false})
 await f.flush()
 assert.match(text(f.tree),/Imported successfully, but the conversation could not be opened/)
 assert.doesNotMatch(text(f.tree),/SECRET-NAVIGATION|outcome is unknown/)
 const retry=button(f,'Retry opening');assert.ok(retry)
 retry.props.onClick();retry.props.onClick();f.render()
 assert.deepEqual(opened,[sessionId,sessionId])
 assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1)
 assert.equal(button(f,'Retry opening').props.disabled,true)
 finishOpen();await f.flush()
 assert.equal([...walk(f.tree)].some(node=>node.type==='dialog'),false)
 f.dispose()
})

test('closing during import preserves server outcome uncertainty but never opens a late result',async()=>{
 const opened=[]
 const f=await fixture('en',{uiWorkspace:{async openSession(id){opened.push(id)}}})
 const id='77777777-7777-4777-8777-777777777777'
 f.click('Delegation management');await respond(f,0);f.click('Session import')
 await respond(f,1,{harnessId:'claude',total:1,candidates:[{nativeSessionId:id,title:'Late result',cwd:'/workspace',updatedAt:1,running:false}]})
 f.click('Import Late result')
 const pending=f.requests[2]
 assert.equal(pending.options.method,'POST')
 f.click('Close');assert.equal(pending.options.signal,undefined)
 f.click('Delegation management');await respond(f,3)
 await respond(f,2,{harnessId:'claude',sessionId:`dsh-claude-import-${id}`,title:'Late result',cwd:'/workspace',imported:false})
 assert.deepEqual(opened,[])
 assert.ok(managementPage(f))
 assert.equal(f.requests.filter(request=>request.options.method==='POST').length,1)
 assert.doesNotMatch(text(f.tree),/Late result/)
 f.dispose()
})

test('late navigation completion cannot close a reopened management panel',async()=>{
 let finishOpen
 const opened=[]
 const f=await fixture('en',{uiWorkspace:{async openSession(id){opened.push(id);await new Promise(resolve=>{finishOpen=resolve})}}})
 f.click('Delegation management');await respond(f,0);f.click('Refresh')
 await respond(f,1,{...dto,sessions:{source:'delegations',items:[{...dto.sessions.items[0],taskName:'Slow navigation',readable:true}],total:1,nextOffset:null}})
 const action=[...walk(f.tree)].find(node=>node.props['aria-label']==='Open conversation Slow navigation')
 action.props.onClick();action.props.onClick();f.render()
 assert.deepEqual(opened,['host-one'])
 f.click('Close');f.click('Delegation management');await respond(f,2)
 finishOpen();await f.flush()
 assert.ok(managementPage(f))
 assert.equal([...walk(f.tree)].find(node=>node.props.role==='tab'&&node.props['aria-selected']).props.id,'local-native-console-tab-tasks')
 f.dispose()
})

test('path actions remain usable and confirm their own reload impact before posting private owner changes',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.click('Delegation management');await respond(f,0);f.click('Connections')
 await respond(f,1,connections);assert.equal(f.requests[2].url,'/api/local-harness-preferences');await respond(f,2,preferences)
 assert.equal(input(f,'launchValue').props.value,'/cli/codex.cjs')
 assert.equal(input(f,'connectionConfirmReload'),undefined)
 assert.equal(button(f,'Save path').props.disabled,true);assert.match(button(f,'Save path').props.title,/unchanged/)
 change(f,'launchValue','/new/codex.cjs')
 assert.equal(button(f,'Save path').props.disabled,false)
 const submit=()=>{[...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render()}
 submit();assert.equal(f.requests.length,3);assert.match(text(f.tree),/Running requests are protected/)
 f.click('Cancel');assert.equal(button(f,'Apply path change'),undefined)
 submit();f.click('Apply path change');f.click('Apply path change');await respond(f,3,connections);await respond(f,4,preferences)
 assert.deepEqual(JSON.parse(f.requests[5].options.body),{action:'set-launch',harness:'codex',changes:{cliEntry:'/new/codex.cjs'},confirmReload:true,expectedRevision:connections.revision})
 assert.doesNotMatch(f.requests[5].options.body,/--private/)
 f.requests[5].reject(Error('private argv MUST NOT RENDER'));await f.flush();assert.match(text(f.tree),/outcome is unknown/);assert.doesNotMatch(text(f.tree),/MUST NOT RENDER/)
 assert.equal(button(f,'Save path').props.disabled,true)
 f.click('Check connections');await respond(f,6,connections)
 assert.equal(button(f,'Save path').props.disabled,true);f.requests[7].reject(Error('owner read failed'));await f.flush()
 assert.equal(button(f,'Save path').props.disabled,true);assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1)
 f.click('Check connections');await respond(f,8,connections);await respond(f,9,preferences)
 select(f,'launchMode').props.onChange({target:{value:'executable'}});f.render();assert.equal(input(f,'launchValue').props.value,'node')
 select(f,'launchMode').props.onChange({target:{value:'argv'}});f.render()
 const textarea=[...walk(f.tree)].find(n=>n.type==='textarea');assert.ok(textarea.props.value.includes('--private'))
 textarea.props.onChange({target:{value:'["node","/new/cli.cjs","--tail"]'}});f.render();change(f,'launchEntryIndex','2')
 assert.equal(button(f,'Save path').props.disabled,false)
 change(f,'launchEntryIndex','9');assert.equal(button(f,'Save path').props.disabled,true)
 textarea.props.onChange({target:{value:'["bad\\ncommand"]'}});f.render();assert.equal(button(f,'Save path').props.disabled,true)
 f.dispose()
})

test('list uses Host order for zero/two/four items and keeps nonimplemented or missing-dependency candidates distinct',async()=>{
 for(const ids of [[],['codex','claude'],['codex','claude','qwen-code','kimi-code']]){
  const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
  const items=ids.map(id=>({id,status:'missing',canInstall:false,diagnostic:id==='qwen-code'?'adapter-not-implemented':id==='kimi-code'?'dependency-unavailable':null,catalog:{name:id==='qwen-code'?'Qwen Code':id==='kimi-code'?'Kimi Code':id}}))
  const display={entries:[],items:ids.slice().reverse().map(id=>({id,section:'main'}))}
  await respond(f,0,{...connections,items,display})
  await respond(f,1,{...preferences,launchSettings:[],display:{entries:[]}})
  const rows=[...walk(f.tree)].filter(n=>n.props['data-connection-item'])
  assert.deepEqual(rows.map(n=>n.props['data-connection-item']),ids.slice().reverse())
  assert.equal(text(f.tree).includes('No CLI connections'),ids.length===0)
  if(ids.length===4){assert.match(text(f.tree),/Adapter not implemented/);assert.match(text(f.tree),/Required dependency unavailable/);assert.equal(button(f,'Install and configure'),undefined)}
  assert.equal(f.requests.some(r=>r.options.method==='POST'),false);f.dispose()
 }
})

test('cold Tasks resolve new Harness branding on demand without assuming a two-item backend catalog',async()=>{
 const f=await fixture();f.click('Delegation management')
 const task={...dto.sessions.items[0],backendId:'qwen-code'}
 await respond(f,0,{...dto,backends:['codex','claude','qwen-code','kimi-code'].map(id=>({id,configured:true,available:true,mode:'inherit-dsh'})),
  sessions:{...dto.sessions,items:[task]}})
 assert.equal(f.requests[1].url,'/api/local-harness-connections')
 const item={...connections.items[0],id:'qwen-code',catalog:{id:'qwen-code',name:'Qwen Code',iconDataUrl:'data:image/svg+xml,%3Csvg/%3E'}}
 await respond(f,1,{...connections,items:[item],display:{entries:[],items:[{id:item.id,section:'main'}]}})
 assert.match(text(f.tree),/Qwen Code/);assert.equal(f.ownerRequests.length,0)
 f.click('Refresh');await respond(f,2,{...dto,sessions:{...dto.sessions,items:[task]}})
 assert.equal(f.requests.length,3);assert.equal(f.requests.some(row=>row.options.method==='POST'),false);f.dispose()
})

test('Main/More move and reset-order need no global consent and retain confirmed order until fresh Host state',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 await respond(f,0,connections);await respond(f,1,preferences)
 assert.equal(button(f,'Move to More: Codex').props.disabled,false)
 assert.equal(input(f,'connectionConfirmReload'),undefined)
 assert.equal(button(f,'Move to More: Codex').children[0].type,'IconChevronDownOutlineRegular')
 assert.match(text(button(f,'Move to More: Codex')),/More/)
 f.click('Move to More: Codex');await respond(f,2,connections);await respond(f,3,preferences)
 assert.deepEqual(JSON.parse(f.requests[4].options.body),{action:'move',harness:'codex',section:'more',beforeHarness:null,expectedRevision:connections.revision})
 assert.deepEqual([...walk(f.tree)].filter(n=>n.props['data-connection-item']).map(n=>n.props['data-connection-item']),['codex','claude'])
 await respond(f,4,{...preferences,status:'applied'});const ordered={...connections,display:{entries:[],items:[{id:'claude',section:'main'},{id:'codex',section:'more'}]}}
 await respond(f,5,ordered);await respond(f,6,preferences)
 assert.deepEqual([...walk(f.tree)].filter(n=>n.props['data-connection-item']).map(n=>n.props['data-connection-item']),['claude','codex'])
 f.click('Reset order');await respond(f,7,ordered);await respond(f,8,preferences)
 assert.deepEqual(JSON.parse(f.requests[9].options.body),{action:'reset-order',expectedRevision:connections.revision})
 await respond(f,9,{...preferences,status:'applied'});await respond(f,10,connections);await respond(f,11,preferences)
 assert.match(text(f.tree),/Display order saved/);assert.equal(f.requests.filter(r=>r.options.method==='POST').length,2)
 assert.equal(f.requests.filter(r=>r.url.includes('refresh=1')).length,1);f.dispose()
})

test('a Host reset-order operation with null Harness blocks writes while explicit detection stays available',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 const operation={action:'reset-order',harness:null}
 await respond(f,0,{...connections,operation});await respond(f,1,{...preferences,operation})
 assert.equal(button(f,'Reset order').props.disabled,true);assert.equal(button(f,'Check connections').props.disabled,false)
 f.click('Check connections');await respond(f,2,connections);await respond(f,3,preferences)
 assert.equal(button(f,'Reset order').props.disabled,false)
 assert.equal(f.requests.some(row=>row.options.method==='POST'),false);f.dispose()
})

test('unknown CLI entry index requires full argv, and reset-launch never labels a missing executable ready',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 const unknown={...preferences,launchSettings:[{...preferences.launchSettings[0],cliEntry:null,entryIndex:null},preferences.launchSettings[1]]}
 await respond(f,0,connections);await respond(f,1,unknown)
 change(f,'launchValue','/unknown/entry');assert.equal(button(f,'Save path').props.disabled,true)
 f.click('Restore automatic discovery');assert.equal(f.requests.length,2);f.click('Apply path change');await respond(f,2,connections);await respond(f,3,unknown)
 assert.deepEqual(JSON.parse(f.requests[4].options.body),{action:'reset-launch',harness:'codex',confirmReload:true,expectedRevision:connections.revision})
 const automatic={...preferences,launchSettings:[{id:'codex',argv:['codex'],launcherExecutable:'codex',cliEntry:'codex',entryIndex:0,mode:'automatic'},preferences.launchSettings[1]]}
 await respond(f,4,{...automatic,status:'applied'})
 await respond(f,5,{...connections,items:[{...connections.items[0],status:'missing',version:null,canInstall:true},connections.items[1]]})
 await respond(f,6,automatic)
 assert.equal(input(f,'launchValue').props.value,'codex');assert.match(text(f.tree),/Preferences saved/);assert.match(text(f.tree),/Not installed/)
 assert.doesNotMatch(text([...walk(f.tree)].find(row=>row.props['aria-label']==='Connection details')),/Configured · authentication/)
 assert.equal(f.requests.filter(row=>row.options.method==='POST').length,1);f.dispose()
})

test('native management uses a bounded single flex line and a full-width scroll viewport',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0)
 const layout=[...walk(f.tree)].find(n=>n.props.className==='local-native-console-layout')
 const panel=[...walk(f.tree)].find(n=>n.props.role==='tabpanel')
 assert.equal(layout.props.style.flexWrap,'nowrap')
 assert.equal(layout.props.style.minHeight,0)
 assert.equal(panel.props.style.overflow,'auto')
 assert.equal(panel.children[0].props.className,'local-native-console-panel-content')
 const css=[...walk(f.tree)].find(n=>n.type==='style').children.join('')
 assert.match(css,/\.local-native-console-page \{[^}]*flex: 1 1 0/)
 assert.match(css,/\.local-native-console-main > \[role="tabpanel"\] \{ width: 100%/)
 f.dispose()
})

test('drag reordering submits one Host preference and keyboard buttons provide the same ordering action',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 await respond(f,0,connections);await respond(f,1,preferences)
 const rows=()=>[...walk(f.tree)].filter(n=>n.props['data-connection-item'])
 assert.equal(rows()[1].props.draggable,true)
 assert.match(button(f,'Move up: Codex').props.title,/Already first/)
 const transfer={setData(type,value){assert.equal(type,'text/plain');assert.equal(value,'claude')}}
 rows()[1].props.onDragStart({target:{},dataTransfer:transfer});f.render()
 rows()[0].props.onDrop({preventDefault(){},stopPropagation(){},clientY:1,currentTarget:{getBoundingClientRect:()=>({top:0,height:50})}});f.render()
 await respond(f,2,connections);await respond(f,3,preferences)
 assert.deepEqual(JSON.parse(f.requests[4].options.body),{action:'move',harness:'claude',section:'main',beforeHarness:'codex',expectedRevision:connections.revision})
 assert.equal(f.requests.filter(r=>r.options.method==='POST').length,1)
 assert.deepEqual(rows().map(n=>n.props['data-connection-item']),['codex','claude'])
 await respond(f,4,{...preferences,status:'applied'})
 await respond(f,5,{...connections,display:{...connections.display,items:[{id:'claude',section:'main'},{id:'codex',section:'main'}]}})
 await respond(f,6,preferences)
 assert.deepEqual(rows().map(n=>n.props['data-connection-item']),['claude','codex'])
 assert.equal(button(f,'Move down: Claude Code').props.disabled,false)
 f.dispose()
})

test('known install failure shows progress and an explicit retry, while configured CLIs have no first-install action',async()=>{
 const f=await fixture();f.click('Delegation management');await respond(f,0);f.click('Connections')
 const missing={...connections,items:[connections.items[0],{...connections.items[1],status:'missing',version:null}]}
 await respond(f,1,missing)
 assert.equal(button(f,'Install and configure'),undefined)
 f.click('Claude CodeNot installed');f.click('Install and configure')
 await respond(f,2,missing)
 assert.match(text(f.tree),/Installing CLI/)
 assert.equal(button(f,'Installing CLI…').props.disabled,true)
 f.requests[3].resolve({ok:false,status:503,json:async()=>({error:{code:'command-failed'}})});await f.flush()
 assert.match(text(f.tree),/official download source/)
 assert.equal(button(f,'Retry installation').props.disabled,false)
 f.click('Retry installation');await respond(f,4,missing)
 assert.equal(f.requests.filter(r=>r.options.method==='POST').length,2)
 assert.equal(button(f,'Installing CLI…').props.disabled,true)
 f.requests[5].reject(Error('private installation output'));await f.flush()
 assert.match(text(f.tree),/outcome is unknown/)
 assert.equal(button(f,'Install and configure').props.disabled,true)
 assert.doesNotMatch(text(f.tree),/private installation output/)
 assert.equal(f.requests.filter(r=>r.options.method==='POST').length,2)
 f.dispose()
})

test('path confirmation is cancelled on tab leave and Host revision changes require review again',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 await respond(f,0,connections);await respond(f,1,preferences)
 change(f,'launchValue','/new/path');[...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render()
 assert.ok(button(f,'Apply path change'));f.click('Updates');f.click('Connections')
 await respond(f,2,connections);await respond(f,3,preferences)
 assert.equal(button(f,'Apply path change'),undefined)
 assert.equal(input(f,'launchValue').props.value,'/new/path')
 ;[...walk(f.tree)].find(n=>n.type==='form').props.onSubmit({preventDefault(){}});f.render()
 f.click('Check connections')
 const newer='b'.repeat(64)
 await respond(f,4,{...connections,revision:newer});await respond(f,5,{...preferences,revision:newer})
 f.click('Apply path change')
 assert.equal(f.requests.filter(r=>r.options.method==='POST').length,0)
 assert.match(text(f.tree),/changed elsewhere/)
 assert.equal(button(f,'Apply path change'),undefined)
 f.dispose()
})

test('official command copying is separate from login notes and private owner argv, with truthful clipboard failure',async()=>{
 for(const fail of [false,true]){
  const copied=[],f=await fixture('en',{clipboard:{async writeText(value){copied.push(value);if(fail)throw Error('secret clipboard error')}}})
  f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
  const item={...connections.items[0],status:'missing',canInstall:true,catalog:{id:'codex',name:'Codex',installation:{
   instructions:'official-install --channel native',afterInstall:'Login separately after installation.',testedVersion:'0.166.0'}}}
  await respond(f,0,{...connections,items:[item,connections.items[1]]})
  f.click('Copy command');await f.flush()
  assert.deepEqual(copied,['official-install --channel native'])
  assert.match(text(f.tree),fail?/Unable to copy/:/Command copied/)
  assert.doesNotMatch(copied[0],/Login|--private/)
  assert.match(text(f.tree),/Tested baseline/)
  assert.doesNotMatch(text(f.tree),/secret clipboard error/)
  assert.equal(f.requests.some(row=>row.options.method==='POST'),false);f.dispose()
 }
})

test('real operation phases use scoped plain GET reads, clear timers on leave, and known checksum failure offers retry',async()=>{
 const f=await fixture('en',{manualPreferences:true});f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 const item={id:'kimi-code',status:'missing',canInstall:true,catalog:{id:'kimi-code',name:'Kimi Code'},
  actions:{install:{available:true},'check-updates':{available:true}},versionState:'unchecked'}
 const data={...connections,items:[item],display:{items:[{id:item.id,section:'more'}]}}
 const prefs={...preferences,launchSettings:[{id:item.id,argv:['kimi'],launcherExecutable:'kimi',cliEntry:'kimi',entryIndex:0,mode:'automatic'}]}
 await respond(f,0,data);await respond(f,1,prefs)
 assert.match(text(f.tree),/Latest version not checked/);assert.doesNotMatch(text(f.tree),/Up to date/)
 f.click('Install and configure');await respond(f,2,data)
 assert.equal(JSON.parse(f.requests[3].options.body).action,'install')
 assert.equal(f.timers.size,1)
 const polling=f.fireTimer();assert.equal(f.requests[4].url,'/api/local-harness-connections')
 const operation={harness:item.id,action:'install',phase:'verifying'}
 await respond(f,4,{...data,operation});await polling;await f.flush()
 assert.match(text(f.tree),/Verifying CLI/)
 assert.equal(button(f,'Move to Main: Kimi Code').props.disabled,false)
 assert.equal(button(f,'Restore automatic discovery').props.disabled,true)
 assert.match(button(f,'Restore automatic discovery').props.title,/Checking or configuring/)
 f.click('Updates');await f.flush();assert.equal(f.timers.size,0)
 f.requests[3].resolve({ok:false,json:async()=>({error:{code:'checksum-mismatch'}})});await f.flush()
 assert.doesNotMatch(text(f.tree),/checksum verification/)
 f.click('Connections');await respond(f,5,data);await respond(f,6,prefs)
 assert.equal(f.timers.size,0)
 f.click('Install and configure');await respond(f,7,data)
 f.requests[8].resolve({ok:false,json:async()=>({error:{code:'checksum-mismatch'}})});await f.flush()
 assert.match(text(f.tree),/checksum verification/)
 assert.equal(button(f,'Retry installation').props.disabled,false)
 assert.equal(f.timers.size,0)
 f.dispose()
})

test('reconnected failed installations retain retry, while checked, unchecked and failed versions stay distinct',async()=>{
 for(const versionState of ['unchecked','checked','failed']){
  const f=await fixture();f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
  const item={...connections.items[0],versionState,latestVersion:versionState==='checked'?'1.0.0':'STALE-VERSION',
   updateAvailable:versionState==='checked',canInstall:true,canUpdate:false,updateDiagnostic:'external-installation',
   actions:{install:{available:false},update:{available:false},'check-updates':{available:true}}}
  await respond(f,0,{...connections,items:[item,connections.items[1]]})
  assert.equal(button(f,'Install and configure'),undefined)
  assert.equal(button(f,'Update CLI'),undefined)
  assert.equal(button(f,'Check for updates').props.disabled,false)
  assert.match(text(f.tree),/external installation/)
  assert.doesNotMatch(text(f.tree),/STALE-VERSION|Up to date/)
  assert.match(text(f.tree),versionState==='checked'?/Update available/:versionState==='failed'?/version check failed/:/Latest version not checked/)
  f.dispose()
 }
 const f=await fixture();f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render()
 await respond(f,0,{...connections,items:[{...connections.items[0],status:'missing',canInstall:true},connections.items[1]],
  lastOperation:{harness:'codex',action:'install',phase:'verifying',status:'failed',error:{code:'checksum-mismatch'}}})
 assert.match(text(f.tree),/checksum verification/)
 assert.equal(button(f,'Retry installation').props.disabled,false)
 assert.equal(f.requests.some(row=>row.options.method==='POST'),false);f.dispose()
})


test('reference an existing task in the original parent draft only, preserving its contents', async () => {
 const binding = { sessionId: 'parent' }
 const opened = [], edits = []
 let released = 0, blocked = true
 const f = await fixture('en', {
  uiWorkspace: { openSession(id) { opened.push(id) } },
  sessions: { retain(id) { assert.equal(id, 'parent'); return { ready: Promise.resolve(binding), release() { released++ } } }, binding: () => binding },
  conversation: { input: { requestDraftInitialization(target, options) {
   assert.equal(target, binding)
   if (blocked) return 'blocked'
   edits.push({ ...options })
   return 'applied'
  } } },
 })
 f.click('Delegation management')
 await respond(f,0)
 f.click('Refresh')
 await respond(f,1,{...dto,sessions:{source:'delegations',items:[{...dto.sessions.items[0],hostId:'child',parentId:'parent',taskName:'Fix parser',state:'completed',permission:'inherit-dsh',readable:true}],total:1,nextOffset:null}})
 f.click('Reference in DeepSeek Fix parser'); await f.flush()
 assert.deepEqual(opened, [])
 assert.deepEqual(edits, [])
 assert.match(text(f.tree), /Could not open the task reference/)
 blocked = false
 f.click('Reference in DeepSeek Fix parser'); await f.flush()
 assert.deepEqual(edits, [{ prompt: 'Referenced child session (session_id=child)', whenDraftExists: 'append' }])
 assert.deepEqual(opened, ['parent'])
 assert.equal(released, 2)
 assert.equal(f.requests.some(request => request.options.method === 'POST'), false)
 f.dispose()
})

test('Grok CLI row exposes automatic download directly and manual-only entries link a guide',async()=>{
 const f=await fixture('zh');
 try{
  f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}});f.render();
  const items=[{id:'grok',status:'missing',canInstall:true,version:null,diagnostic:'not-found',actions:{install:{available:true}},catalog:{id:'grok',name:'Grok CLI',implemented:true,installation:{kind:'npm',url:'https://www.npmjs.com/package/@xai-official/grok'}}},
   {id:'hermes',status:'missing',canInstall:false,version:null,diagnostic:'not-found',catalog:{id:'hermes',name:'Hermes',implemented:true,installation:{kind:'manual',url:'https://hermes-agent.nousresearch.com/docs/getting-started/installation'}}}];
  const data={...connections,items,display:{entries:[],items:items.map(item=>({id:item.id,section:'more'}))}};
  await respond(f,0,data);
  assert.ok(button(f,'自动下载: Grok CLI'));
  assert.equal(button(f,'自动下载: Hermes'),undefined);
  assert.ok([...walk(f.tree)].find(n=>n.type==='a'&&n.props['aria-label']==='安装指南: Hermes'));
  assert.match(text(f.tree),/自动补齐 CLI 环境 \(1\)/);
  assert.equal(f.requests.some(row=>row.options?.method==='POST'),false,'opening the environment panel never downloads');
  const checkbox=[...walk(f.tree)].find(n=>n.type==='input'&&n.props.type==='checkbox');
  assert.equal(checkbox.props.checked,true);
  checkbox.props.onChange({target:{checked:false}});f.render();
  assert.equal(button(f,'开始下载所选 CLI (0)').props.disabled,true);
  f.click('自动下载: Grok CLI');await respond(f,1,data);
  assert.deepEqual(JSON.parse(lastRequest(f,'/api/local-harness-connections','POST').options.body),{action:'install',harness:'grok',expectedRevision:data.revision});
 }finally{f.dispose()}
});

test('missing platform package and incomplete CLI archive explain installation stage without blaming login',async()=>{
 for(const [code,message] of [['platform-package-missing',/native component for this platform is missing/],['install-incomplete',/downloaded CLI package is incomplete/],['installer-unavailable',/Node\/package-manager runtime is unavailable/],['unsupported-platform',/no automatic installation recipe/],['archive-ambiguous',/ambiguous executable entries/]]){
  const f=await fixture()
  try{
   f.click('Delegation management');await respond(f,0);f.click('Connections')
   const missing={...connections,items:[connections.items[0],{...connections.items[1],status:'missing',version:null}]}
   await respond(f,1,missing);f.click('Claude CodeNot installed');f.click('Install and configure');await respond(f,2,missing)
   f.requests[3].resolve({ok:false,status:503,json:async()=>({error:{code}})});await f.flush()
   assert.match(text(f.tree),message);assert.doesNotMatch(text(f.tree),/Connection configured and verified/)
  }finally{f.dispose()}
 }
})

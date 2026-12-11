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
import { CLI_CATALOG, publicCli } from './cli-catalog.js'

async function fixture({ nativeLayout = true } = {}) {
 let module
 const element=(type,props,...children)=>({type,props:props??{},children:children.flat()})
 const react={createElement:element,useState:value=>[value,()=>{}]}
 const registrations=new Map(),cleanup=[],listeners=new Map(),selectedPanels=[]
 const source=await readFile(new URL('./client.js',import.meta.url),'utf8')
 const modules={}
 const browser={
  addEventListener(name,listener){listeners.set(name,listener)},
  removeEventListener(name,listener){if(listeners.get(name)===listener)listeners.delete(name)},
  __ModuleLoader__:{load(value){module=value.factory(name=>{if(name==='react-dom')return{createPortal:element};if(name==='@deepseek-ai/dsh-client-ui-primitives')return {};if(name in modules)return modules[name];assert.equal(name,'react');return react});modules[value.id]=module}},
 }
 const environment={window:browser}
 vm.runInNewContext(await readFile(new URL('./workbench-client/client.js',import.meta.url),'utf8'),environment)
 vm.runInNewContext(source,environment)
 assert.ok(module,'Client module must register a lazy factory')
 const ctx={
  effect(fn){cleanup.push(fn())},
  locale:{getLocale(){return{active:'en'}},register(){return()=>{}},bind(){return key=>key==='manage'?'Delegation management':key}},
  layout:nativeLayout?{selectPanel(id){selectedPanels.push(id)}}:undefined,
  uiWorkspace:{openSession(){throw new Error('management panel navigation must not change the selected Session')}},
  slots:{
   inject(_name,fn){const dispose=fn();cleanup.push(dispose);return dispose},
   register(options,component){registrations.set(options.name,{options,component});return()=>registrations.delete(options.name)},
  },
 }
 module.apply(ctx)
 return {module,registrations,listeners,selectedPanels,cleanup(){cleanup.reverse().forEach(fn=>fn?.())}}
}

test('management validates remote ownership projection and accepts legacy information DTOs',async()=>{
 const f=await fixture()
 const base={plugin:{name:'@local/dsh-harness-delegation',version:'0.1.test',runtimeCompatibility:'>=0.2.2'},accounts:{dsh:{status:'signed-out',loginPhase:null},codex:{status:'not-checked'}},capabilities:{configuration:true,sessionRecords:true,remoteConnections:true,remoteWorkbench:false,sessionImport:true,usageStatistics:true,accountDetails:true,accountSignIn:false}}
 for(const state of ['active','inactive']){
  const data={...base,capabilities:{...base.capabilities,remoteConnections:state==='active'},remoteConnections:{featureId:'remote-connections',state,inactiveOwners:state==='active'?[]:['feature-package']}}
  assert.equal(f.module.validInformation(data),true)
  assert.equal(f.module.validRemoteOwnership(data.remoteConnections),true)
  for(const extra of [{activeOwner:'suite-bridge'},{unexpected:true}]){
   const remoteConnections={...data.remoteConnections,...extra}
   assert.equal(f.module.validRemoteOwnership(remoteConnections),false)
   assert.equal(Boolean(f.module.validInformation({...data,remoteConnections})),false)
  }
 }
 assert.equal(f.module.validInformation(base),true)
 for(const projection of [null,{featureId:'remote-connections',state:'broken',inactiveOwners:[]},{featureId:'remote-connections',state:'inactive',inactiveOwners:['']},{featureId:'wrong-feature',state:'active',inactiveOwners:[]}])
  assert.equal(Boolean(f.module.validInformation({...base,remoteConnections:projection})),false)
 assert.equal(f.module.validInformation({...base,remoteConnections:{featureId:'remote-connections',state:'inactive',inactiveOwners:['feature-package']}}),false)
 assert.equal(f.module.validInformation({...base,capabilities:{...base.capabilities,remoteConnections:false},remoteConnections:{featureId:'remote-connections',state:'inactive',inactiveOwners:[]}}),true)
 assert.equal(f.module.remoteOwnershipMessage({featureId:'remote-connections',state:'active',inactiveOwners:[]}),'remoteOwnershipActive')
 assert.equal(f.module.remoteOwnershipMessage({featureId:'remote-connections',state:'inactive',inactiveOwners:['feature-package']}),'remoteOwnershipInactive')
 assert.equal(f.module.remoteOwnershipMessage({featureId:'remote-connections',state:'inactive',inactiveOwners:[]}),'remoteOwnershipUnavailable')
 f.cleanup()
})

test('management accepts zero, two and four catalog items without guessing a fixed pair',async()=>{
 const f=await fixture()
 for(const count of [0,2,4]){
  const items=CLI_CATALOG.slice(0,count).map(row=>({id:row.id,catalog:publicCli(row),status:'missing',
   version:null,executable:null,authentication:'not-checked',canInstall:false,diagnostic:null}))
  const response={revision:'a'.repeat(64),generation:'one',operation:null,items,display:{entries:[],items:items.map(({id})=>({id,section:'more'}))}}
  assert.equal(f.module.validConnections(response),true)
  if(items.length)assert.equal(f.module.validConnections({...response,items:[...items,items[0]]}),false)
 }
 f.cleanup()
})

test('management client leaves the composer overlay to the workbench mention client',async()=>{
 const f=await fixture()
 assert.equal(f.registrations.has('conversation.input.overlay'),false)
 assert.equal(f.registrations.has('sidebar.footer.action'),false)
 assert.equal(f.registrations.get('main').options.key,'native-harness-console')
 assert.equal(f.registrations.get('sidebar.panellist').options.id,'native-harness-console')
 f.cleanup()
 assert.equal(f.registrations.size,0)
 assert.equal(f.listeners.size,0)
})

test('native panel and sidebar share an identity and returning selects Conversation without selecting a Session',async()=>{
 const f=await fixture()
 const main=f.registrations.get('main')
 const sidebar=f.registrations.get('sidebar.panellist')
 assert.equal(main.options.key,sidebar.options.id)
 assert.equal(sidebar.options.label(),'Delegation management')
 assert.equal(sidebar.component({size:18,active:true}).props.width,18)
 assert.equal(main.options.inject().nativeMain,true)
 main.options.inject().onClose()
 assert.deepEqual(f.selectedPanels,[null])
 f.cleanup()
})

test('diagnostic event opens the registered native panel before its content has mounted',async()=>{
 const f=await fixture()
 f.listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}})
 assert.deepEqual(f.selectedPanels,['native-harness-console'])
 f.cleanup()
})

test('compositions without layout use the same content in native Settings without a second application or footer',async()=>{
 const f=await fixture({nativeLayout:false})
 assert.equal(f.registrations.has('main'),false)
 assert.equal(f.registrations.has('sidebar.panellist'),false)
 assert.equal(f.registrations.has('sidebar.footer.action'),false)
 assert.equal(f.registrations.get('settings.section').options.id,'native-harness-console')
 assert.equal(f.registrations.get('settings.section.icon').options.id,'native-harness-console')
 assert.equal(f.listeners.size,0)
 f.cleanup()
 assert.equal(f.registrations.size,0)
})

test('diagnostic events open and refresh the Connections view and unsubscribe on cleanup',async()=>{
 const f=await fixture()
 const listeners=new Map()
 const opened=[]
 const target={
  addEventListener(name,listener){listeners.set(name,listener)},
  removeEventListener(name,listener){if(listeners.get(name)===listener)listeners.delete(name)},
 }
 const dispose=f.module.bindManagementOpenEvent(target,()=>opened.push('connections'))
 listeners.get('local-native-harness-management:open')({detail:{tab:'overview'}})
 listeners.get('local-native-harness-management:open')({detail:{tab:'connections'}})
 assert.deepEqual(opened,['connections'])
 dispose()
 assert.equal(listeners.size,0)
})

test('diagnostics use a closed native disclosure with a keyboard-accessible ! trigger and retained detail text', async () => {
 const f=await fixture()
 const view=f.module.DiagnosticDisclosure({label:'Partial statistics',detailsLabel:'Expand details',messages:['Multi-segment counters incomplete',null,'Source unavailable']})
 assert.equal(view.type,'details')
 assert.equal(view.props.open,undefined)
 assert.equal(view.props.role,undefined)
 const summary=view.children[0]
 assert.equal(summary.type,'summary')
 assert.match(summary.props['aria-label'],/Partial statistics.*Expand details/)
 assert.equal(summary.children[0].children[0],'!')
 assert.equal(summary.children[0].props['aria-hidden'],true)
 const detail=view.children[1]
 assert.deepEqual(detail.children.map(row=>row.children[0]),['Multi-segment counters incomplete','Source unavailable'])
 assert.equal(f.module.DiagnosticDisclosure({label:'unused',messages:[]}),null)
 f.cleanup()
})

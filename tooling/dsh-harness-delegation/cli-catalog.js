/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Host-owned execution facts. Only publicCli() projections cross the browser boundary.
import { CLI_PROTOCOLS } from './cli-protocols.js';
import BRANDS from './cli-brands.json' with { type:'json' }
export const CLI_CONTRACT_VERSION = '1.4.0'
const capabilities = Object.freeze({ directChat:true, delegation:true, resume:true, cancellation:true,
 tools:true, approvals:true, questions:true, files:true, images:false, sessionImport:false, fork:false, rollback:false })
const genericCapabilities = Object.freeze({ directChat:true, delegation:true, resume:true, cancellation:true,
 tools:false, approvals:false, questions:false, files:false, images:false, sessionImport:false, fork:false, rollback:false })
const unavailableCapabilities = Object.freeze(Object.fromEntries(Object.keys(capabilities).map(key=>[key,false])))
const npm = (packageName,version,entry,minNode,minimumVersion,versionPattern) => ({
 kind:'npm', packageName, version, entry, minNode, minimumVersion, versionPattern, latest:true,
})
const manual = (url,instructions,afterInstall) => ({kind:'manual',url,instructions,afterInstall,
 versionPattern:String.raw`(?:^|\s)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?:\s|$)`})
const generic = (url,instructions,afterInstall) => manual(url,instructions,afterInstall)
const automaticNpm=(packageName,binName,minNode=22)=>({kind:'npm',packageName,binName,minNode,latest:true,resolveBin:true,versionPattern:String.raw`(?:^|\s)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?:\s|$)`})
const automaticPackages={pi:automaticNpm('@mariozechner/pi-coding-agent','pi'),omp:{...automaticNpm('@oh-my-pi/pi-coding-agent','omp'),runtime:'bun'},opencode:automaticNpm('opencode-ai','opencode'),grok:automaticNpm('@xai-official/grok','grok'),'gemini-cli':automaticNpm('@google/gemini-cli','gemini'),codebuddy:automaticNpm('@tencent-ai/codebuddy-code','codebuddy'),copilot:automaticNpm('@github/copilot','copilot'),qoder:automaticNpm('@qoder-ai/qodercli','qodercli')}
const automaticBinary=(binarySource,binaryEntries,installPlatforms)=>({kind:'binary',binarySource,binaryEntries,latest:true,...(installPlatforms?{installPlatforms}:{}),versionPattern:String.raw`(?:^|[^0-9])v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?:\s|$)`})
Object.assign(automaticPackages,{
 devin:automaticBinary('devin',['devin']),
 'qoder-cn':automaticBinary('qoder-cn',['qoderclicn']),
 'kiro-cli':automaticBinary('kiro',['kiro-cli'],['darwin-arm64']),
 antigravity:automaticBinary('antigravity',['antigravity','agy']),
 'cursor-cli':{...automaticBinary('cursor',['cursor-agent','agent'],['darwin-arm64']),versionScheme:'cursor-date',versionPattern:String.raw`(?:^|[^0-9])(\d{4}\.\d{2}\.\d{2}-[a-z0-9]+)(?:\s|$)`},
})
const rows = [
 {id:'codex',name:'Codex',iconKey:'codex',command:'codex',legacyKey:'argv',implemented:true,
  installation:npm('@openai/codex','0.166.0','bin/codex.js',16,[0,166,0],String.raw`\bcodex(?:-cli)?\s+(\S+)`)},
 {id:'claude',name:'Claude Code',iconKey:'claude',command:'claude',legacyKey:'claudeArgv',implemented:true,
  capabilities:{...capabilities,sessionImport:true},
  installation:npm('@anthropic-ai/claude-code','2.1.310','cli-wrapper.cjs',22,[2,1,310],String.raw`(\S+)\s+\(Claude Code\)`)},
 {id:'qwen-code',name:'Qwen Code',iconKey:'qwen-code',command:'qwen',implemented:true,
  installation:{kind:'npm',packageName:'@qwen-code/qwen-code',entry:'cli-entry.js',minNode:22,latest:true,
   url:'https://github.com/QwenLM/qwen-code#installation',
   versionPattern:String.raw`(?:^|\s)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?:\s|$)`,
   instructions:'npm install -g @qwen-code/qwen-code@latest',afterInstall:'Run qwen to sign in.'}},
 {id:'kimi-code',name:'Kimi Code',iconKey:'kimi-code',command:'kimi',implemented:true,
  installation:{kind:'native',base:'https://code.kimi.com/kimi-code',entry:'bin/kimi',latest:true,
   url:'https://moonshotai.github.io/kimi-code/en/guides/getting-started.html',
   versionPattern:String.raw`(?:^|\s)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?:\s|$)`,
   instructions:'curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash',afterInstall:'Run kimi to sign in.'}},
 {id:'pi',name:'Pi',iconKey:'pi',command:'pi',implemented:true,adapter:'generic-stdio',
  installation:generic('https://pi.dev/','curl -fsSL https://pi.dev/install.sh | sh','After installation, run pi to complete login or setup.')},
 {id:'deepseek-harness',name:'DeepSeek Harness',iconKey:'deepseek-harness',command:'dsh',implemented:false,
  installation:manual('https://github.com/deepseek-ai/deepseek-harness#run','npm install -g @deepseek-ai/dsh@latest','After installation, run dsh and complete its provider setup.')},
 {id:'opencode',name:'OpenCode',iconKey:'opencode',command:'opencode',implemented:true,adapter:'generic-stdio',
  installation:generic('https://opencode.ai/docs/#install','npm install -g opencode-ai','After installation, run opencode to complete login or setup.')},
 {id:'grok',name:'Grok CLI',iconKey:'grok',command:'grok',implemented:true,adapter:'generic-stdio',
  installation:generic('https://www.npmjs.com/package/@xai-official/grok','npm install -g @xai-official/grok','After installation, run grok to complete login or setup.')},
 {id:'omp',name:'Oh My Pi',iconKey:'omp',command:'omp',implemented:true,adapter:'generic-stdio',
  installation:generic('https://github.com/can1357/oh-my-pi#install','curl -fsSL https://omp.sh/install | sh','After installation, run omp to complete login or setup.')},
 {id:'antigravity',name:'Antigravity CLI',iconKey:'antigravity',command:'agy',implemented:true,adapter:'generic-stdio',
  installation:generic('https://antigravity.google/download#antigravity-cli','curl -fsSL https://antigravity.google/cli/install.sh | bash','After installation, run agy to complete login or setup.')},
 {id:'gemini-cli',name:'Gemini CLI',iconKey:'gemini-cli',command:'gemini',implemented:true,adapter:'generic-stdio',verificationStatus:'pending',
  installation:generic('https://github.com/google-gemini/gemini-cli#installation','npm install -g @google/gemini-cli@latest','After installation, run gemini to complete sign-in or setup.')},
 {id:'kiro-cli',name:'Kiro CLI',iconKey:'kiro-cli',command:'kiro-cli',implemented:true,adapter:'generic-stdio',
  installation:generic('https://kiro.dev/docs/cli/','curl -fsSL https://cli.kiro.dev/install | bash','After installation, run kiro-cli to complete login or setup.')},
 {id:'codebuddy',name:'CodeBuddy',iconKey:'codebuddy',command:'codebuddy',implemented:true,adapter:'generic-stdio',
  installation:generic('https://www.codebuddy.ai/docs/zh/cli/overview','npm install -g @tencent-ai/codebuddy-code','After installation, run codebuddy to complete login or setup.')},
 {id:'workbuddy',name:'WorkBuddy',iconKey:'workbuddy',command:'Electron',implemented:true,adapter:'generic-stdio',
  installation:generic('https://www.workbuddy.ai/','Download and install the WorkBuddy desktop app.','The bundled CLI may require separate login. Restart DeepSeek Harness after changing the installation path.')},
 {id:'cursor-cli',name:'Cursor CLI',iconKey:'cursor-cli',command:'cursor-agent',implemented:true,adapter:'generic-stdio',
  installation:generic('https://cursor.com/docs/cli/installation','curl https://cursor.com/install -fsS | bash','After installation, run agent to complete login or setup.')},
 {id:'hermes',name:'Hermes',iconKey:'hermes',command:'hermes',implemented:true,adapter:'generic-stdio',
  installation:generic('https://hermes-agent.nousresearch.com/docs/getting-started/installation','curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash','After installation, run hermes to complete login or setup.')},
 {id:'qoder',name:'Qoder',iconKey:'qoder',command:'qodercli',implemented:true,adapter:'generic-stdio',
  installation:generic('https://docs.qoder.com/cli/installation','curl https://qoder.com/install | bash','After installation, run qodercli to complete login or setup.')},
 {id:'qoder-cn',name:'Qoder CN',iconKey:'qoder-cn',command:'qoderclicn',implemented:true,adapter:'generic-stdio',
  installation:generic('https://docs.qoder.cn/cli/installation','curl -fsSL https://static.qoder.com.cn/qoder-cli-cn/install.sh | bash','After installation, run qoderclicn to complete login or setup.')},
 {id:'zcode',name:'ZCode',iconKey:'zcode',command:'zcode',implemented:true,adapter:'generic-stdio',
  installation:generic('https://zcode.z.ai/','Install ZCode Desktop and sign in with a Start Plan account.','Check again after signing in. The ZCode Desktop window does not need to stay open.')},
 {id:'devin',name:'Devin',iconKey:'devin',command:'devin',implemented:true,adapter:'generic-stdio',
  installation:generic('https://docs.devin.ai/cli','curl -fsSL https://cli.devin.ai/install.sh | bash','After installation, run devin auth login to complete login or setup.')},
 {id:'copilot',name:'GitHub Copilot',iconKey:'copilot',command:'copilot',implemented:true,adapter:'generic-stdio',
  installation:generic('https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli','npm install -g @github/copilot','Run copilot. Use /login only if authentication is unavailable.')},
]
export const CLI_CATALOG = Object.freeze(rows.map(row => Object.freeze({
 ...row,...(row.adapter === 'generic-stdio' ? {adapterConfig:CLI_PROTOCOLS[row.id],verificationStatus:row.verificationStatus??'pending'} : {}),presetId:`local-harness/${row.id}`,platforms:Object.freeze(['darwin-arm64','win32-x64','win32-arm64']),
 capabilities:Object.freeze(row.implemented ? {...(row.adapter === 'generic-stdio' ? genericCapabilities : capabilities),...row.capabilities} : unavailableCapabilities),
 installation:Object.freeze({...row.installation,...automaticPackages[row.id],...(!row.installation.packageName&&!automaticPackages[row.id]&&/^npm install -g ([^ @]+(?:\/[^ @]+)?|@[^ /]+\/[^ @]+)/u.test(row.installation.instructions??'')?{packageName:/^npm install -g (\S+)/u.exec(row.installation.instructions)[1].replace(/@(?:latest|[0-9].*)$/u,'')}:{} )}),
})))
export const cliDefinition = (id,catalog=CLI_CATALOG) => catalog.find(row=>row.id===id)
export const cliName = id => cliDefinition(id)?.name ?? id
export function publicCli(row) {
 return {id:row.id,name:row.name,iconKey:row.iconKey,presetId:row.presetId,platforms:[...row.platforms],
  ...(BRANDS.assets[row.iconKey]?{iconDataUrl:BRANDS.assets[row.iconKey].dataUrl}:{}),
  ...((process.platform==='win32'||row.verificationStatus)?{verificationStatus:process.platform==='win32'?'pending':row.verificationStatus}:{}),
  implemented:row.implemented,capabilities:{...row.capabilities},
  installation:{kind:row.installation.kind,...(row.installation.url?{url:row.installation.url}:{}),
   ...(row.installation.instructions?{instructions:row.installation.instructions}:{}),
   ...(row.installation.afterInstall?{afterInstall:row.installation.afterInstall}:{}),
   ...(row.installation.version?{testedVersion:row.installation.version,targetVersion:row.installation.version}:{})}}
}
export function configuredCliArgv(config,id,catalog=CLI_CATALOG) {
 const row=cliDefinition(id,catalog)
 return config.cli?.[id]?.argv ?? (row?.legacyKey ? config[row.legacyKey] : undefined)
}
export function withCliArgv(config,id,argv) {
 const row=cliDefinition(id)
 if(!row)throw new TypeError('Unknown CLI configuration')
 return {...config,...(row.legacyKey?{[row.legacyKey]:[...argv]}:{}),
  cli:{...config.cli,[id]:{...config.cli?.[id],argv:[...argv]}}}
}
// ConfigEditor replaces raw config. Materialize the CLI map before any partial edit.
// Normalize each layer first so an explicit legacy argv overrides inherited aliases.
export function mergeCliConfig(inherited,current) {
 const base=normalizeCliConfig(inherited),own=normalizeCliConfig(current)
 const cli=Object.fromEntries([...new Set([...Object.keys(base.cli),...Object.keys(own.cli)])]
  .map(id=>[id,{...base.cli[id],...own.cli[id]}]))
 return normalizeCliConfig({...inherited,...current,cli,
  ...(inherited.cliDisplay||current.cliDisplay?{cliDisplay:{...inherited.cliDisplay,...current.cliDisplay}}:{})})
}
export function normalizeCliConfig(config) {
 if(config.cli!==undefined&&(!config.cli||typeof config.cli!=='object'||Array.isArray(config.cli)))throw new TypeError('cli must be a configuration map')
 for(const entry of Object.values(config.cli??{}))if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new TypeError('CLI entries must be configuration objects')
 const next={...config,cli:{...config.cli}}
 for(const row of CLI_CATALOG) {
  const argv=configuredCliArgv(config,row.id)
  if(argv!==undefined) {
   next.cli[row.id]={...config.cli?.[row.id],argv:Array.isArray(argv)?[...argv]:argv}
   if(row.legacyKey)next[row.legacyKey]=Array.isArray(argv)?[...argv]:argv
  }
 }
 return next
}
export function executionTargets(config) {
 return CLI_CATALOG.filter(row=>row.implemented&&
  (row.adapter!=='generic-stdio'||row.adapterConfig&&!row.adapterConfig.pendingReason)&&
  config.cli?.[row.id]?.enabled!==false&&configuredCliArgv(config,row.id)).map(row=>row.id)
}

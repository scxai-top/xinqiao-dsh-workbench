/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** Generated from management-client.js and campus/client.js. Run npm run prepare:client. */
/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
window.__ModuleLoader__.load({
  id: '@local/dsh-harness-delegation',
  factory(require) {
    const campusClient=((require)=>{
    const React=require('react'),h=React.createElement
    const {IconGaugeOutlineRegular}=require('@deepseek-ai/dsh-client-ui-primitives')
    const ENDPOINT='/api/local-harness-campus',PANEL='xinqiao-campus-partner',NS='xinqiao-campus'
    const FIELDS={title:'项目名称',audience:'为谁解决问题',problem:'具体问题与场景',deliverable:'希望得到什么',constraints:'时间、资源与限制',success:'怎样算完成'}
    let selectedSession=null
    const css=`
.xq-campus{height:100%;min-height:0;display:flex;flex-direction:column;color:var(--dsw-alias-label-primary,#243145);background:var(--dsw-alias-container-primary,#f6f8fa);font-family:inherit;font-size:13px}.xq-campus *{box-sizing:border-box}.xq-campus header{padding:22px 28px;border-bottom:1px solid var(--dsw-alias-border-primary,#e0e6ec);display:flex;justify-content:space-between;gap:20px;flex-shrink:0}.xq-campus h1{font-size:21px;margin:4px 0 8px;font-weight:650}.xq-campus h2{font-size:16px;margin:0 0 14px}.xq-campus h3{font-size:14px;margin:0 0 8px}.xq-campus p{font-size:12px;line-height:1.8;color:var(--dsw-alias-label-secondary,#758095);margin:8px 0}.xq-campus .eyebrow{font-size:10px;color:#4d8a77;letter-spacing:1.5px}.xq-campus .layout{display:grid;grid-template-columns:235px minmax(0,1fr);flex:1;min-height:0}.xq-campus aside{overflow:auto;padding:18px 14px;border-right:1px solid var(--dsw-alias-border-primary,#e0e6ec)}.xq-campus .body{overflow:auto;padding:24px;min-width:0}.xq-campus .card{border:1px solid var(--dsw-alias-border-primary,#dce4eb);border-radius:12px;padding:20px;background:var(--dsw-alias-container-secondary,#fff);margin-bottom:18px;min-width:0}.xq-campus .rows{display:grid;grid-template-columns:1fr 1fr;gap:15px}.xq-campus .project{width:100%;display:block;text-align:left;border:1px solid transparent;background:transparent;border-radius:9px;margin:7px 0;padding:12px;cursor:pointer;color:inherit;line-height:1.5}.xq-campus .project.selected{background:rgba(55,133,106,.09);border-color:#83ae9e}.xq-campus .project small{display:block;color:var(--dsw-alias-label-secondary,#7d8b9b);font-size:10px;margin-top:7px}.xq-campus button,.xq-campus .button{border:1px solid #286e59;border-radius:7px;background:#286e59;color:#fff;padding:8px 13px;cursor:pointer;font:inherit;font-size:12px;text-decoration:none;display:inline-block;line-height:1.6}.xq-campus button:hover,.xq-campus .button:hover{filter:brightness(1.07)}.xq-campus button:active{transform:translateY(1px)}.xq-campus button.secondary{background:transparent;border-color:var(--dsw-alias-border-primary,#ccd8d2);color:inherit}.xq-campus button:disabled{opacity:.4;cursor:not-allowed;transform:none}.xq-campus button:focus-visible,.xq-campus input:focus,.xq-campus textarea:focus,.xq-campus select:focus{outline:2px solid #77aa95;outline-offset:2px}.xq-campus label{font-size:12px;color:var(--dsw-alias-label-secondary,#6c7888);display:block;margin-bottom:14px}.xq-campus input,.xq-campus textarea,.xq-campus select{font:inherit;font-size:12px;display:block;width:100%;border:1px solid var(--dsw-alias-border-primary,#d8e0e8);border-radius:7px;color:inherit;background:var(--dsw-alias-container-primary,#fbfcfd);margin-top:7px;padding:10px;line-height:1.7;resize:vertical}.xq-campus small{font-size:10px;color:var(--dsw-alias-label-secondary,#8391a0)}.xq-campus .pill{display:inline-block;font-size:10px;padding:4px 7px;border-radius:5px;color:#4f806e;background:rgba(55,133,106,.09)}.xq-campus .actions{display:flex;flex-wrap:wrap;gap:9px;align-items:center;margin-top:12px}.xq-campus .steps{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:20px}.xq-campus .step{border:1px solid var(--dsw-alias-border-primary,#dfe6eb);padding:12px;border-radius:8px;font-size:11px;color:var(--dsw-alias-label-secondary,#7d8798)}.xq-campus .step.active{border-color:#83ae9e;background:rgba(55,133,106,.08);color:#49806b}.xq-campus .notice{margin:12px 24px 0;padding:11px 15px;border-radius:8px;background:rgba(55,133,106,.1);color:inherit;font-size:12px;line-height:1.7;flex-shrink:0}.xq-campus .notice.error{background:rgba(190,80,75,.1);color:#b45550}.xq-campus .list{margin:14px 0 0;padding:0;list-style:none}.xq-campus .list li{border-top:1px solid var(--dsw-alias-border-primary,#e5eaf0);padding:12px 0;overflow-wrap:anywhere}.xq-campus .empty{padding:40px 20px;text-align:center;border:1px dashed #b8c8c0;border-radius:12px;margin-top:15px}.xq-campus fieldset{border:0;padding:0;margin:0;min-width:0}.xq-campus .report-preview{white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.8;max-height:300px;overflow:auto;background:var(--dsw-alias-container-primary,#fafbfc);padding:15px;border-radius:8px;font-family:inherit}.xq-campus details>summary{cursor:pointer;font-size:12px}.xq-campus .collaboration{border-color:#83ae9e}.xq-campus .round{margin-top:24px}.xq-campus .task-card{border:1px solid var(--dsw-alias-border-primary,#dce4eb);padding:16px;border-radius:10px;min-width:0}.xq-campus .task-state{font-size:11px;margin:12px 0;padding:8px;border-radius:6px;background:rgba(55,133,106,.08)}.xq-campus .task-state[data-state="unknown"],.xq-campus .task-state[data-state="failed"]{background:rgba(190,80,75,.1);color:#b45550}.xq-campus .synthesis{border-top:1px solid #83ae9e;margin-top:22px;padding-top:20px}.xq-campus .foot{font-size:10px;color:var(--dsw-alias-label-secondary,#8b98a6);padding:15px 0}.xq-campus .project.selected:hover{background:rgba(55,133,106,.15)}@media(max-width:850px){.xq-campus .layout{grid-template-columns:180px minmax(0,1fr)}.xq-campus .rows{grid-template-columns:1fr}.xq-campus .body{padding:15px}.xq-campus .steps{grid-template-columns:1fr 1fr}}@media(max-width:560px){.xq-campus .layout{display:flex;flex-direction:column}.xq-campus aside{max-height:180px;flex-shrink:0;border-right:0;border-bottom:1px solid #dfe6eb}.xq-campus .body{flex:1}.xq-campus header{padding:15px}.xq-campus h1{font-size:18px}}
.xq-campus{background:var(--dsw-alias-container-primary,#f2f5f9);font-size:13px}.xq-campus header{padding:17px 24px;align-items:center}.xq-campus header h1{font-size:20px;margin:3px 0}.xq-campus header p{margin:4px 0 0}.xq-campus .layout{grid-template-columns:185px minmax(0,1fr)}.xq-campus .body{padding:20px 24px}.xq-campus aside{padding:20px 12px}.xq-campus .foot{line-height:1.7}.xq-campus .workspace-tabs{display:flex;gap:24px;border-bottom:1px solid var(--dsw-alias-border-primary,#dce3eb);margin-bottom:20px;padding:0 3px}.xq-campus .workspace-tabs button{background:none;color:var(--dsw-alias-label-secondary,#738097);border:0;border-bottom:2px solid transparent;border-radius:0;padding:11px 1px}.xq-campus .workspace-tabs button.selected{border-color:#3c68d6;color:#3c68d6;font-weight:650}.xq-campus .board-heading{display:flex;justify-content:space-between;gap:20px;align-items:center;margin-bottom:16px}.xq-campus .board-heading h2{font-size:21px;margin:7px 0 0;line-height:1.5}.xq-campus .app-chip{font-size:10px;color:#6b7c95;letter-spacing:.5px}.xq-campus .board-counters{display:flex;gap:25px;flex-shrink:0}.xq-campus .board-counters>div{display:flex;flex-direction:column;gap:4px;min-width:40px}.xq-campus .board-counters b{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums}.xq-campus .board-counters small{font-size:10px}.xq-campus .mission-bar{display:flex;gap:15px;padding:14px 17px;margin-bottom:18px;background:var(--dsw-alias-container-secondary,#fff);border:1px solid var(--dsw-alias-border-primary,#dbe3ef);border-radius:11px;align-items:center}.xq-campus .mission-bar label{display:flex;align-items:center;gap:12px;flex:1;margin:0;white-space:nowrap}.xq-campus .mission-bar textarea{margin:0;resize:vertical;min-height:58px;font-size:12px;background:var(--dsw-alias-container-primary,#f7f9fc)}.xq-campus .mission-actions{display:flex;flex-direction:column;gap:7px;flex-shrink:0}.xq-campus .mission-actions>button:first-child{background:#3d62cc;border-color:#3d62cc}.xq-campus .mission-actions button{padding:5px 14px;font-size:11px}.xq-campus .dispatch-map{border:1px solid var(--dsw-alias-border-primary,#dbe3ed);border-radius:12px;background:var(--dsw-alias-container-secondary,#fff);padding:15px 22px 0;margin-bottom:17px}.xq-campus .map-label{display:flex;justify-content:space-between;gap:12px;font-size:9px;letter-spacing:1px;color:#8793a7;margin-bottom:16px}.xq-campus .observation-status{letter-spacing:0}.xq-campus .observation-status i{width:5px;height:5px;display:inline-block;background:#54a28a;border-radius:50%;margin-right:6px}.xq-campus .coordinator{max-width:365px;margin:auto;display:flex;gap:13px;align-items:center;background:#233b61;color:#fff;padding:13px 17px;border:1px solid #37527a;border-radius:9px;box-shadow:0 5px 15px #16284514}.xq-campus .lead-avatar{display:grid;place-items:center;width:35px;height:35px;border:1px solid #7589aa;border-radius:8px;font:600 13px ui-monospace,SFMono-Regular,monospace;background:#304b73;flex-shrink:0}.xq-campus .coordinator strong{font-size:12px;display:block}.xq-campus .coordinator>div:nth-child(2){flex:1;min-width:0}.xq-campus .coordinator>div>span{display:block;font-size:10px;color:#b8c8de;margin-top:5px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.xq-campus .lead-tag{font-size:9px;border:1px solid #6b809f;padding:3px 5px;border-radius:4px;color:#ccdaeb}.xq-campus .dispatch-wires{display:block;width:100%;height:45px;overflow:visible}.xq-campus .wire{fill:none;stroke:#d1dbe8;stroke-width:1.5;vector-effect:non-scaling-stroke}.xq-campus .wire.running,.xq-campus .wire.dispatching{stroke:#587de0}.xq-campus .wire.completed{stroke:#75aa9b}.xq-campus .wire.failed,.xq-campus .wire.unknown{stroke:#d29c8c}.xq-campus .map-workers{display:grid;gap:18px}.xq-campus button.map-worker{display:grid;grid-template-columns:29px minmax(0,1fr) auto;grid-template-rows:auto auto;gap:4px 9px;text-align:left;padding:11px 13px;color:inherit;background:var(--dsw-alias-container-primary,#f7f9fc);border:1px solid var(--dsw-alias-border-primary,#dce5f0);border-radius:8px;position:relative}.xq-campus .map-worker .cli-badge{grid-row:1/3;width:29px;height:29px}.xq-campus .map-worker strong{font-size:12px;align-self:end;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.xq-campus .map-worker small{font-size:9px}.xq-campus .map-worker .node-state{grid-column:3;grid-row:1/3;align-self:center;font-size:9px;color:#7588a2}.xq-campus .map-worker.selected{border-color:#7294e9;box-shadow:0 0 0 2px #5d82e419}.xq-campus .collection-line{display:flex;align-items:center;justify-content:center;gap:10px;font-size:10px;color:#7b8da4;margin:14px auto}.xq-campus .collection-line>span:first-child{font-size:17px;color:#76a696}.xq-campus .round-switch{display:flex;align-items:center;gap:7px;border-top:1px solid var(--dsw-alias-border-primary,#e5eaf2);padding:10px 0;font-size:11px;color:#8b98a9}.xq-campus .round-switch>span{margin-right:auto}.xq-campus .round-switch button{background:transparent;color:#7d8ba2;border:1px solid transparent;font-size:10px;padding:3px 7px}.xq-campus .round-switch button.selected{background:#4774d911;color:#4d71c6;border-color:#cddaf2}.xq-campus .map-empty{text-align:center;padding:12px 0 20px}.xq-campus .map-empty>div{font-size:26px;letter-spacing:20px;color:#a6b9da;margin-bottom:15px}.xq-campus .map-empty strong{font-size:13px;color:#8491a6}.xq-campus .execution-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-bottom:18px}.xq-campus .execution-frame{border:2px solid transparent;border-radius:12px;min-width:0;scroll-margin-top:12px}.xq-campus .execution-frame.focused{border-color:#7f9ee8;box-shadow:0 0 0 2px #5b7dc815}.xq-campus .cli-window{border:1px solid #2b3a53;border-radius:9px;overflow:hidden;background:#142035;color:#c7d3e7;min-width:0}.xq-campus .cli-titlebar{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#1d2b43;border-bottom:1px solid #2e3d56}.xq-campus .cli-badge{display:grid;place-items:center;width:32px;height:32px;border-radius:7px;background:color-mix(in srgb,var(--cli) 12%,#203047);color:var(--cli);border:1px solid color-mix(in srgb,var(--cli) 30%,#203047);font:600 11px ui-monospace,SFMono-Regular,monospace;flex-shrink:0}.xq-campus .cli-name{flex:1;min-width:0}.xq-campus .cli-name strong{display:block;font-size:12px;color:#e7edf7}.xq-campus .cli-name span{display:block;font-size:10px;color:#8f9db4;margin-top:4px}.xq-campus .status-light{font-size:10px;color:#a4b5d0;white-space:nowrap}.xq-campus .status-light i{display:inline-block;width:5px;height:5px;border-radius:50%;background:#8290a8;margin-right:6px}.xq-campus .status-light[data-phase="completed"]{color:#94d1bc}.xq-campus .status-light[data-phase="completed"] i{background:#7cc4a9}.xq-campus .status-light[data-phase="running"]{color:#acc6ff}.xq-campus .status-light[data-phase="running"] i{background:#8fb0ff}.xq-campus .status-light[data-phase="waiting"],.xq-campus .status-light[data-phase="failed"],.xq-campus .status-light[data-phase="unavailable"]{color:#ecba95}.xq-campus .cli-assignment{display:flex;gap:10px;padding:10px 14px;background:#1a283e}.xq-campus .cli-assignment>span{flex-shrink:0;font-size:9px;color:#8a9ab4;padding-top:2px}.xq-campus .cli-assignment p{color:#a2b0c5;font-size:10px;line-height:1.7;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.xq-campus .execution-milestones{display:flex;justify-content:space-between;gap:8px;padding:9px 14px;border-bottom:1px solid #293750;background:#19263b}.xq-campus .execution-milestones>span{font-size:9px;color:#5b6d87;display:flex;align-items:center;gap:5px}.xq-campus .execution-milestones i{width:4px;height:4px;border:1px solid #53637c;border-radius:50%}.xq-campus .execution-milestones .done{color:#9cc9be}.xq-campus .execution-milestones .done i{background:#8fbeaf;border-color:#8fbeaf}.xq-campus .cli-output{height:225px;overflow:auto;padding:13px 16px;scrollbar-color:#41516c #142035;font:11px/1.9 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;outline-offset:-3px}.xq-campus .cli-output pre{margin:13px 0 0;white-space:pre-wrap;word-break:break-word;font:inherit;color:#d6dfed}.xq-campus .terminal-line{font-size:10px;color:#8b9bb5;display:flex;align-items:center;gap:7px}.xq-campus .terminal-arrow{color:#80c5b4;font-weight:600}.xq-campus .terminal-channel{margin-left:auto;font-size:8px;letter-spacing:.5px;color:#71839e}.xq-campus .terminal-empty{color:#71829d;margin-top:18px;white-space:pre-wrap}.xq-campus .terminal-prompt{margin-right:8px;color:#8fa9d2}.xq-campus .cli-output p.terminal-error{color:#e8ae9d;font-size:10px}.xq-campus .tool-strip{margin-top:14px;color:#b1c9f3;border-left:2px solid #779edc;padding-left:10px}.xq-campus .cli-footer{border-top:1px solid #2b3a53;display:flex;justify-content:space-between;gap:10px;padding:9px 12px;align-items:center;font-size:9px;color:#7e91ae}.xq-campus button.terminal-button{padding:4px 7px;font-size:9px;background:#22334e;border-color:#394e6d;color:#c0d0e7}.xq-campus .board-bottom{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px;margin-bottom:20px}.xq-campus .decision-panel,.xq-campus .event-panel{border:1px solid var(--dsw-alias-border-primary,#dce4ee);border-radius:11px;background:var(--dsw-alias-container-secondary,#fff);padding:17px;min-width:0}.xq-campus .section-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}.xq-campus .section-title h3{font-size:13px;margin:0}.xq-campus .section-title button{font-size:10px;padding:3px 6px}.xq-campus .decision-list{display:grid;gap:12px;margin-bottom:15px}.xq-campus .decision-item{display:flex;align-items:flex-start;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-primary,#e9edf3)}.xq-campus .decision-item strong{font-size:11px}.xq-campus .decision-item p{font-size:11px;line-height:1.8;margin:5px 0 0}.xq-campus .decision-mark{flex-shrink:0;font-size:9px;padding:3px 5px;background:#55a58c13;color:#5e9789;border-radius:4px}.xq-campus .event-feed{max-height:285px;overflow:auto;list-style:none;margin:0;padding:0}.xq-campus .event-feed li{display:flex;align-items:flex-start;gap:9px;margin:0;position:relative;padding:0 0 14px;line-height:1.6}.xq-campus .event-feed time{font-size:9px;color:#98a4b5;font-variant-numeric:tabular-nums;flex-shrink:0;margin-top:1px}.xq-campus .event-feed i{display:block;width:5px;height:5px;border-radius:50%;background:#b4c4dc;flex-shrink:0;margin-top:5px}.xq-campus .event-feed strong{display:block;font-size:10px;font-weight:500}.xq-campus .event-feed span{display:block;font-size:10px;color:#8e9bb0}.xq-campus .event-feed li[data-kind="end"] i{background:#7ab69f}.xq-campus .event-feed li[data-kind="error"] i{background:#cb8e79}.xq-campus .panel-empty{padding:15px 0;color:#95a1b2}.xq-campus .board-warning{background:#d69a4a12;padding:9px 12px;border-radius:6px;color:#ae8754;font-size:11px;margin-bottom:12px}@media(max-width:1100px){.xq-campus .layout{grid-template-columns:155px minmax(0,1fr)}.xq-campus .body{padding:15px}.xq-campus .map-worker .node-state{display:none}.xq-campus .map-label{letter-spacing:0}.xq-campus .board-heading h2{font-size:18px}.xq-campus .board-counters{gap:15px}}@media(max-width:850px){.xq-campus .execution-grid,.xq-campus .board-bottom{grid-template-columns:1fr}.xq-campus .map-workers{gap:6px}.xq-campus button.map-worker{padding:8px;grid-template-columns:1fr;text-align:center}.xq-campus .map-worker .cli-badge{grid-row:auto;margin:auto}.xq-campus .map-worker strong{font-size:10px}.xq-campus .mission-bar label{display:block;white-space:normal}.xq-campus .mission-bar textarea{margin-top:5px}.xq-campus header p{display:none}.xq-campus .board-counters b{font-size:20px}.xq-campus .board-counters{gap:10px}.xq-campus .coordinator{max-width:310px}}@media(prefers-reduced-motion:reduce){.xq-campus *{scroll-behavior:auto!important;transition:none!important}}

.xq-campus header{padding:12px 22px}.xq-campus header h1{font-size:19px}.xq-campus header p{font-size:11px}.xq-campus .workspace-tabs{margin-bottom:15px}.xq-campus .board-heading{margin-bottom:12px}.xq-campus .board-heading h2{font-size:18px}.xq-campus .board-counters b{font-size:22px}.xq-campus .mission-bar{padding:10px 14px;margin-bottom:14px}.xq-campus .mission-bar textarea{min-height:48px;padding:7px 10px}.xq-campus .dispatch-map{padding:11px 17px 0;margin-bottom:13px}.xq-campus .map-label{margin-bottom:9px}.xq-campus .coordinator{padding:9px 13px}.xq-campus .dispatch-wires{height:25px}.xq-campus button.map-worker{padding:7px 10px}.xq-campus .collection-line{margin:6px auto}.xq-campus .round-switch{padding:7px 0}.xq-campus .cli-titlebar{padding:9px 12px}.xq-campus .cli-assignment{padding:8px 12px}.xq-campus .cli-assignment p{-webkit-line-clamp:1}.xq-campus .execution-milestones{padding:7px 12px}.xq-campus .cli-output{height:230px}.xq-campus .layout .body{overscroll-behavior:contain}

`
    async function api(action,input,signal){
      const query=action==='snapshot'?'':action==='view'||action==='execution'?`?action=${action}&project_id=${encodeURIComponent(input.projectId)}${input.roundId?'&round_id='+encodeURIComponent(input.roundId):''}`:''
      const response=await fetch(ENDPOINT+query,{credentials:'same-origin',cache:'no-store',signal,
        ...(['snapshot','view','execution'].includes(action)?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,input})})})
      const data=await response.json();if(!response.ok)throw new Error(data.error?.message??`DSH 请求失败：${response.status}`);return data
    }
    const PHASES={planned:'等待分派',dispatching:'正在派发',running:'执行中',waiting:'等待用户处理',completed:'已完成',failed:'执行失败',cancelled:'已取消',unknown:'待核对',idle:'空闲',unavailable:'观察连接中断'}
    const CLI={codex:['CX','Codex','#8ed6c1'],claude:['CC','Claude Code','#e5b08a'],'claude-code':['CC','Claude Code','#e5b08a'],gemini:['GM','Gemini','#a1bdf6'],grok:['GK','Grok','#d0d8e4']}
    const timeLabel=value=>value?new Date(value).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—'
    const duration=(start,end)=>{if(!start)return '—';const n=Math.max(0,Math.floor(((end??Date.now())-start)/1000));return n<60?`${n}s`:`${Math.floor(n/60)}m ${n%60}s`}
    function CliBadge({harness}){const [mark,label,color]=CLI[harness]??[String(harness??'AI').slice(0,2).toUpperCase(),harness??'CLI','#abbcd1'];return h('span',{className:'cli-badge',style:{'--cli':color},title:label},mark)}
    function ExecutionPane({task,live,onOpen,onFocus}){
      const box=React.useRef(null),stick=React.useRef(true)
      const phase=live?.phase==='unavailable'?'unavailable':task.terminalConfirmed?task.state:live?.phase??task.state
      const output=live?.output||task.result||''
      React.useEffect(()=>{if(stick.current&&box.current)box.current.scrollTop=box.current.scrollHeight},[output])
      return h('article',{className:'cli-window','data-phase':phase,onClick:onFocus},
        h('div',{className:'cli-titlebar'},h(CliBadge,{harness:task.harness}),h('div',{className:'cli-name'},h('strong',null,CLI[task.harness]?.[1]??task.harness),h('span',null,task.role)),h('span',{className:'status-light','data-phase':phase},h('i'),PHASES[phase]??phase)),
        h('div',{className:'cli-assignment'},h('span',null,'任务'),h('p',{title:task.question},task.question)),
        h('div',{className:'execution-milestones'},...[
          ['已派发',Boolean(task.sessionId)],['已启动',Boolean(live?.startedAt)],['已输出',Boolean(output)],['已回收',task.terminalConfirmed],
        ].map(([label,done])=>h('span',{key:label,className:done?'done':''},h('i'),label))),
        h('div',{className:'cli-output',ref:box,onScroll:()=>{const el=box.current;stick.current=el.scrollTop+el.clientHeight>=el.scrollHeight-65},tabIndex:0,'aria-label':`${task.role} CLI 实际输出`},
          h('div',{className:'terminal-line'},h('span',{className:'terminal-arrow'},'›'),h('span',null,task.role),' ',h('span',{className:'terminal-channel'},live?.partial?'原生输出同步中':'CLI 会话输出')),
          output?h('pre',null,output):h('div',{className:'terminal-empty'},h('span',{className:'terminal-prompt'},'›'),phase==='planned'?'等待主 AI 将此任务交给 CLI':phase==='waiting'?'CLI 正等待用户审批或回答，请打开实际对话处理。':phase==='unavailable'?'观察连接暂不可用，请刷新或打开原生会话。':'CLI 已接收任务，等待首段可见输出。'),
          live?.activeTools?.length>0&&h('div',{className:'tool-strip'},'调用中：'+live.activeTools.join(' · ')),
          (task.error||live?.error)&&h('p',{className:'terminal-error',role:'alert'},task.error||live.error),
          live?.outputTruncated&&h('small',null,'当前为实际输出摘录，完整内容可在原生会话中查看。')),
        h('footer',{className:'cli-footer'},h('span',null,`耗时 ${duration(live?.startedAt,live?.endedAt)} · ${live?.steps??0} 个执行步骤`),h('button',{className:'terminal-button',disabled:!task.sessionId,onClick:e=>{e.stopPropagation();onOpen(task.sessionId)}},'打开执行会话 ↗')))
    }
    function DispatchBoard({project,execution,executionError,roundId,onRound,goal,setGoal,busy,dirty,snapshot,onStart,onOpen,onDelegation,onRefresh}){
      const rounds=project.collaboration?.rounds??[],round=rounds.find(r=>r.id===roundId)??rounds.at(-1),tasks=round?.tasks??[]
      const [focused,setFocused]=React.useState(null)
      React.useEffect(()=>{setFocused(null)},[round?.id])
      const lead=execution?.lead,workers=execution?.roundId===round?.id?execution.workers:[]
      const completed=tasks.filter(t=>t.terminalConfirmed&&t.state==='completed').length,running=workers.filter(w=>w.running&&!tasks.find(t=>t.id===w.taskId)?.terminalConfirmed).length
      const conclusion=project.collaboration?.conclusion
      const choices={adopt:'采纳',defer:'保留待验证',reject:'不采纳'}
      const events=[...(lead?.activity??[]).map(e=>({...e,id:'lead-'+e.seq,actor:'主 AI'})),...tasks.flatMap(t=>[
        ...(t.dispatchedAt?[{id:t.id+'-dispatch',at:Date.parse(t.dispatchedAt),label:'已发出委派',actor:t.role,kind:'start'}]:[]),
        ...(workers.find(w=>w.taskId===t.id)?.activity??[]).map(e=>({...e,id:t.id+'-'+e.seq,actor:t.role})),
      ])].sort((a,b)=>b.at-a.at).slice(0,18)
      return h('div',{className:'dispatch-board'},
        h('div',{className:'board-heading'},h('div',null,h('span',{className:'app-chip'},'应用插件 / 校园协作'),h('h2',null,project.brief.title)),h('div',{className:'board-counters'},h('div',null,h('b',null,tasks.length),h('small',null,'分工')),h('div',null,h('b',null,running),h('small',null,'执行中')),h('div',null,h('b',null,completed),h('small',null,'已回收')))),
        h('section',{className:'mission-bar'},h('label',null,'本轮目标',h('textarea',{rows:2,value:goal,maxLength:1500,onChange:e=>setGoal(e.target.value),placeholder:'告诉主 AI，要让哪些 CLI 协助解决什么问题'})),
          h('div',{className:'mission-actions'},h('button',{disabled:busy||dirty||!snapshot?.delegationAvailable||!snapshot?.canStart||!goal.trim(),onClick:onStart},h('span',null,'↗ '),tasks.length?'继续调度':'开始委派'),h('button',{className:'secondary',onClick:()=>onOpen(project.sessionId)},'主持会话'))),
        dirty&&h('p',{className:'board-warning'},'需求有未保存的修改，请在「应用需求」保存后再委派。'),
        !snapshot?.delegationAvailable&&h('p',{className:'board-warning'},'执行核心未加载，请打开原委派管理检查连接。'),
        executionError&&h('div',{className:'board-warning',role:'alert'},'执行观察暂不可用：'+executionError),
        h('section',{className:'dispatch-map','aria-label':'真实委派关系图'},
          h('div',{className:'map-label'},h('span',null,'DELEGATION MAP / 调度关系'),h('span',{className:'observation-status'},h('i'),'原生事件观察 · '+timeLabel(execution?.observedAt))),
          h('div',{className:'coordinator'},h('div',{className:'lead-avatar'},'DS'),h('div',null,h('strong',null,'主 AI · 调度与决策'),h('span',null,lead?.activeTools?.length?'正在调用 '+lead.activeTools.join(' / '):lead?.running?'分析任务与回收结果':conclusion&&!conclusion.stale?'本轮结果已汇总':'等待新的委派目标')),h('span',{className:'lead-tag'},lead?.running?'处理中':'主持者')),
          tasks.length?h(React.Fragment,null,
            h('svg',{className:'dispatch-wires',viewBox:'0 0 1000 58',preserveAspectRatio:'none','aria-hidden':true},...tasks.map((t,i)=>{
              const x=(i+.5)*1000/tasks.length,live=workers.find(w=>w.taskId===t.id),state=t.terminalConfirmed?t.state:live?.phase??t.state
              return h('path',{key:t.id,d:`M500 0 V22 H${x} V58`,className:'wire '+state})})),
            h('div',{className:'map-workers',style:{gridTemplateColumns:`repeat(${tasks.length},minmax(0,1fr))`}},...tasks.map(t=>h('button',{key:t.id,className:'map-worker'+(focused===t.id?' selected':''),'data-state':t.state,onClick:()=>{setFocused(t.id);document.getElementById('cli-'+t.id)?.scrollIntoView({block:'nearest',behavior:'auto'})}},h(CliBadge,{harness:t.harness}),h('strong',null,t.role),h('small',null,CLI[t.harness]?.[1]??t.harness),h('span',{className:'node-state'},PHASES[t.state]??t.state)))),
            h('div',{className:'collection-line'},h('span',null,'↓'),h('span',null,conclusion&&!conclusion.stale?'已回收并完成取舍':`已回收 ${completed} / ${tasks.length} · 返回主 AI 汇总`)),
            h('div',{className:'round-switch'},h('span',null,'执行窗口'),...rounds.map((r,i)=>h('button',{key:r.id,className:r.id===round?.id?'selected':'',onClick:()=>onRound(r.id)},`第 ${i+1} 轮${r.stale?' · 旧版':''}`)),h('button',{className:'secondary',onClick:onDelegation},'全部委派任务 ↗'))):
            h('div',{className:'map-empty'},h('div',null,'↙　↓　↘'),h('strong',null,'等待主 AI 分配任务'),h('p',null,'开始委派后，实际创建的 CLI 会出现在这里。'))),
        tasks.length>0&&h('div',{className:'execution-grid'},...tasks.map(t=>h('div',{key:t.id,id:'cli-'+t.id,className:'execution-frame'+(focused===t.id?' focused':'')},h(ExecutionPane,{task:t,live:workers.find(w=>w.taskId===t.id),onOpen,onFocus:()=>setFocused(t.id)})))),
        h('div',{className:'board-bottom'},
          h('section',{className:'decision-panel'},h('div',{className:'section-title'},h('h3',null,'回收与决策'),h('span',{className:'pill'},conclusion&&!conclusion.stale?'已汇总':'等待回收')),
            conclusion?h(React.Fragment,null,conclusion.stale&&h('p',{className:'board-warning'},'这份结论已过期，等待当前任务回收。'),h('div',{className:'decision-list'},...conclusion.decisions.map(d=>h('div',{key:d.taskId,className:'decision-item'},h('span',{className:'decision-mark'},choices[d.choice]),h('div',null,h('strong',null,rounds.flatMap(r=>r.tasks).find(t=>t.id===d.taskId)?.role??'协作任务'),h('p',null,d.reason))))),h('details',null,h('summary',null,'查看主持 AI 的完整汇总'),h('pre',{className:'report-preview'},conclusion.content))):h('p',{className:'panel-empty'},'各 CLI 的真实结果返回后，主 AI 会在这里说明采纳、保留与舍弃的理由。')),
          h('section',{className:'event-panel'},h('div',{className:'section-title'},h('h3',null,'执行事件'),h('button',{className:'secondary',onClick:onRefresh},'刷新')),
            h('ol',{className:'event-feed'},...events.map(e=>h('li',{key:e.id,'data-kind':e.kind},h('time',null,timeLabel(e.at)),h('i'),h('div',null,h('strong',null,e.actor),h('span',null,e.label))))),!events.length&&h('p',{className:'panel-empty'},'等待原生任务事件；这里不生成模拟执行日志。'))))
    }
    function Panel({onClose,onOpenDelegation,onOpenSession}){
      const [snapshot,setSnapshot]=React.useState(null),[project,setProject]=React.useState(null),[busy,setBusy]=React.useState(false),[notice,setNotice]=React.useState(null)
      const [brief,setBrief]=React.useState({}),[newTitle,setNewTitle]=React.useState(''),[sessionId,setSessionId]=React.useState(selectedSession??'')
      const [source,setSource]=React.useState({title:'',url:'',note:''}),[category,setCategory]=React.useState('需求附件'),[file,setFile]=React.useState(null),[report,setReport]=React.useState('')
      const [viewTab,setViewTab]=React.useState('board'),[roundId,setRoundId]=React.useState(''),[execution,setExecution]=React.useState(null),[executionError,setExecutionError]=React.useState(null)
      const [goal,setGoal]=React.useState('先分析学生的实际需求，分别提出可行方向和质疑，主 AI 比较各方观点后给出下一步。')
      const selected=React.useRef(null),alive=React.useRef(true),createdRequest=React.useRef(null)
      const load=React.useCallback(async()=>{const data=await api('snapshot');if(alive.current)setSnapshot(data);return data},[])
      React.useEffect(()=>{alive.current=true;load().then(async data=>{const found=data.projects.find(p=>p.sessionId===selectedSession||p.childSessions?.includes(selectedSession));if(found)await view(found.id)}).catch(e=>setNotice({error:true,text:e.message}));return()=>{alive.current=false}},[load])
      React.useEffect(()=>{
        if(!project?.id||viewTab!=='board')return
        const pid=project.id,abort=new AbortController();let reading=false
        const read=async()=>{
          if(reading||document.visibilityState==='hidden')return
          reading=true
          try{const data=await api('execution',{projectId:pid,roundId},abort.signal);if(!abort.signal.aborted&&selected.current===pid){setExecution(data.execution);setExecutionError(null);setProject(p=>p?.id===pid?{...p,collaboration:data.collaboration}:p)}}
          catch(e){if(!abort.signal.aborted)setExecutionError(e.message)}finally{reading=false}
        }
        read();const timer=setInterval(read,1600)
        return()=>{clearInterval(timer);abort.abort()}
      },[project?.id,viewTab,roundId])
      const view=async pid=>{selected.current=pid;setRoundId('');setExecution(null);setViewTab('board');const data=await api('view',{projectId:pid});if(alive.current&&selected.current===pid){setProject(data.project);setBrief(data.project.brief);setReport(data.project.reports.at(-1)?.content??'')}}
      const run=async(operation,message)=>{
        if(busy)return
        setBusy(true);setNotice(null)
        try{const data=await operation();if(!alive.current)return;if(data?.project){selected.current=data.project.id;setProject(data.project);setBrief(data.project.brief);setReport(data.project.reports.at(-1)?.content??'')}await load();setNotice({text:message??'已保存到当前 DSH 插件'})}
        catch(e){if(alive.current)setNotice({error:true,text:e.message})}finally{if(alive.current)setBusy(false)}
      }
      const mutate=(action,input,message)=>run(()=>api(action,input),message)
      const dirty=project&&JSON.stringify(brief)!==JSON.stringify(project.brief)
      const copy=async text=>{try{await navigator.clipboard.writeText(text);setNotice({text:'已复制。返回原 DSH 对话粘贴发送，仍使用当前模型。'})}catch{setNotice({error:true,text:'剪贴板不可用，请复制下方显示的讨论提示。'})}}
      const prompt=project?`请用 campus_project view 和 campus_collaboration status 读取项目 ${project.id}。请主 AI 规划独立分工，真正调用原 harness_session，回收各方观点和分歧后 conclude 说明取舍；已有任务不重复派发。${project.isConfirmed?'我已确认需求，可据此保存报告。':'需求可以边讨论边完善，不要代替我确认。'} 保持当前主模型，只发送必要摘要，未知结果先回读。`:''
      const create=()=>{
        if(!newTitle.trim()||!sessionId){setNotice({error:true,text:'请填写想法并选择真实 DSH 主对话。也可先在主对话告诉模型创建校园项目。'});return}
        const payload={sessionId,brief:{title:newTitle.trim()}}
        const hash=JSON.stringify(payload)
        if(!createdRequest.current||createdRequest.current.hash!==hash)createdRequest.current={hash,id:crypto.randomUUID()}
        mutate('create',{...payload,requestId:createdRequest.current.id},'需求草稿已创建；请返回绑定的主对话继续讨论。')
      }
      const upload=()=>run(async()=>{
        if(!file)throw new Error('请先选择文件')
        if(file.size>5*1024*1024)throw new Error('单文件最多 5 MB')
        const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('读取文件失败'));reader.readAsDataURL(file)})
        return api('upload',{projectId:project.id,filename:file.name,base64,category})
      },'文件副本已导入，原文件没有移动。')
      const latest=project?.reports.at(-1)
      const rounds=project?.collaboration?.rounds??[],tasks=rounds.flatMap(r=>r.tasks)
      const conclusion=project?.collaboration?.conclusion
      const states={planned:'已规划 · 尚未委派',dispatching:'正在提交原委派',running:'执行中',completed:'已完成 · 原生终态已核对',failed:'执行失败',cancelled:'已取消',unknown:'结果未知 · 请回读'}
      const choices={adopt:'采纳',defer:'保留待验证',reject:'不采纳'}
      return h('div',{className:'xq-campus'},h('style',null,css),
        h('header',null,h('div',null,h('div',{className:'eyebrow'},'XINQIAO / AGENT COMMAND CENTER'),h('h1',null,'鑫桥 · 委派指挥台'),h('p',null,'一处调度，多端执行。直观看到每个 CLI 如何完成任务。')),
          h('div',{className:'actions'},h('span',{className:'pill'},'保留当前主模型'),h('button',{className:'secondary',onClick:onOpenDelegation},'打开原委派管理'),h('button',{className:'secondary',onClick:()=>run(async()=>{await load();return selected.current?api('view',{projectId:selected.current}):null},'已刷新真实任务'),disabled:busy},'刷新'),h('button',{className:'secondary',onClick:onClose},'返回对话'))),
        notice&&h('div',{className:'notice'+(notice.error?' error':''),role:notice.error?'alert':'status'},notice.text),
        h('div',{className:'layout'},
          h('aside',null,h('h3',null,'任务空间'),h('small',null,`${snapshot?.projects.length??0} 个项目 · 数据保存在当前 DSH Profile`),
            h('div',{className:'actions'},h('button',{className:'secondary',disabled:busy,onClick:()=>{selected.current=null;setProject(null);setNewTitle('');setBrief({});createdRequest.current=null;setNotice(null)}},'新建任务空间')),
            ...(snapshot?.projects??[]).map(p=>h('button',{key:p.id,className:'project'+(project?.id===p.id?' selected':''),disabled:busy,onClick:()=>run(()=>view(p.id),'已打开项目')},p.title||'未命名项目',h('small',null,`${p.confirmed?'已确认':'需求讨论中'} · v${p.revision} · ${p.files} 份资料`))),
            h('div',{className:'foot'},'v0.4.0-preview.2',h('br'),'湘潭市元构科技有限责任公司',h('br'),'开发者：单蔡鑫',h('br'),h('a',{href:'https://github.com/scxai-top/xinqiao-dsh-workbench',target:'_blank',rel:'noreferrer'},'GitHub 项目来源 ↗'),h('br'),'原创及有权授权部分 · 侵权必究')),
          h('div',{className:'body'},h('fieldset',{disabled:busy},
            !project?h(React.Fragment,null,
              h('section',{className:'card'},h('h2',null,'从一个还不完整的想法开始'),h('p',null,'先在 DSH 新建或打开一个 DeepSeek 主对话，然后绑定项目。不会切换对话模型，也不要求配置第二套 API。'),
                h('label',null,'你的初始想法',h('input',{value:newTitle,onChange:e=>{setNewTitle(e.target.value);createdRequest.current=null},maxLength:200,placeholder:'例如：帮助学生整理竞赛资料，找到可实践的方向'})),
                h('label',null,'绑定 DSH 主对话',h('select',{value:sessionId,onChange:e=>setSessionId(e.target.value)},h('option',{value:''},'请选择一个已打开的主对话'),...(snapshot?.sessions??[]).map(s=>h('option',{key:s.id,value:s.id},s.label)))),
                h('button',{onClick:create},'创建需求草稿'),h('p',null,'也可以直接对 DSH 说：“请用鑫桥伙伴与我讨论校园项目需求，并保存草稿。”')),
              h('div',{className:'empty'},'左侧选择已有项目，或从上方开始。所有 AI 回复来自 DSH 当前模型，没有假模型或固定演示回答。')):
              h(React.Fragment,null,
                h('nav',{className:'workspace-tabs','aria-label':'工作台视图'},...[
                  ['board','委派指挥台'],['requirements','应用需求'],['files','资料与来源'],['delivery','报告与交付']
                ].map(([id,label])=>h('button',{key:id,className:viewTab===id?'selected':'',onClick:()=>setViewTab(id),'aria-current':viewTab===id?'page':undefined},label))),
                viewTab==='board'&&h(DispatchBoard,{project,execution,executionError,roundId,onRound:setRoundId,goal,setGoal,busy,dirty,snapshot,
                  onStart:()=>run(()=>api('collaborate',{projectId:project.id,goal}),'委派请求已交给主 AI，执行窗口将显示实际进展。'),
                  onOpen:onOpenSession,onDelegation:onOpenDelegation,onRefresh:()=>run(async()=>{const data=await api('execution',{projectId:project.id,roundId});setExecution(data.execution);setExecutionError(null);return {project:{...project,collaboration:data.collaboration}}},'已同步原生执行状态')}),
                viewTab==='requirements'&&
                h('section',{className:'card'},h('div',{className:'actions',style:{marginTop:0,justifyContent:'space-between'}},h('h2',null,project.brief.title||'校园项目'),h('span',{className:'pill'},project.isConfirmed?`需求 v${project.revision} 已确认`:`需求 v${project.revision} 待讨论与确认`)),
                  h('p',null,'模型和面板共享同一份项目数据；需求变化后，旧确认自动失效。请先保存修改，再亲自确认。'),
                  h('div',{className:'rows'},...Object.entries(FIELDS).map(([key,label])=>h('label',{key},label,h('textarea',{rows:3,value:brief[key]??'',maxLength:4000,onChange:e=>setBrief({...brief,[key]:e.target.value}),placeholder:'不清楚的部分，先回到 DSH 对话与伙伴讨论。'})))),
                  h('div',{className:'actions'},h('button',{disabled:!dirty,onClick:()=>mutate('update',{projectId:project.id,brief,revision:project.revision},'需求已保存，旧确认已失效。')},'保存需求修改'),
                    h('button',{className:'secondary',disabled:dirty||project.isConfirmed,onClick:()=>mutate('confirm',{projectId:project.id,revision:project.revision},'你已确认当前需求。现在可让 DSH 根据资料形成报告。')},dirty?'先保存修改，再确认':project.isConfirmed?'本版已确认':'我已阅读并确认本版需求'),h('button',{className:'secondary',onClick:()=>copy(prompt)},'复制讨论提示')),
                  h('details',{style:{marginTop:14}},h('summary',null,'查看项目关联提示'),h('pre',{className:'report-preview'},prompt))),
                viewTab==='files'&&
                h('div',{className:'rows'},
                  h('section',{className:'card'},h('h2',null,'文件副本与分类'),h('p',null,'TXT、MD、CSV、DOCX 可提取文字；PDF 仅归档，请在 DSH 原生附件中阅读。单文件 5 MB，原件不移动。'),
                    h('label',null,'选择资料',h('input',{type:'file',accept:'.txt,.md,.csv,.docx,.pdf',onChange:e=>setFile(e.target.files?.[0]??null)})),
                    h('label',null,'归档分类',h('select',{value:category,onChange:e=>setCategory(e.target.value)},...['需求附件','参考资料','数据记录','草稿'].map(c=>h('option',{key:c},c)))),h('button',{className:'secondary',onClick:upload},'导入并整理副本'),
                    h('ul',{className:'list'},...project.files.map(f=>h('li',{key:f.id},h('span',{className:'pill'},f.category),' '+f.filename,h('p',null,`${Math.ceil(f.size/1024)} KB${f.truncated?' · 文字摘录已截断':''}`,f.notice?' · '+f.notice:''))))),
                  h('section',{className:'card'},h('h2',null,'信息收集与依据'),h('p',null,'让 DSH 使用实际可用的搜索或网页工具收集资料。这里保留来源和待核验事项；收录不代表已核验。'),
                    ...[['title','来源标题'],['url','原文网址（可选）'],['note','摘录或待核验说明']].map(([key,label])=>h('label',{key},label,h(key==='note'?'textarea':'input',{value:source[key],rows:key==='note'?3:undefined,type:key==='url'?'url':undefined,maxLength:key==='note'?8000:key==='url'?2000:500,onChange:e=>setSource({...source,[key]:e.target.value})}))),
                    h('button',{className:'secondary',onClick:()=>mutate('source',{projectId:project.id,...source},'来源已登记，待学生核验。')},'登记来源'),
                    h('ul',{className:'list'},...project.sources.map(s=>h('li',{key:s.id},h('strong',null,`[${s.id}] ${s.title}`),' ',h('span',{className:'pill'},s.status),h('p',null,s.note),s.url&&h('a',{href:s.url,target:'_blank',rel:'noreferrer'},'查看原始来源 ↗')))))),
                viewTab==='delivery'&&
                h('section',{className:'card'},h('h2',null,'思路报告与可编辑交付'),h('p',null,project.isConfirmed?'让原 DSH 对话读取项目，比较方向后通过 campus_project report 保存报告。也可以手动编辑；不会用固定模板假冒 AI 分析。':'需求确认前，报告保存与导出都不可用；先完成讨论和确认。'),
                  h('label',null,'报告正文（Markdown，可编辑）',h('textarea',{value:report,rows:9,maxLength:60000,placeholder:'真实 DSH 模型保存的报告会出现在这里。你也可以粘贴自己的草稿。',onChange:e=>setReport(e.target.value)})),
                  h('div',{className:'actions'},h('button',{disabled:!project.isConfirmed||!report.trim()||dirty,onClick:()=>mutate('report',{projectId:project.id,content:report,revision:project.revision},'手动编辑稿已保存并标记来源。')},'保存我的编辑稿'),h('button',{className:'secondary',onClick:()=>copy(prompt)},'复制给 DSH 的报告请求')),
                  h('ul',{className:'list'},...[...project.reports].reverse().map(r=>h('li',{key:r.id},h('span',{className:'pill'},`需求 v${r.revision}${r.stale?' · 已过期':''}`),h('p',null,r.kind+' · '+new Date(r.at).toLocaleString()),
                    h('div',{className:'actions'},h('button',{className:'secondary',disabled:r.stale||!project.isConfirmed||dirty,onClick:()=>run(async()=>{const data=await api('export',{projectId:project.id,reportId:r.id});const next=await api('view',{projectId:project.id});setProject(next.project);return data},'报告包已生成，请点击下载。')},r.exportId?'查看已生成报告包':'生成 Word 与资料包'),r.downloadUrl&&h('a',{className:'button',href:r.downloadUrl,download:'xinqiao-campus-report.zip'},'下载 ZIP'))))),
                  h('p',null,'ZIP 包含 Word、Markdown、需求与过程 JSON、导入的文件副本。旧报告保留版本，不冒充最新结论。')),
                viewTab==='requirements'&&
                h('details',{className:'card'},h('summary',null,'需求、资料与交付过程记录'),h('ul',{className:'list'},...project.events.map((event,i)=>h('li',{key:i},h('small',null,new Date(event.at).toLocaleString()),' '+event.action)))),
              ),
          )),
        ),
      )
    }
    return{inject:['slots','locale','sessions','uiWorkspace'],apply(ctx){
      ctx.effect(()=>ctx.locale.register(NS,'zh',{campus:'委派指挥台'}))
      ctx.effect(()=>ctx.locale.register(NS,'en',{campus:'Delegation Console'}))
      const layout=ctx.get?.('layout')??ctx.layout
      if(typeof layout?.selectPanel!=='function')throw new Error('当前 DSH 不支持原生校园面板')
      const t=ctx.locale.bind(NS)
      const onOpenSession=async sessionId=>{await ctx.uiWorkspace.openSession(sessionId);layout.selectPanel(null)}
      ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:PANEL,locale:NS,inject:()=>({onClose:()=>layout.selectPanel(null),onOpenDelegation:()=>layout.selectPanel('native-harness-console'),onOpenSession})},Panel))
      ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:PANEL,order:7,label:()=>t('campus'),locale:NS},()=>h(IconGaugeOutlineRegular,{width:17,height:17,'aria-hidden':true})))
      function Launch({sessionId}){return h('button',{type:'button',title:'打开当前主 AI 主持的校园委派协作',style:{background:'transparent',border:'1px solid var(--dsw-alias-border-primary,#d9e3dd)',borderRadius:6,padding:'4px 8px',fontSize:11,color:'inherit',cursor:'pointer'},onClick:()=>{selectedSession=sessionId;layout.selectPanel(PANEL)}},'委派指挥台')}
      ctx.slots.inject('conversation.session.header.actions',()=>ctx.slots.register({name:'conversation.session.header.actions',id:PANEL,order:20,inject:sessionId=>({sessionId})},Launch))
    }}

    })(require);
    const React = require('react');
    const {
      IconCloseOutlineRegular, IconRefreshOutlineRegular, IconGaugeOutlineRegular,
      IconLinkOutlineRegular, IconChecklistOutlineRegular, IconGlobeOutlineRegular,
      IconUsersOutlineRegular, IconDownloadOutlineRegular, IconDataOutlineRegular,
      IconSettingsOutlineRegular, IconInfoOutlineRegular, IconChevronUpOutlineRegular, IconChevronDownOutlineRegular,
    } = require('@deepseek-ai/dsh-client-ui-primitives');
    const { HarnessMark, harnessDisplayName, hasHarnessMetadata, sharedConnections, connectionDisplayItems, validConnections } = require('@local/dsh-harness-workbench-client');
    const h = React.createElement;
    function DiagnosticDisclosure({ label, detailsLabel, messages = [] }) {
      const visible = [...new Set(messages.filter(Boolean))];
      if (!visible.length) return null;
      return h('details', { className: 'local-native-diagnostics' },
        h('summary', { title: detailsLabel, 'aria-label': `${label} · ${detailsLabel}` },
          h('span', { className: 'local-native-diagnostic-mark', 'aria-hidden': true }, '!'),
          h('span', null, label)),
        h('div', { className: 'local-native-diagnostic-body' },
          visible.map((message, index) => h('p', { key: index }, message))));
    }
    const namespace = 'local-native-harness-selector';
    const MANAGEMENT_OPEN_EVENT = 'local-native-harness-management:open';
    const MANAGEMENT_PANEL_ID = 'native-harness-console';
    let nextManagementTab = 'tasks';
    // Native navigation unmounts the page, while a submitted mutation may still commit.
    const managementPosts = {
      remoteConnections: { current: false, uncertain: false },
      sessionImport: { current: false, outcomes: new Map(), listeners: new Set() },
      settings: { current: false },
      general: { current: false, uncertain: false },
      pluginUpdates: { current: false, uncertain: false, previousOperation: null },
      pluginManagement: { current: false, uncertain: false },
      pluginMarketplace: { current: false, uncertain: false },
      sub2api: { current: false, uncertain: false, authorization: null, listeners: new Set() },
    };
    const dictionaries = {
      en: {
        diagnosticDetails: 'Expand details', diagnosticAttention: 'Needs attention', usagePartialStatus: 'Partial statistics', sessionImportCheckStatus: 'Source needs checking',
        consoleTitle: 'XinBridge · DSH Delegation Workbench', maximize: 'Maximize', restore: 'Restore', reset: 'Reset window', identity: 'Session identifiers', session: 'Native session',
        ready: 'Ready', idle: 'Idle', running: 'Running', reserved: 'Reserved', unknownState: 'Unknown', readOnly: 'Read-only', workspaceWrite: 'Workspace write', never: 'No approval prompts',
        graceMs: 'Shutdown grace period (ms)', rpcTimeoutMs: 'RPC timeout (ms)', maxFrameBytes: 'Frame size limit (bytes)', stderrMaxBytes: 'Error output limit (bytes)', maxTaskChars: 'Task length limit (characters)', maxResultChars: 'Result page limit (characters)', maxOutputChars: 'Tool output limit (characters)', maxListItems: 'Items per page', maxSessions: 'Session limit', maxWaitMs: 'Maximum wait (ms)', toolTimeoutMs: 'Tool timeout (ms)',
        manage: 'Delegation management', overview: 'Overview', configuration: 'Configuration', sessions: 'Session diagnostics', accounts: 'Accounts', about: 'About',
        connections: 'Connections', advanced: 'Advanced settings', notConfigured: 'Not configured', unavailableFeature: 'Not available in this plugin',
        overviewNote: 'DeepSeek Harness coordinates your work. Connected CLIs keep their own native conversations.',
        autoDownloadCli:'Automatically download', cliEnvironment:'Complete CLI environments', cliEnvironmentNote:'Select missing CLIs to download and configure in the plugin folder. Uses the DSH runtime; does not replace system installations or sign in. Downloads may use significant space. Execution compatibility is pending your acceptance.', cliDownloadStart:'Download selected CLIs', cliDownloadSelect:'Select CLIs to download', cliDownloadNone:'No automatically installable CLI is missing on this platform.', cliDownloadStop:'Stop after current download', cliDownloadStopping:'Stopping after the current download finishes…', cliDownloadDone:'Download queue finished; CLI login and execution still need your acceptance.', cliDownloadFailed:'Queue stopped on a failure. Review the failed CLI before retrying; no automatic replay.', cliDownloadStopped:'Queue stopped. Remaining entries were not downloaded.', cliDownloadRunning:'Downloading selected CLI environments…', cliDownloadQueued:'Not started', cliDownloadInstalling:'Downloading and configuring', cliDownloadInstalled:'Installed and configured (login not checked)', cliDownloadSkipped:'Already detected; download skipped', cliDownloadUnknown:'Outcome unknown; inspect before retrying', cliManualGuide:'Installation guide',
        connectionsNote: 'Check local CLI connections here. Start work from your DeepSeek Harness conversation.',
        diagnostics: 'Diagnostics', hostRole: 'Coordinator', localOnly: 'Local plugin', nativeContinuity: 'Native session continuity',
        continuityNote: 'Follow-up messages reuse the original native session. Results are retrieved in the DSH conversation.',
        claudeNote: 'Claude Code integration is not configured. It is not available for delegation yet.',
        claude: 'Claude Code',
        claudeScope: 'Uses the active DSH session permission. File tools and approved foreground commands are supported. Background commands, MCP, Chrome and custom hooks remain disabled. Authentication is managed by the original CLI and has not been checked.',
        tasks: 'Delegated tasks', tasksNote: 'Latest execution state from each delegated conversation. Completion describes execution, not acceptance of its output.',
        legacyTasksNote: 'Legacy native-session diagnostics. Current delegated-task metadata is unavailable.',
        openSession: 'Open conversation', openParent: 'Open parent', referenceTask: 'Reference in DeepSeek', referenceDraft: 'Referenced child session', referenceFailed: 'Could not open the task reference. Check the parent conversation draft before retrying.', openFailed: 'Unable to open this conversation. Refresh and try again.',
        inheritedPermission: 'Follows DSH session', completed: 'Completed', cancelled: 'Cancelled', taskFailed: 'Failed',
        waitingApproval: 'Waiting for approval', waitingAnswer: 'Waiting for answer',
        tasksEmpty: 'No delegated tasks recorded.', compact: 'Compact window', expand: 'Standard window',
        viewConnections: 'View connections', viewTasks: 'View delegated tasks', overviewConnections: 'CLI launcher checks',
        coordinatorStatus: 'DeepSeek Harness · Coordinator', taskHistoryMissing: 'Conversation history is unavailable.',
        setup: 'Configure automatically', installSetup: 'Install and configure', checkConnections: 'Check connections', connectionApplied: 'Connection configured and verified.',
        connectionFailed: 'Connection operation failed. Check again to see the current state.', connectionUnknown: 'The operation outcome is unknown. Check again before retrying.',
        cliPlatformUnavailable:'This CLI has no automatic installation recipe for the current platform. No package was downloaded.', cliArchiveInvalid:'The CLI archive layout is invalid or contains ambiguous executable entries. Installation was stopped without selecting a program.',
        platformPackageMissing:'The CLI package was downloaded, but its native component for this platform is missing. Retry the download or check package-manager optional dependency settings.', installIncomplete:'The downloaded CLI package is incomplete or its executable could not be prepared. Retry installation; this does not indicate a login failure.', installerMissing:'The DSH Node/package-manager runtime is unavailable. Update the DSH runtime or install this CLI manually.',
        connectionInstallFailed: 'The CLI command or installation failed. Check access to the official download source and available disk space, then check connections again. You can also use the installation guide and configure the installed CLI.', connectionCompatibility: 'This Codex CLI is too old for the supported app-server protocol. Update it to 0.166.0 or newer, then check connections again.',
        connectionNodeVersion: 'The selected Node runtime is too old or could not be identified. Claude Code requires Node 22 or newer. Update the DSH runtime or install the official native CLI, then check connections again.',
        connectionArchitecture: 'Supported release targets: native macOS arm64, Windows x64 or arm64. Windows is a preview pending user acceptance; Intel/Rosetta macOS is unsupported.',
        connectionWorking: 'Checking or configuring connection…', configured: 'Configured', found: 'Detected · ready to configure', missing: 'Not installed', broken: 'Configured command failed',
        verifyConnection: 'Verify connection', installReplace: 'Install and replace CLI', installUnavailable: 'Automatic installation is unavailable for this CLI on this host. See its installation guide.', detectedHint: 'Detected on this computer. Select Configure to use this CLI.',
        diagnosticNotFound: 'No supported CLI was found in PATH or common installation directories.', diagnosticWrongCli: 'The discovered command is not the expected Harness CLI.', diagnosticUnsupportedVersion: 'The discovered CLI is older than the version required by this plugin.', diagnosticUnsupportedArchitecture: 'Automatic setup is unavailable on this host architecture.', diagnosticProbeFailed: 'The CLI could not be checked. Review its executable and permissions.', diagnosticTimeout: 'The CLI did not return its version before the check timed out.', diagnosticCommandFailed: 'The CLI version check exited with an error.', diagnosticOther: 'The CLI could not be verified. Review the command in connection details.',
        setupNote: 'Configure uses an installed CLI. Automatic installation uses the supported official source in plugin storage. Applying paths reloads idle connections.',
        remoteNote: 'Remote Harness sessions are not connected yet. This page stores SSH targets and checks the remote CLI versions only.',
        remoteOwnershipActive: 'Active', remoteOwnershipInactive: 'Installed, currently owned by another package', remoteOwnershipUnavailable: 'Not installed or unavailable', remoteOwnershipLoading: 'Checking remote-connections availability…',
        remoteSessionNote: 'Remote Harness sessions',
        remoteConnectionsFeature: 'SSH connection management and diagnostics',
        remoteWorkbench: 'Remote Harness Workbench sessions',
        edit: 'Edit', remoteEmpty: 'No SSH connections yet.',
        remoteConnectionName: 'Connection name', remoteHost: 'SSH host or alias', remotePort: 'Port',
        remoteIdentity: 'Private key path', remoteAdd: 'Add SSH connection', remoteSave: 'Save connection',
        remoteCancelEdit: 'Cancel edit', remoteCheck: 'Check SSH and CLIs', remoteRemove: 'Remove',
        remoteUnchecked: 'Not checked', remoteReady: 'SSH reachable', remoteFailed: 'Check failed',
        remotePlatform: 'Platform', remoteNode: 'Node.js', remoteCodex: 'Codex CLI',
        remoteClaude: 'Claude Code', remoteAvailable: 'Detected', remoteMissing: 'Not detected',
        remoteCheckTime: 'Last checked', remoteAuthFailure: 'SSH authentication failed.',
        remoteHostKeyFailure: 'Host key is not trusted. Verify it in your SSH client first.',
        remoteTimeout: 'SSH check timed out.', remoteSshMissing: 'OpenSSH could not be found.',
        remoteProbeFailure: 'SSH check failed. Review the connection and try again.',
        remoteInvalid: 'Enter a valid connection name, SSH host and optional identity path.',
        remoteDuplicate: 'A connection with this name already exists.',
        remoteConflict: 'The connection list changed. Refresh it before editing.',
        remoteStoreUnavailable: 'Remote connection storage is unavailable.',
        remoteRemoveConfirm: 'Remove this saved SSH connection? No remote files or software will be changed.',
        remoteUnknown: 'The operation outcome is unknown. Refresh the connection list before retrying.',
        importNote: 'Import existing native conversations into the DSH session list.',
        sessionImportDescription: 'Import an existing {source} conversation into DSH.',
        sessionImportSource: 'Source', sessionImportNoSources: 'No native session import sources are available on this Host.',
        sessionImportSourcesFailed: 'Import sources are unavailable. Refresh to check again.',
        sessionImportActivityUnknown: 'Activity unknown', sessionImportActivityHint: 'Close this conversation in the native client before importing to avoid concurrent writes.',
        sessionImportPending: 'Another import is still pending. Wait for its outcome before importing.',
        sessionImportRecorded: 'This import has a recorded outcome. Check the DSH conversation before importing again.',
        sessionImportChanged: 'The native conversation changed. Refresh and review it before importing.',
        sessionImportReadFailed: 'Native history could not be read. Check the source connection and refresh.',
        sessionImportConfiguration: 'The source configuration could not be verified. Check its connection settings.',
        sessionImportPermission: 'The import permission could not be verified. Check the DSH session policy.',
        sessionImportDurability: 'Import storage is unavailable. Check DSH sessions before retrying.',
        sessionImportCancelled: 'Import cancelled before a DSH session was reserved.',
        sessionImportInvalid: 'The import request was rejected. Refresh the source list.',
        sessionImportSearch: 'Search', sessionImportSearchPlaceholder: 'Title, project path, or session ID',
        sessionImportEmpty: 'No importable {source} sessions were found.', sessionImportNoMatches: 'No {source} sessions match this search.',
        sessionImportUntitled: 'Untitled conversation', sessionImportUpdatedAt: 'Updated', sessionImportIdentity: 'Session ID',
        sessionImportRunning: 'Running', sessionImportRunningHint: 'A running native conversation cannot be imported.',
        sessionImportAction: 'Import', sessionImporting: 'Importing…', sessionImportImported: 'Imported to DSH sessions.',
        sessionImportOpenFailed: 'Imported successfully, but the conversation could not be opened.',
        sessionImportOpen: 'Open imported conversation', sessionImportRetryOpen: 'Retry opening',
        sessionImportAlreadyImported: 'This native conversation is already mapped to a DSH session.',
        sessionImportLoadFailed: 'Unable to load {source} sessions. Refresh to retry.',
        sessionImportSourceIdentityMismatch: 'The {source} native session list could not be verified. Check the source connection and refresh.',
        sessionImportFailed: 'The session could not be imported. Check DSH sessions before retrying.',
        sessionImportStale: 'This native conversation no longer exists. Refresh the list.',
        sessionImportBusy: 'This conversation is still running. Stop it in the native client, then refresh.',
        sessionImportUncertain: 'The import outcome is unknown. Check the DSH session before retrying.',
        sessionImportUnavailable: 'Session import is unavailable for this source. Verify the connection and refresh.',
        sessionImportIdentityMismatch: 'The imported session identity could not be verified. Check DSH sessions before retrying.',
        usageNote: 'Local history only',
        usageToday: 'Today', usage7d: '7 days', usage30d: '30 days', usage90d: '90 days', usageAll: 'All time',
        usageRange: 'Range', usageHarness: 'Harness', usageModel: 'Model', usageProject: 'Project', usageDate: 'Day',
        usageAllHarnesses: 'All Harnesses', usageAllModels: 'All models', usageAllProjects: 'All projects',
        usageUnknownModel: 'Unknown model', usageUnknownProject: 'Unknown project', usageClearDate: 'Clear day',
        usageRequests: 'Requests', usageTokens: 'Total tokens', usageInput: 'Input excluding cache',
        usageOutput: 'Output', usageCache: 'Cache read + write', usageTrend: 'Usage trend',
        usageByHarness: 'By Harness', usageByModel: 'By model', usageByProject: 'By project',
        usageTimeOfDay: 'By time of day', usageTopSessions: 'Highest-usage sessions',
        usageSession: 'Session', usageLastActive: 'Last active', usageFirstActive: 'First active',
        usageCount: 'Requests', usageTokenCount: 'Tokens excluding cache', usageCacheCount: 'Cache tokens',
        usageLoadFailed: 'Usage statistics could not be loaded. Retry to check again.',
        usageSourceFailed: 'Some local usage sources could not be read:',
        usageReadProgress: 'Read {read} of {sources} local session sources.',
        usageEmpty: 'No recorded usage in this range.', usageNoRows: 'No records',
        usageLoading: 'Reading local usage history…', usageExportCsv: 'Export CSV',
        usageGranularityDay: 'Day', usageGranularityWeek: 'Week', usageGranularityMonth: 'Month',
        usageDateSelect: 'Select {date}', usageNoTitle: 'Untitled session', usageUnknownHarness: 'Unknown Harness',
        usageMore: 'Show {count} more', usageLess: 'Show fewer', usageWeekday: 'Weekday', usageHour: 'Hour',
        usageCsvFilename: 'dsh-usage-statistics.csv',
        settingsNote: 'Adjust connection settings only when needed. Advanced limits keep their current values by default.',
        groupSettings: 'Settings', groupOther: 'Other', configureConnection: 'Configure connection', connectionDetails: 'Connection details',
        informationFailed: 'Unable to load plugin information. Please retry.', retry: 'Retry',
        credentialStored: 'Credentials stored (validity not checked)', signedOut: 'No stored credentials', accountUnavailable: 'Account status unavailable', notChecked: 'Not checked',
        accountNote: 'Profile and wallet details are requested from DSH only while this page is open or when refreshed. Stored credentials do not establish token validity; usage is not requested.',
        accountProfile: 'Account profile', accountName: 'Name', accountContact: 'Contact', profileUnavailable: 'Profile unavailable', profileFailed: 'Profile could not be refreshed',
        accountBalance: 'Wallet balances', rechargeBalance: 'Recharge balance', bonusBalance: 'Bonus balance', noWallets: 'No wallet balances returned',
        balanceUnavailable: 'Balance unavailable', balanceFailed: 'Balance could not be refreshed', accountDetailsFailed: 'Unable to load account details. Please retry.',
        accountPartialFailure: 'DSH could not return some account details. Profile and wallets are checked separately; refresh to try again.',
        accountDetails: 'Account details', accountDetailsFeature: 'Account identity and balance', profileLoaded: 'Profile loaded', phaseActive: 'Account activity',
        relayTitle: 'Sub2API MCP', relayConnect: 'Authorize connection', relayRefresh: 'Refresh Sub2API account', relayDisconnect: 'Disconnect Sub2API',
        relayDisconnected: 'Not signed in', relayAuthorizing: 'Awaiting browser authorization', relayConnected: 'Connected', relayError: 'Connection error',
        relayFailed: 'Unable to read the relay account. Refresh to check its status.', relayUnknown: 'Request outcome unknown. Refresh to check status before another action.',
        relayBrowserFailed: 'Unable to open the authorization page. Disconnect this attempt before authorizing again.',
        relayOpenAuthorization: 'Open authorization page', relayOpenFailed: 'Automatic opening failed. Use the authorization link.',
        relayRecoverAuthorization: 'Get current authorization link', relayBusy: 'Authorization is busy. Refresh its status before trying again.',
        relayStale: 'Previously read details; not verified as current.', relayKeys: 'API key metadata', relayGroups: 'Available groups',
        relayUsername: 'Username', relayBalance: 'Balance (USD)', relayMaskedKey: 'Masked key', relayGroup: 'Group', relayPlatform: 'Platform',
        relayTruncated: 'Results truncated', relayComplete: 'All results returned', relayPaginationUnknown: 'Result completeness unknown', relayUpdated: 'Last read',
        relayDisconnectRequired: 'Disconnect the existing authorization before authorizing again.',
        relayDenied: 'Authorization was declined.', relayExpired: 'Authorization expired. Disconnect this attempt before authorizing again.', relayRevocationFailed: 'Local credentials were cleared, but server revocation was not confirmed. Open the Sub2API authorization list and revoke this grant manually.',
        relayRefreshRequired: 'Saved authorization needs a manual refresh.', relayRotationUnknown: 'Token refresh outcome unknown. Disconnect before authorizing again.',
        relayRevocationPending: 'Authorization revocation has not been confirmed. Retry disconnecting.', relayResourceChanged: 'The Sub2API server changed. Disconnect the old authorization, then connect again.',
        codexAccountNote: 'Authentication is managed by the original CLI; do not copy credentials. Codex authentication has not been checked.',
        loginPhase: 'Local login progress', phaseInitializing: 'Initializing', phaseWaiting: 'Waiting for browser', phaseExchanging: 'Exchanging authorization', phaseCommitting: 'Saving credentials', phaseSucceeded: 'Login flow completed (validity not checked)', phaseCancelled: 'Cancelled', phaseExpired: 'Expired', phaseFailed: 'Failed',
        productName:'Product name',copyrightOwner:'Copyright holder (own contributions)',developerName:'Developer / maintainer',publicEmail:'Contact email',copyrightNotice:'Copyright',installationGuide:'Manual installation guide',manualDesktopNote:'This product is distributed as a desktop app. Download it from the official website, then configure its CLI path.',manualHermesNote:'Hermes requires a Python environment and source setup. Follow the official installer, then configure its path here.',manualPlatformNote:'The current platform has no managed portable installation recipe. Use the official installation guide.',projectGithub:'Open project on GitHub',installationFolder:'Managed installation folder',automaticInstallNote:'Download and install into the plugin folder; original CLI login remains unchanged. Execution is pending your acceptance.',projectGithubNote:'The repository is currently private; sign in to an authorized GitHub account.',sourceProject:'Original GitHub repository',licenseTerms:'License and attribution',legalFiles:'Full terms: LICENSE, NOTICE, COPYRIGHT.md; third-party licenses apply separately.',releaseTarget:'Release target',windowsPending:'Windows preview: native acceptance pending. Host sandbox adapters require full enforcement by default; see WINDOWS.md for native ACL opt-in.',pluginName: 'Plugin', pluginVersion: 'Version', runtimeCompatibility: 'Compatible DSH range', implemented: 'Implemented', notMigrated: 'Not yet migrated',
        configurationFeature: 'Configuration', sessionRecords: 'Session records', remoteConnections: 'Remote connections', sessionImport: 'Session import', usageStatistics: 'Usage statistics', accountSignIn: 'Account sign-in',
        implementationNote: 'DeepSeek Harness workbench with modular adapters, connection management, and delegated CLI sessions.',
        close: 'Close', refresh: 'Refresh', loading: 'Loading…', failed: 'Unable to load delegation management. Please retry.',
        available: 'Launcher entry found', unavailable: 'Launcher entry unavailable',
        statusNote: 'Status checks only the launcher entry, not the complete command, account authentication, or model usage.',
        launcherNote: 'Edit the launcher first entry only, not a complete command. Existing argument tail is preserved.',
        reloadWarning: 'Saving pins the complete current configuration snapshot; future plugin default upgrades will not automatically override these settings. Saving closes idle native handles. The server rejects changes while tasks are running. Closing this window does not cancel an in-flight save; reopen and reload to verify its outcome.',
        confirmReload: 'I authorize closing idle native handles and reloading this configuration.', saveSettings: 'Save configuration', reloadSettings: 'Reload configuration',
        settingsFailed: 'Unable to load configuration. Reload to retry.', settingsApplied: 'Configuration applied.',
        conflict: 'Configuration changed elsewhere. Your draft is preserved. Reload configuration to obtain the new revision before saving again.',
        busy: 'Tasks are running. The server rejected this change; retry only after tasks finish.', settingsInvalid: 'The server rejected invalid configuration. Check the values.',
        settingsUnavailable: 'Configuration management is unavailable. Reload before trying again.', settingsUnknown: 'Save outcome is unknown. Do not resubmit; reload configuration to reconcile the effective values.',
        executable: 'Launcher first entry', approvalPolicy: 'Approval policy', limits: 'Effective limits',
        hostId: 'Host session', backendId: 'Backend', state: 'State', cwd: 'Working directory', permission: 'Permission',
        parentId: 'Parent session', attached: 'Attached', yes: 'Yes', no: 'No', empty: 'No sessions on this page.',
        previous: 'Previous', next: 'Next', total: 'Total', unknown: 'Unavailable',
      },
      zh: {
        diagnosticDetails: '展开详情', diagnosticAttention: '有待检查项', usagePartialStatus: '部分统计待核对', sessionImportCheckStatus: '来源待检查',
        consoleTitle: '鑫桥 · DSH 委派工作台', maximize: '最大化', restore: '还原', reset: '重置窗口', identity: '会话标识', session: '原生会话',
        ready: '就绪', idle: '空闲', running: '运行中', reserved: '已预留', unknownState: '未知', readOnly: '只读', workspaceWrite: '工作区可写', never: '无需审批',
        graceMs: '停止宽限时间（毫秒）', rpcTimeoutMs: '通信超时（毫秒）', maxFrameBytes: '单帧大小上限（字节）', stderrMaxBytes: '错误输出上限（字节）', maxTaskChars: '任务文本上限（字符）', maxResultChars: '结果分页上限（字符）', maxOutputChars: '工具输出上限（字符）', maxListItems: '每页记录上限', maxSessions: '会话数量上限', maxWaitMs: '等待时间上限（毫秒）', toolTimeoutMs: '工具超时（毫秒）',
        manage: '委派管理', overview: '总览', configuration: '接入配置', sessions: '会话诊断', accounts: '账号', about: '关于',
        connections: '连接', advanced: '高级设置', notConfigured: '未配置', unavailableFeature: '当前插件暂不支持',
        overviewNote: '由 DeepSeek Harness 协调工作，各个 CLI 保留自己的原生会话。',
        autoDownloadCli:'自动下载', cliEnvironment:'自动补齐 CLI 环境', cliEnvironmentNote:'勾选缺失的 CLI，自动下载并配置到插件专用目录。复用 DSH 运行环境，不覆盖系统安装、不代登录。下载可能占用较多空间，实际运行兼容性待你验收。', cliDownloadStart:'开始下载所选 CLI', cliDownloadSelect:'选择要下载的 CLI', cliDownloadNone:'当前平台没有可自动补齐的缺失 CLI。', cliDownloadStop:'完成当前项后停止', cliDownloadStopping:'当前项结束后停止，不会继续下载下一项…', cliDownloadDone:'下载队列已结束；登录与实际运行仍需你验收。', cliDownloadFailed:'队列因失败已停止。请先查看失败项再重试，不会自动重复下载。', cliDownloadStopped:'队列已停止，其余项目尚未下载。', cliDownloadRunning:'正在补齐所选 CLI 环境…', cliDownloadQueued:'尚未开始', cliDownloadInstalling:'正在下载并配置', cliDownloadInstalled:'已安装并配置（未检查登录）', cliDownloadSkipped:'已经检测到，跳过下载', cliDownloadUnknown:'结果未知，请先检查再重试', cliManualGuide:'安装指南',
        connectionsNote: '在这里检查本地 CLI 连接，在 DeepSeek Harness 对话中发起工作。',
        diagnostics: '诊断详情', hostRole: '主协调器', localOnly: '本地插件', nativeContinuity: '原生会话续聊',
        continuityNote: '后续消息沿用原生会话，执行结果由 DSH 主对话读取。',
        claudeNote: '尚未配置 Claude Code 接入，暂不可用于委派。',
        claude: 'Claude Code',
        claudeScope: '权限跟随当前 DSH 会话。支持文件工具和经审批的前台命令；后台命令、MCP、Chrome 与自定义 hooks 暂不开放。认证由原 CLI 管理，尚未检测有效性。',
        tasks: '委派任务', tasksNote: '显示各委派会话最近一次执行的实际状态；执行结束不代表产出已通过验收。',
        legacyTasksNote: '旧版原生会话诊断；当前委派任务元数据暂不可用。',
        openSession: '打开对话', openParent: '返回主对话', referenceTask: '引用到 DeepSeek', referenceDraft: '引用的子会话', referenceFailed: '未能打开任务引用，请先查看主对话草稿再重试。', openFailed: '无法打开此对话，请刷新后重试。',
        inheritedPermission: '跟随 DSH 会话', completed: '已完成', cancelled: '已取消', taskFailed: '执行失败',
        waitingApproval: '等待审批', waitingAnswer: '等待答复',
        tasksEmpty: '暂无委派任务记录。', compact: '紧凑窗口', expand: '标准窗口',
        viewConnections: '查看连接', viewTasks: '查看委派任务', overviewConnections: 'CLI 启动器检查',
        coordinatorStatus: 'DeepSeek Harness · 主协调器', taskHistoryMissing: '此对话的历史暂时不可读。',
        setup: '一键配置', installSetup: '安装并配置', checkConnections: '重新检测连接', connectionApplied: '连接已配置，并通过重载后的检查。',
        connectionFailed: '连接操作失败，请重新检测查看当前状态。', connectionUnknown: '操作结果尚未确定，请先重新检测核对，不要重复提交。',
        cliPlatformUnavailable:'此 CLI 暂无适合当前平台的自动安装方案，未下载安装包。', cliArchiveInvalid:'CLI 压缩包结构无效，或存在多个无法区分的程序入口。已停止安装，没有随意选取程序。',
        platformPackageMissing:'CLI 包已下载，但缺少适合当前平台的原生组件。请重试下载，或检查包管理器是否禁用了可选依赖。', installIncomplete:'CLI 下载包不完整，或可执行文件未能准备好。请重试安装；这不是账号登录失败。', installerMissing:'当前 DSH 缺少可用的 Node 或包管理器运行环境。请更新 DSH 运行时，或手动安装此 CLI。',
        connectionInstallFailed: 'CLI 命令或安装未成功。请检查官方下载安装来源的网络连接和磁盘空间，再重新检测。也可按安装指南自行安装后配置 CLI。', connectionCompatibility: '当前 Codex CLI 版本过低，不兼容受支持的 app-server 协议。请更新到 0.166.0 或更高版本后重新检测。',
        connectionNodeVersion: '所选 Node 运行时版本过低或无法识别。Claude Code 需要 Node 22 或更新版本。请更新 DSH 运行时，或安装官方原生 CLI 后重新检测。',
        connectionArchitecture: '支持原生 macOS arm64、Windows x64 / arm64；Windows 为待实机验收预览版，不支持 Intel / Rosetta macOS。',
        connectionWorking: '正在检测或配置连接…', configured: '已配置', found: '已发现 · 待配置', missing: '未安装', broken: '当前命令检测失败',
        verifyConnection: '重新验证', installReplace: '安装并替换当前 CLI', installUnavailable: '当前主机无法自动安装此 CLI，请查看其安装指南。', detectedHint: '已在本机发现。选择“一键配置”即可接入。',
        diagnosticNotFound: '在 PATH 和常见安装目录中没有找到受支持的 CLI。', diagnosticWrongCli: '发现的命令不是预期的 Harness CLI。', diagnosticUnsupportedVersion: '发现的 CLI 版本低于插件要求。', diagnosticUnsupportedArchitecture: '当前宿主架构不支持自动配置。', diagnosticProbeFailed: '无法检查 CLI，请查看可执行文件和权限。', diagnosticTimeout: 'CLI 未在检测时限内返回版本号。', diagnosticCommandFailed: 'CLI 版本检查执行失败。', diagnosticOther: '无法验证 CLI，请在连接详情中检查命令路径。',
        setupNote: '一键配置使用已安装的 CLI；自动安装从受支持的官方来源下载到插件存储。修改路径会重载闲置连接。',
        remoteNote: '远端 Harness 会话尚未接入。本页只保存 SSH 目标并检查远端 CLI 版本。',
        remoteOwnershipActive: '已生效', remoteOwnershipInactive: '已安装，当前版本由其他包负责', remoteOwnershipUnavailable: '未安装或不可用', remoteOwnershipLoading: '正在检查远程连接可用性…',
        remoteSessionNote: '远端 Harness 会话',
        remoteConnectionsFeature: 'SSH 连接管理与诊断',
        remoteWorkbench: '远端 Harness 工作台会话',
        edit: '编辑', remoteEmpty: '还没有 SSH 连接。',
        remoteConnectionName: '连接名称', remoteHost: 'SSH 主机或别名', remotePort: '端口',
        remoteIdentity: '私钥路径', remoteAdd: '添加 SSH 连接', remoteSave: '保存连接',
        remoteCancelEdit: '取消编辑', remoteCheck: '检查 SSH 与 CLI', remoteRemove: '移除',
        remoteUnchecked: '未检查', remoteReady: 'SSH 可连接', remoteFailed: '检查失败',
        remotePlatform: '系统', remoteNode: 'Node.js', remoteCodex: 'Codex CLI',
        remoteClaude: 'Claude Code', remoteAvailable: '已发现', remoteMissing: '未发现',
        remoteCheckTime: '上次检查', remoteAuthFailure: 'SSH 认证失败。',
        remoteHostKeyFailure: '主机密钥尚未信任，请先在 SSH 客户端核验。',
        remoteTimeout: 'SSH 检查超时。', remoteSshMissing: '找不到 OpenSSH。',
        remoteProbeFailure: 'SSH 检查失败，请检查连接后重试。',
        remoteInvalid: '请填写有效的连接名称、SSH 主机和可选私钥路径。',
        remoteDuplicate: '已存在同名连接。',
        remoteConflict: '连接列表已变化，请刷新后再编辑。',
        remoteStoreUnavailable: '远程连接存储不可用。',
        remoteRemoveConfirm: '移除这条已保存的 SSH 连接？不会修改远端文件或软件。',
        remoteUnknown: '操作结果未知。请先刷新连接列表再重试。',
        importNote: '将已有原生对话导入 DSH 会话列表。',
        sessionImportDescription: '将已有 {source} 对话导入 DSH。',
        sessionImportSource: '来源', sessionImportNoSources: '当前 Host 没有可用的原生会话导入来源。',
        sessionImportSourcesFailed: '导入来源不可用，请刷新重新检查。',
        sessionImportActivityUnknown: '活动状态未知', sessionImportActivityHint: '导入前请先在原生客户端关闭该对话，避免同时写入。',
        sessionImportPending: '另一个导入请求仍在处理，请等待其结果后再导入。',
        sessionImportRecorded: '该导入已有结果记录，请先核对 DSH 会话再导入。',
        sessionImportChanged: '原生对话已变化，请刷新并核对后再导入。',
        sessionImportReadFailed: '无法读取原生历史，请检查来源连接并刷新。',
        sessionImportConfiguration: '无法核实来源配置，请检查连接设置。',
        sessionImportPermission: '无法核实导入权限，请检查 DSH 会话策略。',
        sessionImportDurability: '导入存储不可用，重试前请先检查 DSH 会话。',
        sessionImportCancelled: '导入已取消，尚未预留 DSH 会话。',
        sessionImportInvalid: '导入请求被拒绝，请刷新来源列表。',
        sessionImportSearch: '搜索', sessionImportSearchPlaceholder: '标题、项目路径或会话 ID',
        sessionImportEmpty: '没有发现可导入的 {source} 会话。', sessionImportNoMatches: '没有匹配的 {source} 会话。',
        sessionImportUntitled: '未命名对话', sessionImportUpdatedAt: '更新时间', sessionImportIdentity: '会话 ID',
        sessionImportRunning: '运行中', sessionImportRunningHint: '原生对话正在运行，暂时不能导入。',
        sessionImportAction: '导入', sessionImporting: '正在导入…', sessionImportImported: '已导入到 DSH 会话列表。',
        sessionImportOpenFailed: '导入已成功，但暂时无法打开会话。',
        sessionImportOpen: '打开导入的对话', sessionImportRetryOpen: '重试打开',
        sessionImportAlreadyImported: '该原生对话已关联到 DSH 会话。',
        sessionImportLoadFailed: '无法读取 {source} 会话，请刷新重试。',
        sessionImportSourceIdentityMismatch: '无法核实 {source} 原生会话列表，请检查来源连接并刷新。',
        sessionImportFailed: '导入失败。重试前请先检查 DSH 会话列表。',
        sessionImportStale: '该原生对话已不存在，请刷新列表。',
        sessionImportBusy: '该对话仍在运行。请在原生客户端停止后刷新。',
        sessionImportUncertain: '导入结果未知。重试前请先检查 DSH 会话列表。',
        sessionImportUnavailable: '该来源的会话导入不可用，请检查连接并刷新。',
        sessionImportIdentityMismatch: '无法核实导入后的会话身份。重试前请先检查 DSH 会话列表。',
        usageNote: '仅本机历史',
        usageToday: '今天', usage7d: '近 7 天', usage30d: '近 30 天', usage90d: '近 90 天', usageAll: '全部',
        usageRange: '时间范围', usageHarness: 'Harness', usageModel: '模型', usageProject: '项目', usageDate: '日期',
        usageAllHarnesses: '全部 Harness', usageAllModels: '全部模型', usageAllProjects: '全部项目',
        usageUnknownModel: '未知模型', usageUnknownProject: '未知项目', usageClearDate: '清除日期',
        usageRequests: '请求数', usageTokens: 'Token 总量', usageInput: '非缓存输入', usageOutput: '输出',
        usageCache: '缓存读写', usageTrend: '用量趋势', usageByHarness: '按 Harness', usageByModel: '按模型',
        usageByProject: '按项目', usageTimeOfDay: '时段分布', usageTopSessions: '用量最高的会话',
        usageSession: '会话', usageLastActive: '最近活跃', usageFirstActive: '首次活跃',
        usageCount: '请求数', usageTokenCount: '非缓存 Token', usageCacheCount: '缓存 Token',
        usageLoadFailed: '无法读取用量统计，请重试。',
        usageSourceFailed: '部分本机用量来源读取失败：',
        usageReadProgress: '已读取 {read}/{sources} 个本机会话来源。',
        usageEmpty: '此时间范围内没有记录到用量。', usageNoRows: '暂无记录',
        usageLoading: '正在读取本机用量历史…', usageExportCsv: '导出 CSV',
        usageGranularityDay: '按日', usageGranularityWeek: '按周', usageGranularityMonth: '按月',
        usageDateSelect: '筛选 {date}', usageNoTitle: '未命名会话', usageUnknownHarness: '未知 Harness',
        usageMore: '显示另外 {count} 项', usageLess: '收起', usageWeekday: '星期', usageHour: '小时',
        usageCsvFilename: 'dsh-usage-statistics.csv',
        settingsNote: '需要时再调整连接设置，高级限制默认沿用当前值。',
        groupSettings: '设置', groupOther: '其他', configureConnection: '配置连接', connectionDetails: '连接详情',
        informationFailed: '无法加载账号与插件信息，请重试。', retry: '重试',
        credentialStored: '凭据已保存（未校验有效性）', signedOut: '未保存凭据', accountUnavailable: '账号状态不可用', notChecked: '未检测',
        accountNote: '仅在打开本页或手动刷新时，通过 DSH 查询账号资料和钱包。凭据已保存不代表令牌有效；不会请求用量。',
        accountProfile: '账号资料', accountName: '名称', accountContact: '联系方式', profileUnavailable: '资料不可用', profileFailed: '资料刷新失败',
        accountBalance: '钱包余额', rechargeBalance: '充值余额', bonusBalance: '赠金余额', noWallets: '未返回钱包余额',
        balanceUnavailable: '余额不可用', balanceFailed: '余额刷新失败', accountDetailsFailed: '账号详情加载失败，请重试。',
        accountPartialFailure: 'DSH 暂未返回部分账号信息。资料与钱包独立查询，可刷新重试。',
        accountDetails: '账号详情', accountDetailsFeature: '账号身份与余额', profileLoaded: '资料已加载', phaseActive: '账号状态',
        relayTitle: 'Sub2API MCP', relayConnect: '授权连接', relayRefresh: '刷新 Sub2API 账号', relayDisconnect: '断开 Sub2API',
        relayDisconnected: '未登录', relayAuthorizing: '等待浏览器授权', relayConnected: '已连接', relayError: '连接错误',
        relayFailed: '无法读取中转站账号，请刷新核对状态。', relayUnknown: '请求结果未知，请先刷新核对状态，再执行其他操作。',
        relayBrowserFailed: '无法打开授权页面，请断开本次尝试后重新授权。',
        relayOpenAuthorization: '打开授权页面', relayOpenFailed: '自动打开失败，请点击授权链接。',
        relayRecoverAuthorization: '获取当前授权链接', relayBusy: '授权正在处理中，请刷新状态后再试。',
        relayStale: '上次读取的资料，尚未核实为最新。', relayKeys: 'API Key 元数据', relayGroups: '可用分组',
        relayUsername: '用户名', relayBalance: '余额（USD）', relayMaskedKey: '脱敏密钥', relayGroup: '分组', relayPlatform: '平台',
        relayTruncated: '结果已截断', relayComplete: '已返回全部结果', relayPaginationUnknown: '结果完整性未知', relayUpdated: '上次读取',
        relayDisconnectRequired: '请先断开已有授权，再重新授权。',
        relayDenied: '授权已被拒绝。', relayExpired: '授权已过期，请断开本次尝试后重新授权。', relayRevocationFailed: '本地凭据已清理，服务器撤销未确认，请到 Sub2API 授权列表手动撤销',
        relayRefreshRequired: '已保存的授权需要手动刷新。', relayRotationUnknown: '令牌刷新结果未知，请先断开再重新授权。',
        relayRevocationPending: '授权撤销尚未确认，请重试断开', relayResourceChanged: 'Sub2API 服务器地址已改变，请先断开旧授权，再重新连接。',
        codexAccountNote: '认证由原 CLI 管理，不复制凭据。尚未检测 Codex 认证情况。',
        loginPhase: '本地登录进度', phaseInitializing: '正在初始化', phaseWaiting: '等待浏览器授权', phaseExchanging: '正在交换授权', phaseCommitting: '正在保存凭据', phaseSucceeded: '登录流程已完成（未校验有效性）', phaseCancelled: '已取消', phaseExpired: '已过期', phaseFailed: '流程失败',
        productName:'产品名称',copyrightOwner:'版权主体（原创及有权修改部分）',developerName:'开发者／维护者',publicEmail:'公开邮箱',copyrightNotice:'版权声明',installationGuide:'手动安装指南',manualDesktopNote:'此产品通过桌面安装程序分发。请从官网下载安装，再在这里配置它提供的 CLI 路径。',manualHermesNote:'Hermes 需要 Python 环境和源码初始化，目前请按官方安装流程安装后在这里配置路径。',manualPlatformNote:'当前平台暂没有可托管的便携安装方案，请按官方安装指南操作。',projectGithub:'打开项目 GitHub',installationFolder:'插件专用安装目录',automaticInstallNote:'自动下载并安装到插件专用目录，不覆盖系统中的 CLI；登录沿用 CLI 原有流程，实际运行待你验收。',projectGithubNote:'仓库目前为私有，需登录有权限的 GitHub 账号。',sourceProject:'原始 GitHub 仓库（scxai-top）',licenseTerms:'许可与署名',legalFiles:'完整条款见安装包内 LICENSE、NOTICE、COPYRIGHT.md；第三方内容按各自许可执行。',releaseTarget:'发行平台',windowsPending:'Windows 预览版，待实机验收。宿主沙箱适配器默认要求完整约束；原生 ACL 手动开启方式和限制见 WINDOWS.md。',pluginName: '插件', pluginVersion: '版本', runtimeCompatibility: '兼容 DSH 范围', implemented: '已实现', notMigrated: '尚未迁移',
        configurationFeature: '接入配置', sessionRecords: '运行记录', remoteConnections: '远程连接', sessionImport: '会话导入', usageStatistics: '用量统计', accountSignIn: '账号登录',
        implementationNote: 'DeepSeek Harness 工作台，提供模块化适配器、连接管理和委派 CLI 会话。',
        close: '关闭', refresh: '刷新', loading: '加载中…', failed: '无法加载委派管理，请重试。',
        available: '启动器首项存在', unavailable: '启动器首项不可用',
        statusNote: '仅检查启动器入口首项，不校验完整命令、账号认证或模型用量。',
        launcherNote: '仅修改启动器首项，不是完整命令编辑器；原有参数尾部会保留。',
        reloadWarning: '保存会固定当前完整配置快照；后续插件升级的默认值不会自动覆盖这些配置。保存会关闭闲置的原生（native）句柄。正在运行任务时服务器会拒绝修改。关闭窗口不会撤销已发出的保存请求；请重新打开并载入配置核对结果。',
        confirmReload: '我授权关闭闲置原生句柄并重新载入配置', saveSettings: '保存配置', reloadSettings: '重新载入配置',
        settingsFailed: '配置加载失败，请重新载入重试。', settingsApplied: '配置已应用。',
        conflict: '配置已被其他操作修改，当前草稿保留。请重新载入配置取得新版本后再编辑保存，不会自动重试。',
        busy: '有任务正在运行，服务器已拒绝修改，请在任务结束后重试。', settingsInvalid: '服务器拒绝了无效配置，请检查输入值。',
        settingsUnavailable: '配置管理暂不可用，请重新载入后再尝试。', settingsUnknown: '保存结果未知，请勿重复提交；请重新载入配置核对实际生效值。',
        executable: '启动器首项', approvalPolicy: '审批策略', limits: '生效限制',
        hostId: '宿主会话', backendId: '后端', state: '状态', cwd: '工作目录', permission: '权限',
        parentId: '父会话', attached: '已接入', yes: '是', no: '否', empty: '本页暂无运行记录。',
        previous: '上一页', next: '下一页', total: '总数', unknown: '不可用',
      },
    };
    Object.assign(dictionaries.en, {
      configuration: 'General', updates: 'Updates', mainGroup: 'Main', moreGroup: 'More',
      emptyConnections: 'No CLI connections', details: 'Connection details', officialWebsite: 'Installation guide',
      updateCli: 'Update CLI', targetVersion: 'Tested baseline', installationKind: 'Installation',
      authentication: 'Authentication', notChecked: 'Not checked', managed: 'Managed', external: 'External', none: 'Not installed',
      notImplemented: 'Adapter not implemented', dependencyMissing: 'Required dependency unavailable', configuredState: 'Configured · authentication not checked',
      launcher: 'Launcher executable', cliEntry: 'CLI entry', completeArgv: 'Complete argv (JSON)', entryIndex: 'CLI entry index',
      launchMode: 'Edit', saveLaunch: 'Save path', resetLaunch: 'Restore automatic discovery', invalidLaunch: 'Enter a valid path or argv and CLI entry index.',
      moveMain: 'Move to Main', moveMore: 'Move to More', moveUp: 'Move up', moveDown: 'Move down', resetOrder: 'Reset order',
      dragConnection: 'Drag to reorder', firstConnection: 'Already first in this group', lastConnection: 'Already last in this group',
      confirmPath: 'Apply path change', cancelPath: 'Cancel', pathImpact: 'This path change reloads idle CLI connections. Running requests are protected; if a CLI is busy, the change will be refused.',
      unchangedPath: 'Path is unchanged', preferencesUnavailable: 'Path settings are unavailable. Check connections to retry.',
      copyCommand: 'Copy command', commandCopied: 'Command copied', commandCopyFailed: 'Unable to copy. Select the command and copy it.',
      installingCli: 'Installing CLI…', updatingCli: 'Updating CLI…', verifyingCli: 'Checking installed CLI…',
      retryInstall: 'Retry installation', retryUpdate: 'Retry update',
      checkUpdates: 'Check for updates', updatesChecked: 'Version check complete.', latestVersion: 'Latest in this channel',
      versionUnchecked: 'Latest version not checked', versionFailed: 'Latest version check failed. Try again.',
      upToDate: 'Up to date', updateAvailable: 'Update available', externalUpdate: 'Update this external installation using its installation guide.',
      phaseChecking: 'Checking official version…', phaseDownloading: 'Downloading CLI…',
      phaseVerifying: 'Verifying CLI…', phaseConfiguring: 'Configuring installed CLI…',
      downloadFailed: 'The official download failed. Check the connection and retry.',
      checksumFailed: 'The downloaded CLI failed checksum verification. It was not applied. Retry the download.',
      installVersionFailed: 'The installed CLI did not match the requested version. It was not applied.',
      firstPage: 'Already on the first page', lastPage: 'No next page', saveSettingsHint: 'Change valid values and allow reloading before saving.',
      generalPending: 'Line wrapping, idle release and loaded-handle controls are not available yet.',
      updatesPending: 'Plugin update checks and installation are not available yet.',
      preferenceApplied: 'Preferences saved. Connection check complete.',
      orderApplied: 'Display order saved.',
    });
    Object.assign(dictionaries.zh, {
      configuration: '通用', updates: '更新', mainGroup: '主要', moreGroup: '更多',
      emptyConnections: '暂无 CLI 连接', details: '连接详情', officialWebsite: '安装指南',
      updateCli: '更新 CLI', targetVersion: '已验证兼容基线', installationKind: '安装来源',
      authentication: '认证', notChecked: '尚未检测', managed: '插件管理', external: '外部安装', none: '未安装',
      notImplemented: '适配器尚未实现', dependencyMissing: '所需依赖不可用', configuredState: '已配置 · 认证尚未检测',
      launcher: '启动器可执行文件', cliEntry: 'CLI 入口', completeArgv: '完整 argv（JSON）', entryIndex: 'CLI 入口索引',
      launchMode: '编辑项', saveLaunch: '保存路径', resetLaunch: '恢复自动发现', invalidLaunch: '请输入有效路径，或完整 argv 与 CLI 入口索引。',
      moveMain: '移到主要', moveMore: '移到更多', moveUp: '上移', moveDown: '下移', resetOrder: '恢复默认排序',
      dragConnection: '拖动以排序', firstConnection: '已是本组第一项', lastConnection: '已是本组最后一项',
      confirmPath: '确认应用路径', cancelPath: '取消', pathImpact: '此次路径修改将重载闲置 CLI 连接。运行中的请求受保护；CLI 忙碌时会拒绝修改。',
      unchangedPath: '路径未修改', preferencesUnavailable: '无法读取路径设置，请检测连接后重试。',
      copyCommand: '复制命令', commandCopied: '命令已复制', commandCopyFailed: '复制失败，请选中命令手动复制。',
      installingCli: '正在安装 CLI…', updatingCli: '正在更新 CLI…', verifyingCli: '正在检查安装的 CLI…',
      retryInstall: '重试安装', retryUpdate: '重试更新',
      checkUpdates: '检查更新', updatesChecked: '版本检查完成。', latestVersion: '当前频道最新版本',
      versionUnchecked: '尚未检查最新版本', versionFailed: '最新版本检查失败，请重试。',
      upToDate: '已是最新版本', updateAvailable: '有可用更新', externalUpdate: '请按安装指南更新此外部安装。',
      phaseChecking: '正在检查官方版本…', phaseDownloading: '正在下载 CLI…',
      phaseVerifying: '正在验证 CLI…', phaseConfiguring: '正在配置已安装 CLI…',
      downloadFailed: '官方下载失败，请检查网络连接后重试。',
      checksumFailed: '下载的 CLI 校验和不匹配，未应用。请重新下载。',
      installVersionFailed: '安装的 CLI 与请求版本不符，未应用。',
      firstPage: '已是第一页', lastPage: '没有下一页', saveSettingsHint: '请修改有效参数并同意重载后保存。',
      generalPending: '换行、闲置释放和已加载句柄管理尚未接入。',
      updatesPending: '插件更新检查与安装尚未接入。',
      preferenceApplied: '偏好已保存，连接检测已完成。',
      orderApplied: '显示顺序已保存。',
    });
    Object.assign(dictionaries.en, {
      idleRelease: 'Release idle CLI handles', idleMinutes: 'Idle timeout (minutes)', saveGeneral: 'Save preferences',
      idleScope: 'Owned external CLI handles', loadedSessions: 'Loaded sessions', inactiveMinutes: 'Idle (minutes)',
      releaseReason: 'Release eligibility', reasoningWrap: 'Wrap reasoning transcript',
      wrapUnavailable: 'DSH does not expose a supported reasoning-wrap control.',
      generalUnavailable: 'General preferences are unavailable from this Host.',
      generalFailed: 'Preferences could not be saved. The saved values are unchanged.',
      generalUnknown: 'Save outcome unknown. Refresh preferences before retrying.',
      generalApplied: 'Preferences saved.', generalConflict: 'Preferences changed. Refresh before saving.',
      idleInvalid: 'Enter a whole number from 5 to 1440 minutes.', loadedFailed: 'Loaded sessions could not be read.',
      loadedEmpty: 'No loaded sessions.', generalWorking: 'Saving preferences…',
      generalUnchanged: 'Preferences are unchanged.', loadedUnavailable: 'Loaded-session snapshots are unavailable from this Host.',
      plugins: 'Plugin management', pluginsNote: 'Manage installed Suite extensions and inspect which components are active in the current Host runtime.', pluginPackage: 'Package', pluginVersion: 'Version', pluginInstallNote: 'Install new extensions through a Suite package. This panel controls enablement and lifecycle state after installation.', pluginUpload: 'Upload plugin package', pluginUploadHint: 'Select a .tgz or .tar.gz package. The Host verifies its manifest and checksum before saving it locally. Restart is required before the new package can run.', pluginUploadWorking: 'Uploading and verifying plugin package…', pluginUploadRestart: 'Plugin package installed. Restart the Host before using it.', pluginUploadFailed: 'Plugin package could not be installed.', pluginUploadTooLarge: 'The plugin package is too large.', pluginUploadInvalid: 'The plugin package is invalid or failed verification.', pluginUploadConflict: 'This plugin version is already stored with different archive contents.', pluginUploadDowngrade: 'An older plugin version cannot replace the installed version.',
      pluginMarketplace: 'Marketplace', pluginInstalledList: 'Installed', pluginViews: 'Plugin views', pluginMarketplaceNote: 'Browse trusted plugin releases and install them into this DeepSeek Profile.', pluginMarketplaceHint: 'The marketplace only downloads entries from a configured trusted catalog. Local archives remain available from Installed.', pluginMarketplaceRefresh: 'Refresh catalog', pluginMarketplaceSourceReady: 'Trusted catalog available', pluginMarketplaceSourceMissing: 'No trusted marketplace catalog is configured.', pluginMarketplaceEmpty: 'No published plugins', pluginMarketplaceEmptyNote: 'Add a trusted catalog source to publish downloadable plugins here, or use Upload plugin package for a local archive.', pluginMarketplaceAvailable: 'Available', pluginMarketplacePending: 'Listing only', pluginMarketplaceInstalled: 'Installed', pluginMarketplaceInstall: 'Install', pluginMarketplaceUpdate: 'Update', pluginMarketplaceRepository: 'Repository', pluginMarketplaceUnavailable: 'Plugin marketplace is unavailable from this Host.', pluginMarketplaceInvalid: 'The marketplace catalog or archive failed validation.', pluginMarketplaceNotFound: 'This marketplace release is no longer available.', pluginMarketplaceNotInstallable: 'This listing does not have a downloadable archive.', pluginMarketplaceActionFailed: 'The marketplace action failed. Refresh before trying again.', pluginCompatibility: 'DSH compatibility', pluginInstalledVersion: 'Installed version', pluginArchiveSize: 'Archive size',
      pluginEnabled: 'Enabled', pluginDisabled: 'Disabled', pluginRunning: 'Running in Host', pluginNotRunning: 'Not running in Host', pluginReloadMode: 'Reload mode', pluginRoutes: 'Routes', pluginCapabilities: 'Capabilities', pluginEnable: 'Enable', pluginDisable: 'Disable', pluginRemove: 'Remove record', pluginRemoveConfirm: 'Remove this plugin record from the local Suite state?', pluginDiagnostics: 'Diagnostics', pluginNoPlugins: 'No installed or registered extensions.', pluginManagementUnavailable: 'Plugin management is unavailable from this Host.', pluginActionFailed: 'Plugin state could not be saved. Refresh before trying again.', pluginHotReload: 'Hot reload', pluginRestartRequired: 'Restart required',
      pluginLocalAhead:'This local build is ahead of the latest GitHub release.',githubRepository:'Open original GitHub project',githubReleases:'Open GitHub releases',githubUpdateSource:'Updates come from scxai-top/deepseek-harness-delegation. Check for a release, then install the package matching this computer. Restart DSH to activate it.',githubAuthRequired:'This repository is private or GitHub login has expired. Install GitHub CLI (gh), run gh auth login -h github.com with an account that can access this repository, then retry. Do not paste tokens into the chat.',githubAccessDenied:'GitHub access was denied or the API rate limit was reached. Check repository access and retry later.',githubPlatformMissing:'The latest release has no package for this computer. Open releases to check supported platforms.',githubNetwork:'Unable to reach GitHub. Check your network or proxy and retry.',pluginCurrent: 'Running plugin version', pluginLatest: 'Latest plugin version', pluginCheck: 'Check plugin updates',
      pluginInstalled: 'Confirmed installed version', pluginRuntimeReload: 'Plugin installed. Reload the Host runtime before another installation.',
      pluginReconciliation: 'Installation outcome is unresolved. Host reconciliation is required before another installation.',
      pluginInstall: 'Install plugin update', pluginCancel: 'Cancel update', pluginNotes: 'Release notes',
      pluginUnavailable: 'Plugin updates are unavailable from this Host.', pluginUnknown: 'Update outcome unknown. Refresh status before retrying.',
      pluginSourceMissing: 'No trusted plugin release channel is configured.',
      pluginInstallerMissing: 'This Host cannot install plugin updates.',
      pluginHmrUnsupported: 'This Host does not support replacing the plugin through hot module reload (HMR).',
      pluginUnchecked: 'Plugin version has not been checked.', pluginAvailable: 'Plugin update available.',
      pluginCurrentConfirmed: 'The installed plugin is current.', pluginFailed: 'Plugin update request failed.',
      pluginBusy: 'A plugin update operation is already active.', pluginTooLate: 'Installation has started; cancellation is no longer available.',
      pluginRestart: 'Update installed. Host restart required.', pluginSucceeded: 'Plugin update completed.',
      pluginCancelled: 'Plugin update cancelled.', pluginChecking: 'Checking plugin releases…',
      pluginDownloading: 'Downloading plugin…', pluginVerifying: 'Verifying plugin…', pluginPreparing: 'Preparing plugin update…',
      pluginInstalling: 'Installing plugin…', pluginConflict: 'Update status changed. Refresh before retrying.',
      pluginTimeout: 'Plugin update request timed out.', pluginInvalidRelease: 'The release could not be verified.',
      reasonNone: 'Eligible', reasonDisabled: 'Idle release disabled', reasonTimeout: 'Idle timeout not reached',
      reasonOperation: 'Operation in progress', reasonInbox: 'Pending input', reasonBackground: 'Background work',
      reasonIdentity: 'Ownership not verified', reasonPersistence: 'Durability unavailable', reasonSubagent: 'Subagent active',
      reasonUnsupported: 'Release unsupported', reasonCloseFailed: 'Previous release failed',
      loadedBusy: 'Busy', loadedBlocked: 'Blocked', loadedClosing: 'Closing',
      usageExcludedMirrors: 'Excluded DSH mirrors', usageCoverageUnknown: 'Source coverage unknown',
      usageSourceIncomplete: 'Source reads incomplete; totals cover only the history read.',
      usageKnownSubtotal: 'Known subtotal', usageUnmetered: 'Unmetered requests', usagePartialInput: 'Partial-input requests',
      usageTokenComplete: 'Token counts complete', usageTokenPartial: 'Token counts incomplete',
      usageCacheComplete: 'Cache counts complete', usageCachePartial: 'Cache counts incomplete',
      usageChartUnknown: 'Some chart totals are unknown.', usageCost: 'Cost summary', usageCostColumn: 'Cost / coverage',
      usageCostEmpty: 'No observed costs', usageCostUnknown: 'Unknown cost', usageCostPartial: 'Partial cost',
      usageCostComplete: 'Complete observed cost', usageCostMixed: 'Multiple currencies', usageCostOverflow: 'Cost overflow',
      usageCostAmount: 'Complete observed amount', usageCostKnown: 'Priced requests', usageCostUnknownRequests: 'Unpriced requests',
      usageReported: 'Reported requests', usageEstimated: 'Estimated requests', usageEstimatesNote: 'Includes estimates; not a bill.',
      usageCostSubtotals: 'Known cost subtotals', usageCostSources: 'Cost sources', usageCostTruncated: 'Further cost sources omitted',
      usagePricingMissing: 'Cost source unconfigured', usagePricingFailures: 'Cost-source failures',
      usageCurrency: 'Currency', usageAmount: 'Amount', usageReportedSource: 'Reported', usageEstimatedSource: 'Estimated',
      usageEffectiveFrom: 'Effective from', usageEffectiveBefore: 'Before (exclusive)', usageEffectiveOpen: 'No end date',
      usageUnitTokens: 'Token unit', usageExportCostCsv: 'Export cost CSV',
    });
    Object.assign(dictionaries.zh, {
      idleRelease: '释放闲置 CLI 句柄', idleMinutes: '闲置时限（分钟）', saveGeneral: '保存偏好',
      idleScope: '本插件拥有的外部 CLI 句柄', loadedSessions: '已加载会话', inactiveMinutes: '闲置（分钟）',
      releaseReason: '释放条件', reasoningWrap: '推理正文自动换行', wrapUnavailable: 'DSH 尚未提供受支持的推理换行控件。',
      generalUnavailable: '当前宿主暂不能提供通用偏好。',
      generalFailed: '偏好保存失败，已保存的值保持不变。', generalUnknown: '保存结果未知，请刷新偏好核对后再操作。',
      generalApplied: '偏好已保存。', generalConflict: '偏好已变化，请刷新后保存。',
      idleInvalid: '请输入 5–1440 分钟之间的整数。', loadedFailed: '无法读取已加载会话。', loadedEmpty: '没有已加载会话。',
      generalWorking: '正在保存偏好…', plugins: '插件管理', pluginsNote: '管理已安装的 Suite 扩展，并查看当前 Host 运行时已经启用的组件。', pluginInstallNote: '新增扩展通过 Suite 归档安装。本页负责安装后的启用状态和生命周期状态。', pluginUpload: '上传插件归档', pluginUploadHint: '选择 .tgz 或 .tar.gz 归档。宿主会先校验 Manifest 和校验和，再保存到本地。新插件需要重启宿主后才能运行。', pluginUploadWorking: '正在上传并验证插件归档…', pluginUploadRestart: '插件归档已安装。请重启宿主后使用。', pluginUploadFailed: '插件归档安装失败。', pluginUploadTooLarge: '插件归档超过大小限制。', pluginUploadInvalid: '插件归档无效或校验未通过。', pluginUploadConflict: '这个插件版本已经存在，但归档内容不同。', pluginUploadDowngrade: '不能用更旧版本替换当前已安装版本。',
      pluginMarketplace: '插件市场', pluginInstalledList: '已安装', pluginViews: '插件视图', pluginMarketplaceNote: '浏览可信插件发行版本，并把插件安装到当前 DeepSeek Profile。', pluginMarketplaceHint: '市场只会从已配置的可信目录下载插件。上传的本地归档仍可在“已安装”中管理。', pluginMarketplaceRefresh: '刷新目录', pluginMarketplaceSourceReady: '可信目录已连接', pluginMarketplaceSourceMissing: '尚未配置可信的插件市场目录。', pluginMarketplaceEmpty: '暂无已发布插件', pluginMarketplaceEmptyNote: '配置可信目录后，这里会显示可下载插件。也可以切换到“已安装”上传本地归档。', pluginMarketplaceAvailable: '可安装', pluginMarketplacePending: '仅展示', pluginMarketplaceInstalled: '已安装', pluginMarketplaceInstall: '安装', pluginMarketplaceUpdate: '更新', pluginMarketplaceRepository: '项目地址', pluginMarketplaceUnavailable: '当前 Host 无法提供插件市场。', pluginMarketplaceInvalid: '插件市场目录或归档校验失败。', pluginMarketplaceNotFound: '这个插件发行版本已经不可用。', pluginMarketplaceNotInstallable: '这个条目没有可下载的归档。', pluginMarketplaceActionFailed: '市场操作失败，请刷新后重试。', pluginCompatibility: 'DSH 兼容范围', pluginInstalledVersion: '已安装版本', pluginArchiveSize: '归档大小',
      pluginEnabled: '已启用', pluginDisabled: '已停用', pluginRunning: '已在 Host 中运行', pluginNotRunning: '当前未运行', pluginReloadMode: '重载方式', pluginRoutes: '路由', pluginCapabilities: '能力', pluginEnable: '启用', pluginDisable: '停用', pluginRemove: '移除记录', pluginRemoveConfirm: '确定从本地 Suite 状态中移除这个插件记录吗？', pluginDiagnostics: '诊断', pluginNoPlugins: '当前没有已安装或已注册的扩展。', pluginManagementUnavailable: '当前 Host 无法提供插件管理。', pluginActionFailed: '插件状态保存失败，请刷新后重试。', pluginHotReload: '热重载', pluginRestartRequired: '需要重启',
      pluginCurrent: '运行中插件版本', pluginLatest: '最新插件版本',
      pluginInstalled: '已确认安装版本', pluginRuntimeReload: '插件已安装，再次安装前需要重新加载宿主运行时。',
      pluginReconciliation: '安装结果尚未确认，宿主核对之前无法再次安装。',
      generalUnchanged: '偏好未修改。', loadedUnavailable: '当前宿主不能提供已加载会话快照。',
      pluginCheck: '检查插件更新', pluginInstall: '安装插件更新', pluginCancel: '取消更新', pluginNotes: '发行说明',
      pluginUnavailable: '当前宿主暂不能提供插件更新。', pluginUnknown: '更新结果未知，请刷新状态核对后再操作。',
      pluginLocalAhead:'本机为较新的本地版本，GitHub 发行版较旧。',githubRepository:'打开原始 GitHub 项目',githubReleases:'打开 GitHub 发行页',githubUpdateSource:'更新来源：scxai-top/deepseek-harness-delegation。先检查新版，再安装适合本机的平台包，重启 DSH 后生效。',githubAuthRequired:'仓库为私有或 GitHub 登录已失效。请安装 GitHub CLI（gh），在本机运行 gh auth login -h github.com，使用有仓库访问权限的账号授权后重试。不要把令牌发到聊天里。',githubAccessDenied:'GitHub 拒绝访问或 API 请求已达限额，请确认仓库访问权限后稍后重试。',githubPlatformMissing:'最新发行版没有适合当前电脑的安装包，请打开发行页查看支持平台。',githubNetwork:'暂时无法连接 GitHub，请检查网络或代理后重试。',
      pluginSourceMissing: '尚未配置可信的插件发行渠道。', pluginInstallerMissing: '当前宿主不支持安装插件更新。',
      pluginHmrUnsupported: '当前宿主不支持通过热模块重载（HMR）替换插件。',
      pluginUnchecked: '尚未检查插件版本。', pluginAvailable: '有可用的插件更新。', pluginCurrentConfirmed: '已安装插件为最新版本。',
      pluginFailed: '插件更新请求失败。', pluginBusy: '已有插件更新操作正在进行。',
      pluginTooLate: '安装已经开始，无法再取消。', pluginRestart: '更新已安装，需要重启宿主。',
      pluginSucceeded: '插件更新已完成。', pluginCancelled: '插件更新已取消。', pluginChecking: '正在检查插件版本…',
      pluginDownloading: '正在下载插件…', pluginVerifying: '正在验证插件…', pluginPreparing: '正在准备插件更新…',
      pluginInstalling: '正在安装插件…', pluginConflict: '更新状态已变化，请刷新后再操作。',
      pluginTimeout: '插件更新请求超时。', pluginInvalidRelease: '无法验证此发行版本。',
      reasonNone: '符合释放条件', reasonDisabled: '未启用闲置释放', reasonTimeout: '未达到闲置时限',
      reasonOperation: '操作进行中', reasonInbox: '有待处理输入', reasonBackground: '后台工作进行中',
      reasonIdentity: '归属尚未核实', reasonPersistence: '持久化不可用', reasonSubagent: '子代理运行中',
      reasonUnsupported: '不支持释放', reasonCloseFailed: '上次释放失败',
      loadedBusy: '忙碌', loadedBlocked: '受阻', loadedClosing: '正在关闭',
      usageExcludedMirrors: '已排除的 DSH 镜像', usageCoverageUnknown: '来源覆盖范围未知',
      usageSourceIncomplete: '来源读取不完整，汇总仅覆盖已读取历史。',
      usageKnownSubtotal: '已知小计', usageUnmetered: '未计量请求', usagePartialInput: '部分输入请求',
      usageTokenComplete: 'Token 计数完整', usageTokenPartial: 'Token 计数不完整',
      usageCacheComplete: '缓存计数完整', usageCachePartial: '缓存计数不完整',
      usageChartUnknown: '部分图表汇总未知。', usageCost: '费用汇总', usageCostColumn: '费用／覆盖',
      usageCostEmpty: '没有已观察费用', usageCostUnknown: '费用未知', usageCostPartial: '部分费用',
      usageCostComplete: '已观察费用完整', usageCostMixed: '多币种', usageCostOverflow: '费用超出数值范围',
      usageCostAmount: '已观察完整金额', usageCostKnown: '有价格请求', usageCostUnknownRequests: '无价格请求',
      usageReported: '报告费用请求', usageEstimated: '估算费用请求', usageEstimatesNote: '含估算费用，不是账单。',
      usageCostSubtotals: '已知费用小计', usageCostSources: '费用来源', usageCostTruncated: '另有费用来源未列出',
      usagePricingMissing: '未配置费用来源', usagePricingFailures: '费用来源失败数',
      usageCurrency: '币种', usageAmount: '金额', usageReportedSource: '报告值', usageEstimatedSource: '估算值',
      usageEffectiveFrom: '生效起点', usageEffectiveBefore: '失效前（不含）', usageEffectiveOpen: '无截止日期',
      usageUnitTokens: 'Token 单位', usageExportCostCsv: '导出费用 CSV',
    });
    const ownerRevision = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
    const releaseReasons = ['none', 'disabled', 'timeout', 'operation', 'inbox', 'background', 'identity', 'persistence', 'subagent', 'unsupported', 'close-failed'];
    const releaseReasonKey = reason => `reason${reason.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join('')}`;
    const validGeneral = value => value?.contractVersion === '2.0.0' && ownerRevision(value.revision) && value.reloadImpact === 'none'
      && typeof value.settings?.idleRelease?.enabled === 'boolean'
      && Number.isInteger(value.settings.idleRelease.timeoutMinutes) && value.settings.idleRelease.timeoutMinutes >= 5 && value.settings.idleRelease.timeoutMinutes <= 1440
      && ['idleRelease', 'loadedSessions', 'reasoningSoftWrap'].every(key => typeof value.capabilities?.[key]?.available === 'boolean');
    const validLoadedSessions = value => Array.isArray(value?.items) && value.items.length <= 50
      && Number.isSafeInteger(value.total) && value.total >= value.items.length
      && Number.isSafeInteger(value.offset) && value.offset >= 0 && value.limit === 50
      && value.items.every(row => typeof row?.sessionId === 'string' && typeof row.harnessId === 'string'
        && ['idle', 'running', 'busy', 'blocked', 'closing', 'failed'].includes(row.state)
        && (row.lastActivityAt === null || Number.isSafeInteger(row.lastActivityAt))
        && (row.inactiveMs === null || Number.isSafeInteger(row.inactiveMs) && row.inactiveMs >= 0) && releaseReasons.includes(row.reason));
    const updatePhases = ['checking', 'downloading', 'verifying', 'preparing', 'installing', 'succeeded', 'restart-required', 'failed', 'cancelled'];
    const updatePending = value => value && !['succeeded', 'restart-required', 'failed', 'cancelled'].includes(value.phase);
    const validPluginUpdates = value => value?.contractVersion === '2.0.0' && ownerRevision(value.revision)
      && typeof value.currentVersion === 'string' && typeof value.updateAvailable === 'boolean'
      && ['check', 'install'].every(key => typeof value.capabilities?.[key]?.available === 'boolean')
      && (value.latest === null || typeof value.latest?.version === 'string' && (value.latest.releaseNotes === null || typeof value.latest.releaseNotes === 'string'))
      && (value.checkedAt === null || Number.isSafeInteger(value.checkedAt))
      && (value.installation == null || typeof value.installation.version === 'string'
        && ['applied', 'restart-required'].includes(value.installation.application)
        && Number.isSafeInteger(value.installation.appliedAt) && value.installation.appliedAt >= 0)
      && (value.operation === null || typeof value.operation?.id === 'string' && ['check', 'start'].includes(value.operation.action)
        && updatePhases.includes(value.operation.phase) && Number.isSafeInteger(value.operation.startedAt) && Number.isSafeInteger(value.operation.updatedAt));
    const validPluginManagement = value => value && typeof value === 'object' && !Array.isArray(value)
      && Array.isArray(value.plugins) && value.plugins.length <= 100
      && value.plugins.every(item => item && typeof item === 'object' && typeof item.id === 'string' && item.id.length <= 64
        && typeof item.enabled === 'boolean' && typeof item.installed === 'boolean' && typeof item.version === 'string'
        && item.manifest && typeof item.manifest === 'object' && typeof item.manifest.displayName === 'string'
        && typeof item.manifest.packageName === 'string' && typeof item.manifest.version === 'string')
      && Array.isArray(value.registered) && value.registered.length <= 100
      && value.registered.every(item => item && typeof item === 'object' && item.manifest && typeof item.manifest.id === 'string')
      && Array.isArray(value.diagnostics) && value.diagnostics.length <= 100;
    const validPluginMarketplace = value => value && typeof value === 'object' && !Array.isArray(value)
      && value.contractVersion === '1.0.0'
      && value.source && typeof value.source === 'object' && typeof value.source.configured === 'boolean'
      && (value.source.lastSyncedAt === null || typeof value.source.lastSyncedAt === 'string')
      && Array.isArray(value.items) && value.items.length <= 500
      && value.items.every(item => item && typeof item === 'object' && typeof item.id === 'string' && item.id.length <= 64
        && typeof item.displayName === 'string' && typeof item.description === 'string' && typeof item.version === 'string'
        && typeof item.publisher === 'string' && typeof item.category === 'string' && typeof item.installed === 'boolean'
        && typeof item.enabled === 'boolean' && (item.installedVersion === null || typeof item.installedVersion === 'string')
        && typeof item.updateAvailable === 'boolean'
        && (item.archive === null || item.archive && Number.isSafeInteger(item.archive.size) && /^[a-f0-9]{64}$/i.test(item.archive.sha256)));
    const relayResource = 'http://127.0.0.1:18528/api/v1/mcp';
    const validRelayResource = value => {
      if (typeof value !== 'string' || value.length > 2048) return null;
      try {
        const url = new URL(value);
        const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
        if (!['https:', 'http:'].includes(url.protocol) || (url.protocol === 'http:' && !loopback)
          || url.username || url.password || url.search || url.hash || url.pathname !== '/api/v1/mcp') return null;
        return url.href;
      } catch { return null; }
    };
    const relayText = value => typeof value === 'string' && value.length <= 512 ? value : null;
    const relayErrors = { 'authorization-denied': 'relayDenied', 'authorization-expired': 'relayExpired',
      'refresh-required': 'relayRefreshRequired',
      'refresh-uncertain': 'relayRotationUnknown', 'revocation-pending': 'relayRevocationPending',
      'disconnect-required': 'relayDisconnectRequired', 'authorization-resource-changed': 'relayResourceChanged' };
    const relayError = value => value?.error?.code === 'revocation-failed'
      ? value.manualRevocationRequired === true ? 'relayRevocationFailed' : 'relayRevocationPending'
      : Object.hasOwn(relayErrors, value?.error?.code) ? relayErrors[value.error.code] : null;
    function relaySnapshot(value) {
      const resourceUrl = validRelayResource(value?.resourceUrl);
      if (!value || !['disconnected', 'authorizing', 'connected', 'error'].includes(value.state)
        || !resourceUrl || !Array.isArray(value.apiKeys) || !Array.isArray(value.groups)) return null;
      // Project only account metadata; never retain credentials or raw diagnostics in renderer state.
      return {
        state: value.state, resourceUrl, account: value.account ? { username: relayText(value.account.username),
          balance: typeof value.account.balance === 'string' && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value.account.balance) ? value.account.balance
            : typeof value.account.balance === 'number' && Number.isFinite(value.account.balance) ? String(value.account.balance) : null } : null,
        apiKeys: value.apiKeys.slice(0, 500).map(row => ({
          id: relayText(row?.id) ?? (Number.isSafeInteger(row?.id) ? String(row.id) : null),
          name: relayText(row?.name), maskedKey: typeof row?.maskedKey === 'string' && /[*•…]/u.test(row.maskedKey) ? relayText(row.maskedKey) : null,
          status: relayText(row?.status), groupId: relayText(row?.groupId) ?? (Number.isSafeInteger(row?.groupId) ? String(row.groupId) : null),
          groupName: relayText(row?.groupName),
        })),
        groups: value.groups.slice(0, 500).map(row => ({
          id: relayText(row?.id) ?? (Number.isSafeInteger(row?.id) ? String(row.id) : null),
          name: relayText(row?.name), platform: relayText(row?.platform),
        })),
        updatedAt: typeof value.updatedAt === 'string' || Number.isSafeInteger(value.updatedAt) ? value.updatedAt : null,
        truncated: { apiKeys: value.apiKeys.length > 500 ? true : typeof value.truncated?.apiKeys === 'boolean' ? value.truncated.apiKeys : null,
          groups: value.groups.length > 500 ? true : typeof value.truncated?.groups === 'boolean' ? value.truncated.groups : null },
        stale: value.stale === true || value.state !== 'connected',
        hasAuthorization: value.hasAuthorization === true,
        operation: ['connect', 'authorize', 'refresh', 'disconnect'].includes(value.operation) ? value.operation : null,
        busy: ['connect', 'authorize', 'refresh', 'disconnect'].includes(value.busy?.activeAction),
        error: relayError(value),
      };
    }
    function relayAuthorizationUrl(value, resourceValue = relayResource) {
      try {
        if (typeof value !== 'string' || value.length > 8192) return null;
        const resource = new URL(resourceValue);
        const url = new URL(value);
        return url.origin === resource.origin && url.pathname === '/oauth/mcp/authorize'
          && !url.username && !url.password && !url.hash
          && !['access_token', 'refresh_token', 'code', 'code_verifier', 'api_key'].some(key => url.searchParams.has(key)) ? url.href : null;
      } catch { return null; }
    }
    async function ownerJson(url, options = {}) {
      const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 10000;
      const requestOptions = { ...options };
      delete requestOptions.timeoutMs;
      let timer, aborted;
      const readController = requestOptions.signal ? new AbortController() : null;
      try {
        return await Promise.race([
          fetch(url, { credentials: 'same-origin', ...requestOptions, ...(readController ? { signal: readController.signal } : {}) })
            .then(async response => ({ response, data: await response.json() })),
          new Promise((_, reject) => {
            timer = window.setTimeout(() => { readController?.abort(); reject(new Error('owner request timed out')); }, timeoutMs);
            if (requestOptions.signal) {
              aborted = () => { readController.abort(); window.clearTimeout(timer); reject(new Error('owner request aborted')); };
              requestOptions.signal.addEventListener('abort', aborted, { once: true });
              if (requestOptions.signal.aborted) aborted();
            }
          }),
        ]);
      } finally {
        window.clearTimeout(timer);
        if (aborted) requestOptions.signal.removeEventListener('abort', aborted);
      }
    }
    const controlStyle = {
      font: 'inherit', color: 'inherit', background: 'var(--dsw-alias-bg-layer-2)',
      border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '6px', padding: '7px 12px', cursor: 'pointer',
    };
    const windowControlStyle = { ...controlStyle, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: '30px', height: '30px', fontSize: '12px', padding: '4px 7px', whiteSpace: 'nowrap' };
    const settingsLimits = { graceMs: 60000, rpcTimeoutMs: 600000, maxFrameBytes: 16777216, stderrMaxBytes: 1048576, maxTaskChars: 1048576, maxResultChars: 1048576, maxOutputChars: 4194304, maxListItems: 1000, maxWaitMs: 60000, toolTimeoutMs: 900000 };
    const settingsKeys = Object.keys(settingsLimits);
    function validConfiguration(config) {
      return config && typeof config.executable === 'string' && config.executable.trim().length > 0 && config.executable.length <= 4096 && !/[\u0000\r\n]/.test(config.executable)
        && Object.entries(settingsLimits).every(([key, max]) => Number.isSafeInteger(config[key]) && config[key] >= 1 && config[key] <= max)
        && config.toolTimeoutMs > config.maxWaitMs;
    }
    const navigationKeys = ['connections', 'tasks', 'plugins', 'remoteConnections', 'accounts', 'sessionImport', 'usageStatistics', 'configuration', 'updates', 'about'];
    function bindManagementOpenEvent(target, onOpen) {
      const listener = event => {
        if (event.detail?.tab === 'connections') onOpen();
      };
      target.addEventListener(MANAGEMENT_OPEN_EVENT, listener);
      return () => target.removeEventListener(MANAGEMENT_OPEN_EVENT, listener);
    }
    let accountLocale = () => { throw new Error('DSH locale unavailable'); };
    let openManagedSession = null;
    let appendTaskReference = null;
    const loginPhases = { initializing: 'phaseInitializing', 'waiting-browser': 'phaseWaiting', exchanging: 'phaseExchanging', committing: 'phaseCommitting', succeeded: 'phaseSucceeded', cancelled: 'phaseCancelled', expired: 'phaseExpired', failed: 'phaseFailed' };
    const informationCapabilities = { configuration: true, sessionRecords: true, remoteWorkbench: false, sessionImport: true, usageStatistics: true, accountDetails: true, accountSignIn: false };
    const validRemoteOwnership = value => value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).length === 3 && ['featureId', 'state', 'inactiveOwners'].every(key => Object.hasOwn(value, key))
      && value.featureId === 'remote-connections'
      && ['active', 'inactive'].includes(value.state)
      && Array.isArray(value.inactiveOwners) && value.inactiveOwners.length <= 100
      && value.inactiveOwners.every(owner => typeof owner === 'string' && owner.trim().length > 0 && owner.length <= 256);
    const legacyRemoteOwnership = { featureId: 'remote-connections', state: 'active', inactiveOwners: [] };
    const informationRemoteOwnership = data => data?.remoteConnections === undefined
      ? legacyRemoteOwnership : validRemoteOwnership(data.remoteConnections) ? data.remoteConnections : null;
    const remoteOwnershipMessage = ownership => ownership?.state === 'active' ? 'remoteOwnershipActive'
      : ownership?.inactiveOwners?.length ? 'remoteOwnershipInactive' : 'remoteOwnershipUnavailable';
    const validAccountPhase = value => value === null || (typeof value === 'string' && Object.hasOwn(loginPhases, value));
    const validProfile = value => value && ['ready', 'failed', 'unavailable'].includes(value.status)
      && (value.status !== 'ready' || ((value.name === null || typeof value.name === 'string' && value.name.length <= 256)
        && (value.contact === null || typeof value.contact === 'string' && value.contact.length <= 320)));
    const accountAmount = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    const validWallets = value => Array.isArray(value) && value.length <= 16
      && value.every(wallet => wallet && ['CNY', 'USD'].includes(wallet.currency) && typeof wallet.balance === 'string'
        && wallet.balance.length <= 128 && accountAmount.test(wallet.balance));
    const validBalance = value => value && ['ready', 'failed', 'unavailable'].includes(value.status)
      && (value.status !== 'ready' || (validWallets(value.wallets) && validWallets(value.bonusWallets)));
    function validAccountDetails(data) {
      if (!data || !['signed-out', 'credential-stored', 'unavailable'].includes(data.status) || !validAccountPhase(data.loginPhase)) return false;
      if (data.status === 'signed-out') return data.profile === null && data.balance === null;
      return validProfile(data.profile) && validBalance(data.balance);
    }
    function validInformation(data) {
      return data?.plugin?.name === '@local/dsh-harness-delegation'
        && (data.plugin.attribution === undefined || data.plugin.attribution && ['productName','englishName','copyrightHolder','developer','contactEmail','copyright','sourceUrl','license','summary','thirdPartyNotice','independentNotice'].every(key=>typeof data.plugin.attribution[key]==='string' && data.plugin.attribution[key].length<=2048))
        && typeof data.plugin.version === 'string' && data.plugin.version.trim().length > 0
        && typeof data.plugin.runtimeCompatibility === 'string' && data.plugin.runtimeCompatibility.trim().length > 0
        && ['signed-out', 'credential-stored', 'unavailable'].includes(data.accounts?.dsh?.status)
        && (data.accounts.dsh.loginPhase === null || (typeof data.accounts.dsh.loginPhase === 'string' && Object.hasOwn(loginPhases, data.accounts.dsh.loginPhase)))
        && data.accounts?.codex?.status === 'not-checked'
        && informationRemoteOwnership(data)
        && data.capabilities?.remoteConnections === (informationRemoteOwnership(data).state === 'active')
        && Object.entries(informationCapabilities).every(([key, value]) => data.capabilities?.[key] === value);
    }
    const remoteIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const remoteDiagnostics = ['ssh-unavailable', 'ssh-authentication', 'ssh-host-key', 'ssh-timeout', 'ssh-failed', 'ssh-response-invalid'];
    function validRemoteConnection(item) {
      return item && typeof item.id === 'string' && remoteIdPattern.test(item.id)
        && typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 80
        && typeof item.host === 'string' && item.host.length > 0 && item.host.length <= 256
        && (item.port === null || Number.isInteger(item.port) && item.port >= 1 && item.port <= 65535)
        && (item.identityPath === null || typeof item.identityPath === 'string' && item.identityPath.length <= 4096)
        && (item.lastCheckedAt === null || Number.isSafeInteger(item.lastCheckedAt))
        && ['unchecked', 'ready', 'failed'].includes(item.status)
        && (item.diagnostic === null || remoteDiagnostics.includes(item.diagnostic))
        && (item.remote === null || item.remote && ['macOS', 'Linux', 'other', 'unknown'].includes(item.remote.platform)
          && (item.remote.nodeVersion === null || typeof item.remote.nodeVersion === 'string')
          && item.remote.harnesses && ['codex', 'claude'].every(id => item.remote.harnesses[id]
            && typeof item.remote.harnesses[id].available === 'boolean'
            && (item.remote.harnesses[id].version === null || typeof item.remote.harnesses[id].version === 'string')));
    }
    function validRemoteConnections(data) {
      return typeof data?.revision === 'string' && /^[a-f0-9]{64}$/.test(data.revision)
        && Array.isArray(data.items) && data.items.length <= 100 && data.items.every(validRemoteConnection)
        && (data.operation === null || ['save', 'remove', 'probe'].includes(data.operation));
    }
    const usageTotalFields = ['requests', 'inputTokens', 'outputTokens', 'cachedInputTokens', 'cacheWriteInputTokens', 'cacheKnownRequests', 'reasoningOutputTokens', 'totalTokens', 'uncachedTokens'];
    const usageCount = value => Number.isSafeInteger(value) && value >= 0;
    const usageAmount = value => value === null || typeof value === 'number' && Number.isFinite(value) && value >= 0;
    const usageCurrency = value => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
    const validUsageCost = value => value && ['empty', 'unknown', 'partial', 'complete', 'mixed-currency', 'overflow'].includes(value.status)
      && typeof value.complete === 'boolean' && typeof value.sourceComplete === 'boolean'
      && usageAmount(value.amount) && (value.currency === null || usageCurrency(value.currency))
      && ['knownRequests', 'unknownRequests', 'reportedRequests', 'estimatedRequests'].every(key => usageCount(value[key]))
      && Array.isArray(value.byCurrency) && value.byCurrency.every(row => row && usageCurrency(row.currency) && usageAmount(row.amount) && usageCount(row.requests))
      && typeof value.sourcesTruncated === 'boolean' && Array.isArray(value.sources) && value.sources.length <= 128
      && value.sources.every(row => typeof row?.source === 'string' && usageCurrency(row.currency) && ['reported', 'estimated'].includes(row.kind)
        && (row.kind === 'reported' || typeof row.provider === 'string' && typeof row.model === 'string'
          && usageCount(row.unitTokens) && row.unitTokens > 0 && usageCount(row.effectiveFromMs)
          && (row.effectiveToMs === undefined || usageCount(row.effectiveToMs) && row.effectiveToMs > row.effectiveFromMs)));
    const validUsageTotals = value => value && usageTotalFields.every(key => (value[key] === null && !['requests', 'cacheKnownRequests'].includes(key)) || usageCount(value[key]))
      && ['unmeteredRequests', 'partialInputRequests'].every(key => value[key] === undefined || usageCount(value[key]))
      && ['tokenCountsComplete', 'cacheCountsComplete'].every(key => value[key] === undefined || typeof value[key] === 'boolean')
      && (value.cost === undefined || validUsageCost(value.cost));
    const validUsageDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
    function validUsageStatistics(data) {
      return data && (data.contractVersion === undefined || data.contractVersion === '2.1.0')
        && (data.contractVersion === undefined || data.coverage?.scope === 'local-history'
          && Array.isArray(data.coverage.harnesses) && data.coverage.harnesses.every(value => typeof value === 'string')
          && Array.isArray(data.coverage.excludedMirrorHarnesses) && data.coverage.excludedMirrorHarnesses.every(value => typeof value === 'string')
          && Array.isArray(data.capabilities?.formats) && data.capabilities.formats.every(value => typeof value === 'string')
          && typeof data.capabilities.pricing?.available === 'boolean' && typeof data.pricing?.configured === 'boolean'
          && usageCount(data.pricing.failures) && typeof data.pricing.automaticExternalSource === 'boolean')
        && ['today', '7d', '30d', '90d', 'all'].includes(data.range)
        && (data.from === null || validUsageDate(data.from)) && validUsageDate(data.to)
        && data.filters && (data.filters.harness === null || typeof data.filters.harness === 'string')
        && (data.filters.model === null || typeof data.filters.model === 'string')
        && (data.filters.project === null || typeof data.filters.project === 'string')
        && (data.filters.date === null || validUsageDate(data.filters.date))
        && data.reading && typeof data.reading.complete === 'boolean'
        && Number.isSafeInteger(data.reading.sources) && data.reading.sources >= 0
        && Number.isSafeInteger(data.reading.read) && data.reading.read >= 0
        && Array.isArray(data.failures) && data.failures.every(row => row && typeof row.harness === 'string' && typeof row.message === 'string')
        && data.options && Array.isArray(data.options.harnesses) && data.options.harnesses.every(value => typeof value === 'string')
        && Array.isArray(data.options.models) && data.options.models.every(value => value === null || typeof value === 'string')
        && Array.isArray(data.options.projects) && data.options.projects.every(value => value === null || typeof value === 'string')
        && validUsageTotals(data.totals)
        && Array.isArray(data.daily) && data.daily.every(row => row && validUsageDate(row.date) && typeof row.harness === 'string' && validUsageTotals(row))
        && Array.isArray(data.hourly) && data.hourly.every(row => row && Number.isInteger(row.weekday) && row.weekday >= 0 && row.weekday <= 6 && Number.isInteger(row.hour) && row.hour >= 0 && row.hour <= 23 && validUsageTotals(row))
        && Array.isArray(data.byHarness) && data.byHarness.every(row => row && typeof row.harness === 'string' && validUsageTotals(row))
        && Array.isArray(data.byModel) && data.byModel.every(row => row && (row.model === null || typeof row.model === 'string') && validUsageTotals(row))
        && Array.isArray(data.byProject) && data.byProject.every(row => row && (row.project === null || typeof row.project === 'string') && validUsageTotals(row))
        && Array.isArray(data.sessions) && data.sessions.every(row => row && typeof row.harness === 'string' && typeof row.sessionId === 'string'
          && (row.project === null || typeof row.project === 'string') && (row.title === undefined || typeof row.title === 'string')
          && Array.isArray(row.models) && row.models.every(value => typeof value === 'string')
          && Number.isSafeInteger(row.firstAtMs) && Number.isSafeInteger(row.lastAtMs) && validUsageTotals(row));
    }
    const nativeSessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const validNativeImportId = (id, harnessId) => typeof id === 'string' && !/[\u0000-\u0020\u007f/\\]/.test(id) && (harnessId === 'claude'
      ? nativeSessionIdPattern.test(id) : harnessId === 'codex' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/.test(id));
    const validImportSources = value => Array.isArray(value?.harnesses)
      && value.harnesses.every(row => row && ['codex', 'claude'].includes(row.harnessId)
        && typeof row.name === 'string' && row.name.trim().length > 0 && row.name.length <= 256 && !/[\u0000-\u001f\u007f]/.test(row.name))
      && new Set(value.harnesses.map(row => row.harnessId)).size === value.harnesses.length;
    const validImportSessionId = (id, harnessId) => typeof id === 'string'
      && !/[\u0000-\u0020\u007f/\\]/.test(id) && id.startsWith(`dsh-${harnessId}-import-`) && nativeSessionIdPattern.test(id.slice(`dsh-${harnessId}-import-`.length));
    const importIdentityKey = (harnessId, id) => JSON.stringify([harnessId, id]);
    const validSessionImportCandidate = (value, harnessId) => value && validNativeImportId(value.nativeSessionId, harnessId)
      && (value.title === null || typeof value.title === 'string' && value.title.length <= 120)
      && typeof value.cwd === 'string' && value.cwd.startsWith('/') && value.cwd.length <= 4096 && !/[\u0000\r\n]/.test(value.cwd)
      && Number.isFinite(value.updatedAt) && (value.running === null || typeof value.running === 'boolean');
    const validSessionImportPage = (value, harnessId) => value?.harnessId === harnessId && Array.isArray(value.candidates)
      && value.candidates.length <= 50 && value.candidates.every(row => validSessionImportCandidate(row, harnessId))
      && new Set(value.candidates.map(row => row.nativeSessionId)).size === value.candidates.length
      && Number.isSafeInteger(value.total) && value.total >= value.candidates.length;
    const validSessionImportResult = (value, harnessId) => value?.harnessId === harnessId && validImportSessionId(value.sessionId, harnessId)
      && (value.title === null || typeof value.title === 'string' && value.title.length <= 120)
      && typeof value.cwd === 'string' && value.cwd.startsWith('/') && value.cwd.length <= 4096 && !/[\u0000\r\n]/.test(value.cwd)
      && typeof value.imported === 'boolean';
    const sessionImportListErrorKeys = {
      'session-import-identity-mismatch': 'sessionImportSourceIdentityMismatch',
      'session-import-unavailable': 'sessionImportUnavailable',
      unavailable: 'sessionImportUnavailable',
    };
    const sessionImportErrorKeys = {
      'session-import-stale': 'sessionImportStale',
      'session-import-busy': 'sessionImportBusy',
      'session-import-changed': 'sessionImportChanged',
      'session-import-uncertain': 'sessionImportUncertain',
      'session-import-unavailable': 'sessionImportUnavailable',
      'session-import-identity-mismatch': 'sessionImportIdentityMismatch',
      'session-import-read-failed': 'sessionImportReadFailed',
      'session-import-configuration-unavailable': 'sessionImportConfiguration',
      'session-import-permission-unavailable': 'sessionImportPermission',
      'session-import-cancelled': 'sessionImportCancelled',
      'session-import-invalid': 'sessionImportInvalid',
      'durability-unavailable': 'sessionImportDurability',
      unavailable: 'sessionImportUnavailable',
      invalid: 'sessionImportInvalid',
    };
    function DelegationConsole({ t, onClose, close: closeSettings, nativeMain = false }) {
      const [open, setOpen] = React.useState(true);
      const [pageVisible, setPageVisible] = React.useState(() => document.visibilityState !== 'hidden');
      React.useEffect(() => {
        const changed = () => setPageVisible(document.visibilityState !== 'hidden');
        document.addEventListener('visibilitychange', changed);
        return () => document.removeEventListener('visibilitychange', changed);
      }, []);
      const [general, setGeneral] = React.useState(null);
      const [generalDraft, setGeneralDraft] = React.useState(null);
      const [generalStatus, setGeneralStatus] = React.useState(null);
      const [generalLoading, setGeneralLoading] = React.useState(false);
      const [generalSaving, setGeneralSaving] = React.useState(false);
      const [generalRevision, setGeneralRevision] = React.useState(0);
      const generalRead = React.useRef(null), generalEpoch = React.useRef(0);
      const [loadedSessions, setLoadedSessions] = React.useState(null);
      const [loadedError, setLoadedError] = React.useState(false);
      const [loadedOffset, setLoadedOffset] = React.useState(0);
      const [loadedRevision, setLoadedRevision] = React.useState(0);
      const [pluginUpdates, setPluginUpdates] = React.useState(null);
      const [pluginStatus, setPluginStatus] = React.useState(null);
      const [pluginLoading, setPluginLoading] = React.useState(false);
      const [pluginSaving, setPluginSaving] = React.useState(false);
      const [pluginRevision, setPluginRevision] = React.useState(0);
      const pluginRead = React.useRef(null), pluginEpoch = React.useRef(0), pluginPoll = React.useRef(null);
      const [pluginManagement, setPluginManagement] = React.useState(null);
      const [pluginManagementLoading, setPluginManagementLoading] = React.useState(false);
      const [pluginManagementError, setPluginManagementError] = React.useState(null);
      const [pluginManagementAction, setPluginManagementAction] = React.useState(null);
      const [pluginUploadStatus, setPluginUploadStatus] = React.useState(null);
      const [pluginUploading, setPluginUploading] = React.useState(false);
      const [pluginManagementRevision, setPluginManagementRevision] = React.useState(0);
      const pluginManagementRead = React.useRef(null), pluginManagementEpoch = React.useRef(0);
      const [pluginMarketplace, setPluginMarketplace] = React.useState(null);
      const [pluginMarketplaceLoading, setPluginMarketplaceLoading] = React.useState(false);
      const [pluginMarketplaceError, setPluginMarketplaceError] = React.useState(null);
      const [pluginMarketplaceAction, setPluginMarketplaceAction] = React.useState(null);
      const [pluginMarketplaceRevision, setPluginMarketplaceRevision] = React.useState(0);
      const [pluginView, setPluginView] = React.useState('market');
      const pluginMarketplaceRead = React.useRef(null), pluginMarketplaceEpoch = React.useRef(0);
      const [tab, setTab] = React.useState(() => {
        const initialTab = nextManagementTab;
        nextManagementTab = 'tasks';
        return initialTab;
      });
      const activeTab = React.useRef(tab);
      activeTab.current = tab;
      const [connectionView, setConnectionView] = React.useState(() => sharedConnections.getSnapshot());
      const connectionData = connectionView.data;
      const preferences = connectionView.preferences;
      const [selectedConnection, setSelectedConnection] = React.useState(null);
      const [launchDrafts, setLaunchDrafts] = React.useState({});
      const [pendingLaunch, setPendingLaunch] = React.useState(null);
      const draggingConnection = React.useRef(null);
      const [connectionDrop, setConnectionDrop] = React.useState(null);
      const [connectionRevision, setConnectionRevision] = React.useState(0);
      const [cliDownloadSelection, setCliDownloadSelection] = React.useState({});
      const cliDownloadBatch=connectionView.batch;
      const cliDownloadsRunning=['running','stopping'].includes(cliDownloadBatch?.status);
      const connectionLoading = connectionView.status === 'loading';
      const connectionSaving = ['working', 'busy'].includes(connectionView.status) || cliDownloadsRunning;
      const [connectionNotice, setConnectionNotice] = React.useState(null);
      const [commandCopy, setCommandCopy] = React.useState(null);
      const copyRequest = React.useRef(null);
      const operationError = connectionView.error || (connectionView.lastOperation?.status === 'failed' ? connectionView.lastOperation.error?.code : null);
      const connectionStatus = connectionView.status === 'unknown' ? 'connectionUnknown' : connectionView.error
        ? ({ conflict: 'conflict', busy: 'busy', invalid: 'settingsInvalid', 'node-version': 'connectionNodeVersion', 'unsupported-version': 'connectionCompatibility',
          'unsupported-architecture': 'connectionArchitecture', 'command-failed': 'connectionInstallFailed', 'install-incomplete': 'installIncomplete', 'platform-package-missing':'platformPackageMissing', 'unsupported-platform':'cliPlatformUnavailable', 'archive-invalid':'cliArchiveInvalid', 'archive-ambiguous':'cliArchiveInvalid',
          'installer-unavailable': 'installerMissing', timeout: 'connectionInstallFailed',
          'version-check-failed': 'versionFailed', 'download-failed': 'downloadFailed', 'checksum-mismatch': 'checksumFailed',
          'install-version-mismatch': 'installVersionFailed' }[connectionView.error] || 'connectionFailed') : connectionNotice;
      const [remoteConnectionData, setRemoteConnectionData] = React.useState(null);
      const [remoteConnectionLoading, setRemoteConnectionLoading] = React.useState(false);
      const [remoteConnectionSaving, setRemoteConnectionSaving] = React.useState(false);
      const [remoteConnectionStatus, setRemoteConnectionStatus] = React.useState(null);
      const [remoteConnectionDraft, setRemoteConnectionDraft] = React.useState({ name: '', host: '', port: '', identityPath: '' });
      const [remoteConnectionEditing, setRemoteConnectionEditing] = React.useState(null);
      const remoteConnectionRequest = React.useRef(null);
      const remoteConnectionEpoch = React.useRef(0);
      const remoteConnectionPost = managementPosts.remoteConnections;
      const [offset, setOffset] = React.useState(0);
      const [history, setHistory] = React.useState([]);
      const [selectedTaskId, setSelectedTaskId] = React.useState(null);
      const [revision, setRevision] = React.useState(0);
      const [result, setResult] = React.useState(null);
      const loadedConsoleKey = React.useRef(null);
      const [loading, setLoading] = React.useState(false);
      const [error, setError] = React.useState(false);
      const [informationResult, setInformationResult] = React.useState(null);
      const information = informationResult?.data ?? null;
      const [informationLoading, setInformationLoading] = React.useState(false);
      const [informationError, setInformationError] = React.useState(false);
      const [informationRevision, setInformationRevision] = React.useState(0);
      const informationRequest = React.useRef(null);
      const [accountDetails, setAccountDetails] = React.useState(null);
      const [accountDetailsLoading, setAccountDetailsLoading] = React.useState(false);
      const [accountDetailsError, setAccountDetailsError] = React.useState(false);
      const [accountDetailsRevision, setAccountDetailsRevision] = React.useState(0);
      const accountDetailsRequest = React.useRef(null);
      const loadedAccountDetailsRevision = React.useRef(null);
      const [relay, setRelay] = React.useState(null);
      const [relayLoading, setRelayLoading] = React.useState(false);
      const [relaySaving, setRelaySaving] = React.useState(false);
      const [relayNotice, setRelayNotice] = React.useState(null);
      const [relayRevision, setRelayRevision] = React.useState(0);
      const [relayAuthorization, setRelayAuthorization] = React.useState(() => managementPosts.sub2api.authorization);
      const relayRead = React.useRef(null), relayView = React.useRef(null);
      const relayViewKey = JSON.stringify([open, pageVisible, tab]);
      if (relayView.current?.key !== relayViewKey) relayView.current = { key: relayViewKey };
      const currentRelayView = relayView.current, relayPost = managementPosts.sub2api;
      React.useEffect(() => {
        const changed = () => {
          setRelaySaving(relayPost.current); setRelayAuthorization(relayPost.authorization);
          if (relayPost.uncertain) setRelayNotice('relayUnknown');
        };
        relayPost.listeners.add(changed);
        return () => relayPost.listeners.delete(changed);
      }, []);
      React.useEffect(() => {
        if (!relayAuthorization) return;
        const timer = window.setTimeout(() => {
          if (relayPost.authorization === relayAuthorization) relayPost.authorization = null;
          setRelayAuthorization(value => value === relayAuthorization ? null : value);
        }, Math.max(0, relayAuthorization.expiresAt - Date.now()));
        return () => window.clearTimeout(timer);
      }, [relayAuthorization]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'accounts') return;
        const controller = new AbortController();
        relayRead.current = controller;
        setRelaySaving(relayPost.current);
        setRelayLoading(true);
        (async () => {
          try {
            const { response, data } = await ownerJson('/api/local-harness-sub2api/status', { signal: controller.signal, timeoutMs: 30000 });
            const next = relaySnapshot(data);
            if (!response.ok || !next) throw Error('relay unavailable');
            if (controller.signal.aborted) return;
            relayPost.uncertain = relayPost.current;
            if (next.state !== 'authorizing') relayPost.authorization = null;
            setRelayAuthorization(relayPost.authorization);
            setRelay(next); setRelayNotice(relayPost.uncertain ? 'relayUnknown' : null);
          } catch {
            if (!controller.signal.aborted) { setRelay(value => value ? { ...value, stale: true } : null); setRelayNotice('relayFailed'); }
          } finally { if (!controller.signal.aborted) setRelayLoading(false); }
        })();
        return () => { controller.abort(); };
      }, [open, pageVisible, tab, relayRevision]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'accounts' || relay?.state !== 'authorizing' || relayLoading || relaySaving || relayPost.current) return;
        const timer = window.setTimeout(() => setRelayRevision(value => value + 1), 1500);
        return () => window.clearTimeout(timer);
      }, [open, pageVisible, tab, relay?.state, relayLoading, relaySaving, relayRevision]);
      const changeRelay = async action => {
        if (!open || !pageVisible || document.visibilityState === 'hidden' || activeTab.current !== 'accounts' || relayView.current !== currentRelayView || relayPost.current || relayLoading || relaySaving) return;
        if (relayPost.uncertain) {
          if (action === 'refresh') setRelayRevision(value => value + 1);
          return;
        }
        if (action === 'refresh' && (relay?.busy || relay?.operation)) { setRelayRevision(value => value + 1); return; }
        const recovering = action === 'recover';
        if (recovering && (relay?.state !== 'authorizing' || relay.busy || relay.operation)) return;
        if (action === 'connect' && (!relay || relay.hasAuthorization || ['connected', 'authorizing'].includes(relay.state))) return;
        relayPost.current = true;
        relayPost.uncertain = true;
        if (action !== 'refresh') { relayPost.authorization = null; setRelayAuthorization(null); }
        relayRead.current?.abort();
        setRelayLoading(false); setRelaySaving(true); setRelayNotice(null);
        const current = () => relayView.current === currentRelayView && document.visibilityState !== 'hidden';
        try {
          // Explicit pending recovery reuses Host connect's existing attempt; never retry it in the background.
          const { response, data } = await ownerJson(`/api/local-harness-sub2api/${recovering ? 'connect' : action}`, { method: 'POST', timeoutMs: 30000 });
          const url = action === 'connect' || recovering
            ? relayAuthorizationUrl(data.authorizationUrl, data.resourceUrl ?? relay?.resourceUrl ?? relayResource)
            : null;
          const next = relaySnapshot(data) ?? (response.ok && url ? {
            state: 'authorizing', resourceUrl: relay?.resourceUrl ?? relayResource, account: null, apiKeys: [], groups: [], updatedAt: null, stale: false,
            truncated: { apiKeys: null, groups: null }, hasAuthorization: false, error: null,
          } : null);
          if (!next) { relayPost.uncertain = true; throw Error('invalid relay result'); }
          if (!current()) return;
          relayPost.uncertain = false;
          if (next.state !== 'authorizing') relayPost.authorization = null;
          setRelay(next);
          if (!response.ok) { setRelayNotice('relayFailed'); return; }
          if (next.busy) { setRelayNotice('relayBusy'); return; }
          if ((action === 'connect' || recovering) && next.state === 'authorizing') {
            if (!url) { setRelayNotice('relayBrowserFailed'); return; }
            // Keep this attempt in memory only, so a direct user gesture can reopen it without connect.
            const expiresAt = typeof data.expiresAt === 'string' ? Date.parse(data.expiresAt) : Date.now() + 300000;
            if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) { setRelayNotice('relayBrowserFailed'); return; }
            relayPost.authorization = { url, expiresAt };
            setRelayAuthorization(relayPost.authorization);
            try {
              // Best effort only: the user-clicked anchor remains available even when no error is thrown.
              window.open(url, '_blank', 'noopener,noreferrer');
            } catch { setRelayNotice('relayOpenFailed'); }
          }
        } catch {
          relayPost.uncertain = true;
          if (current()) { setRelay(value => value ? { ...value, stale: true } : null); setRelayNotice('relayUnknown'); }
        } finally {
          relayPost.current = false;
          for (const listener of relayPost.listeners) listener();
        }
      };
      const relayAuthorizationAvailable = relay?.state === 'authorizing' && relayAuthorization
        && relayAuthorization === relayPost.authorization && relayAuthorization.expiresAt > Date.now()
        && !relayPost.current && !relayPost.uncertain && !relayLoading && !relaySaving && pageVisible
        && (!relayNotice || relayNotice === 'relayOpenFailed');
      const [usageRange, setUsageRange] = React.useState('30d');
      const [usageHarness, setUsageHarness] = React.useState('');
      const [usageModel, setUsageModel] = React.useState('');
      const [usageProject, setUsageProject] = React.useState('');
      const [usageDate, setUsageDate] = React.useState('');
      const [usageStatistics, setUsageStatistics] = React.useState(null);
      const [usageStatisticsKey, setUsageStatisticsKey] = React.useState(null);
      const [usageStatisticsLoading, setUsageStatisticsLoading] = React.useState(false);
      const [usageStatisticsError, setUsageStatisticsError] = React.useState(false);
      const [usageStatisticsRevision, setUsageStatisticsRevision] = React.useState(0);
      const usageStatisticsRequest = React.useRef(null);
      const usageNormalization = React.useRef(null);
      const lastUsageRefreshRevision = React.useRef(0);
      const [sessionImportQuery, setSessionImportQuery] = React.useState('');
      const [sessionImportSearchText, setSessionImportSearchText] = React.useState('');
      const [sessionImportOffset, setSessionImportOffset] = React.useState(0);
      const [sessionImportRevision, setSessionImportRevision] = React.useState(0);
      const [sessionImportListRevision, setSessionImportListRevision] = React.useState(0);
      const [sessionImportSources, setSessionImportSources] = React.useState(null);
      const [sessionImportSourcesError, setSessionImportSourcesError] = React.useState(false);
      const [sessionImportHarness, setSessionImportHarness] = React.useState(null);
      const [sessionImportPage, setSessionImportPage] = React.useState(null);
      const [sessionImportLoading, setSessionImportLoading] = React.useState(false);
      const [sessionImportError, setSessionImportError] = React.useState(null);
      const [sessionImportOutcomes, setSessionImportOutcomes] = React.useState(() => new Map(managementPosts.sessionImport.outcomes));
      const [, setSessionImportPostRevision] = React.useState(0);
      const sessionImportRequest = React.useRef(null);
      const sessionImportPost = managementPosts.sessionImport;
      const sessionImportSourceRequest = React.useRef(null);
      const sessionImportKey = JSON.stringify([sessionImportHarness, sessionImportQuery, sessionImportOffset, sessionImportListRevision, sessionImportRevision]);
      const sessionImportView = React.useRef(null);
      const importViewKey = JSON.stringify([open, pageVisible, tab, sessionImportKey]);
      if (sessionImportView.current?.key !== importViewKey) sessionImportView.current = { key: importViewKey };
      const currentImportView = sessionImportView.current;
      const sessionImportSource = sessionImportSources?.harnesses.find(row => row.harnessId === sessionImportHarness);
      const sessionImportCopy = key => t(key).replace('{source}', sessionImportSource?.name ?? 'Harness');
      const sessionImportOutcome = [...sessionImportOutcomes.values()].filter(row => row.harnessId === sessionImportHarness).at(-1);
      const sessionImportStatus = sessionImportOutcome?.type === 'success' ? sessionImportOutcome : null;
      const sessionImportOutcomeError = sessionImportOutcome?.type === 'error' ? sessionImportOutcome : null;
      const sessionImporting = sessionImportPost.current;
      const visibleImportPage = sessionImportSource && sessionImportPage?.key === sessionImportKey ? sessionImportPage : null;
      const notifyImports = () => { for (const listener of sessionImportPost.listeners) listener(); };
      React.useEffect(() => {
        const changed = () => { setSessionImportOutcomes(new Map(sessionImportPost.outcomes)); setSessionImportPostRevision(value => value + 1); };
        sessionImportPost.listeners.add(changed);
        return () => sessionImportPost.listeners.delete(changed);
      }, []);
      const recordImportOutcome = (key, value) => {
        sessionImportPost.outcomes.delete(key);
        sessionImportPost.outcomes.set(key, value);
        notifyImports();
      };
      const informationTab = tab === 'about' || tab === 'remoteConnections';
      const [snapshot, setSnapshot] = React.useState(null);
      const [draft, setDraft] = React.useState({});
      const [confirmed, setConfirmed] = React.useState(false);
      const [settingsLoading, setSettingsLoading] = React.useState(false);
      const [settingsRevision, setSettingsRevision] = React.useState(0);
      const [saving, setSaving] = React.useState(false);
      const [settingsStatus, setSettingsStatus] = React.useState(null);
      const settingsRequest = React.useRef(null);
      const loadedSettingsRevision = React.useRef(null);
      const lifecycle = React.useRef(0);
      const postPending = managementPosts.settings;
      React.useEffect(() => {
        generalEpoch.current++;
        if (!open || !pageVisible || tab !== 'configuration') return;
        const controller = new AbortController(); generalRead.current = controller;
        setGeneralLoading(true);
        (async () => {
          try {
            const { response, data } = await ownerJson('/api/local-harness-general', { signal: controller.signal });
            if (!response.ok || !validGeneral(data)) throw Error('general unavailable');
            if (controller.signal.aborted) return;
            managementPosts.general.uncertain = managementPosts.general.current;
            setGeneral(data); setGeneralDraft({ ...data.settings.idleRelease, timeoutMinutes: String(data.settings.idleRelease.timeoutMinutes) });
            setGeneralStatus(managementPosts.general.uncertain ? 'generalUnknown' : null);
          } catch { if (!controller.signal.aborted) { setGeneral(null); setGeneralStatus('generalUnavailable'); } }
          finally { if (!controller.signal.aborted) setGeneralLoading(false); }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, generalRevision]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'configuration' || !general?.capabilities.loadedSessions.available) return;
        const controller = new AbortController();
        setLoadedSessions(null); setLoadedError(false);
        (async () => {
          try {
            const { response, data } = await ownerJson(`/api/local-harness-loaded-sessions?offset=${loadedOffset}&limit=50`, { signal: controller.signal });
            if (!response.ok || !validLoadedSessions(data) || data.offset !== loadedOffset) throw Error('loaded sessions unavailable');
            if (!controller.signal.aborted) {
              const lastOffset = Math.max(0, Math.ceil(data.total / 50) - 1) * 50;
              if (loadedOffset > lastOffset) setLoadedOffset(lastOffset);
              else setLoadedSessions(data);
            }
          } catch { if (!controller.signal.aborted) setLoadedError(true); }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, general?.capabilities.loadedSessions.available, generalRevision, loadedRevision, loadedOffset]);
      const validIdleDraft = generalDraft && /^\d+$/.test(generalDraft.timeoutMinutes)
        && Number(generalDraft.timeoutMinutes) >= 5 && Number(generalDraft.timeoutMinutes) <= 1440;
      const idleDraftChanged = general && generalDraft && (generalDraft.enabled !== general.settings.idleRelease.enabled
        || Number(generalDraft.timeoutMinutes) !== general.settings.idleRelease.timeoutMinutes);
      const generalBlocked = !pageVisible || generalLoading || generalSaving || managementPosts.general.current || managementPosts.general.uncertain
        || !general?.capabilities.idleRelease.available || generalStatus === 'generalConflict';
      const generalBlockedMessage = managementPosts.general.uncertain ? 'generalUnknown' : generalLoading ? 'loading'
        : generalSaving || managementPosts.general.current ? 'generalWorking' : !general?.capabilities.idleRelease.available ? 'generalUnavailable' : generalStatus;
      const saveGeneral = async () => {
        const post = managementPosts.general;
        if (activeTab.current !== 'configuration' || generalBlocked || !validIdleDraft || post.current) return;
        const epoch = ++generalEpoch.current, lifetime = lifecycle.current;
        const current = () => epoch === generalEpoch.current && lifetime === lifecycle.current;
        generalRead.current?.abort(); post.current = true; setGeneralSaving(true); setGeneralStatus(null);
        const settings = { enabled: generalDraft.enabled, timeoutMinutes: Number(generalDraft.timeoutMinutes) };
        try {
          const { response, data } = await ownerJson('/api/local-harness-general', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ expectedRevision: general.revision, changes: { idleRelease: settings } }) });
          const applied = response.ok && data?.status === 'applied' && validGeneral(data)
            && data.settings.idleRelease.enabled === settings.enabled && data.settings.idleRelease.timeoutMinutes === settings.timeoutMinutes;
          post.uncertain = !current() || !applied && !['invalid', 'conflict', 'unavailable', 'store-invalid'].includes(data?.error?.code);
          if (!current()) return;
          if (applied) { setGeneral(data); setGeneralStatus('generalApplied'); setLoadedRevision(value => value + 1); }
          else {
            setGeneralDraft({ ...general.settings.idleRelease, timeoutMinutes: String(general.settings.idleRelease.timeoutMinutes) });
            setGeneralStatus(post.uncertain ? 'generalUnknown' : data?.error?.code === 'conflict' ? 'generalConflict' : 'generalFailed');
          }
        } catch { post.uncertain = true; if (current()) setGeneralStatus('generalUnknown'); }
        finally { post.current = false; if (lifetime === lifecycle.current) setGeneralSaving(false); }
      };
      const pluginMessage = code => ({
        'github-auth-required':'githubAuthRequired','github-access-denied':'githubAccessDenied','github-platform-missing':'githubPlatformMissing','github-network':'githubNetwork','source-unconfigured': 'pluginSourceMissing', 'installer-unavailable': 'pluginInstallerMissing',
        'host-hmr-replacement-unsupported': 'pluginHmrUnsupported',
        'restart-required': 'pluginRestart', 'runtime-reload-required': 'pluginRuntimeReload',
        'reconciliation-required': 'pluginReconciliation',
        conflict: 'pluginConflict', busy: 'pluginBusy', 'too-late': 'pluginTooLate', timeout: 'pluginTimeout',
        'release-invalid': 'pluginInvalidRelease', integrity: 'pluginInvalidRelease', unknown: 'pluginUnknown', unavailable: 'pluginUnavailable',
      })[code] || 'pluginFailed';
      React.useEffect(() => {
        pluginEpoch.current++;
        if (!open || !pageVisible || tab !== 'updates') return;
        const controller = new AbortController(); pluginRead.current = controller;
        setPluginLoading(true);
        (async () => {
          try {
            const { response, data } = await ownerJson('/api/local-harness-plugin-updates', { signal: controller.signal });
            if (!response.ok || !validPluginUpdates(data)) throw Error('updates unavailable');
            if (controller.signal.aborted) return;
            const post = managementPosts.pluginUpdates;
            if (!post.current && data.operation && JSON.stringify(data.operation) !== post.previousOperation) post.uncertain = false;
            setPluginUpdates(data); setPluginStatus(post.uncertain || post.current ? 'pluginUnknown' : null);
          } catch { if (!controller.signal.aborted) setPluginStatus('pluginUnavailable'); }
          finally { if (!controller.signal.aborted) setPluginLoading(false); }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, pluginRevision]);
      React.useEffect(() => {
        pluginManagementEpoch.current++;
        pluginManagementRead.current?.abort();
        if (!open || !pageVisible || tab !== 'plugins') return;
        const epoch = pluginManagementEpoch.current;
        const controller = new AbortController();
        pluginManagementRead.current = controller;
        setPluginManagementLoading(true);
        setPluginManagementError(null);
        (async () => {
          try {
            const { response, data } = await ownerJson('/api/local-harness-plugins', { signal: controller.signal });
            if (!response.ok || !validPluginManagement(data)) throw Error('plugin management unavailable');
            if (controller.signal.aborted || epoch !== pluginManagementEpoch.current) return;
            setPluginManagement(data);
          } catch {
            if (!controller.signal.aborted && epoch === pluginManagementEpoch.current) setPluginManagementError('pluginManagementUnavailable');
          } finally {
            if (!controller.signal.aborted && epoch === pluginManagementEpoch.current) setPluginManagementLoading(false);
          }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, pluginManagementRevision]);
      React.useEffect(() => {
        pluginMarketplaceEpoch.current++;
        pluginMarketplaceRead.current?.abort();
        if (!open || !pageVisible || tab !== 'plugins') return;
        const epoch = pluginMarketplaceEpoch.current;
        const controller = new AbortController();
        pluginMarketplaceRead.current = controller;
        setPluginMarketplaceLoading(true);
        setPluginMarketplaceError(null);
        (async () => {
          try {
            const { response, data } = await ownerJson('/api/local-harness-plugin-marketplace', { signal: controller.signal });
            if (!response.ok || !validPluginMarketplace(data)) throw Error('plugin marketplace unavailable');
            if (controller.signal.aborted || epoch !== pluginMarketplaceEpoch.current) return;
            setPluginMarketplace(data);
          } catch {
            if (!controller.signal.aborted && epoch === pluginMarketplaceEpoch.current) setPluginMarketplaceError('pluginMarketplaceUnavailable');
          } finally {
            if (!controller.signal.aborted && epoch === pluginMarketplaceEpoch.current) setPluginMarketplaceLoading(false);
          }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, pluginMarketplaceRevision]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'updates' || !updatePending(pluginUpdates?.operation) || pluginLoading || pluginSaving) return;
        const operation = pluginUpdates.operation;
        if (pluginPoll.current?.id !== operation.id) pluginPoll.current = { id: operation.id, until: Date.now() + 600000 };
        if (Date.now() >= pluginPoll.current.until) { setPluginStatus('pluginUnknown'); return; }
        const timer = window.setTimeout(() => setPluginRevision(value => value + 1), 1000);
        return () => window.clearTimeout(timer);
      }, [open, pageVisible, tab, pluginUpdates, pluginLoading, pluginSaving]);
      const mutatePluginManagement = async (action, id) => {
        const post = managementPosts.pluginManagement;
        if (!pageVisible || activeTab.current !== 'plugins' || !pluginManagement || pluginManagementLoading || pluginManagementAction || post.current) return;
        if (!['enable', 'disable', 'remove'].includes(action)) return;
        if (action === 'remove' && !window.confirm(t('pluginRemoveConfirm'))) return;
        const operation = { action, id };
        post.current = true;
        setPluginManagementAction(operation);
        setPluginManagementError(null);
        try {
          const { response, data } = await ownerJson('/api/local-harness-plugins', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(operation),
          });
          if (!response.ok || data?.status !== 'saved') throw Error('plugin action failed');
          setPluginManagementRevision(value => value + 1);
        } catch {
          setPluginManagementError('pluginActionFailed');
        } finally {
          post.current = false;
          setPluginManagementAction(null);
        }
      };
      const marketplaceMessage = code => ({
        'source-unconfigured': 'pluginMarketplaceSourceMissing', invalid: 'pluginMarketplaceInvalid', 'not-found': 'pluginMarketplaceNotFound',
        'not-installable': 'pluginMarketplaceNotInstallable', 'version-conflict': 'pluginUploadConflict', downgrade: 'pluginUploadDowngrade',
      })[code] || 'pluginMarketplaceActionFailed';
      const refreshPluginMarketplace = async () => {
        const post = managementPosts.pluginMarketplace;
        if (!pageVisible || activeTab.current !== 'plugins' || pluginMarketplaceLoading || pluginMarketplaceAction || post.current) return;
        post.current = true;
        setPluginMarketplaceAction({ action: 'refresh' });
        setPluginMarketplaceError(null);
        try {
          const { response, data } = await ownerJson('/api/local-harness-plugin-marketplace', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'refresh' }), timeoutMs: 120000,
          });
          if (!response.ok || !validPluginMarketplace(data)) throw Object.assign(new Error('plugin marketplace refresh failed'), { code: data?.error?.code });
          setPluginMarketplace(data);
        } catch (error) {
          setPluginMarketplaceError(marketplaceMessage(error?.code));
        } finally {
          post.current = false;
          setPluginMarketplaceAction(null);
        }
      };
      const installMarketplacePlugin = async (id, version) => {
        const post = managementPosts.pluginMarketplace;
        if (!pageVisible || activeTab.current !== 'plugins' || pluginMarketplaceLoading || pluginMarketplaceAction || post.current) return;
        post.current = true;
        setPluginMarketplaceAction({ action: 'install', id, version });
        setPluginMarketplaceError(null);
        try {
          const { response, data } = await ownerJson('/api/local-harness-plugin-marketplace', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'install', id, version }), timeoutMs: 120000,
          });
          if (!response.ok || data?.status !== 'installed') throw Object.assign(new Error('plugin marketplace install failed'), { code: data?.error?.code });
          setPluginMarketplaceRevision(value => value + 1);
          setPluginManagementRevision(value => value + 1);
        } catch (error) {
          setPluginMarketplaceError(marketplaceMessage(error?.code));
        } finally {
          post.current = false;
          setPluginMarketplaceAction(null);
        }
      };
      const pluginUploadMessage = code => ({
        'too-large': 'pluginUploadTooLarge', invalid: 'pluginUploadInvalid', 'version-conflict': 'pluginUploadConflict', downgrade: 'pluginUploadDowngrade',
      })[code] || 'pluginUploadFailed';
      const uploadPlugin = async event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file || !pageVisible || activeTab.current !== 'plugins' || pluginUploading || pluginManagementAction) return;
        setPluginUploading(true);
        setPluginUploadStatus(null);
        const form = new FormData();
        form.append('file', file, file.name);
        try {
          const { response, data } = await ownerJson('/api/local-harness-plugins/upload', {
            method: 'POST', body: form, timeoutMs: 120000,
          });
          if (!response.ok || data?.status !== 'installed') throw Object.assign(new Error('plugin upload failed'), { code: data?.error?.code });
          setPluginUploadStatus('pluginUploadRestart');
          setPluginManagementRevision(value => value + 1);
        } catch (error) {
          setPluginUploadStatus(pluginUploadMessage(error?.code));
        } finally { setPluginUploading(false); }
      };
      const mutatePlugin = async action => {
        const post = managementPosts.pluginUpdates, operation = pluginUpdates?.operation;
        if (!pageVisible || activeTab.current !== 'updates' || !pluginUpdates || pluginLoading || pluginSaving || post.current || post.uncertain
          || ['pluginUnavailable', 'pluginUnknown', 'pluginConflict'].includes(pluginStatus)) return;
        if (action === 'cancel' ? !updatePending(operation) || ['installing'].includes(operation.phase)
          : updatePending(operation) || !pluginUpdates.capabilities[action === 'check' ? 'check' : 'install'].available
            || action === 'start' && (!pluginUpdates.latest || !pluginUpdates.updateAvailable || pluginUpdates.installation || operation?.phase === 'restart-required')) return;
        const epoch = ++pluginEpoch.current, lifetime = lifecycle.current;
        const current = () => epoch === pluginEpoch.current && lifetime === lifecycle.current;
        pluginRead.current?.abort(); post.current = true; post.previousOperation = JSON.stringify(operation);
        setPluginSaving(true); setPluginStatus(null);
        let reconcile = false;
        try {
          const { response, data } = await ownerJson('/api/local-harness-plugin-updates', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(action === 'cancel' ? { action, operationId: operation.id } : { action, expectedRevision: pluginUpdates.revision }) });
          const applied = response.ok && validPluginUpdates(data);
          reconcile = !applied && ['conflict', 'busy', 'too-late', 'restart-required', 'runtime-reload-required', 'reconciliation-required'].includes(data?.error?.code);
          post.uncertain = !current() || !applied && (!data?.error?.code || data.error.code === 'unknown');
          if (!current()) return;
          if (applied) { setPluginUpdates(data); setPluginStatus(null); }
          else setPluginStatus(pluginMessage(data?.error?.code));
        } catch { post.uncertain = true; if (current()) setPluginStatus('pluginUnknown'); }
        finally {
          post.current = false;
          if (lifetime === lifecycle.current) {
            setPluginSaving(false);
            if (current() && (post.uncertain || reconcile)) setPluginRevision(value => value + 1);
          }
        }
      };
      const panel = React.useRef(null);
      const opener = React.useRef(document.activeElement);
      const request = React.useRef(null);
      const [navigationError, setNavigationError] = React.useState(false);
      const [openingSession, setOpeningSession] = React.useState(null);
      const navigationRequest = React.useRef(null);
      const close = () => {
        const focusTarget = opener.current;
        opener.current = null;
        relayView.current = null;
        relayRead.current?.abort();
        request.current?.abort();
        settingsRequest.current?.abort();
        informationRequest.current?.abort();
        accountDetailsRequest.current?.abort();
        usageStatisticsRequest.current?.abort();
        remoteConnectionRequest.current?.abort();
        sessionImportRequest.current?.abort();
        sessionImportSourceRequest.current?.abort();
        pluginManagementRead.current?.abort();
        pluginMarketplaceRead.current?.abort();
        setRemoteConnectionData(null);
        setRemoteConnectionLoading(false);
        setRemoteConnectionSaving(false);
        setRemoteConnectionStatus(null);
        setRemoteConnectionDraft({ name: '', host: '', port: '', identityPath: '' });
        setRemoteConnectionEditing(null);
        setInformationResult(null);
        setInformationLoading(false);
        setInformationError(false);
        loadedAccountDetailsRevision.current = null;
        setAccountDetails(null);
        setAccountDetailsLoading(false);
        setAccountDetailsError(false);
        setUsageStatistics(null);
        setUsageStatisticsKey(null);
        setUsageStatisticsLoading(false);
        setUsageStatisticsError(false);
        setSessionImportPage(null);
        setSessionImportLoading(false);
        setSessionImportError(null);
        lifecycle.current++;
        setSaving(false);
        setSnapshot(null);
        loadedSettingsRevision.current = null;
        setDraft({});
        setConfirmed(false);
        setSettingsStatus(null);
        setOpen(false);
        setResult(null);
        setSelectedTaskId(null);
        loadedConsoleKey.current = null;
        setError(false);
        setNavigationError(false);
        setOpeningSession(null);
        navigationRequest.current = null;
        (onClose ?? closeSettings)?.();
        if (focusTarget?.isConnected) focusTarget.focus({ preventScroll: true });
      };
      React.useEffect(() => {
        if (!open) return;
        panel.current?.querySelector?.('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
        const onKeyDown = event => {
          if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
          if (document.querySelector('dialog[open]:modal')) return;
          event.preventDefault();
          close();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [open]);
      const navigateSession = async (sessionId, imported = false, childId = null) => {
        if (!openManagedSession || navigationRequest.current) return;
        const epoch = lifecycle.current;
        const operation = {};
        navigationRequest.current = operation;
        setNavigationError(false);
        setOpeningSession(sessionId);
        try {
          if (childId !== null) {
            await appendTaskReference(sessionId, childId, t('referenceDraft'), () =>
              epoch === lifecycle.current && activeTab.current === 'tasks' && document.visibilityState !== 'hidden');
          } else await openManagedSession(sessionId);
          if (epoch === lifecycle.current) close();
        } catch {
          if (epoch === lifecycle.current) {
            if (imported) {
              const [key, previous] = [...sessionImportPost.outcomes].find(([, row]) => row.sessionId === sessionId) ?? [];
              if (previous) recordImportOutcome(key, { ...previous, openFailed: true });
            }
            else setNavigationError(childId ? 'referenceFailed' : 'openFailed');
          }
        } finally {
          if (navigationRequest.current === operation) navigationRequest.current = null;
          if (epoch === lifecycle.current) setOpeningSession(null);
        }
      };
      React.useEffect(() => bindManagementOpenEvent(window, () => {
        nextManagementTab = 'connections';
        setTab('connections');
        setConnectionRevision(value => value + 1);
        setOpen(true);
      }), []);
      const consoleScope = tab === 'tasks' ? 'tasks' : null;
      React.useEffect(() => {
        if (!open || !consoleScope) return;
        const pageOffset = consoleScope === 'summary' ? 0 : offset;
        const key = JSON.stringify([consoleScope, pageOffset, revision]);
        if (consoleScope === 'summary' && loadedConsoleKey.current === key) return;
        const controller = new AbortController();
        loadedConsoleKey.current = null;
        request.current = controller;
        setLoading(true);
        setError(false);
        setResult(null);
        (async () => {
          try {
            const response = await fetch(`/api/local-harness-console?offset=${pageOffset}${consoleScope === 'summary' ? '&summary=1' : ''}`, {
              credentials: 'same-origin', signal: controller.signal,
            });
            if (!response.ok) throw new Error('console unavailable');
            const data = await response.json();
            const page = data?.sessions;
            if (page?.source !== undefined && (page.source !== 'delegations' || !Array.isArray(page.items) ||
                page.items.some(item => !item || !(item.taskName === null || typeof item.taskName === 'string') ||
                  typeof item.readable !== 'boolean'))) throw new Error('invalid task metadata');
            if (data.backends !== undefined && (!Array.isArray(data.backends) || new Set(data.backends.map(row => row?.id)).size !== data.backends.length
              || data.backends.some(row => typeof row?.id !== 'string' || typeof row.configured !== 'boolean' || typeof row.available !== 'boolean'
                || (!row.configured && row.available) || row.mode !== 'inherit-dsh'))) throw new Error('invalid backend catalog');
            if (!data?.backend || typeof data.backend.id !== 'string' || typeof data.backend.available !== 'boolean' || typeof data.backend.detail !== 'string'
              || !data?.configuration || typeof data.configuration.executable !== 'string' || data.configuration.approvalPolicy !== 'never'
              || !Array.isArray(page?.items) || !Number.isSafeInteger(page.total) || page.total < 0
              || !(page.nextOffset === null || (Number.isSafeInteger(page.nextOffset) && page.nextOffset > pageOffset))
              || page.items.some(item => !item || ['hostId', 'backendId', 'state', 'cwd', 'permission'].some(key => typeof item[key] !== 'string')
                || !(item.parentId == null || typeof item.parentId === 'string') || typeof item.attached !== 'boolean')) throw new Error('invalid console response');
            if (!controller.signal.aborted) {
              loadedConsoleKey.current = key;
              setResult(data);
              if (page.items.some(item => !hasHarnessMetadata(item.backendId))) sharedConnections.load().catch(() => {});
            }
          } catch {
            if (!controller.signal.aborted) setError(true);
          } finally {
            if (!controller.signal.aborted) setLoading(false);
          }
        })();
        return () => controller.abort();
      }, [open, consoleScope, offset, revision]);
      React.useEffect(() => () => { lifecycle.current++; relayView.current = null; relayRead.current?.abort(); settingsRequest.current?.abort(); informationRequest.current?.abort(); accountDetailsRequest.current?.abort(); usageStatisticsRequest.current?.abort(); remoteConnectionRequest.current?.abort(); sessionImportRequest.current?.abort(); sessionImportSourceRequest.current?.abort(); }, []);
      const usageQueryKey = JSON.stringify([usageRange, usageHarness, usageModel, usageProject, usageDate]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'usageStatistics') return;
        if (usageNormalization.current === usageQueryKey) { usageNormalization.current = null; return; }
        const controller = new AbortController();
        usageStatisticsRequest.current = controller;
        setUsageStatisticsLoading(true);
        setUsageStatisticsError(false);
        const params = new URLSearchParams({ range: usageRange, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
        if (usageHarness) params.set('harness', usageHarness);
        if (usageModel) params.set('model', usageModel === 'unknown' ? 'unknown' : usageModel);
        if (usageProject) params.set('project', usageProject === 'unknown' ? 'unknown' : usageProject);
        if (usageDate) params.set('date', usageDate);
        const refresh = usageStatisticsRevision !== lastUsageRefreshRevision.current;
        if (refresh) { params.set('refresh', '1'); lastUsageRefreshRevision.current = usageStatisticsRevision; }
        (async () => {
          try {
            const response = await fetch(`/api/local-harness-usage-statistics?${params}`, {
              credentials: 'same-origin', signal: controller.signal,
            });
            if (!response.ok) throw new Error('usage unavailable');
            const data = await response.json();
            if (!validUsageStatistics(data)) throw new Error('invalid usage response');
            if (!controller.signal.aborted) {
              setUsageStatistics(data);
              const effective = [data.range, data.filters.harness ?? '', data.filters.model ?? '', data.filters.project ?? '', data.filters.date ?? ''];
              const effectiveKey = JSON.stringify(effective);
              setUsageStatisticsKey(effectiveKey);
              // Normalize controls to the Host's effective filters without collecting a second time.
              if (effectiveKey !== usageQueryKey) {
                usageNormalization.current = effectiveKey;
                setUsageRange(effective[0]); setUsageHarness(effective[1]); setUsageModel(effective[2]);
                setUsageProject(effective[3]); setUsageDate(effective[4]);
              }
              setUsageStatisticsError(false);
            }
          } catch {
            if (!controller.signal.aborted) setUsageStatisticsError(true);
          } finally {
            if (!controller.signal.aborted) setUsageStatisticsLoading(false);
          }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, usageRange, usageHarness, usageModel, usageProject, usageDate, usageStatisticsRevision]);
      React.useEffect(() => {
        if (!open) return;
        const update = () => setConnectionView(sharedConnections.getSnapshot());
        const unsubscribe = sharedConnections.subscribe(update);
        const refresh = () => { update(); if (pageVisible && tab === 'connections') sharedConnections.load(true, undefined, true).catch(() => {}); };
        refresh();
        window.addEventListener('focus', refresh);
        return () => { unsubscribe(); window.removeEventListener('focus', refresh); };
      }, [open, pageVisible, tab, connectionRevision]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'connections' || !connectionSaving || !['install', 'update', 'check-updates'].includes(connectionView.action)) return;
        let stopped = false, timer;
        const poll = async () => {
          try { await sharedConnections.inspectOperation(); } catch { /* The pending POST remains authoritative; never replay it. */ }
          if (!stopped) timer = window.setTimeout?.(poll, 700);
        };
        timer = window.setTimeout?.(poll, 700);
        return () => { stopped = true; window.clearTimeout?.(timer); };
      }, [open, pageVisible, tab, connectionSaving, connectionView.action]);
      const mutateConnection = async (body, preference = false) => {
        const displayOnly = preference && ['move', 'reset-order'].includes(body.action);
        if (connectionLoading || connectionSaving && !displayOnly || connectionView.displaySaving || connectionView.status === 'unknown') return;
        const epoch = lifecycle.current;
        setConnectionNotice(null);
        try {
          const result = await sharedConnections.mutate(body, preference);
          if (epoch !== lifecycle.current) return;
          if (['configured', 'preferences-applied', 'checked'].includes(result.kind)) {
            setConnectionNotice(result.kind === 'checked' ? 'updatesChecked' : result.kind === 'configured' ? 'connectionApplied' : ['move', 'reset-order'].includes(body.action) ? 'orderApplied' : 'preferenceApplied');
            if (!displayOnly && result.kind !== 'checked') setSettingsRevision(value => value + 1);
            if (body.harness && ['set-launch', 'reset-launch'].includes(body.action)) setLaunchDrafts(previous => {
              const next = { ...previous }; delete next[body.harness]; return next;
            });
            setPendingLaunch(null);
          }
        } catch { /* Shared state preserves failure or uncertainty across page unmount. */ }
      };
      const startCliDownloads = async ids => {
        if (connectionLoading || connectionSaving || connectionView.status === 'unknown') return;
        const epoch=lifecycle.current;
        setConnectionNotice(null);
        try {
          await sharedConnections.downloadMissing(ids);
          if(epoch===lifecycle.current)setSettingsRevision(value=>value+1);
        }catch{if(epoch===lifecycle.current)setConnectionNotice('connectionFailed');}
      };
      const connectionDiagnostic = item => {
        if (item.status === 'found') return t('detectedHint');
        if (item.diagnostic === 'not-found') return t('diagnosticNotFound');
        if (item.diagnostic === 'wrong-cli') return t('diagnosticWrongCli');
        if (item.diagnostic === 'unsupported-version') return t('diagnosticUnsupportedVersion');
        if (item.diagnostic === 'unsupported-architecture') return t('diagnosticUnsupportedArchitecture');
        if (item.diagnostic === 'timeout') return t('diagnosticTimeout');
        if (item.diagnostic === 'command-failed') return t('diagnosticCommandFailed');
        if (item.diagnostic === 'probe-failed') return t('diagnosticProbeFailed');
        if (item.diagnostic) return t('diagnosticOther');
        if (!item.canInstall && item.status !== 'configured') return t('installUnavailable');
        return null;
      };
      // A refreshed directory read must wait for ownership at the same information revision.
      const remoteOwnership = informationResult?.revision === informationRevision ? informationRemoteOwnership(information) : null;
      const remoteFeatureActive = remoteOwnership?.state === 'active';
      const remoteOwnershipPending = !remoteOwnership && !informationError;
      const refreshRemoteConnections = () => {
        setInformationRevision(value => value + 1);
        setConnectionRevision(value => value + 1);
      };
      React.useEffect(() => {
        remoteConnectionEpoch.current++;
        if (!open || !pageVisible || tab !== 'remoteConnections') return;
        if (!remoteFeatureActive) {
          setRemoteConnectionLoading(false);
          setRemoteConnectionData(null);
          setRemoteConnectionStatus(null);
          return;
        }
        const controller = new AbortController(); remoteConnectionRequest.current = controller;
        setRemoteConnectionLoading(true);
        (async () => {
          try {
            const response = await fetch('/api/local-harness-remote-connections', { credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) throw new Error('remote connections unavailable');
            const data = await response.json();
            if (!validRemoteConnections(data)) throw new Error('invalid remote connections');
            if (!controller.signal.aborted) {
              remoteConnectionPost.uncertain = Boolean(remoteConnectionPost.current || data.operation);
              setRemoteConnectionData(data);
              setRemoteConnectionStatus(remoteConnectionPost.uncertain ? 'remoteUnknown' : null);
            }
          } catch {
            if (!controller.signal.aborted) {
              setRemoteConnectionData(null);
              setRemoteConnectionStatus('remoteStoreUnavailable');
            }
          } finally {
            if (!controller.signal.aborted) setRemoteConnectionLoading(false);
          }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, connectionRevision, remoteFeatureActive]);
      const runRemoteConnectionAction = async body => {
        if (!remoteFeatureActive || !pageVisible || activeTab.current !== 'remoteConnections' || !remoteConnectionData || remoteConnectionPost.current || remoteConnectionPost.uncertain || remoteConnectionLoading || remoteConnectionSaving || remoteConnectionData.operation) return;
        remoteConnectionRequest.current?.abort();
        remoteConnectionPost.current = true; setRemoteConnectionSaving(true); setRemoteConnectionStatus(null);
        const epoch = lifecycle.current;
        const viewEpoch = remoteConnectionEpoch.current;
        const currentView = () => epoch === lifecycle.current && viewEpoch === remoteConnectionEpoch.current;
        try {
          const response = await fetch('/api/local-harness-remote-connections', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, expectedRevision: remoteConnectionData.revision }),
          });
          const data = await response.json();
          const applied = response.ok && validRemoteConnections(data) && data.operation === null;
          // A detached or interrupted POST needs a fresh read before another mutation.
          remoteConnectionPost.uncertain = !currentView() || !applied && !['invalid', 'duplicate-name'].includes(data?.error?.code);
          if (!currentView()) return;
          if (applied) {
            setRemoteConnectionData(data);
            setRemoteConnectionStatus(null);
            return data;
          }
          const code = data?.error?.code;
          setRemoteConnectionStatus(response.ok ? 'remoteUnknown' : code === 'invalid' ? 'remoteInvalid'
            : code === 'duplicate-name' ? 'remoteDuplicate'
              : code === 'conflict' ? 'remoteConflict'
                : code === 'busy' || code === 'unknown' ? 'remoteUnknown'
                  : 'remoteStoreUnavailable');
          return null;
        } catch {
          remoteConnectionPost.uncertain = true;
          if (currentView()) setRemoteConnectionStatus('remoteUnknown');
          return null;
        } finally {
          remoteConnectionPost.current = false;
          if (epoch === lifecycle.current) setRemoteConnectionSaving(false);
        }
      };
      const saveRemoteConnection = async event => {
        event.preventDefault();
        const draft = {
          ...remoteConnectionDraft,
          port: remoteConnectionDraft.port === '' ? null : Number(remoteConnectionDraft.port),
          identityPath: remoteConnectionDraft.identityPath.trim() || null,
        };
        const result = await runRemoteConnectionAction({
          action: 'save', ...(remoteConnectionEditing ? { id: remoteConnectionEditing } : {}), draft,
        });
        if (result) {
          setRemoteConnectionDraft({ name: '', host: '', port: '', identityPath: '' });
          setRemoteConnectionEditing(null);
        }
      };
      const editRemoteConnection = item => {
        setRemoteConnectionEditing(item.id);
        setRemoteConnectionDraft({
          name: item.name, host: item.host, port: item.port === null ? '' : String(item.port),
          identityPath: item.identityPath ?? '',
        });
      };
      const cancelRemoteConnectionEdit = () => {
        setRemoteConnectionEditing(null);
        setRemoteConnectionDraft({ name: '', host: '', port: '', identityPath: '' });
        setRemoteConnectionStatus(null);
      };
      const remoteDiagnosticKey = code => ({
        'ssh-unavailable': 'remoteSshMissing',
        'ssh-authentication': 'remoteAuthFailure',
        'ssh-host-key': 'remoteHostKeyFailure',
        'ssh-timeout': 'remoteTimeout',
      })[code] ?? 'remoteProbeFailure';
      React.useEffect(() => {
        if (!open || !pageVisible || !informationTab || informationResult?.revision === informationRevision) return;
        const controller = new AbortController();
        informationRequest.current = controller;
        setInformationLoading(true);
        setInformationError(false);
        (async () => {
          try {
            const response = await fetch('/api/local-harness-information', { credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) throw new Error('information unavailable');
            const data = await response.json();
            if (!validInformation(data)) throw new Error('invalid information');
            if (!controller.signal.aborted) setInformationResult({ revision: informationRevision, data });
          } catch { if (!controller.signal.aborted) setInformationError(true); }
          finally { if (!controller.signal.aborted) setInformationLoading(false); }
        })();
        return () => controller.abort();
      }, [open, pageVisible, informationTab, informationRevision]);
      React.useEffect(() => {
        if (!open || tab !== 'accounts' || loadedAccountDetailsRevision.current === accountDetailsRevision) return;
        const controller = new AbortController();
        accountDetailsRequest.current = controller;
        setAccountDetailsLoading(true);
        setAccountDetailsError(false);
        setAccountDetails(null);
        (async () => {
          try {
            const timezoneOffsetSeconds = -new Date().getTimezoneOffset() * 60;
            const response = await fetch('/api/local-harness-account-details', {
              credentials: 'same-origin',
              signal: controller.signal,
              headers: {
                'x-dsh-account-locale': accountLocale(),
                'x-dsh-account-timezone-offset': String(timezoneOffsetSeconds),
              },
            });
            if (!response.ok) throw new Error('account details unavailable');
            const data = await response.json();
            if (!validAccountDetails(data)) throw new Error('invalid account details');
            if (!controller.signal.aborted) {
              loadedAccountDetailsRevision.current = accountDetailsRevision;
              setAccountDetails(data);
            }
          } catch { if (!controller.signal.aborted) setAccountDetailsError(true); }
          finally { if (!controller.signal.aborted) setAccountDetailsLoading(false); }
        })();
        return () => {
          controller.abort();
          if (accountDetailsRequest.current === controller) {
            accountDetailsRequest.current = null;
            loadedAccountDetailsRevision.current = null;
            setAccountDetails(null);
          }
        };
      }, [open, tab, accountDetailsRevision]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'sessionImport') return;
        const controller = new AbortController();
        sessionImportSourceRequest.current = controller;
        setSessionImportSources(null);
        setSessionImportSourcesError(false);
        setSessionImportPage(null);
        setSessionImportLoading(false);
        setSessionImportError(null);
        (async () => {
          try {
            const { response, data } = await ownerJson('/api/local-harness-session-import-sources', { signal: controller.signal });
            if (!response.ok || !validImportSources(data)) throw Error('sources unavailable');
            if (controller.signal.aborted) return;
            setSessionImportSources({ ...data, revision: sessionImportRevision });
            setSessionImportHarness(previous => {
              if (data.harnesses.some(row => row.harnessId === previous)) return previous;
              setSessionImportOffset(0);
              return data.harnesses[0]?.harnessId ?? null;
            });
          } catch { if (!controller.signal.aborted) setSessionImportSourcesError(true); }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, sessionImportRevision]);
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'sessionImport' || !sessionImportSource || sessionImportSources.revision !== sessionImportRevision) return;
        const controller = new AbortController();
        sessionImportRequest.current = controller;
        setSessionImportLoading(true);
        setSessionImportError(null);
        setSessionImportPage(null);
        (async () => {
          try {
            const query = `?harnessId=${encodeURIComponent(sessionImportHarness)}&offset=${sessionImportOffset}&query=${encodeURIComponent(sessionImportQuery)}&limit=50`;
            const response = await fetch(`/api/local-harness-session-import${query}`, {
              credentials: 'same-origin',
              signal: controller.signal,
            });
            const data = await response.json();
            if (!response.ok) {
              if (!controller.signal.aborted) setSessionImportError({ key: sessionImportListErrorKeys[data?.error?.code] ?? 'sessionImportLoadFailed' });
              return;
            }
            if (!validSessionImportPage(data, sessionImportHarness)) throw new Error('invalid Session import page');
            if (!controller.signal.aborted) setSessionImportPage({ ...data, key: sessionImportKey });
          } catch {
            if (!controller.signal.aborted) setSessionImportError({ key: 'sessionImportLoadFailed' });
          } finally {
            if (!controller.signal.aborted) setSessionImportLoading(false);
          }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, sessionImportHarness, sessionImportSources, sessionImportOffset, sessionImportQuery, sessionImportListRevision, sessionImportRevision]);
      const importSession = async (candidate, harnessId, view) => {
        const key = importIdentityKey(harnessId, candidate.nativeSessionId);
        if (!open || !pageVisible || activeTab.current !== 'sessionImport' || sessionImportView.current !== view || !visibleImportPage
          || sessionImportLoading || sessionImportPost.current || sessionImportPost.outcomes.get(key)?.blocked
          || candidate.running === true || !validSessionImportCandidate(candidate, harnessId)) return;
        const operation = { harnessId, nativeSessionId: candidate.nativeSessionId };
        sessionImportPost.current = operation;
        notifyImports();
        setSessionImportError(null);
        const epoch = lifecycle.current;
        const current = () => epoch === lifecycle.current && sessionImportView.current === view;
        const failed = (errorKey, sessionId, blocked = false) => recordImportOutcome(key, {
          type: 'error', harnessId, key: errorKey, sessionId, blocked, openFailed: false,
        });
        try {
          const response = await fetch('/api/local-harness-session-import', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(operation),
          });
          const data = await response.json();
          if (!response.ok) {
            const errorKey = sessionImportErrorKeys[data?.error?.code] ?? 'sessionImportUncertain';
            const sessionId = data?.error?.code === 'session-import-uncertain' && validImportSessionId(data.error.sessionId, harnessId) ? data.error.sessionId : null;
            failed(errorKey, sessionId, ['sessionImportUncertain', 'sessionImportDurability', 'sessionImportIdentityMismatch'].includes(errorKey));
            return;
          }
          if (!validSessionImportResult(data, harnessId)) {
            failed('sessionImportUncertain', null, true);
            return;
          }
          recordImportOutcome(key, {
            type: 'success', harnessId, blocked: true,
            key: data.imported ? 'sessionImportAlreadyImported' : 'sessionImportImported',
            title: data.title ?? candidate.title,
            sessionId: data.sessionId,
            openFailed: false,
          });
          if (current()) {
            setSessionImportOffset(0);
            setSessionImportListRevision(value => value + 1);
            await navigateSession(data.sessionId, true);
          }
        } catch {
          failed('sessionImportUncertain', null, true);
        } finally {
          if (sessionImportPost.current === operation) sessionImportPost.current = false;
          notifyImports();
        }
      };
      React.useEffect(() => {
        if (!open || !pageVisible || tab !== 'configuration' || loadedSettingsRevision.current === settingsRevision) return;
        const controller = new AbortController();
        settingsRequest.current = controller;
        const overlapsPost = postPending.current;
        setSettingsLoading(true);
        setSettingsStatus(previous => previous === 'settingsApplied' ? previous : null);
        (async () => {
          try {
            const response = await fetch('/api/local-harness-settings', { credentials: 'same-origin', signal: controller.signal });
            if (!response.ok) throw new Error('unavailable');
            const data = await response.json();
            if (typeof data?.revision !== 'string' || typeof data.generation !== 'string' || data.reloadImpact !== 'closes-idle-handles' || !validConfiguration(data.configuration)) throw new Error('invalid');
            if (sharedConnections.getSnapshot().status === 'unknown' && !postPending.current) {
              await sharedConnections.load(true, undefined, true);
            }
            if (!controller.signal.aborted) {
              loadedSettingsRevision.current = settingsRevision;
              if (overlapsPost || postPending.current) setSettingsStatus('settingsUnknown');
              setSnapshot(data);
              setDraft(Object.fromEntries(settingsKeys.map(key => [key, String(data.configuration[key])])));
              setConfirmed(false);
            }
          } catch {
            if (!controller.signal.aborted) setSettingsStatus('settingsFailed');
          } finally { if (!controller.signal.aborted) setSettingsLoading(false); }
        })();
        return () => controller.abort();
      }, [open, pageVisible, tab, settingsRevision]);
      const candidate = { executable: snapshot?.configuration.executable, ...Object.fromEntries(settingsKeys.map(key => [key, typeof draft[key] === 'string' && /^\d+$/.test(draft[key]) ? Number(draft[key]) : NaN])) };
      const changes = Object.fromEntries(settingsKeys.filter(key => snapshot && candidate[key] !== snapshot.configuration[key]).map(key => [key, candidate[key]]));
      const canSave = snapshot && !settingsLoading && !saving && !postPending.current && !['working', 'busy', 'unknown', 'loading'].includes(connectionView.status) && !['conflict', 'settingsUnknown', 'settingsFailed', 'settingsUnavailable'].includes(settingsStatus) && Object.keys(changes).length > 0 && confirmed && validConfiguration(candidate);
      const save = async () => {
        if (!canSave || postPending.current) return;
        const finishOwnerWrite = sharedConnections.claimOwnerWrite();
        if (!finishOwnerWrite) return;
        let outcome = 'unknown';
        postPending.current = true;
        const epoch = lifecycle.current;
        setSaving(true);
        setSettingsStatus(null);
        try {
          // A POST may complete server-side even after the page closes. Never pretend abort is rollback.
          const response = await fetch('/api/local-harness-settings', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedRevision: snapshot.revision, changes, confirmReload: true }) });
          const data = await response.json();
          const applied = response.ok && data?.status === 'applied' && typeof data.revision === 'string' && typeof data.generation === 'string' && data.reloadImpact === 'closes-idle-handles' && validConfiguration(data.configuration);
          if (applied || data?.error?.code && data.error.code !== 'unknown') outcome = 'known';
          if (lifecycle.current !== epoch) return;
          if (applied) {
            setSnapshot(data);
            setDraft(Object.fromEntries(settingsKeys.map(key => [key, String(data.configuration[key])])));
            setConfirmed(false);
            setSettingsStatus('settingsApplied');
            setRevision(value => value + 1);
            setSettingsRevision(value => value + 1);
          } else {
            const code = data?.error?.code;
            setSettingsStatus(response.status === 409 && code === 'conflict' ? 'conflict' : response.status === 409 && code === 'busy' ? 'busy' : response.status === 400 && code === 'invalid' ? 'settingsInvalid' : response.status === 503 && code === 'unavailable' ? 'settingsUnavailable' : 'settingsUnknown');
          }
        } catch { if (lifecycle.current === epoch) setSettingsStatus('settingsUnknown'); }
        finally { finishOwnerWrite(outcome); postPending.current = false; if (lifecycle.current === epoch) setSaving(false); }
      };
      const field = (label, value) => h('div', { style: { overflowWrap: 'anywhere', padding: '6px 0' } },
        h('strong', null, label), ': ', value == null ? t('unknown') : String(value));
      const sessions = result?.sessions;
      const stateLabel = value => t(value === 'failed' ? 'taskFailed' : value === 'waiting-approval' ? 'waitingApproval'
        : value === 'waiting-answer' ? 'waitingAnswer' : ['ready', 'idle', 'running', 'reserved', 'completed', 'cancelled'].includes(value) ? value : 'unknownState');
      const permissionLabel = value => t(value === 'inherit-dsh' ? 'inheritedPermission' : value === 'read-only' ? 'readOnly' : value === 'workspace-write' ? 'workspaceWrite' : 'unknownState');
      const harnessMark = (id,catalog) => h(HarnessMark, { harnessId: id, size: 20, catalog });
      const usageData = usageStatisticsKey === usageQueryKey ? usageStatistics : null;
      const usageNumber = value => value === null ? '—' : new Intl.NumberFormat(accountLocale()).format(value);
      const usageSum = (...values) => values.every(value => value !== null) && Number.isSafeInteger(values.reduce((sum, value) => sum + value, 0))
        ? values.reduce((sum, value) => sum + value, 0) : null;
      const usageInputWithoutCache = total => {
        const cache = usageSum(total.cachedInputTokens, total.cacheWriteInputTokens);
        return total.inputTokens === null || cache === null ? null : Math.max(0, total.inputTokens - cache);
      };
      const usageIncomplete = row => row.tokenCountsComplete === false || row.cacheCountsComplete === false
        || row.unmeteredRequests > 0 || row.partialInputRequests > 0 || usageData?.reading.complete === false;
      const usageTokenValue = (row, value) => row.requests > 0 && row.unmeteredRequests === row.requests ? null : value;
      const usageTokenCell = (row, value) => h('td', null, usageNumber(usageTokenValue(row, value)),
        value !== null && usageTokenValue(row, value) !== null && usageIncomplete(row) ? h('small', { className: 'local-usage-detail' }, t('usageKnownSubtotal')) : null);
      const usageMoney = (value, currency) => value === null ? '—'
        : `${currency} ${new Intl.NumberFormat(accountLocale(), { maximumSignificantDigits: 12 }).format(value)}`;
      const usageCostStatus = cost => t({ empty: 'usageCostEmpty', unknown: 'usageCostUnknown', partial: 'usageCostPartial',
        complete: 'usageCostComplete', 'mixed-currency': 'usageCostMixed', overflow: 'usageCostOverflow' }[cost.status]);
      const usageCostCell = cost => h('td', null, cost ? h('div', { className: 'local-usage-row-cost' },
        usageCostStatus(cost), ...cost.byCurrency.map(row => h('small', { key: row.currency, className: 'local-usage-detail' },
          t('usageKnownSubtotal'), ': ', usageMoney(row.amount, row.currency))),
        cost.estimatedRequests ? h('small', { className: 'local-usage-detail' }, t('usageEstimated'), ': ', usageNumber(cost.estimatedRequests)) : null) : '—');
      const usageHarnessName = id => id ? harnessDisplayName(id) : t('usageUnknownHarness');
      const usageLabel = (value, key) => value === null ? t(key) : String(value);
      const usageCsvUrl = (format = 'csv') => {
        const params = new URLSearchParams({
          range: usageData.range,
          timeZone: usageData.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          format,
        });
        for (const key of ['harness', 'model', 'project', 'date']) if (usageData.filters[key] !== null) params.set(key, usageData.filters[key]);
        return `/api/local-harness-usage-statistics?${params}`;
      };
      const usageSection = (title, content) => h('section', { className: 'local-usage-section' }, h('h3', null, title), content);
      const usageCosts = data => {
        const cost = data.totals.cost;
        if (!cost) return null;
        const date = value => {
          try { return new Intl.DateTimeFormat(accountLocale(), { dateStyle: 'short', timeStyle: 'short', timeZone: data.timeZone || 'UTC' }).format(value); }
          catch { return String(value); }
        };
        const fact = (key, value) => h('div', { key }, h('dt', null, t(key)), h('dd', null, value));
        return usageSection(t('usageCost'), h('div', { className: 'local-usage-cost-summary' },
          h('p', { role: 'status' }, usageCostStatus(cost)),
          h('dl', { className: 'local-usage-cost-facts' },
            fact('usageCostAmount', cost.complete && cost.amount !== null && cost.currency !== null ? usageMoney(cost.amount, cost.currency) : '—'),
            fact('usageCostKnown', usageNumber(cost.knownRequests)), fact('usageCostUnknownRequests', usageNumber(cost.unknownRequests)),
            fact('usageReported', usageNumber(cost.reportedRequests)), fact('usageEstimated', usageNumber(cost.estimatedRequests))),
          cost.estimatedRequests ? h('p', { className: 'local-native-muted' }, t('usageEstimatesNote')) : null,
          !cost.sourceComplete && data.reading.complete ? h(DiagnosticDisclosure, { label: t('usagePartialStatus'), detailsLabel: t('diagnosticDetails'), messages: [t('usageSourceIncomplete')] }) : null,
          cost.byCurrency.length ? h('div', { className: 'local-usage-table-scroll' },
            h('table', { className: 'local-usage-table', 'aria-label': t('usageCostSubtotals') },
              h('caption', null, t('usageCostSubtotals')), h('thead', null, h('tr', null,
                ['usageCurrency', 'usageAmount', 'usageCount'].map(key => h('th', { key, scope: 'col' }, t(key))))),
              h('tbody', null, cost.byCurrency.map(row => h('tr', { key: row.currency },
                h('th', { scope: 'row' }, row.currency), h('td', null, usageMoney(row.amount, row.currency)), h('td', null, usageNumber(row.requests))))))) : null,
          cost.sources.length || cost.sourcesTruncated ? h('details', { className: 'local-usage-cost-sources' },
            h('summary', null, t('usageCostSources')),
            h('ul', null, cost.sources.map((source, index) => h('li', { key: index },
              h('strong', null, source.source), ' · ', t(source.kind === 'reported' ? 'usageReportedSource' : 'usageEstimatedSource'), ' · ', source.currency,
              source.kind === 'estimated' ? h('div', { className: 'local-usage-detail' },
                source.provider, ' / ', source.model, ' · ', t('usageUnitTokens'), ': ', usageNumber(source.unitTokens),
                h('div', null, t('usageEffectiveFrom'), ': ', date(source.effectiveFromMs), ' · ',
                  source.effectiveToMs === undefined ? t('usageEffectiveOpen') : `${t('usageEffectiveBefore')}: ${date(source.effectiveToMs)}`)) : null))),
            cost.sourcesTruncated ? h('p', null, t('usageCostTruncated')) : null) : null));
      };
      const usageRows = (rows, kind, selected) => {
        const valueOf = row => kind === 'harness' ? row.harness : kind === 'model' ? row.model : row.project;
        const labelOf = value => kind === 'harness' ? usageHarnessName(value) : usageLabel(value, kind === 'model' ? 'usageUnknownModel' : 'usageUnknownProject');
        const choose = value => {
          const next = value === null ? 'unknown' : value;
          if (kind === 'harness') setUsageHarness(selected === next ? '' : next);
          else if (kind === 'model') setUsageModel(selected === next ? '' : next);
          else setUsageProject(selected === next ? '' : next);
        };
        const rowNode = row => {
          const value = valueOf(row);
          const key = value === null ? 'unknown' : value;
          const share = row.uncachedTokens !== null && usageData.totals.uncachedTokens > 0 ? Math.min(100, row.uncachedTokens / usageData.totals.uncachedTokens * 100) : 0;
          return h('tr', { key: `${kind}:${key}` },
            h('th', { scope: 'row' },
              h('button', { type: 'button', className: 'local-usage-filter-link', 'aria-pressed': selected === key, onClick: () => choose(value), title: typeof value === 'string' ? value : undefined }, labelOf(value)),
              h('span', { className: 'local-usage-share-track', 'aria-hidden': true }, h('span', { className: 'local-usage-share-fill', style: { width: `${share}%` } }))),
            h('td', null, usageNumber(row.requests)),
            usageTokenCell(row, row.uncachedTokens),
            usageTokenCell(row, usageSum(row.cachedInputTokens, row.cacheWriteInputTokens)),
            usageData.totals.cost ? usageCostCell(row.cost) : null);
        };
        const table = list => h('div', { className: 'local-usage-table-scroll' },
          h('table', { className: 'local-usage-table' },
            h('thead', null, h('tr', null,
              [kind === 'harness' ? t('usageHarness') : kind === 'model' ? t('usageModel') : t('usageProject'), t('usageCount'), t('usageTokenCount'), t('usageCacheCount'), ...(usageData.totals.cost ? [t('usageCostColumn')] : [])]
                .map((label, index) => h('th', { key: index, scope: 'col' }, label)))),
            h('tbody', null, list.map(rowNode))));
        return rows.length
          ? h('div', null, table(rows.slice(0, 6)), rows.length > 6
            ? h('details', { className: 'local-usage-more' }, h('summary', null, t('usageMore').replace('{count}', String(rows.length - 6))), table(rows.slice(6)))
            : null)
          : h('p', { className: 'local-native-muted' }, t('usageNoRows'));
      };
      const usageTrend = data => {
        if (data.range === 'today' || !data.daily.length) return null;
        const monthly = data.daily.length > 120;
        const buckets = new Map();
        for (const row of data.daily) {
          const tokens = usageTokenValue(row, row.uncachedTokens);
          const key = monthly ? row.date.slice(0, 7) : row.date;
          const bucket = buckets.get(key) ?? { key, total: 0, harnesses: new Map() };
          bucket.total = usageSum(bucket.total, tokens);
          bucket.harnesses.set(row.harness, usageSum(bucket.harnesses.has(row.harness) ? bucket.harnesses.get(row.harness) : 0, tokens));
          buckets.set(key, bucket);
        }
        const items = [...buckets.values()];
        const max = Math.max(1, ...items.map(item => item.total).filter(value => value !== null));
        const names = [...new Set(data.daily.map(row => row.harness))];
        const colors = ['#159b88', '#5377d6', '#d39231', '#bd6070', '#7372a8'];
        const bars = items.map(item => {
          const key = item.key;
          const segments = names.map((name, index) => {
            const count = item.harnesses.get(name);
            return count ? h('span', { key: name, className: 'local-usage-trend-segment', style: { height: `${Math.max(1, count / max * 100)}%`, background: colors[index % colors.length] } }) : null;
          });
          const Tag = monthly ? 'div' : 'button';
          return h(Tag, {
            key, type: monthly ? undefined : 'button',
            className: `local-usage-trend-bar${usageDate === key ? ' is-selected' : ''}${item.total === null ? ' is-unknown' : ''}`,
            title: `${key} · ${usageNumber(item.total)}`,
            'aria-label': `${key}: ${usageNumber(item.total)} ${t('usageTokenCount')}`,
            'aria-pressed': monthly ? undefined : usageDate === key,
            onClick: monthly ? undefined : () => setUsageDate(usageDate === key ? '' : key),
          }, item.total === null ? '—' : segments);
        });
        const ticks = items.length > 2 ? [items[0], items[Math.floor((items.length - 1) / 2)], items.at(-1)] : items;
        return usageSection(t('usageTrend'), h('div', null,
          h('div', { className: 'local-usage-legend' }, names.map((name, index) => h('span', { key: name }, h('i', { style: { background: colors[index % colors.length] } }), usageHarnessName(name)))),
          h('div', { className: 'local-usage-trend', role: 'group', 'aria-label': t('usageTrend'), style: { gridTemplateColumns: `repeat(${items.length}, minmax(2px, 1fr))` } }, bars),
          h('div', { className: 'local-usage-trend-axis' }, ticks.map(item => h('span', { key: item.key }, item.key))),
          items.some(item => item.total === null) ? h('p', { className: 'local-native-muted' }, t('usageChartUnknown')) : null));
      };
      const usageHourly = data => {
        const oneDay = data.range === 'today' || Boolean(data.filters.date);
        const values = new Map();
        for (const row of data.hourly) {
          const slot = oneDay ? row.hour : row.weekday * 24 + row.hour;
          values.set(slot, usageSum(values.has(slot) ? values.get(slot) : 0, usageTokenValue(row, row.uncachedTokens)));
        }
        const max = Math.max(1, ...[...values.values()].filter(value => value !== null));
        if (oneDay) return usageSection(t('usageTimeOfDay'), h('div', null,
          h('div', { className: 'local-usage-hours' }, Array.from({ length: 24 }, (_, hour) => {
            const value = values.has(hour) ? values.get(hour) : 0;
            return h('div', { key: hour, className: `local-usage-hour-column${value === null ? ' is-unknown' : ''}`, title: `${String(hour).padStart(2, '0')}:00 · ${usageNumber(value)}` },
              value === null ? '—' : h('span', { style: { height: value ? `${Math.max(2, value / max * 100)}%` : '0%' } }));
          })),
          h('div', { className: 'local-usage-hour-axis' }, ['00', '06', '12', '18', '23'].map(hour => h('span', { key: hour }, `${hour}:00`)))));
        const weekday = new Intl.DateTimeFormat(accountLocale(), { weekday: 'short' });
        const weekdays = Array.from({ length: 7 }, (_, day) => weekday.format(new Date(Date.UTC(2026, 9, 4 + day, 12))));
        const children = [h('span', { key: 'blank' }), ...Array.from({ length: 24 }, (_, hour) => h('span', { key: `h${hour}`, className: 'local-usage-hour-label' }, hour % 3 === 0 ? String(hour) : ''))];
        for (let day = 0; day < 7; day++) {
          children.push(h('span', { key: `d${day}`, className: 'local-usage-weekday' }, weekdays[day]));
          for (let hour = 0; hour < 24; hour++) {
            const slot = day * 24 + hour;
            const value = values.has(slot) ? values.get(slot) : 0;
            const level = value ? Math.max(1, Math.ceil(value / max * 5)) : 0;
            children.push(h('span', { key: `c${day}-${hour}`, className: `local-usage-heat-cell is-level-${level}${value === null ? ' is-unknown' : ''}`, title: `${weekdays[day]} ${String(hour).padStart(2, '0')}:00 · ${usageNumber(value)}` }));
          }
        }
        return usageSection(t('usageTimeOfDay'), h('div', { className: 'local-usage-heatmap', role: 'img', 'aria-label': t('usageTimeOfDay') }, children));
      };
      const usageSessionRows = data => {
        const rows = data.sessions;
        const makeTable = list => {
          const body = list.map(session => h('tr', { key: `${session.harness}:${session.sessionId}` },
            h('th', { scope: 'row' },
              h('span', { className: 'local-usage-session-title', title: session.title || session.sessionId }, session.title || t('usageNoTitle')),
              h('small', { title: session.sessionId }, session.sessionId),
              session.project ? h('button', {
                type: 'button', className: 'local-usage-filter-link local-usage-project-link',
                'aria-pressed': usageProject === session.project, title: session.project,
                onClick: () => setUsageProject(usageProject === session.project ? '' : session.project),
              }, session.project.split('/').filter(Boolean).at(-1) || session.project) : null),
            h('td', null, usageHarnessName(session.harness)),
            h('td', null, usageNumber(session.requests)),
            usageTokenCell(session, session.uncachedTokens),
            data.totals.cost ? usageCostCell(session.cost) : null,
            h('td', null, new Intl.DateTimeFormat(accountLocale(), { dateStyle: 'short', timeStyle: 'short' }).format(session.lastAtMs))));
          return h('div', { className: 'local-usage-table-scroll' },
            h('table', { className: 'local-usage-table local-usage-session-table' },
              h('thead', null, h('tr', null,
                [t('usageSession'), t('usageHarness'), t('usageCount'), t('usageTokenCount'), ...(data.totals.cost ? [t('usageCostColumn')] : []), t('usageLastActive')]
                  .map((label, index) => h('th', { key: index, scope: 'col' }, label)))),
              h('tbody', null, body)));
        };
        return usageSection(t('usageTopSessions'), rows.length
          ? h('div', null, makeTable(rows.slice(0, 10)), rows.length > 10
            ? h('details', { className: 'local-usage-more' }, h('summary', null, t('usageMore').replace('{count}', String(rows.length - 10))), makeTable(rows.slice(10)))
            : null)
          : h('p', { className: 'local-native-muted' }, t('usageNoRows')));
      };
      const renderUsageStatistics = () => {
        const data = usageData;
        const ranges = [['today', 'usageToday'], ['7d', 'usage7d'], ['30d', 'usage30d'], ['90d', 'usage90d'], ['all', 'usageAll']];
        const select = (name, label, value, options, update) => h('label', { className: 'local-usage-control' },
          h('span', null, label), h('select', { name, 'aria-label': label, value, style: controlStyle, onChange: event => update(event.target.value) },
            options.map(item => h('option', { key: item.value, value: item.value }, item.label))));
        const filters = h('div', { className: 'local-usage-filters' },
          h('div', { className: 'local-usage-control local-usage-range' }, h('span', null, t('usageRange')),
            h('div', { role: 'group', 'aria-label': t('usageRange') }, ranges.map(([value, key]) => h('button', {
              key: value, type: 'button', className: 'local-usage-range-button', 'aria-pressed': usageRange === value,
              onClick: () => { setUsageRange(value); setUsageDate(''); },
            }, t(key))))),
          select('usageHarness', t('usageHarness'), usageHarness, [{ value: '', label: t('usageAllHarnesses') }, ...(data?.options.harnesses ?? []).map(value => ({ value, label: usageHarnessName(value) }))], setUsageHarness),
          select('usageModel', t('usageModel'), usageModel, [{ value: '', label: t('usageAllModels') }, ...(data?.options.models ?? []).map(value => ({ value: value === null ? 'unknown' : value, label: usageLabel(value, 'usageUnknownModel') }))], setUsageModel),
          select('usageProject', t('usageProject'), usageProject, [{ value: '', label: t('usageAllProjects') }, ...(data?.options.projects ?? []).map(value => ({ value: value === null ? 'unknown' : value, label: usageLabel(value, 'usageUnknownProject') }))], setUsageProject),
          h('label', { className: 'local-usage-control' }, h('span', null, t('usageDate')),
            h('input', { name: 'usageDate', type: 'date', value: usageDate, min: data?.from ?? undefined, max: data?.to, 'aria-label': t('usageDate'), onChange: event => setUsageDate(event.target.value) })),
          usageDate ? h('button', { type: 'button', className: 'local-usage-clear', onClick: () => setUsageDate('') }, t('usageClearDate')) : null,
          data ? h('a', { className: 'local-usage-export', href: usageCsvUrl(), download: t('usageCsvFilename') }, t('usageExportCsv')) : null,
          data?.capabilities?.formats.includes('cost-csv') ? h('a', { className: 'local-usage-export', href: usageCsvUrl('cost-csv'), download: 'dsh-usage-costs.csv' }, t('usageExportCostCsv')) : null);
        const notices = h('div', { className: 'local-usage-notices' },
          usageStatisticsLoading ? h('p', { role: 'status' }, t('usageLoading')) : null,
          data ? h('p', { className: 'local-native-muted' }, data.coverage
            ? `${t('usageNote')}: ${data.coverage.harnesses.map(usageHarnessName).join(', ')}` : t('usageCoverageUnknown')) : null,
          data?.coverage?.excludedMirrorHarnesses.length ? h('p', { className: 'local-native-muted' },
            t('usageExcludedMirrors'), ': ', data.coverage.excludedMirrorHarnesses.map(usageHarnessName).join(', ')) : null,
          data?.reading.sources ? h('p', { className: 'local-native-muted' }, t('usageReadProgress').replace('{read}', String(data.reading.read)).replace('{sources}', String(data.reading.sources))) : null,
          h(DiagnosticDisclosure, { key: 'usage-diagnostics',
            label: t(usageStatisticsError ? 'diagnosticAttention' : 'usagePartialStatus'), detailsLabel: t('diagnosticDetails'),
            messages: [data?.reading.complete === false ? t('usageSourceIncomplete') : null,
              ...(data?.failures ?? []).map(row => `${t('usageSourceFailed')} ${usageHarnessName(row.harness)}: ${row.message}`),
              data?.pricing?.failures ? `${t('usagePricingFailures')}: ${usageNumber(data.pricing.failures)}` : null,
              usageStatisticsError ? t('usageLoadFailed') : null] }),
          data?.pricing?.configured === false ? h('p', { className: 'local-native-muted' }, t('usagePricingMissing')) : null);
        if (!data) return h('div', { className: 'local-usage-stack' }, filters, notices);
        if (!data.totals.requests) return h('div', { className: 'local-usage-stack' }, filters, notices,
          usageCosts(data), data.reading.complete ? h('p', { className: 'local-native-muted', role: 'status' }, t('usageEmpty')) : null);
        const total = data.totals;
        const cache = usageSum(total.cachedInputTokens, total.cacheWriteInputTokens);
        const metric = (label, value, tokens = true) => {
          const displayed = tokens ? usageTokenValue(total, value) : value;
          return h('article', { className: 'local-usage-metric' }, h('span', null, label), h('strong', null, usageNumber(displayed)),
            displayed !== null && usageIncomplete(total) ? h('small', { className: 'local-usage-detail' }, t('usageKnownSubtotal')) : null);
        };
        return h('div', { className: 'local-usage-stack' }, filters, notices,
          total.tokenCountsComplete !== undefined ? h('div', { className: 'local-usage-completeness', role: 'status' },
            h('span', null, t(total.tokenCountsComplete ? 'usageTokenComplete' : 'usageTokenPartial')),
            h('span', null, t(total.cacheCountsComplete ? 'usageCacheComplete' : 'usageCachePartial')),
            h('span', null, t('usageUnmetered'), ': ', usageNumber(total.unmeteredRequests)),
            h('span', null, t('usagePartialInput'), ': ', usageNumber(total.partialInputRequests))) : null,
          h('div', { className: 'local-usage-metrics' },
            metric(t('usageRequests'), total.requests, false), metric(t('usageTokens'), total.totalTokens),
            metric(t('usageInput'), usageInputWithoutCache(total)), metric(t('usageOutput'), total.outputTokens),
            metric(t('usageCache'), total.requests > 0 && total.cacheKnownRequests === 0 && cache === 0 ? null : cache)),
          usageCosts(data),
          h('div', { className: 'local-usage-grid' },
            usageSection(t('usageByHarness'), usageRows(data.byHarness, 'harness', usageHarness)),
            usageSection(t('usageByModel'), usageRows(data.byModel, 'model', usageModel)),
            usageSection(t('usageByProject'), usageRows(data.byProject, 'project', usageProject)),
            usageHourly(data)),
          usageTrend(data), usageSessionRows(data));
      };
      let content = null;
      const connectionItems = connectionDisplayItems(connectionData).flatMap(display => {
        const item = connectionData?.items.find(row => row.id === display.id);
        return item ? [{ ...item, section: display.section }] : [];
      });
      const downloadableClis=connectionItems.filter(item=>item.status==='missing'&&item.canInstall&&(!item.actions||item.actions.install?.available===true));
      const selectedDownloads=downloadableClis.filter(item=>cliDownloadSelection[item.id]!==false).map(item=>item.id);
      const selectedItem = connectionItems.find(item => item.id === selectedConnection) || connectionItems[0];
      const connectionBlocked = connectionLoading || connectionSaving || connectionView.displaySaving || connectionView.status === 'unknown' || connectionView.error === 'conflict' || Boolean(connectionData?.operation);
      const preferenceBlocked = connectionBlocked || !preferences;
      const displayBlocked = cliDownloadsRunning || connectionLoading || connectionView.displaySaving || connectionView.status === 'unknown' || connectionView.error === 'conflict' || !preferences
        || connectionSaving && !['install', 'update', 'check-updates'].includes(connectionView.action);
      const blockedReason = connectionView.status === 'unknown' ? t('connectionUnknown') : connectionView.error === 'conflict' ? t('conflict') : connectionBlocked ? t('connectionWorking')
        : !preferences ? t('preferencesUnavailable') : '';
      const actionButton = (title, onClick, Icon, disabled = connectionBlocked, label, reason = blockedReason) => h('button', {
        type: 'button', style: label ? controlStyle : windowControlStyle, title: disabled && reason ? `${title} — ${reason}` : title,
        'aria-label': title, disabled, onClick, className: label ? 'local-native-group-toggle' : undefined,
      }, h(Icon, { width: 16, height: 16, 'aria-hidden': true }), label);
      const requestLaunch = body => {
        if (!preferenceBlocked) setPendingLaunch({ body, revision: connectionData.revision });
      };
      const applyLaunch = () => {
        if (!pendingLaunch || preferenceBlocked) return;
        if (pendingLaunch.revision !== connectionData.revision) { setConnectionNotice('conflict'); setPendingLaunch(null); return; }
        mutateConnection({ ...pendingLaunch.body, confirmReload: true }, true);
      };
      const launchForm = item => {
        const saved = preferences?.launchSettings.find(row => row.id === item.id);
        if (!saved) return null;
        const draft = launchDrafts[item.id] || { mode: 'cliEntry', value: saved.cliEntry || '', entryIndex: saved.entryIndex === null ? '' : String(saved.entryIndex) };
        const setLaunch = patch => { setPendingLaunch(null); setLaunchDrafts(previous => ({ ...previous, [item.id]: { ...draft, ...patch } })); };
        let changes = null;
        if (draft.mode === 'argv') {
          try {
            const argv = JSON.parse(draft.value);
            const index = /^\d+$/.test(draft.entryIndex) ? Number(draft.entryIndex) : null;
            if (Array.isArray(argv) && argv.length > 0 && argv.length <= 128 && argv.every(value => typeof value === 'string' && value.trim() && value.length <= 4096 && !/[\0\r\n]/.test(value))
              && index !== null && index < argv.length) changes = { argv, entryIndex: index };
          } catch { /* Keep invalid owner input local; never log private argv. */ }
        } else if (draft.value.trim() && draft.value.length <= 4096 && !/[\0\r\n]/.test(draft.value)
          && (draft.mode !== 'cliEntry' || saved.entryIndex !== null)) changes = { [draft.mode]: draft.value };
        const unchanged = changes && (draft.mode === 'argv' ? JSON.stringify(changes.argv) === JSON.stringify(saved.argv) && changes.entryIndex === saved.entryIndex
          : draft.value === (draft.mode === 'executable' ? saved.launcherExecutable : saved.cliEntry));
        const pending = pendingLaunch?.body.harness === item.id ? pendingLaunch : null;
        return h('form', { className: 'local-native-launch', onSubmit: event => { event.preventDefault(); if (changes && !unchanged) requestLaunch({ action: 'set-launch', harness: item.id, changes }); } },
          field(t('launcher'), saved.launcherExecutable), field(t('cliEntry'), saved.cliEntry),
          h('label', { className: 'local-native-setting' }, t('launchMode'),
            h('select', { name: 'launchMode', value: draft.mode, disabled: connectionBlocked, onChange: event => {
              const mode = event.target.value;
              setLaunch({ mode, value: mode === 'argv' ? JSON.stringify(saved.argv, null, 2) : mode === 'executable' ? saved.launcherExecutable : saved.cliEntry || '' });
            } }, ...[['cliEntry', 'cliEntry'], ['executable', 'launcher'], ['argv', 'completeArgv']].map(([value, label]) => h('option', { key: value, value }, t(label))))),
          h('label', { className: 'local-native-setting' }, t(draft.mode === 'argv' ? 'completeArgv' : draft.mode === 'executable' ? 'launcher' : 'cliEntry'),
            h(draft.mode === 'argv' ? 'textarea' : 'input', { name: 'launchValue', autoComplete: 'off', spellCheck: false, value: draft.value, rows: 5,
              disabled: connectionBlocked, onChange: event => setLaunch({ value: event.target.value }) })),
          draft.mode === 'argv' ? h('label', { className: 'local-native-setting' }, t('entryIndex'),
            h('input', { name: 'launchEntryIndex', type: 'number', min: 0, max: 127, value: draft.entryIndex, disabled: connectionBlocked, onChange: event => setLaunch({ entryIndex: event.target.value }) })) : null,
          !changes ? h('p', { className: 'local-native-muted' }, t('invalidLaunch')) : null,
          h('div', { className: 'local-native-quick-actions' },
            h('button', { type: 'submit', style: controlStyle, disabled: preferenceBlocked || !changes || unchanged,
              title: blockedReason || (!changes ? t('invalidLaunch') : unchanged ? t('unchangedPath') : undefined) }, t('saveLaunch')),
            h('button', { type: 'button', style: controlStyle, disabled: preferenceBlocked, title: blockedReason || undefined,
              onClick: () => requestLaunch({ action: 'reset-launch', harness: item.id }) }, t('resetLaunch'))),
          pending ? h('div', { className: 'local-native-path-confirm', role: 'group', 'aria-label': t('confirmPath') },
            h('p', { id: 'local-native-path-impact' }, t('pathImpact')),
            h('div', { className: 'local-native-quick-actions' },
              h('button', { type: 'button', style: controlStyle, disabled: preferenceBlocked, 'aria-describedby': 'local-native-path-impact', onClick: applyLaunch }, t('confirmPath')),
              h('button', { type: 'button', style: controlStyle, disabled: connectionSaving, onClick: () => setPendingLaunch(null) }, t('cancelPath')))) : null);
      };
      const connectionStateLabel = item => item.diagnostic === 'adapter-not-implemented' ? t('notImplemented')
        : item.diagnostic === 'dependency-unavailable' ? t('dependencyMissing') : t(item.status === 'configured' ? 'configuredState' : item.status);
      const connectionOperation = connectionView.operation || connectionData?.operation;
      const connectionAction = connectionView.action || connectionOperation?.action;
      const installWorking = ['install', 'update'].includes(connectionAction) && (connectionLoading || connectionSaving);
      const connectionProgress = ({ checking: 'phaseChecking', downloading: 'phaseDownloading', verifying: 'phaseVerifying', configuring: 'phaseConfiguring' })[connectionOperation?.phase]
        || (installWorking ? connectionLoading ? 'verifyingCli' : connectionAction === 'install' ? 'installingCli' : 'updatingCli' : connectionAction === 'check-updates' ? 'phaseChecking' : 'connectionWorking');
      const failedOperation = connectionView.lastOperation?.status === 'failed' && connectionView.lastOperation.harness === selectedItem?.id ? connectionView.lastOperation : null;
      const retryConnection = connectionView.status === 'error' && connectionView.harnessId === selectedItem?.id || Boolean(failedOperation);
      const retryAction = connectionView.status === 'error' && connectionView.harnessId === selectedItem?.id ? connectionAction : failedOperation?.action;
      const selectedVersionState = connectionView.harnessId === selectedItem?.id && connectionAction === 'check-updates' && connectionSaving ? 'unchecked'
        : (connectionView.harnessId === selectedItem?.id && connectionAction === 'check-updates' && connectionView.error
          || failedOperation?.action === 'check-updates') ? 'failed' : selectedItem?.versionState;
      const capable = action => selectedItem?.actions ? selectedItem.actions[action]?.available === true
        : action === 'install' ? selectedItem.canInstall : action === 'update' ? selectedItem.canUpdate : action === 'configure' ? selectedItem.status === 'found' : false;
      const showInstallGuide = selectedItem && ['missing', 'broken'].includes(selectedItem.status);
      const copyCommand = async item => {
        const request = {}; copyRequest.current = request;
        const epoch = lifecycle.current;
        let status = 'commandCopied';
        try {
          if (!window.navigator?.clipboard?.writeText) throw new Error('Clipboard unavailable');
          await window.navigator.clipboard.writeText(item.catalog.installation.instructions);
        } catch { status = 'commandCopyFailed'; }
        if (copyRequest.current === request && lifecycle.current === epoch && activeTab.current === 'connections') setCommandCopy({ id: item.id, status });
      };
      if (tab === 'connections') content = h('div', { className: 'local-native-stack local-native-connections-content' },
        h('details',{className:'local-native-cli-downloads'},
          h('summary',null,t('cliEnvironment'),` (${downloadableClis.length})`),
          h('p',{className:'local-native-muted'},t('cliEnvironmentNote')),
          downloadableClis.length?h('div',{className:'local-native-cli-download-grid',role:'group','aria-label':t('cliDownloadSelect')},
            downloadableClis.map(item=>h('label',{key:item.id},
              h('input',{type:'checkbox',checked:cliDownloadSelection[item.id]!==false,disabled:connectionBlocked,
                onChange:event=>setCliDownloadSelection(previous=>({...previous,[item.id]:event.target.checked}))}),harnessDisplayName(item.id,item.catalog)))):h('p',null,t('cliDownloadNone')),
          h('button',{type:'button',style:controlStyle,disabled:connectionBlocked||!selectedDownloads.length,
            onClick:()=>startCliDownloads(selectedDownloads)},t('cliDownloadStart'),` (${selectedDownloads.length})`)),
        cliDownloadBatch?h('section',{className:'local-native-cli-download-result','aria-live':'polite'},
          h('p',{role:cliDownloadBatch.status==='failed'?'alert':'status'},t(({running:'cliDownloadRunning',stopping:'cliDownloadStopping',completed:'cliDownloadDone',stopped:'cliDownloadStopped',failed:'cliDownloadFailed'})[cliDownloadBatch.status])),
          h('ul',null,cliDownloadBatch.items.map(row=>h('li',{key:row.id},harnessDisplayName(row.id,connectionData?.items.find(item=>item.id===row.id)?.catalog),' — ',t(({queued:'cliDownloadQueued',installing:'cliDownloadInstalling',installed:'cliDownloadInstalled',skipped:'cliDownloadSkipped',failed:'connectionInstallFailed',unknown:'cliDownloadUnknown'})[row.status])))),
          cliDownloadsRunning?h('button',{type:'button',style:controlStyle,disabled:cliDownloadBatch.status==='stopping',onClick:()=>sharedConnections.stopDownloads()},t('cliDownloadStop')):null):null,

        connectionLoading || connectionSaving ? h('p', { role: 'status', 'aria-live': 'polite' }, t(connectionProgress)) : null,
        connectionStatus ? h('p', { role: ['connectionApplied', 'preferenceApplied', 'orderApplied', 'updatesChecked'].includes(connectionStatus) ? 'status' : 'alert' }, t(connectionStatus)) : null,
        connectionData && !preferences && !connectionLoading ? h('p', { role: 'status' }, t('preferencesUnavailable')) : null,
        connectionData && !connectionItems.length ? h('p', { role: 'status' }, t('emptyConnections')) : null,
        h('div', { className: 'local-native-connections-layout' },
          h('section', { className: 'local-native-connections-list', tabIndex:0, 'aria-label': t('connections') },
            ...['main', 'more'].map(section => h('section', { key: section, 'data-connection-group': section,
              'data-drop': connectionDrop?.section === section && connectionDrop.id === null ? 'group' : undefined,
              onDragOver: event => { if (!displayBlocked && draggingConnection.current) { event.preventDefault(); setConnectionDrop({ section, id: null }); } },
              onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget)) setConnectionDrop(null); },
              onDrop: event => { event.preventDefault(); const id = draggingConnection.current; draggingConnection.current = null; setConnectionDrop(null);
                if (id && !displayBlocked) mutateConnection({ action: 'move', harness: id, section, beforeHarness: null }, true); } },
              h('h3', { className: 'local-native-connection-group' }, t(section === 'main' ? 'mainGroup' : 'moreGroup')),
              ...connectionItems.filter(item => item.section === section).map((item, index, rows) => {
                const name = harnessDisplayName(item.id, item.catalog);
                const move = (beforeHarness, nextSection = section) => mutateConnection({ action: 'move', harness: item.id, section: nextSection, beforeHarness }, true);
                return h('div', { key: item.id, className: 'local-native-connection-list-row', 'data-connection-item': item.id, 'data-selected': item.id === selectedItem?.id,
                  draggable: !displayBlocked, 'data-drop': connectionDrop?.id === item.id ? connectionDrop.side : undefined,
                  onDragStart: event => {
                    if (displayBlocked || event.target.closest?.('button, input, a')) { event.preventDefault(); return; }
                    draggingConnection.current = item.id; event.dataTransfer?.setData('text/plain', item.id);
                    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
                  },
                  onDragOver: event => {
                    if (!displayBlocked && draggingConnection.current && draggingConnection.current !== item.id) {
                      event.preventDefault(); event.stopPropagation();
                      const rect = event.currentTarget.getBoundingClientRect();
                      setConnectionDrop({ section, id: item.id, side: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' });
                    }
                  },
                  onDrop: event => {
                    event.preventDefault(); event.stopPropagation(); const id = draggingConnection.current; draggingConnection.current = null;
                    const rect = event.currentTarget.getBoundingClientRect();
                    const beforeHarness = event.clientY < rect.top + rect.height / 2 ? item.id : rows[index + 1]?.id || null;
                    setConnectionDrop(null);
                    if (id && id !== item.id && !displayBlocked) mutateConnection({ action: 'move', harness: id, section, beforeHarness }, true);
                  },
                  onDragEnd: () => { draggingConnection.current = null; setConnectionDrop(null); } },
                  h('span', { className: 'local-native-drag-handle', title: t('dragConnection'), 'aria-hidden': true }, '⋮⋮'),
                  h('button', { type: 'button', className: 'local-native-connection-select', 'aria-pressed': item.id === selectedItem?.id,
                    onClick: () => { setSelectedConnection(item.id); setPendingLaunch(null); copyRequest.current = null; setCommandCopy(null); } }, harnessMark(item.id, item.catalog),
                    h('span', null, h('strong', null, name), h('span', { className: 'local-native-muted' }, connectionStateLabel(item)))),
                  h('div', { className: 'local-native-connection-row-actions' },
                    item.canInstall && (!item.actions||item.actions.install?.available===true) && ['missing','broken'].includes(item.status)
                      ? h('button',{type:'button',style:controlStyle,'aria-label':`${t('autoDownloadCli')}: ${name}`,disabled:connectionBlocked,
                        onClick:()=>{setSelectedConnection(item.id);mutateConnection({action:'install',harness:item.id});}},t('autoDownloadCli'))
                      : ['missing','broken'].includes(item.status)&&item.catalog?.installation?.url
                        ? h('a',{href:item.catalog.installation.url,target:'_blank',rel:'noopener noreferrer','aria-label':`${t('cliManualGuide')}: ${name}`},t('cliManualGuide')):null,

                    actionButton(`${t('moveUp')}: ${name}`, () => move(rows[index - 1].id), IconChevronUpOutlineRegular, displayBlocked || index === 0, null, displayBlocked ? blockedReason : t('firstConnection')),
                    actionButton(`${t('moveDown')}: ${name}`, () => move(rows[index + 2]?.id || null), IconChevronDownOutlineRegular, displayBlocked || index === rows.length - 1, null, displayBlocked ? blockedReason : t('lastConnection')),
                    actionButton(`${t(section === 'main' ? 'moveMore' : 'moveMain')}: ${name}`, () => move(null, section === 'main' ? 'more' : 'main'),
                      section === 'main' ? IconChevronDownOutlineRegular : IconChevronUpOutlineRegular, displayBlocked, t(section === 'main' ? 'moreGroup' : 'mainGroup'))));
              }))),
            h('button', { type: 'button', style: controlStyle, disabled: displayBlocked, title: blockedReason || undefined, onClick: () => mutateConnection({ action: 'reset-order' }, true) }, t('resetOrder'))),
          selectedItem ? h('aside', { className: 'local-native-connection-inspector', tabIndex:0, 'aria-label': t('details') },
            h('header', { className: 'local-native-connection' }, harnessMark(selectedItem.id, selectedItem.catalog), h('h3', null, harnessDisplayName(selectedItem.id, selectedItem.catalog))),
            h('p', { className: 'local-native-badge' }, connectionStateLabel(selectedItem)),
            field(t('pluginVersion'), selectedItem.version),
            field(t('authentication'), t('notChecked')),
            field(t('installationKind'), t(selectedItem.installationKind || 'none')),
            (selectedItem.catalog?.installation?.testedVersion || selectedItem.catalog?.installation?.targetVersion) ? field(t('targetVersion'), selectedItem.catalog.installation.testedVersion || selectedItem.catalog.installation.targetVersion) : null,
            selectedVersionState ? selectedVersionState === 'checked' && selectedItem.latestVersion
              ? h('div', null, field(t('latestVersion'), selectedItem.latestVersion),
                selectedItem.version ? h('p', { role: 'status' }, t(selectedItem.updateAvailable ? 'updateAvailable' : 'upToDate')) : null)
              : h('p', { role: selectedVersionState === 'failed' ? 'alert' : 'status' }, t(selectedVersionState === 'failed' ? 'versionFailed' : 'versionUnchecked')) : null,
            selectedItem.managedDirectory ? field(t('installationFolder'),selectedItem.managedDirectory) : null,
            capable('install')?h('p',{className:'local-native-muted'},t('automaticInstallNote')):showInstallGuide&&selectedItem.catalog?.implemented?h('p',{className:'local-native-muted'},t(['workbuddy','zcode'].includes(selectedItem.id)?'manualDesktopNote':selectedItem.id==='hermes'?'manualHermesNote':'manualPlatformNote')):null,
            selectedItem.updateDiagnostic === 'external-installation' ? h('p', { className: 'local-native-muted' }, t('externalUpdate')) : null,
            failedOperation && failedOperation.action !== 'check-updates' && !connectionSaving && !connectionView.error ? h('p', { role: 'alert' }, t(({ 'version-check-failed': 'versionFailed', 'download-failed': 'downloadFailed',
              'checksum-mismatch': 'checksumFailed', 'install-incomplete':'installIncomplete', 'platform-package-missing':'platformPackageMissing', 'unsupported-platform':'cliPlatformUnavailable', 'archive-invalid':'cliArchiveInvalid', 'archive-ambiguous':'cliArchiveInvalid', 'installer-unavailable':'installerMissing', 'install-version-mismatch': 'installVersionFailed' })[operationError] || 'connectionInstallFailed')) : null,
            connectionDiagnostic(selectedItem) && selectedItem.diagnostic !== 'adapter-not-implemented' ? h('p', { role: selectedItem.status === 'broken' ? 'alert' : 'status' }, connectionDiagnostic(selectedItem)) : null,
            selectedItem.catalog?.installation?.url ? h('a', { href: selectedItem.catalog.installation.url, target: '_blank', rel: 'noopener noreferrer' }, t('officialWebsite')) : null,
            showInstallGuide && selectedItem.catalog?.installation?.instructions ? h('details', { className: 'local-native-install-command', open:!capable('install') },
              h('summary',null,t('installationGuide')),
              h('pre', null, h('code', null, selectedItem.catalog.installation.instructions)),
              h('button', { type: 'button', style: controlStyle, onClick: () => copyCommand(selectedItem) }, t('copyCommand')),
              commandCopy?.id === selectedItem.id ? h('p', { role: 'status' }, t(commandCopy.status)) : null) : null,
            showInstallGuide && selectedItem.catalog?.installation?.afterInstall ? h('p', { className: 'local-native-muted' }, selectedItem.catalog.installation.afterInstall) : null,
            h('div', { className: 'local-native-quick-actions' },
              h('button', { type: 'button', style: controlStyle, disabled: connectionBlocked, title: blockedReason || undefined, onClick: () => sharedConnections.load(true, selectedItem.id, true).catch(() => {}) }, t('verifyConnection')),
              capable('check-updates') ? h('button', { type: 'button', style: controlStyle, disabled: connectionBlocked, title: blockedReason || undefined,
                onClick: () => mutateConnection({ action: 'check-updates', harness: selectedItem.id }) }, t('checkUpdates')) : null,
              selectedItem.status === 'found' && capable('configure') ? h('button', { type: 'button', style: controlStyle, disabled: connectionBlocked, title: blockedReason || undefined, onClick: () => mutateConnection({ action: 'configure', harness: selectedItem.id }) }, t('setup')) : null,
              capable('install') && ['missing', 'broken'].includes(selectedItem.status) ? h('button', { type: 'button', style: controlStyle, disabled: connectionBlocked, title: blockedReason || undefined,
                onClick: () => mutateConnection({ action: 'install', harness: selectedItem.id }) }, t(installWorking && connectionView.harnessId === selectedItem.id && connectionAction === 'install' ? connectionProgress : retryConnection && retryAction === 'install' ? 'retryInstall' : 'installSetup')) : null,
              capable('update') ? h('button', { type: 'button', style: controlStyle, disabled: connectionBlocked, title: blockedReason || undefined,
                onClick: () => mutateConnection({ action: 'update', harness: selectedItem.id }) }, t(installWorking && connectionView.harnessId === selectedItem.id && connectionAction === 'update' ? connectionProgress : retryConnection && retryAction === 'update' ? 'retryUpdate' : 'updateCli')) : null),
            launchForm(selectedItem)) : null));
      const githubLinks=()=>h('div',{className:'local-native-quick-actions'},
        h('a',{href:'https://github.com/scxai-top/deepseek-harness-delegation',target:'_blank',rel:'noopener noreferrer',className:'local-native-text-link'},t('githubRepository')),
        h('a',{href:'https://github.com/scxai-top/deepseek-harness-delegation/releases/latest',target:'_blank',rel:'noopener noreferrer',className:'local-native-text-link'},t('githubReleases')));
      if (tab === 'updates') {
        const operation = pluginUpdates?.operation, pending = updatePending(operation);
        const installation = pluginUpdates?.installation;
        const blocked = pluginLoading || pluginSaving || managementPosts.pluginUpdates.current || managementPosts.pluginUpdates.uncertain
          || ['pluginUnavailable', 'pluginUnknown', 'pluginConflict'].includes(pluginStatus);
        const phaseKey = { checking: 'pluginChecking', downloading: 'pluginDownloading', verifying: 'pluginVerifying', preparing: 'pluginPreparing',
          installing: 'pluginInstalling', succeeded: 'pluginSucceeded', 'restart-required': 'pluginRestart', cancelled: 'pluginCancelled' };
        const checkedMessage=pluginUpdates?.latest && pluginUpdates.checkedAt !== null
          ? pluginUpdates.updateAvailable ? 'pluginAvailable' : pluginUpdates.latest.version!==pluginUpdates.currentVersion ? 'pluginLocalAhead' : 'pluginCurrentConfirmed' : 'pluginUnchecked';
        const message = pluginStatus || (pluginSaving ? 'connectionWorking' : pluginLoading ? 'loading' : operation?.phase === 'failed'
          ? pluginMessage(typeof operation.error === 'string' ? operation.error : operation.error?.code) : operation?.action==='check'&&operation.phase==='succeeded' ? checkedMessage : phaseKey[operation?.phase] || checkedMessage);
        const capabilityReason = capability => t(['source-unconfigured', 'host-hmr-replacement-unsupported', 'restart-required', 'runtime-reload-required', 'reconciliation-required'].includes(capability?.reason)
          ? pluginMessage(capability.reason) : 'pluginInstallerMissing');
        const installationNotice = installation?.application === 'restart-required' ? 'pluginRestart' : 'pluginRuntimeReload';
        content = h('div', { className: 'local-native-stack' },
          githubLinks(),h('p',{className:'local-native-muted'},t('githubUpdateSource')),
          pluginUpdates ? h('dl', { className: 'local-native-update-metadata' },
            h('div', null, h('dt', null, t('pluginCurrent')), h('dd', null, pluginUpdates.currentVersion)),
            installation ? h('div', null, h('dt', null, t('pluginInstalled')), h('dd', null, installation.version)) : null,
            h('div', null, h('dt', null, t('pluginLatest')), h('dd', null, pluginUpdates.latest?.version ?? '—'))) : null,
          installation ? h('p', { role: 'status', className: 'local-native-installation-notice' }, t(installationNotice)) : null,
          h('p', { role: pluginStatus || operation?.phase === 'failed' ? 'alert' : 'status' }, t(message)),
          pending ? h('progress', { 'aria-label': t(phaseKey[operation.phase] || 'connectionWorking') }) : null,
          h('div', { className: 'local-native-quick-actions' },
            h('button', { type: 'button', style: controlStyle, disabled: blocked || !pluginUpdates?.capabilities.check.available || pending,
              title: !pluginUpdates?.capabilities.check.available ? capabilityReason(pluginUpdates?.capabilities.check) : blocked || pending ? t(message) : undefined,
              onClick: () => mutatePlugin('check') }, t('pluginCheck')),
            pluginUpdates?.latest && pluginUpdates.updateAvailable ? h('button', { type: 'button', style: controlStyle,
              disabled: blocked || pending || Boolean(installation) || operation?.phase === 'restart-required' || !pluginUpdates.capabilities.install.available,
              title: installation ? t(installationNotice) : !pluginUpdates.capabilities.install.available ? capabilityReason(pluginUpdates.capabilities.install) : blocked || pending || operation?.phase === 'restart-required' ? t(message) : undefined,
              onClick: () => mutatePlugin('start') }, t('pluginInstall')) : null,
            pending ? h('button', { type: 'button', style: controlStyle, disabled: blocked || operation.phase === 'installing',
              title: operation.phase === 'installing' ? t('pluginTooLate') : blocked ? t(message) : undefined, onClick: () => mutatePlugin('cancel') }, t('pluginCancel')) : null),
          pluginUpdates && !pluginUpdates.capabilities.check.available ? h('p', { className: 'local-native-muted' }, capabilityReason(pluginUpdates.capabilities.check)) : null,
          pluginUpdates && !pluginUpdates.capabilities.install.available && pluginUpdates.capabilities.install.reason !== pluginUpdates.capabilities.check.reason
            && (!installation || pluginMessage(pluginUpdates.capabilities.install.reason) !== installationNotice)
            ? h('p', { className: 'local-native-muted' }, capabilityReason(pluginUpdates.capabilities.install)) : null,
          pluginUpdates?.latest?.releaseNotes ? h('section', { className: 'local-native-preferences' }, h('h3', null, t('pluginNotes')),
            h('pre', { className: 'local-native-release-notes' }, pluginUpdates.latest.releaseNotes)) : null);
      }
      if (tab === 'plugins') {
        const registeredIds = new Set((pluginManagement?.registered ?? []).map(item => item?.manifest?.id).filter(Boolean));
        const plugins = pluginManagement?.plugins ?? [];
        const marketplaceItems = pluginMarketplace?.items ?? [];
        const formatList = values => Array.isArray(values) && values.length ? values.join(', ') : '—';
        const uploadBlocked = pluginUploading || pluginManagementLoading || Boolean(pluginManagementAction) || pluginMarketplaceLoading || Boolean(pluginMarketplaceAction);
        const marketplaceBlocked = pluginMarketplaceLoading || Boolean(pluginMarketplaceAction) || pluginUploading || Boolean(pluginManagementAction);
        content = h('div', { className: 'local-native-stack' },
          h('section', { className: 'local-native-card' },
            h('div', { className: 'local-native-plugin-upload-heading' },
              h('div', null, h('h3', null, t('plugins')),
                h('p', { className: 'local-native-muted' }, t(pluginView === 'market' ? 'pluginMarketplaceNote' : 'pluginsNote'))),
              h('label', { className: 'local-native-plugin-upload-button' },
                h('input', { type: 'file', accept: '.tgz,.tar.gz,application/gzip', disabled: uploadBlocked, onChange: uploadPlugin }),
                t('pluginUpload'))),
            h('div', { className: 'local-native-plugin-view-tabs', role: 'tablist', 'aria-label': t('pluginViews') },
              h('button', { type: 'button', role: 'tab', 'aria-selected': pluginView === 'market', className: 'local-native-plugin-view-tab', onClick: () => setPluginView('market') }, t('pluginMarketplace')),
              h('button', { type: 'button', role: 'tab', 'aria-selected': pluginView === 'installed', className: 'local-native-plugin-view-tab', onClick: () => setPluginView('installed') }, t('pluginInstalledList'))),
            h('p', { className: 'local-native-muted' }, t(pluginView === 'market' ? 'pluginMarketplaceHint' : 'pluginInstallNote')),
            pluginView === 'installed' ? h('p', { className: 'local-native-muted' }, t('pluginUploadHint')) : null,
            pluginUploading ? h('p', { role: 'status' }, t('pluginUploadWorking')) : null,
            pluginUploadStatus ? h('p', { role: pluginUploadStatus === 'pluginUploadRestart' ? 'status' : 'alert' }, t(pluginUploadStatus)) : null),
          pluginView === 'market' ? h('section', { className: 'local-native-plugin-marketplace' },
            h('div', { className: 'local-native-plugin-marketplace-toolbar' },
              h('p', { className: 'local-native-muted' }, pluginMarketplace?.source?.configured ? t('pluginMarketplaceSourceReady') : t('pluginMarketplaceSourceMissing')),
              h('button', { type: 'button', style: controlStyle, disabled: marketplaceBlocked || !pluginMarketplace?.source?.configured, onClick: refreshPluginMarketplace }, t('pluginMarketplaceRefresh'))),
            pluginMarketplaceLoading ? h('p', { role: 'status' }, t('loading')) : null,
            pluginMarketplaceError ? h('div', { role: 'alert', className: 'local-native-inline-alert' }, h('p', null, t(pluginMarketplaceError))) : null,
            !pluginMarketplaceLoading && !pluginMarketplaceError && !marketplaceItems.length ? h('div', { className: 'local-native-empty' }, h('strong', null, t('pluginMarketplaceEmpty')), h('p', { className: 'local-native-muted' }, t('pluginMarketplaceEmptyNote'))) : null,
            marketplaceItems.length ? h('div', { className: 'local-native-plugin-list' }, marketplaceItems.map(item => {
              const busy = pluginMarketplaceAction?.id === item.id && pluginMarketplaceAction?.version === item.version;
              const installed = item.installed && item.installedVersion === item.version;
              return h('article', { key: `${item.id}@${item.version}`, className: 'local-native-plugin-card', 'data-enabled': item.enabled ? 'true' : 'false' },
                h('div', { className: 'local-native-plugin-heading' },
                  h('div', null, h('h3', null, item.displayName), h('p', { className: 'local-native-plugin-id' }, `${item.id} · ${item.publisher}`)),
                  h('div', { className: 'local-native-plugin-badges' },
                    h('span', { className: 'local-native-badge' }, item.category),
                    h('span', { className: 'local-native-badge', 'data-active': installed ? 'true' : 'false' }, t(installed ? 'pluginMarketplaceInstalled' : item.archive ? 'pluginMarketplaceAvailable' : 'pluginMarketplacePending')))),
                h('p', { className: 'local-native-plugin-description' }, item.description),
                h('dl', { className: 'local-native-plugin-metadata' },
                  h('div', null, h('dt', null, t('pluginVersion')), h('dd', null, item.version)),
                  h('div', null, h('dt', null, t('pluginCompatibility')), h('dd', null, item.dshCompatibility)),
                  item.installedVersion ? h('div', null, h('dt', null, t('pluginInstalledVersion')), h('dd', null, item.installedVersion)) : null,
                  item.archive ? h('div', null, h('dt', null, t('pluginArchiveSize')), h('dd', null, `${Math.ceil(item.archive.size / 1024)} KB`)) : null),
                h('div', { className: 'local-native-plugin-actions' },
                  item.archive ? h('button', { type: 'button', style: controlStyle, disabled: marketplaceBlocked || busy || installed, onClick: () => installMarketplacePlugin(item.id, item.version) }, t(installed ? 'pluginMarketplaceInstalled' : item.updateAvailable ? 'pluginMarketplaceUpdate' : 'pluginMarketplaceInstall')) : null,
                  item.repositoryUrl ? h('a', { className: 'local-native-button', href: item.repositoryUrl, target: '_blank', rel: 'noreferrer' }, t('pluginMarketplaceRepository')) : null));
            })) : null) : h('div', null,
            pluginManagementLoading ? h('p', { role: 'status' }, t('loading')) : null,
            pluginManagementError ? h('div', { role: 'alert', className: 'local-native-inline-alert' },
              h('p', null, t(pluginManagementError)),
              h('button', { type: 'button', style: controlStyle, disabled: pluginManagementLoading, onClick: () => setPluginManagementRevision(value => value + 1) }, t('retry'))) : null,
            !pluginManagementLoading && !pluginManagementError && !plugins.length ? h('p', { className: 'local-native-muted' }, t('pluginNoPlugins')) : null,
            plugins.length ? h('div', { className: 'local-native-plugin-list' }, plugins.map(item => {
              const manifest = item.manifest;
              const registered = registeredIds.has(item.id);
              const busy = pluginManagementAction?.id === item.id;
              const reloadKey = manifest.reload?.mode === 'hot' ? 'pluginHotReload' : 'pluginRestartRequired';
              return h('article', { key: item.id, className: 'local-native-plugin-card', 'data-enabled': item.enabled ? 'true' : 'false' },
                h('div', { className: 'local-native-plugin-heading' },
                  h('div', null, h('h3', null, manifest.displayName), h('p', { className: 'local-native-plugin-id' }, item.id)),
                  h('div', { className: 'local-native-plugin-badges' },
                    h('span', { className: 'local-native-badge' }, t(item.enabled ? 'pluginEnabled' : 'pluginDisabled')),
                    h('span', { className: 'local-native-badge', 'data-active': registered ? 'true' : 'false' }, t(registered ? 'pluginRunning' : 'pluginNotRunning')))),
                h('dl', { className: 'local-native-plugin-metadata' },
                  h('div', null, h('dt', null, t('pluginVersion')), h('dd', null, item.version || manifest.version)),
                  h('div', null, h('dt', null, t('pluginPackage')), h('dd', null, manifest.packageName)),
                  h('div', null, h('dt', null, t('pluginReloadMode')), h('dd', null, t(reloadKey))),
                  h('div', null, h('dt', null, t('pluginRoutes')), h('dd', null, formatList(manifest.routes))),
                  h('div', null, h('dt', null, t('pluginCapabilities')), h('dd', null, formatList(manifest.capabilities))),
                ),
                h('div', { className: 'local-native-plugin-actions' },
                  item.installed ? h('button', { type: 'button', style: controlStyle, disabled: busy || Boolean(pluginManagementAction), onClick: () => mutatePluginManagement(item.enabled ? 'disable' : 'enable', item.id) }, t(item.enabled ? 'pluginDisable' : 'pluginEnable')) : null,
                  h('button', { type: 'button', style: controlStyle, disabled: busy || Boolean(pluginManagementAction), onClick: () => mutatePluginManagement('remove', item.id) }, t('pluginRemove'))));
            })) : null,
            pluginManagement?.diagnostics?.length ? h('section', { className: 'local-native-card' },
              h('h3', null, t('pluginDiagnostics')),
              h('ul', { className: 'local-native-plugin-diagnostics' }, pluginManagement.diagnostics.map((diagnostic, index) => h('li', { key: `${diagnostic.code || 'diagnostic'}-${index}` }, typeof diagnostic === 'string' ? diagnostic : `${diagnostic.code || 'diagnostic'}${diagnostic.id ? `: ${diagnostic.id}` : ''}`)))) : null));
      }
      if (tab === 'usageStatistics') content = renderUsageStatistics();
      const remoteWriteBlocked = !remoteFeatureActive || !pageVisible || remoteConnectionSaving || remoteConnectionPost.current || remoteConnectionPost.uncertain || remoteConnectionLoading || !remoteConnectionData || Boolean(remoteConnectionData.operation);
      const remoteBlockedReason = remoteConnectionPost.uncertain || remoteConnectionData?.operation ? t('remoteUnknown')
          : remoteConnectionSaving || remoteConnectionPost.current ? t('connectionWorking')
            : remoteConnectionLoading ? t('loading') : !remoteConnectionData ? t('remoteStoreUnavailable') : undefined;
      if (tab === 'remoteConnections') content = h('div', { className: 'local-native-stack local-native-remote-connections' },
        informationError ? h('p', { role: 'alert' }, t('informationFailed'))
          : h('p', { className: 'local-native-badge local-native-remote-ownership', role: 'status' }, t(remoteOwnershipPending ? 'remoteOwnershipLoading' : remoteOwnershipMessage(remoteOwnership))),
        h('p', { className: 'local-native-muted' }, t('remoteNote')),
        !remoteOwnershipPending && !remoteFeatureActive ? h('button', { type: 'button', style: controlStyle, onClick: refreshRemoteConnections }, t('retry')) : null,
        remoteFeatureActive && remoteConnectionLoading ? h('p', { role: 'status' }, t('loading')) : null,
        remoteFeatureActive && remoteConnectionStatus ? h('p', { role: remoteConnectionStatus === 'remoteUnknown' ? 'alert' : 'status' }, t(remoteConnectionStatus)) : null,
        remoteFeatureActive ? h('form', { className: 'local-native-card local-native-remote-form', onSubmit: saveRemoteConnection },
          h('label', { className: 'local-native-setting' }, t('remoteConnectionName'),
            h('input', { name: 'remoteName', required: true, maxLength: 80, value: remoteConnectionDraft.name,
              disabled: remoteConnectionSaving || remoteConnectionLoading,
              onChange: event => setRemoteConnectionDraft(previous => ({ ...previous, name: event.target.value })) })),
          h('label', { className: 'local-native-setting' }, t('remoteHost'),
            h('input', { name: 'remoteHost', required: true, maxLength: 256, value: remoteConnectionDraft.host,
              placeholder: 'user@host or SSH alias', disabled: remoteConnectionSaving || remoteConnectionLoading,
              onChange: event => setRemoteConnectionDraft(previous => ({ ...previous, host: event.target.value })) })),
          h('label', { className: 'local-native-setting' }, t('remotePort'),
            h('input', { name: 'remotePort', type: 'number', min: 1, max: 65535, step: 1, value: remoteConnectionDraft.port,
              disabled: remoteConnectionSaving || remoteConnectionLoading,
              onChange: event => setRemoteConnectionDraft(previous => ({ ...previous, port: event.target.value })) })),
          h('label', { className: 'local-native-setting' }, t('remoteIdentity'),
            h('input', { name: 'remoteIdentity', maxLength: 4096, value: remoteConnectionDraft.identityPath,
              placeholder: '~/.ssh/id_ed25519', disabled: remoteConnectionSaving || remoteConnectionLoading,
              onChange: event => setRemoteConnectionDraft(previous => ({ ...previous, identityPath: event.target.value })) })),
          h('div', { className: 'local-native-remote-form-actions' },
            h('button', { type: 'submit', style: controlStyle, disabled: remoteWriteBlocked, title: remoteBlockedReason },
              remoteConnectionSaving ? t('connectionWorking') : t(remoteConnectionEditing ? 'remoteSave' : 'remoteAdd')),
            remoteConnectionEditing ? h('button', { type: 'button', style: controlStyle, disabled: remoteConnectionSaving, onClick: cancelRemoteConnectionEdit }, t('remoteCancelEdit')) : null)) : null,
        remoteFeatureActive && remoteConnectionData?.items.length ? h('div', { className: 'local-native-remote-list' },
          remoteConnectionData.items.map(item => h('article', { className: 'local-native-card local-native-remote-row', key: item.id },
            h('header', { className: 'local-native-remote-row-header' },
              h('div', { className: 'local-native-connection-info' },
                h('h3', null, item.name),
                h('code', { title: `${item.host}${item.port ? `:${item.port}` : ''}` }, `${item.host}${item.port ? `:${item.port}` : ''}`)),
              h('span', { className: `local-native-badge local-native-remote-status is-${item.status}` },
                t(item.status === 'ready' ? 'remoteReady' : item.status === 'failed' ? 'remoteFailed' : 'remoteUnchecked'))),
            item.remote ? h('dl', { className: 'local-native-remote-facts' },
              h('div', null, h('dt', null, t('remotePlatform')), h('dd', null, item.remote.platform)),
              h('div', null, h('dt', null, t('remoteNode')), h('dd', null, item.remote.nodeVersion ?? '—')),
              h('div', null, h('dt', null, t('remoteCodex')), h('dd', null, item.remote.harnesses.codex.version ?? t('remoteMissing'))),
              h('div', null, h('dt', null, t('remoteClaude')), h('dd', null, item.remote.harnesses.claude.version ?? t('remoteMissing')))) : null,
            item.diagnostic ? h('p', { className: 'local-native-remote-diagnostic', role: 'alert' }, t(remoteDiagnosticKey(item.diagnostic))) : null,
            item.lastCheckedAt ? h('p', { className: 'local-native-muted' }, `${t('remoteCheckTime')}: ${new Date(item.lastCheckedAt).toLocaleString()}`) : null,
            h('div', { className: 'local-native-remote-actions' },
              h('button', { type: 'button', style: controlStyle, disabled: remoteWriteBlocked, title: remoteBlockedReason,
                onClick: () => runRemoteConnectionAction({ action: 'probe', id: item.id }) }, t('remoteCheck')),
              h('button', { type: 'button', style: controlStyle, disabled: remoteWriteBlocked, title: remoteBlockedReason,
                onClick: () => editRemoteConnection(item) }, t('edit')),
              h('button', { type: 'button', style: controlStyle, disabled: remoteWriteBlocked, title: remoteBlockedReason,
                onClick: () => { if (window.confirm(t('remoteRemoveConfirm'))) void runRemoteConnectionAction({ action: 'remove', id: item.id }); } }, t('remoteRemove'))))))
          : remoteFeatureActive && remoteConnectionData ? h('p', { className: 'local-native-muted', role: 'status' }, t('remoteEmpty')) : null);
      if (tab === 'sessionImport') content = h('div', { className: 'local-native-session-import' },
        h('div', { className: 'local-native-import-sources', role: 'group', 'aria-label': t('sessionImportSource') },
          h('span', { className: 'local-native-muted' }, t('sessionImportSource')),
          sessionImportSources?.harnesses.map(source => h('button', {
            key: source.harnessId, type: 'button', style: { ...controlStyle,
              borderColor: source.harnessId === sessionImportHarness ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-border-l2)' },
            'aria-pressed': source.harnessId === sessionImportHarness,
            onClick: () => {
              if (source.harnessId === sessionImportHarness) return;
              sessionImportRequest.current?.abort();
              setSessionImportHarness(source.harnessId); setSessionImportOffset(0);
              setSessionImportError(null); setSessionImportPage(null);
            },
          }, h('span', { 'aria-hidden': true, style: { display: 'inline-flex' } }, h(HarnessMark, { harnessId: source.harnessId, size: 18 })), source.name))),
        sessionImportSourcesError ? h(DiagnosticDisclosure, { label: t('sessionImportCheckStatus'), detailsLabel: t('diagnosticDetails'), messages: [t('sessionImportSourcesFailed')] })
          : !sessionImportSources ? h('p', { role: 'status' }, t('loading'))
            : !sessionImportSources.harnesses.length ? h('p', { role: 'status' }, t('sessionImportNoSources')) : null,
        sessionImportSource ? h('p', { className: 'local-native-muted' }, sessionImportCopy('sessionImportDescription')) : null,
        sessionImportSource ? h('form', {
          onSubmit: event => {
            event.preventDefault();
            if (sessionImportPost.current || /\u0000/.test(sessionImportSearchText) || sessionImportSearchText.length > 256) return;
            setSessionImportOffset(0);
            setSessionImportQuery(sessionImportSearchText.trim());
            setSessionImportListRevision(value => value + 1);
          },
          style: { display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '12px 0' },
        },
          h('input', {
            name: 'sessionImportSearch', type: 'search', value: sessionImportSearchText,
            'aria-label': t('sessionImportSearchPlaceholder'),
            disabled: Boolean(sessionImporting), title: sessionImporting ? t('sessionImportPending') : undefined,
            placeholder: t('sessionImportSearchPlaceholder'), maxLength: 256,
            onChange: event => setSessionImportSearchText(event.target.value),
            style: { ...controlStyle, flex: '1 1 220px', minWidth: 0, cursor: 'text' },
          }),
          h('button', { type: 'submit', style: controlStyle, disabled: sessionImportLoading || Boolean(sessionImporting), title: sessionImporting ? t('sessionImportPending') : sessionImportLoading ? t('loading') : undefined }, t('sessionImportSearch'))) : null,
        sessionImportStatus ? h('div', { className: 'local-native-import-result' },
          h('p', { role: 'status', className: 'local-native-session-import-status' },
            t(sessionImportStatus.key), sessionImportStatus.title ? ` · ${sessionImportStatus.title}` : ''),
          sessionImportStatus.openFailed ? h('p', { role: 'alert' }, t('sessionImportOpenFailed')) : null,
          openManagedSession ? h('button', {
            type: 'button', style: controlStyle, disabled: Boolean(openingSession),
            title: openingSession ? t('loading') : undefined,
            'aria-busy': openingSession === sessionImportStatus.sessionId,
            onClick: () => navigateSession(sessionImportStatus.sessionId, true),
          }, t(sessionImportStatus.openFailed ? 'sessionImportRetryOpen' : 'sessionImportOpen')) : null) : null,
        sessionImportOutcomeError ? h('div', { className: 'local-native-import-result' },
          h(DiagnosticDisclosure, { label: t('diagnosticAttention'), detailsLabel: t('diagnosticDetails'), messages: [t(sessionImportOutcomeError.key), sessionImportOutcomeError.sessionId] }),
          sessionImportOutcomeError.openFailed ? h('p', { role: 'alert' }, t('openFailed')) : null,
          sessionImportOutcomeError.sessionId && openManagedSession ? h('button', {
            type: 'button', style: controlStyle, disabled: Boolean(openingSession),
            title: openingSession ? t('loading') : undefined, 'aria-busy': openingSession === sessionImportOutcomeError.sessionId,
            onClick: () => navigateSession(sessionImportOutcomeError.sessionId, true),
          }, t(sessionImportOutcomeError.openFailed ? 'sessionImportRetryOpen' : 'openSession')) : null) : null,
        sessionImportError && sessionImportSource ? h(DiagnosticDisclosure, { key: `import-diagnostics:${sessionImportHarness}:${sessionImportError.key}`, label: t('sessionImportCheckStatus'), detailsLabel: t('diagnosticDetails'), messages: [sessionImportCopy(sessionImportError.key)] }) : null,
        sessionImportLoading && sessionImportSource ? h('p', { role: 'status' }, t('loading')) : null,
        visibleImportPage ? visibleImportPage.candidates.length
          ? h('div', { className: 'local-native-session-import-list' },
            visibleImportPage.candidates.map(candidate => h('article', {
              key: importIdentityKey(sessionImportHarness, candidate.nativeSessionId), className: 'local-native-session-import-row',
            },
              h('span', { className: 'local-native-monogram' }, h(HarnessMark, { harnessId: sessionImportHarness, size: 24 })),
              h('div', { className: 'local-native-session-import-copy' },
                h('strong', null, candidate.title ?? t('sessionImportUntitled')),
                h('span', { className: 'local-native-muted' }, `${t('sessionImportUpdatedAt')}: ${new Date(candidate.updatedAt).toLocaleString()}`),
                h('code', { title: candidate.cwd }, candidate.cwd),
                h('code', { className: 'local-native-session-import-id', title: candidate.nativeSessionId },
                  `${t('sessionImportIdentity')}: ${candidate.nativeSessionId}`)),
              h('div', { className: 'local-native-session-import-action' },
                candidate.running === true ? h('span', { className: 'local-native-muted', title: t('sessionImportRunningHint') }, t('sessionImportRunning')) : null,
                candidate.running === null ? h('span', { className: 'local-native-muted', title: t('sessionImportActivityHint') }, t('sessionImportActivityUnknown')) : null,
                h('button', {
                  type: 'button', style: controlStyle,
                  'aria-label': `${t('sessionImportAction')} ${candidate.title ?? candidate.nativeSessionId}`,
                  disabled: sessionImportLoading || Boolean(sessionImporting) || candidate.running === true || sessionImportOutcomes.get(importIdentityKey(sessionImportHarness, candidate.nativeSessionId))?.blocked,
                  title: candidate.running === true ? t('sessionImportRunningHint') : sessionImporting ? t('sessionImportPending') : sessionImportLoading ? t('loading')
                    : sessionImportOutcomes.get(importIdentityKey(sessionImportHarness, candidate.nativeSessionId))?.blocked ? t('sessionImportRecorded') : undefined,
                  'aria-busy': sessionImporting?.harnessId === sessionImportHarness && sessionImporting.nativeSessionId === candidate.nativeSessionId,
                  onClick: () => importSession(candidate, sessionImportHarness, currentImportView),
                }, sessionImporting?.harnessId === sessionImportHarness && sessionImporting.nativeSessionId === candidate.nativeSessionId ? t('sessionImporting') : t('sessionImportAction'))))))
          : h('p', { className: 'local-native-muted', role: 'status' }, sessionImportCopy(sessionImportQuery ? 'sessionImportNoMatches' : 'sessionImportEmpty')) : null,
        visibleImportPage ? h('div', { className: 'local-native-session-import-pagination' },
          h('span', { className: 'local-native-muted' }, `${t('total')}: ${visibleImportPage.total}`),
          h('button', {
            type: 'button', style: controlStyle,
            disabled: sessionImportLoading || Boolean(sessionImporting) || sessionImportOffset === 0,
            title: sessionImportLoading || sessionImporting ? t('loading') : sessionImportOffset === 0 ? t('firstPage') : undefined,
            onClick: () => setSessionImportOffset(value => Math.max(0, value - 50)),
          }, t('previous')),
          h('button', {
            type: 'button', style: controlStyle,
            disabled: sessionImportLoading || Boolean(sessionImporting) || sessionImportOffset + 50 >= visibleImportPage.total,
            title: sessionImportLoading || sessionImporting ? t('loading') : sessionImportOffset + 50 >= visibleImportPage.total ? t('lastPage') : undefined,
            onClick: () => setSessionImportOffset(value => value + 50),
          }, t('next'))) : null);
      const settingInput = key => h('label', { key, className: 'local-native-setting' }, t(key),
        h('input', { name: key, type: 'number', value: draft[key] ?? '', disabled: saving || settingsLoading, min: 1, max: settingsLimits[key], step: 1,
          onChange: event => { const value = event.target.value; setDraft(previous => ({ ...previous, [key]: value })); },
          style: { ...controlStyle, width: '100%', boxSizing: 'border-box', cursor: 'text' } }));
      const generalControls = h('div', { className: 'local-native-stack' },
        h('section', { className: 'local-native-preferences' },
          h('label', { className: 'local-native-preference-row' },
            h('span', null, t('reasoningWrap')),
            h('input', { name: 'reasoningSoftWrap', type: 'checkbox', disabled: true, checked: false, title: t('wrapUnavailable') })),
          h('p', { className: 'local-native-muted' }, t('wrapUnavailable'))),
        generalLoading ? h('p', { role: 'status' }, t('loading')) : null,
        generalStatus ? h('p', { role: generalStatus === 'generalApplied' ? 'status' : 'alert' }, t(generalStatus)) : null,
        general && generalDraft ? h('section', { className: 'local-native-preferences' },
          h('label', { className: 'local-native-preference-row' }, h('span', null, t('idleRelease')),
            h('input', { name: 'idleReleaseEnabled', type: 'checkbox', checked: generalDraft.enabled, disabled: generalBlocked,
              title: generalBlocked ? t(generalBlockedMessage || 'generalUnavailable') : undefined,
              onChange: event => setGeneralDraft(previous => ({ ...previous, enabled: event.target.checked })) })),
          h('p', { className: 'local-native-muted' }, t('idleScope')),
          generalDraft.enabled ? h('label', { className: 'local-native-preference-row' }, h('span', null, t('idleMinutes')),
            h('input', { name: 'idleReleaseMinutes', type: 'number', min: 5, max: 1440, step: 1, disabled: generalBlocked,
              value: generalDraft.timeoutMinutes, 'aria-invalid': !validIdleDraft,
              onChange: event => setGeneralDraft(previous => ({ ...previous, timeoutMinutes: event.target.value })) })) : null,
          !validIdleDraft ? h('p', { role: 'alert' }, t('idleInvalid')) : null,
          h('button', { type: 'button', style: controlStyle, disabled: generalBlocked || !validIdleDraft || !idleDraftChanged,
            title: generalBlocked ? t(generalBlockedMessage || 'generalUnavailable') : !validIdleDraft ? t('idleInvalid') : !idleDraftChanged ? t('generalUnchanged') : undefined,
            onClick: saveGeneral }, t(generalSaving ? 'generalWorking' : 'saveGeneral'))) : null,
        general?.capabilities.loadedSessions.available ? h('section', { className: 'local-native-preferences' },
          h('h3', null, t('loadedSessions')),
          loadedError ? h('p', { role: 'alert' }, t('loadedFailed')) : !loadedSessions ? h('p', { role: 'status' }, t('loading')) : null,
          loadedSessions?.items.length ? h('div', { className: 'local-usage-table-scroll' },
            h('table', { className: 'local-usage-table', 'aria-label': t('loadedSessions') },
              h('thead', null, h('tr', null, ['usageSession', 'usageHarness', 'state', 'inactiveMinutes', 'releaseReason'].map(key => h('th', { key, scope: 'col' }, t(key))))),
              h('tbody', null, loadedSessions.items.map(row => h('tr', { key: row.sessionId },
                h('th', { scope: 'row' }, row.sessionId), h('td', null, harnessDisplayName(row.harnessId)),
                h('td', null, ['busy', 'blocked', 'closing'].includes(row.state) ? t(`loaded${row.state[0].toUpperCase()}${row.state.slice(1)}`) : stateLabel(row.state)),
                h('td', null, row.inactiveMs === null ? '—' : String(Math.floor(row.inactiveMs / 60000))),
                h('td', null, t(releaseReasonKey(row.reason)))))))) : loadedSessions ? h('p', { role: 'status' }, t('loadedEmpty')) : null,
          loadedSessions ? h('div', { className: 'local-native-quick-actions' },
            field(t('total'), loadedSessions.total),
            h('button', { type: 'button', style: controlStyle, disabled: loadedOffset === 0, title: loadedOffset === 0 ? t('firstPage') : undefined,
              onClick: () => setLoadedOffset(value => Math.max(0, value - 50)) }, t('previous')),
            h('button', { type: 'button', style: controlStyle, disabled: loadedOffset + 50 >= loadedSessions.total,
              title: loadedOffset + 50 >= loadedSessions.total ? t('lastPage') : undefined, onClick: () => setLoadedOffset(value => value + 50) }, t('next'))) : null)
          : general ? h('p', { role: 'status', className: 'local-native-muted' }, t('loadedUnavailable')) : null);
      if (tab === 'configuration') content = h('div', { className: 'local-native-stack' }, generalControls,
        h('p', { className: 'local-native-muted' }, t('settingsNote')),
        connectionView.status === 'unknown' ? h('p', { role: 'alert' }, t('connectionUnknown')) : null,
        settingsLoading ? h('p', { role: 'status' }, t('loading')) : null,
        settingsStatus ? h('p', { role: settingsStatus === 'settingsApplied' ? 'status' : 'alert' }, t(settingsStatus)) : null,
        h('button', { type: 'button', style: controlStyle, disabled: settingsLoading || saving || generalLoading || generalSaving,
          onClick: () => { setSettingsRevision(value => value + 1); setGeneralRevision(value => value + 1); } }, t('reloadSettings')),
        snapshot ? h('div', { style: { display: 'grid', gap: '12px', marginTop: '12px' } },
          h('details', { className: 'local-native-card' }, h('summary', null, t('advanced')),
            h('div', { className: 'local-native-settings-grid' }, settingsKeys.map(settingInput)), field(t('approvalPolicy'), t('never'))),
          h('p', null, t('reloadWarning')),
          h('label', null, h('input', { name: 'confirmReload', type: 'checkbox', checked: confirmed, disabled: saving || settingsLoading, onChange: event => setConfirmed(event.target.checked) }), t('confirmReload')),
          h('button', { type: 'button', style: controlStyle, disabled: !canSave, title: !canSave ? t('saveSettingsHint') : undefined, onClick: save }, t('saveSettings'))) : null);
      const taskList = result ? h('div', { className: 'local-native-stack' },
        h('p', { className: 'local-native-muted' }, t(sessions.source === 'delegations' ? 'tasksNote' : 'legacyTasksNote')),
        field(t('total'), sessions.total),
        navigationError ? h('p', { role: 'alert' }, t(navigationError)) : null,
        sessions.items.length ? h('div', { className: 'local-native-task-list' }, sessions.items.map((item, index) => h('article', {
          key: item.hostId,
          className: 'local-native-task-row',
          'data-selected': selectedTaskId === item.hostId ? 'true' : 'false',
          tabIndex: 0,
          onClick: () => setSelectedTaskId(item.hostId),
          onKeyDown: event => {
            if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
            event.preventDefault();
            setSelectedTaskId(item.hostId);
          },
        }, h('div', { className: 'local-native-task-heading' }, harnessMark(item.backendId),
          h('div', { className: 'local-native-task-copy' },
            h('h3', null, item.taskName || `${t('session')} ${offset + index + 1}`),
            h('span', { className: 'local-native-muted' }, harnessDisplayName(item.backendId))),
          h('span', { className: `local-native-badge is-${item.state}` }, stateLabel(item.state))),
        h('code', { className: 'local-native-task-path', title: item.cwd }, item.cwd),
        item.readable === false ? h('p', { className: 'local-native-muted', role: 'status' }, t('taskHistoryMissing')) : null,
        sessions.source === 'delegations' && openManagedSession ? h('div', { className: 'local-native-quick-actions local-native-task-actions' },
          h('button', { type: 'button', style: controlStyle, disabled: item.readable !== true || Boolean(openingSession),
            title: item.readable !== true ? t('taskHistoryMissing') : openingSession ? t('loading') : undefined,
            'aria-label': `${t('openSession')} ${item.taskName || item.hostId}`, onClick: () => navigateSession(item.hostId) }, t('openSession')),
          item.parentId && appendTaskReference ? h('button', { type: 'button', style: controlStyle,
            disabled: item.readable !== true || Boolean(openingSession),
            'aria-label': `${t('referenceTask')} ${item.taskName || item.hostId}`,
            onClick: () => navigateSession(item.parentId, false, item.hostId) }, t('referenceTask')) : null,
          item.parentId ? h('button', { type: 'button', style: controlStyle, disabled: Boolean(openingSession),
            title: openingSession ? t('loading') : undefined,
            'aria-label': `${t('openParent')} ${item.taskName || item.hostId}`, onClick: () => navigateSession(item.parentId) }, t('openParent')) : null) : null,
        h('details', null, h('summary', null, t('identity')),
          field(t('permission'), permissionLabel(item.permission)), field(t('attached'), t(item.attached ? 'yes' : 'no')),
          ['hostId', 'backendId', 'parentId'].map(key => h('div', { key, style: { paddingTop: '6px', overflowWrap: 'anywhere' } },
            h('span', { className: 'local-native-muted' }, t(key), ': '), h('code', { style: { userSelect: 'text' } }, item[key] ?? '—'))))))) : h('p', null, t(sessions.source === 'delegations' ? 'tasksEmpty' : 'empty')),
        h('div', { className: 'local-native-quick-actions' },
          h('button', { type: 'button', style: controlStyle, disabled: loading || offset === 0, title: loading ? t('loading') : offset === 0 ? t('firstPage') : undefined, onClick: () => { setOffset(history[history.length - 1] ?? 0); setHistory(history.slice(0, -1)); } }, t('previous')),
          h('button', { type: 'button', style: controlStyle, disabled: loading || sessions.nextOffset == null, title: loading ? t('loading') : sessions.nextOffset == null ? t('lastPage') : undefined, onClick: () => { setHistory([...history, offset]); setOffset(sessions.nextOffset); } }, t('next')))) : null;
      if (tab === 'tasks') content = taskList;
      if (tab === 'accounts') content = h('div', { className: 'local-native-stack' },
        h('section', { className: 'local-native-card', 'aria-label': t('relayTitle') },
          h('h3', null, t('relayTitle')),
          h('div', { role: 'status', 'aria-live': 'polite' },
            field(t('state'), relay ? t({ disconnected: 'relayDisconnected', authorizing: 'relayAuthorizing', connected: 'relayConnected', error: 'relayError' }[relay.state]) : t('unknownState')),
            relayLoading || relaySaving ? h('p', null, t('loading')) : null),
          relayNotice || relay?.state === 'error' ? h('p', { role: 'alert' }, t(relayNotice ?? relay.error ?? 'relayFailed')) : null,
          relay?.account && (relay.stale || relayNotice) ? h('p', { className: 'local-native-muted' }, t('relayStale')) : null,
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
            h('button', { type: 'button', style: controlStyle,
              disabled: !pageVisible || relayLoading || relaySaving || relayPost.current || relayPost.uncertain || !relay || relay.hasAuthorization || ['connected', 'authorizing'].includes(relay.state),
              title: relayPost.uncertain ? t('relayUnknown') : relay?.hasAuthorization ? t('relayDisconnectRequired') : undefined,
              onClick: () => changeRelay('connect') }, t('relayConnect')),
            h('button', { type: 'button', style: controlStyle, disabled: !pageVisible || relayLoading || relaySaving || relayPost.current,
              onClick: () => changeRelay('refresh') }, h(IconRefreshOutlineRegular, { width: 14, height: 14, 'aria-hidden': true }), t('relayRefresh')),
            h('button', { type: 'button', style: controlStyle,
              disabled: !pageVisible || relayLoading || relaySaving || relayPost.current || relayPost.uncertain || !relay || relay.state === 'disconnected',
              title: relayPost.uncertain ? t('relayUnknown') : undefined,
              onClick: () => changeRelay('disconnect') }, t('relayDisconnect'))),
          relayAuthorizationAvailable ? h('a', {
            href: relayAuthorization.url, target: '_blank', rel: 'noopener noreferrer',
            referrerPolicy: 'no-referrer',
            onClick: event => {
              if (relayView.current !== currentRelayView || activeTab.current !== 'accounts' || document.visibilityState === 'hidden'
                || relayPost.current || relayPost.uncertain || relayPost.authorization !== relayAuthorization
                || relayAuthorization.expiresAt <= Date.now()) event.preventDefault();
            },
          }, t('relayOpenAuthorization')) : relay?.state === 'authorizing' ? h('button', {
            type: 'button', style: controlStyle,
            disabled: !pageVisible || relayLoading || relaySaving || relayPost.current || relayPost.uncertain || relay.busy || Boolean(relay.operation),
            title: relayPost.uncertain ? t('relayUnknown') : relay.busy || relay.operation ? t('relayBusy') : undefined,
            onClick: () => changeRelay('recover'),
          }, t('relayRecoverAuthorization')) : null,
          field('MCP', relay?.resourceUrl ?? relayResource),
          relay?.account || relay?.state === 'connected' ? h('div', null,
            field(t('relayUsername'), relay.account?.username ?? t('unknownState')), field(t('relayBalance'), relay.account?.balance ?? t('unknownState'))) : null,
          relay?.updatedAt != null ? field(t('relayUpdated'), relay.updatedAt) : null,
          relay && (relay.account || relay.apiKeys.length || relay.groups.length) ? h('div', null,
            h('h4', null, t('relayKeys')),
            h('div', { style: { overflowX: 'auto' } }, h('table', { 'aria-label': t('relayKeys'), style: { width: '100%', textAlign: 'left' } },
              h('thead', null, h('tr', null, [t('accountName'), ...(relay.apiKeys.some(row => row.maskedKey) ? [t('relayMaskedKey')] : []), t('state'), t('relayGroup')].map(label => h('th', { key: label }, label)))),
              h('tbody', null, relay.apiKeys.map((row, index) => h('tr', { key: index },
                [row.name, ...(relay.apiKeys.some(item => item.maskedKey) ? [row.maskedKey] : []), row.status, row.groupName]
                  .map((value, cell) => h('td', { key: cell, style: { overflowWrap: 'anywhere' } }, value ?? t('unknownState')))))))),
            h('p', { className: 'local-native-muted' }, t(relay.truncated.apiKeys === true ? 'relayTruncated' : relay.truncated.apiKeys === false ? 'relayComplete' : 'relayPaginationUnknown')),
            h('h4', null, t('relayGroups')),
            h('div', { style: { overflowX: 'auto' } }, h('table', { 'aria-label': t('relayGroups'), style: { width: '100%', textAlign: 'left' } },
              h('thead', null, h('tr', null, [t('accountName'), t('relayPlatform')].map(label => h('th', { key: label }, label)))),
              h('tbody', null, relay.groups.map((row, index) => h('tr', { key: index },
                [row.name, row.platform].map((value, cell) => h('td', { key: cell, style: { overflowWrap: 'anywhere' } }, value ?? t('unknownState')))))))),
            h('p', { className: 'local-native-muted' }, t(relay.truncated.groups === true ? 'relayTruncated' : relay.truncated.groups === false ? 'relayComplete' : 'relayPaginationUnknown'))) : null),
        accountDetailsLoading ? h('p', { role: 'status' }, t('loading')) : null,
        accountDetailsError ? h('div', { role: 'alert' }, h('p', null, t('accountDetailsFailed')),
          h('button', { type: 'button', style: controlStyle, disabled: accountDetailsLoading, onClick: () => setAccountDetailsRevision(value => value + 1) }, t('retry'))) : null,
        accountDetails?.status === 'credential-stored' && [accountDetails.profile.status, accountDetails.balance.status].includes('failed')
          ? h('div', { className: 'local-native-account-recovery' },
            h('p', { className: 'local-native-muted' }, t('accountPartialFailure')),
            h('button', { type: 'button', style: controlStyle, disabled: accountDetailsLoading,
              onClick: () => setAccountDetailsRevision(value => value + 1) }, t('retry'))) : null,
        accountDetails ? h('section', { className: 'local-native-card' },
          h('h3', null, 'DeepSeek Harness'),
          field(t('state'), t(accountDetails.status === 'credential-stored' ? 'credentialStored' : accountDetails.status === 'signed-out' ? 'signedOut' : 'accountUnavailable')),
          accountDetails.loginPhase === null ? null : field(t('loginPhase'), t(loginPhases[accountDetails.loginPhase])),
          h('p', { className: 'local-native-muted' }, t('accountNote'))) : null,
        accountDetails?.status === 'credential-stored' ? h('section', { className: 'local-native-card' },
          h('h3', null, t('accountProfile')),
          accountDetails.profile.status === 'ready'
            ? h('div', null, field(t('accountName'), accountDetails.profile.name), field(t('accountContact'), accountDetails.profile.contact))
            : h('p', { className: 'local-native-muted', role: accountDetails.profile.status === 'failed' ? 'alert' : undefined },
              t(accountDetails.profile.status === 'failed' ? 'profileFailed' : 'profileUnavailable'))) : null,
        accountDetails?.status === 'credential-stored' ? h('section', { className: 'local-native-card' },
          h('h3', null, t('accountBalance')),
          accountDetails.balance.status === 'ready'
            ? h('div', null,
              h('h4', null, t('rechargeBalance')),
              accountDetails.balance.wallets.length
                ? accountDetails.balance.wallets.map((wallet, index) => h('div', { key: `recharge-${index}` }, field(wallet.currency, wallet.balance)))
                : h('p', { className: 'local-native-muted' }, t('noWallets')),
              h('h4', null, t('bonusBalance')),
              accountDetails.balance.bonusWallets.length
                ? accountDetails.balance.bonusWallets.map((wallet, index) => h('div', { key: `bonus-${index}` }, field(wallet.currency, wallet.balance)))
                : h('p', { className: 'local-native-muted' }, t('noWallets')))
            : h('p', { className: 'local-native-muted', role: accountDetails.balance.status === 'failed' ? 'alert' : undefined },
              t(accountDetails.balance.status === 'failed' ? 'balanceFailed' : 'balanceUnavailable'))) : null,
        h('section', { className: 'local-native-card' }, h('h3', null, 'Codex'), field(t('state'), t('notChecked')), h('p', { className: 'local-native-muted' }, t('codexAccountNote'))),
        h('section', { className: 'local-native-card' }, h('h3', null, t('claude')), field(t('state'), t('notChecked')), h('p', { className: 'local-native-muted' }, t('claudeScope'))));
      if (informationTab && tab === 'about') content = h('div', null,
        informationLoading ? h('p', { role: 'status' }, t('loading')) : null,
        informationError ? h('div', { role: 'alert' }, h('p', null, t('informationFailed')), h('button', { type: 'button', style: controlStyle, disabled: informationLoading, onClick: () => setInformationRevision(value => value + 1) }, t('retry'))) : null,
        information && tab === 'about' ? h('div', null,
          ...(information.plugin.attribution?[h('section',{className:'local-native-card','aria-label':t('licenseTerms')},
            h('h3',null,information.plugin.attribution.productName),
            field(t('developerName'),information.plugin.attribution.developer),
            field(t('copyrightOwner'),information.plugin.attribution.copyrightHolder),
            field(t('publicEmail'),information.plugin.attribution.contactEmail),
            field(t('copyrightNotice'),information.plugin.attribution.copyright),
            field(t('sourceProject'),information.plugin.attribution.sourceUrl),
            h('a',{href:'https://github.com/scxai-top/deepseek-harness-delegation',target:'_blank',rel:'noopener noreferrer',className:'local-native-button'},t('projectGithub')),
            h('p',{className:'local-native-muted'},t('projectGithubNote')),
            field(t('licenseTerms'),information.plugin.attribution.license),
            h('p',null,information.plugin.attribution.summary),
            h('p',null,information.plugin.attribution.thirdPartyNotice),
            h('p',{className:'local-native-muted'},information.plugin.attribution.independentNotice),
            h('p',{className:'local-native-muted'},t('legalFiles')))]:[]),
          field(t('pluginName'), information.plugin.name), field(t('pluginVersion'), information.plugin.version), field(t('runtimeCompatibility'), information.plugin.runtimeCompatibility),
          ...(information.plugin.releaseTarget?[field(t('releaseTarget'),information.plugin.releaseTarget)]:[]),
          ...(information.plugin.acceptance==='pending-user-windows-acceptance'?[h('p',{role:'status'},t('windowsPending'))]:[]),
          h('h3', null, t('implemented')), h('ul', null, ['configuration', 'sessionRecords', 'remoteConnections', 'accountDetails', 'sessionImport', 'usageStatistics'].filter(key => information.capabilities[key] === true).map(key => h('li', { key }, t(key === 'configuration' ? 'configurationFeature' : key === 'remoteConnections' ? 'remoteConnectionsFeature' : key === 'accountDetails' ? 'accountDetailsFeature' : key)))),
          h('h3', null, t('notMigrated')), h('ul', null, ['remoteWorkbench', 'accountSignIn'].filter(key => information.capabilities[key] !== true).map(key => h('li', { key }, t(key)))),
          h('p', null, t('implementationNote'))) : null);
      const panelLoading = tab === 'connections' ? connectionLoading || connectionSaving : tab === 'remoteConnections' ? remoteOwnershipPending || remoteConnectionLoading || remoteConnectionSaving : tab === 'accounts' ? accountDetailsLoading : tab === 'sessionImport' ? !sessionImportSources && !sessionImportSourcesError || sessionImportLoading || Boolean(sessionImporting) : tab === 'usageStatistics' ? usageStatisticsLoading : informationTab ? informationLoading : tab === 'configuration' ? settingsLoading || saving || generalLoading || generalSaving : tab === 'updates' ? pluginLoading || pluginSaving : tab === 'plugins' ? pluginManagementLoading || Boolean(pluginManagementAction) || pluginMarketplaceLoading || Boolean(pluginMarketplaceAction) || pluginUploading : loading;
      return h(React.Fragment, null,
        h('style', null, `
          .local-native-console-page { display: flex; flex: 1 1 0; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; box-sizing: border-box; container: native-console / inline-size; background: var(--dsw-alias-bg-base, Canvas); color: var(--dsw-alias-label-primary, CanvasText); }
          .local-native-console-header { min-height: 48px; box-sizing: border-box; }
          .local-native-console-page[data-native-main] .local-native-console-header { min-height: calc(48px + var(--dsh-frame-top-clearance, 0px)); padding-top: calc(8px + var(--dsh-frame-top-clearance, 0px)) !important; padding-left: max(20px, var(--dsh-frame-leading-clearance, 0px)) !important; }
          .local-native-console-content-header { width: calc(100% - 56px); max-width: 1080px; align-self: center; }
          .local-native-console-panel-content { max-width: 1080px; margin-inline: auto; }
          .local-native-console-main > [role="tabpanel"] { width: 100%; box-sizing: border-box; padding: 0 28px 24px; }
          .local-native-console-layout { font-size: 13px; line-height: 1.5; letter-spacing: 0; }
          .local-native-console-layout h3 { margin: 0 0 5px; font-size: 14px; }
          .local-native-console-layout p { margin: 6px 0; }
          .local-native-console-layout summary { cursor: pointer; font-weight: 600; }
          .local-native-console-layout button:focus-visible, .local-native-console-layout summary:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
          .local-native-console-layout button:disabled { opacity: .5; cursor: default !important; }
          .local-native-console-layout button { min-height: 32px; }
          .local-native-console-layout button > svg { flex: none; }
          .local-native-console-nav [role="tab"] { display: flex; align-items: center; gap: 9px; min-height: 34px; }
          .local-native-console-nav [role="tab"] > span { min-width: 0; }
          .local-native-toolbar-button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; }
          .local-native-console-layout [role="alert"] { color: var(--dsw-alias-state-error-primary); }
          .local-native-muted { color: var(--dsw-alias-label-secondary); font-size: 13px; }
          .local-native-card, .local-native-empty { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); border-radius: 0; padding: 14px 0; background: transparent; min-width: 0; }
          .local-native-connection { display: flex; align-items: center; gap: 10px; min-width: 0; }
          .local-native-connection > [data-harness-icon], .local-native-task-heading > [data-harness-icon] { flex: none; }
          .local-native-monogram { display: inline-flex; flex: 0 0 32px; width: 32px; height: 32px; align-items: center; justify-content: center; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; font-size: 12px; font-weight: 600; }
          .local-native-stack { display: grid; gap: 12px; min-width: 0; }
          .local-native-preferences { min-width: 0; padding: 14px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-native-preference-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; }
          .local-native-preference-row input[type="number"] { width: 100px; min-width: 60px; padding: 6px; color: inherit; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; }
          .local-native-update-metadata { display: flex; flex-wrap: wrap; gap: 16px 48px; margin: 0; }
          .local-native-update-metadata div { min-width: 0; }
          .local-native-update-metadata dt { color: var(--dsw-alias-label-secondary); font-size: 12px; }
          .local-native-update-metadata dd { margin: 4px 0 0; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
          .local-native-release-notes { white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
          .local-native-connections-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 20px; min-width: 0; }
          .local-native-connections-list, .local-native-connection-inspector { min-width: 0; }
          .local-native-connection-inspector { border-left: 1px solid var(--dsw-alias-border-l1); padding-left: 20px; }
          .local-native-connection-inspector > .local-native-badge { width: fit-content; max-width: 100%; white-space: normal; }
          .local-native-install-command { min-width: 0; }
          .local-native-install-command pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; user-select: text; }
          .local-native-connection-group { padding: 8px 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
          .local-native-connection-list-row { display: flex; flex-wrap: wrap; align-items: center; border-bottom: 1px solid var(--dsw-alias-border-l1); padding: 5px; gap: 4px; }
          .local-native-connection-list-row[data-selected="true"] { background: var(--dsw-alias-bg-layer-2); }
          .local-native-connection-select { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 140px; padding: 6px 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
          .local-native-connection-select > span { display: grid; min-width: 0; gap: 3px; }
          .local-native-connection-select strong { font-size: 13px; }
          .local-native-connection-select .local-native-muted { font-size: 11px; }
          .local-native-connection-row-actions { display: flex; gap: 3px; margin-left: auto; }
          .local-native-drag-handle { color: var(--dsw-alias-label-tertiary); cursor: grab; user-select: none; }
          .local-native-connection-list-row[data-drop="before"] { box-shadow: inset 0 2px var(--dsw-alias-state-info-primary); }
          .local-native-connection-list-row[data-drop="after"] { box-shadow: inset 0 -2px var(--dsw-alias-state-info-primary); }
          [data-connection-group][data-drop="group"] { outline: 1px dashed var(--dsw-alias-label-secondary); }
          .local-native-group-toggle { display: inline-flex; align-items: center; gap: 3px; font-size: 11px !important; padding: 3px 6px !important; }
          .local-native-path-confirm { border-left: 2px solid var(--dsw-alias-label-secondary); padding-left: 10px; }
          .local-native-connections-list > button { margin-top: 12px; }
          .local-native-launch { display: grid; min-width: 0; gap: 12px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-native-launch input, .local-native-launch select, .local-native-launch textarea { width: 100%; min-width: 0; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; padding: 7px 8px; font: inherit; color: inherit; background: var(--dsw-alias-bg-layer-2); }
          .local-native-launch textarea { resize: vertical; }
          .local-native-quick-actions { display: flex; flex-wrap: wrap; gap: 6px; }
          .local-native-connection-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
          .local-native-connection-grid > p, .local-native-connection-grid > [role="status"], .local-native-connection-grid > [role="alert"] { grid-column: 1 / -1; }
          .local-native-connection-row { min-width: 0; padding: 12px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-native-connection-info h3 { overflow-wrap: anywhere; }
          .local-native-connection-row > .local-native-connection { flex-wrap: wrap; }
          .local-native-connection-row > .local-native-connection > button { margin-left: auto; }
          .local-native-task-list { min-width: 0; }
          .local-native-task-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 12px; padding: 12px 0; border-top: 1px solid var(--dsw-alias-border-l1); min-width: 0; }
          .local-native-task-heading { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; min-width: 0; }
          .local-native-task-copy { flex: 1; min-width: 0; }
          .local-native-task-copy h3 { min-width: 0; overflow-wrap: anywhere; margin: 0; }
          .local-native-task-copy > span { font-size: 11px; }
          .local-native-task-path { display: block; align-self: center; margin: 0; font-size: 11px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
          .local-native-task-actions { align-items: center; justify-content: flex-end; }
          .local-native-task-row > p, .local-native-task-row details { grid-column: 1 / -1; margin: 0; font-size: 12px; }
          .local-native-remote-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 14px; }
          .local-native-remote-form input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 34px; padding: 6px 8px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; font: inherit; }
          .local-native-remote-form-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
          .local-native-remote-list { display: grid; gap: 8px; }
          .local-native-remote-row { padding: 12px; border-radius: 6px; }
          .local-native-remote-row-header { display: flex; align-items: center; gap: 10px; min-width: 0; }
          .local-native-remote-row-header code { display: block; overflow-wrap: anywhere; font-size: 12px; }
          .local-native-remote-status { flex: none; }
          .local-native-remote-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr)); gap: 8px; margin: 12px 0 0; }
          .local-native-remote-facts div { min-width: 0; }
          .local-native-remote-facts dt { color: var(--dsw-alias-label-secondary); font-size: 11px; }
          .local-native-remote-facts dd { margin: 2px 0 0; overflow-wrap: anywhere; font-size: 13px; }
          .local-native-remote-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
          .local-native-remote-diagnostic { color: var(--dsw-alias-state-error-primary); font-size: 12px; overflow-wrap: anywhere; }
          .local-native-connection-info { flex: 1; min-width: 0; }
          .local-native-badge { border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 3px 9px; font-size: 12px; white-space: nowrap; }
          .local-native-badge.is-ready, .local-native-badge.is-configured, .local-native-badge.is-completed { color: var(--dsw-alias-state-success-primary); }
          .local-native-badge.is-running, .local-native-badge.is-found { color: var(--dsw-alias-state-info-primary); }
          .local-native-badge.is-waiting-approval, .local-native-badge.is-waiting-answer { color: var(--dsw-alias-state-warning-primary, #aa6b00); }
          .local-native-badge.is-failed, .local-native-badge.is-broken { color: var(--dsw-alias-state-error-primary); }
          .local-native-badge.is-unknown, .local-native-badge.is-cancelled, .local-native-badge.is-missing { color: var(--dsw-alias-label-secondary); }
          .local-native-empty { text-align: center; padding: 52px 24px; }
          .local-native-empty .local-native-monogram { margin-bottom: 14px; }
          .local-native-session-import { min-width: 0; }
          .local-native-import-sources { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
          .local-native-import-sources button { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; overflow-wrap: anywhere; }
          .local-native-import-result { min-width: 0; overflow-wrap: anywhere; }
          .local-native-session-import-list { display: grid; gap: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-native-session-import-row { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-width: 0; padding: 12px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
          .local-native-session-import-row .local-native-monogram { width: 36px; height: 36px; flex-basis: 36px; border-radius: 6px; }
          .local-native-session-import-copy { display: grid; gap: 4px; min-width: 0; }
          .local-native-session-import-copy > * { min-width: 0; overflow-wrap: anywhere; }
          .local-native-session-import-copy > code { font-size: 12px; }
          .local-native-session-import-id { color: var(--dsw-alias-label-secondary); }
          .local-native-session-import-action { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; }
          .local-native-session-import-pagination { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 12px; }
          .local-native-session-import-status { color: var(--dsw-alias-state-success-primary); }
          .local-native-import-result { padding: 10px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-native-diagnostics { margin: 10px 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
          .local-native-diagnostics > summary { display: inline-flex; align-items: center; gap: 7px; cursor: pointer; list-style: none; border-radius: 6px; padding: 5px 7px; user-select: none; }
          .local-native-diagnostics > summary::-webkit-details-marker { display: none; }
          .local-native-diagnostics > summary:hover, .local-native-diagnostics[open] > summary { background: var(--dsw-alias-bg-layer-2); }
          .local-native-diagnostics > summary:focus-visible { outline: 2px solid var(--dsw-alias-state-info-primary); outline-offset: 2px; }
          .local-native-diagnostic-mark { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border: 1px solid currentColor; border-radius: 50%; font-size: 12px; font-weight: 650; flex-shrink: 0; }
          .local-native-diagnostic-body { margin-top: 7px; padding: 9px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); overflow-wrap: anywhere; }
          .local-native-diagnostic-body p { margin: 4px 0; }
          .local-native-session-import-error { color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
          .local-native-settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 18px; }
          .local-native-setting { display: grid; gap: 6px; font-size: 13px; }
          .local-native-diagnostics { margin-top: 16px; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }
          .local-native-diagnostics > summary { margin-bottom: 8px; }
          .local-usage-stack { display: grid; gap: 14px; min-width: 0; }
          .local-usage-filters { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; min-width: 0; }
          .local-usage-control { display: grid; gap: 4px; min-width: 112px; max-width: 100%; color: var(--dsw-alias-label-secondary); font-size: 12px; }
          .local-usage-control select, .local-usage-control input { box-sizing: border-box; width: 100%; min-height: 34px; max-width: 100%; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; padding: 6px 8px; font: inherit; }
          .local-usage-range { min-width: 100%; }
          .local-usage-range [role="group"] { display: flex; flex-wrap: wrap; gap: 4px; }
          .local-usage-range-button, .local-usage-clear, .local-usage-export { min-height: 32px; padding: 5px 9px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; font: inherit; font-size: 12px; cursor: pointer; text-decoration: none; }
          .local-usage-range-button[aria-pressed="true"] { border-color: var(--dsw-alias-state-info-primary); background: color-mix(in srgb, var(--dsw-alias-state-info-primary) 12%, var(--dsw-alias-bg-layer-2)); }
          .local-usage-clear, .local-usage-export { display: inline-flex; align-items: center; justify-content: center; }
          .local-usage-export { color: var(--dsw-alias-state-info-primary); }
          .local-usage-notices { min-width: 0; }
          .local-usage-notices:empty { display: none; }
          .local-usage-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 8px; }
          .local-usage-metric { display: grid; align-content: start; gap: 5px; min-width: 0; padding: 10px 12px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; }
          .local-usage-metric span { color: var(--dsw-alias-label-secondary); font-size: 12px; }
          .local-usage-metric strong { font-size: 15px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
          .local-usage-detail { display: block; color: var(--dsw-alias-label-secondary); font-size: 11px; overflow-wrap: anywhere; }
          .local-usage-completeness { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
          .local-usage-cost-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 10px 16px; margin: 10px 0; }
          .local-usage-cost-facts dt { color: var(--dsw-alias-label-secondary); font-size: 12px; }
          .local-usage-cost-facts dd { margin: 4px 0 0; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
          .local-usage-cost-sources { margin-top: 12px; font-size: 12px; }
          .local-usage-cost-sources li { padding: 6px 0; overflow-wrap: anywhere; }
          .local-usage-row-cost { min-width: 120px; max-width: 220px; white-space: normal; overflow-wrap: anywhere; }
          .local-usage-table caption { text-align: left; padding: 6px; color: var(--dsw-alias-label-secondary); }
          .local-usage-trend-bar.is-unknown, .local-usage-hour-column.is-unknown, .local-usage-heat-cell.is-unknown { border: 1px dashed var(--dsw-alias-label-secondary); color: var(--dsw-alias-label-secondary); background: none; }
          .local-usage-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 10px 16px; min-width: 0; }
          .local-usage-section { min-width: 0; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-usage-section > h3 { margin-bottom: 8px !important; }
          .local-usage-table-scroll { min-width: 0; overflow-x: auto; }
          .local-usage-table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
          .local-usage-table th, .local-usage-table td { padding: 6px; text-align: right; white-space: nowrap; border-top: 1px solid var(--dsw-alias-border-l1); }
          .local-usage-table thead th { color: var(--dsw-alias-label-secondary); font-weight: 500; border-top: 0; }
          .local-usage-table th:first-child, .local-usage-table td:first-child { text-align: left; }
          .local-usage-table tbody th { min-width: 92px; max-width: 180px; white-space: normal; overflow-wrap: anywhere; font-weight: 500; }
          .local-usage-table tbody tr:hover { background: var(--dsw-alias-bg-layer-2); }
          .local-usage-filter-link { display: block; max-width: 100%; padding: 0; color: inherit; background: none; border: 0; font: inherit; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
          .local-usage-filter-link:hover, .local-usage-filter-link[aria-pressed="true"] { color: var(--dsw-alias-state-info-primary); }
          .local-usage-share-track { display: block; width: 100%; height: 3px; margin-top: 4px; overflow: hidden; background: var(--dsw-alias-bg-layer-1); }
          .local-usage-share-fill { display: block; height: 100%; background: var(--dsw-alias-state-info-primary); }
          .local-usage-more { margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
          .local-usage-more summary { padding: 3px 0; }
          .local-usage-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
          .local-usage-legend span { display: inline-flex; align-items: center; gap: 5px; }
          .local-usage-legend i { width: 9px; height: 9px; border-radius: 2px; }
          .local-usage-trend { display: grid; align-items: end; gap: 2px; height: 112px; min-width: 0; padding: 2px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
          .local-usage-trend-bar { display: flex; flex-direction: column-reverse; justify-content: flex-start; align-self: end; min-width: 0; height: 100%; padding: 0; background: transparent; border: 0; cursor: pointer; }
          .local-usage-trend-bar:hover, .local-usage-trend-bar.is-selected { outline: 1px solid var(--dsw-alias-label-primary); outline-offset: 1px; }
          .local-usage-trend-segment { display: block; flex: none; min-height: 1px; }
          .local-usage-trend-axis { display: flex; justify-content: space-between; gap: 8px; color: var(--dsw-alias-label-secondary); font-size: 10px; }
          .local-usage-hours { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); align-items: end; gap: 2px; height: 88px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
          .local-usage-hour-column { display: flex; align-items: end; height: 100%; }
          .local-usage-hour-column > span { width: 100%; background: var(--dsw-alias-state-success-primary); border-radius: 2px 2px 0 0; }
          .local-usage-hour-axis { display: flex; justify-content: space-between; margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 10px; }
          .local-usage-heatmap { display: grid; grid-template-columns: max-content repeat(24, minmax(0, 1fr)); gap: 2px; align-items: center; }
          .local-usage-hour-label, .local-usage-weekday { color: var(--dsw-alias-label-secondary); font-size: 9px; font-variant-numeric: tabular-nums; }
          .local-usage-heat-cell { aspect-ratio: 1; min-height: 7px; background: var(--dsw-alias-bg-layer-1); border-radius: 2px; }
          .local-usage-heat-cell.is-level-1 { background: color-mix(in srgb, #159b88 20%, var(--dsw-alias-bg-layer-1)); }
          .local-usage-heat-cell.is-level-2 { background: color-mix(in srgb, #159b88 38%, var(--dsw-alias-bg-layer-1)); }
          .local-usage-heat-cell.is-level-3 { background: color-mix(in srgb, #159b88 56%, var(--dsw-alias-bg-layer-1)); }
          .local-usage-heat-cell.is-level-4 { background: color-mix(in srgb, #159b88 76%, var(--dsw-alias-bg-layer-1)); }
          .local-usage-heat-cell.is-level-5 { background: #159b88; }
          .local-usage-session-table tbody th { min-width: 220px; }
          .local-usage-session-title { display: block; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .local-usage-session-table small { display: block; max-width: 320px; overflow: hidden; color: var(--dsw-alias-label-secondary); font-size: 10px; text-overflow: ellipsis; }
          .local-usage-project-link { margin-top: 3px; color: var(--dsw-alias-label-secondary); font-size: 11px; }
          .local-native-console-nav button { text-align: left; border-color: transparent !important; background: transparent !important; }
          .local-native-console-nav button[aria-selected="true"] { background: var(--dsw-alias-bg-layer-2) !important; }
          .local-native-console-nav button:hover { background: var(--dsw-alias-bg-layer-2) !important; }
          .local-native-section-label { margin: 14px 8px 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
          /* Management workbench surface. Keep the host tokens in charge while giving each
             page a calmer canvas, a stronger reading rhythm, and clear interaction states. */
          .local-native-console-page {
            --local-console-surface: var(--dsw-alias-bg-layer-1, #f7f8fa);
            --local-console-panel: var(--dsw-alias-bg-layer-2, #ffffff);
            --local-console-border: var(--dsw-alias-border-l1, rgba(15, 23, 42, .12));
            --local-console-border-strong: var(--dsw-alias-border-l2, rgba(15, 23, 42, .18));
            --local-console-accent: var(--dsw-alias-state-info-primary, #3b73c4);
            background: var(--local-console-surface);
          }
          .local-native-console-header {
            background: color-mix(in srgb, var(--local-console-panel) 92%, transparent);
            border-bottom-color: var(--local-console-border) !important;
          }
          .local-native-console-header h2 { font-weight: 650; letter-spacing: -.01em; }
          .local-native-console-layout { background: var(--local-console-surface); }
          .local-native-console-nav {
            background: color-mix(in srgb, var(--local-console-surface) 92%, var(--local-console-panel));
            border-right-color: var(--local-console-border) !important;
          }
          .local-native-console-nav [role="tab"] {
            position: relative;
            width: 100%;
            min-height: 36px;
            padding: 8px 10px !important;
            color: var(--dsw-alias-label-secondary);
            border: 1px solid transparent !important;
            border-radius: 9px !important;
            transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
          }
          .local-native-console-nav [role="tab"]::before {
            width: 3px;
            height: 16px;
            flex: none;
            border-radius: 3px;
            background: transparent;
            content: '';
          }
          .local-native-console-nav [role="tab"]:hover {
            color: var(--dsw-alias-label-primary);
            background: color-mix(in srgb, var(--local-console-panel) 82%, var(--local-console-accent)) !important;
            border-color: var(--local-console-border) !important;
          }
          .local-native-console-nav [role="tab"][aria-selected="true"] {
            color: var(--dsw-alias-label-primary);
            font-weight: 650 !important;
            background: color-mix(in srgb, var(--local-console-panel) 86%, var(--local-console-accent)) !important;
            border-color: color-mix(in srgb, var(--local-console-accent) 28%, var(--local-console-border)) !important;
            box-shadow: 0 1px 2px rgba(15, 23, 42, .05);
          }
          .local-native-console-nav [role="tab"][aria-selected="true"]::before { background: var(--local-console-accent); }
          .local-native-console-nav [role="tab"]:focus-visible {
            outline: 2px solid color-mix(in srgb, var(--local-console-accent) 72%, transparent);
            outline-offset: 1px;
          }
          .local-native-section-label { margin: 18px 10px 6px; font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
          .local-native-console-main { background: var(--local-console-surface); }
          .local-native-console-content-header {
            min-height: 36px;
            padding: 0 2px 14px;
            border-bottom: 1px solid var(--local-console-border);
          }
          .local-native-console-content-header h2 { font-size: 20px !important; letter-spacing: -.02em; }
          .local-native-console-content-header .local-native-toolbar-button {
            color: var(--dsw-alias-label-secondary);
            background: var(--local-console-panel);
            border-color: var(--local-console-border) !important;
            border-radius: 8px;
          }
          .local-native-console-content-header .local-native-toolbar-button:hover {
            color: var(--dsw-alias-label-primary);
            background: color-mix(in srgb, var(--local-console-panel) 84%, var(--local-console-accent));
            border-color: var(--local-console-border-strong) !important;
          }
          .local-native-console-panel-content { padding-top: 2px; }
          .local-native-stack { gap: 16px; }
          .local-native-stack > .local-native-muted:first-child { margin-top: -2px; }
          .local-native-card, .local-native-empty, .local-native-preferences {
            padding: 16px;
            background: var(--local-console-panel);
            border: 1px solid var(--local-console-border);
            border-radius: 12px;
            box-shadow: 0 1px 2px rgba(15, 23, 42, .035);
          }
          .local-native-card:hover, .local-native-preferences:hover {
            border-color: var(--local-console-border-strong);
            box-shadow: 0 4px 14px rgba(15, 23, 42, .06);
          }
          .local-native-card h3, .local-native-preferences h3 { font-size: 14px; font-weight: 650; }
          .local-native-card h4 { margin-top: 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
          .local-native-card > p:first-of-type, .local-native-preferences > p:first-of-type { margin-top: 8px; }
          .local-native-connection-inspector {
            padding: 16px;
            background: var(--local-console-panel);
            border: 1px solid var(--local-console-border);
            border-radius: 12px;
          }
          /* Connections have two independent scroll roots within the outer panel. */
          [data-panel-tab="connections"] { overflow: hidden !important; display: flex; flex-direction: column; }
          [data-panel-tab="connections"] > .local-native-console-panel-content { width: 100%; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
          .local-native-connections-content { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
          .local-native-connections-content > p { flex: 0 0 auto; }
          .local-native-connections-layout { gap: 16px; flex: 1 1 0; min-height: 0; overflow: hidden; align-items: stretch; }
          .local-native-connections-list, .local-native-connection-inspector { min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior-y: contain; scrollbar-gutter: stable; box-sizing: border-box; padding-bottom: 20px; }
          .local-native-connections-list { align-content: start; padding-right: 8px; }
          .local-native-connection-inspector { align-self: stretch; }
          .local-native-connections-list:focus-visible, .local-native-connection-inspector:focus-visible { outline: 2px solid var(--dsw-alias-state-info-primary); outline-offset: -2px; }
          .local-native-cli-downloads { flex: 0 0 auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; }
          .local-native-cli-download-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(160px,1fr)); gap: 8px; max-height: 160px; overflow: auto; margin: 10px 0; }
          .local-native-cli-download-grid label { display: flex; align-items: center; gap: 6px; }
          .local-native-cli-download-result { flex: 0 0 auto; max-height: 180px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 8px 12px; }
          .local-native-connections-list { display: grid; gap: 8px; }
          .local-native-connection-group { padding: 4px 2px 2px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
          .local-native-connection-list-row {
            padding: 6px 8px;
            background: var(--local-console-panel);
            border: 1px solid var(--local-console-border);
            border-radius: 10px;
            transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
          }
          .local-native-connection-list-row:hover {
            border-color: var(--local-console-border-strong);
            box-shadow: 0 3px 10px rgba(15, 23, 42, .05);
          }
          .local-native-connection-list-row[data-selected="true"] {
            background: color-mix(in srgb, var(--local-console-panel) 88%, var(--local-console-accent));
            border-color: color-mix(in srgb, var(--local-console-accent) 42%, var(--local-console-border));
            box-shadow: inset 3px 0 var(--local-console-accent), 0 3px 10px rgba(15, 23, 42, .05);
          }
          .local-native-connection-select { padding: 7px 2px; }
          .local-native-connection-select:focus-visible, .local-usage-filter-link:focus-visible { outline: 2px solid var(--local-console-accent); outline-offset: 2px; border-radius: 6px; }
          .local-native-connection-row-actions { opacity: .7; }
          .local-native-connection-list-row:hover .local-native-connection-row-actions,
          .local-native-connection-list-row[data-selected="true"] .local-native-connection-row-actions { opacity: 1; }
          .local-native-plugin-list { display: grid; gap: 10px; }
          .local-native-plugin-upload-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
          .local-native-plugin-upload-heading h3 { margin-bottom: 4px; }
          .local-native-plugin-upload-button { display: inline-flex; align-items: center; flex: none; min-height: 30px; padding: 0 11px; border: 1px solid var(--local-console-border-strong); border-radius: 8px; background: var(--local-console-panel); color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 12px; font-weight: 600; }
          .local-native-plugin-upload-button:hover { background: color-mix(in srgb, var(--local-console-panel) 82%, var(--local-console-accent)); }
          .local-native-plugin-upload-button:has(input:disabled) { cursor: default; opacity: .6; }
          .local-native-plugin-upload-button input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; }
          .local-native-plugin-view-tabs { display: inline-flex; gap: 4px; margin-top: 14px; padding: 3px; background: var(--local-console-surface); border: 1px solid var(--local-console-border); border-radius: 9px; }
          .local-native-plugin-view-tab { min-height: 28px; padding: 0 10px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 12px; }
          .local-native-plugin-view-tab:hover { color: var(--dsw-alias-label-primary); background: var(--local-console-panel); }
          .local-native-plugin-view-tab[aria-selected="true"] { color: var(--dsw-alias-label-primary); background: var(--local-console-panel); border-color: var(--local-console-border); box-shadow: 0 1px 2px rgba(15, 23, 42, .06); font-weight: 650; }
          .local-native-plugin-marketplace { display: grid; gap: 10px; }
          .local-native-plugin-marketplace-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 2px; }
          .local-native-plugin-description { margin: 12px 0 0; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
          .local-native-button { display: inline-flex; align-items: center; min-height: 28px; padding: 0 10px; border: 1px solid var(--local-console-border-strong); border-radius: 7px; color: var(--dsw-alias-label-primary); background: var(--local-console-panel); font-size: 12px; text-decoration: none; }
          .local-native-button:hover { background: color-mix(in srgb, var(--local-console-panel) 84%, var(--local-console-accent)); }
          .local-native-plugin-card {
            padding: 14px 16px;
            background: var(--local-console-panel);
            border: 1px solid var(--local-console-border);
            border-radius: 11px;
            box-shadow: 0 1px 2px rgba(15, 23, 42, .035);
            transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
          }
          .local-native-plugin-card:hover { border-color: var(--local-console-border-strong); box-shadow: 0 4px 14px rgba(15, 23, 42, .06); }
          .local-native-plugin-card[data-enabled="true"] { border-left: 3px solid var(--local-console-accent); }
          .local-native-plugin-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
          .local-native-plugin-heading h3 { margin-bottom: 2px; }
          .local-native-plugin-id { margin: 0; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); font-size: 11px; overflow-wrap: anywhere; }
          .local-native-plugin-badges { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
          .local-native-plugin-badges .local-native-badge[data-active="false"] { opacity: .7; }
          .local-native-plugin-metadata { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 18px; margin: 14px 0 0; }
          .local-native-plugin-metadata dt { color: var(--dsw-alias-label-secondary); font-size: 11px; }
          .local-native-plugin-metadata dd { margin: 2px 0 0; overflow-wrap: anywhere; }
          .local-native-plugin-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
          .local-native-plugin-diagnostics { margin: 8px 0 0; padding-left: 18px; }
          .local-native-task-list, .local-native-session-import-list { display: grid; gap: 10px; border-top: 0; }
          .local-native-task-row, .local-native-session-import-row {
            padding: 14px 16px;
            background: var(--local-console-panel);
            border: 1px solid var(--local-console-border);
            border-radius: 11px;
            transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
          }
          .local-native-task-row:hover, .local-native-session-import-row:hover {
            border-color: color-mix(in srgb, var(--local-console-accent) 32%, var(--local-console-border));
            box-shadow: 0 4px 14px rgba(15, 23, 42, .06);
          }
          .local-native-task-row[data-selected="true"] {
            background: color-mix(in srgb, var(--local-console-panel) 88%, var(--local-console-accent));
            border-color: color-mix(in srgb, var(--local-console-accent) 42%, var(--local-console-border));
            box-shadow: inset 3px 0 var(--local-console-accent), 0 3px 10px rgba(15, 23, 42, .05);
          }
          .local-native-task-row:focus-visible { outline: 2px solid var(--local-console-accent); outline-offset: 2px; }
          .local-native-task-row:focus-within, .local-native-session-import-row:focus-within {
            border-color: color-mix(in srgb, var(--local-console-accent) 56%, var(--local-console-border));
            box-shadow: 0 0 0 3px color-mix(in srgb, var(--local-console-accent) 16%, transparent);
          }
          .local-native-task-path, .local-native-session-import-id { color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary)); }
          .local-native-badge { background: color-mix(in srgb, var(--local-console-surface) 65%, transparent); border-color: var(--local-console-border); font-weight: 600; }
          .local-native-remote-list { gap: 12px; }
          .local-native-remote-form { gap: 14px; }
          .local-native-remote-row { padding: 16px; }
          .local-native-remote-row:hover { transform: none; }
          .local-native-import-sources { padding: 4px; background: var(--local-console-panel); border: 1px solid var(--local-console-border); border-radius: 10px; }
          .local-native-import-sources button[aria-pressed="true"] {
            color: var(--dsw-alias-label-primary);
            background: color-mix(in srgb, var(--local-console-panel) 82%, var(--local-console-accent));
            border-color: color-mix(in srgb, var(--local-console-accent) 48%, var(--local-console-border)) !important;
            box-shadow: 0 1px 2px rgba(15, 23, 42, .05);
          }
          .local-native-console-layout input, .local-native-console-layout select, .local-native-console-layout textarea {
            border-color: var(--local-console-border-strong) !important;
            background: var(--local-console-panel) !important;
            border-radius: 8px !important;
          }
          .local-native-console-layout input:focus-visible, .local-native-console-layout select:focus-visible, .local-native-console-layout textarea:focus-visible {
            outline: 2px solid color-mix(in srgb, var(--local-console-accent) 72%, transparent);
            outline-offset: 1px;
            border-color: var(--local-console-accent) !important;
          }
          .local-native-console-layout button:not(:disabled):hover {
            border-color: var(--local-console-border-strong) !important;
            background: color-mix(in srgb, var(--local-console-panel) 82%, var(--local-console-accent));
          }
          .local-native-console-layout button:not(:disabled):active { transform: translateY(1px); }
          .local-native-console-layout button:focus-visible, .local-native-console-layout summary:focus-visible { outline-color: var(--local-console-accent); }
          .local-native-quick-actions { gap: 8px; }
          .local-native-quick-actions button, .local-native-remote-actions button { border-radius: 8px !important; }
          .local-native-empty { min-height: 180px; display: grid; place-items: center; align-content: center; }
          .local-usage-stack { gap: 16px; }
          .local-usage-filters {
            padding: 12px;
            background: var(--local-console-panel);
            border: 1px solid var(--local-console-border);
            border-radius: 12px;
          }
          .local-usage-range [role="group"] { padding: 3px; background: var(--local-console-surface); border-radius: 9px; }
          .local-usage-range-button { border-color: transparent; border-radius: 7px; }
          .local-usage-range-button:hover { background: color-mix(in srgb, var(--local-console-panel) 78%, var(--local-console-accent)); }
          .local-usage-range-button[aria-pressed="true"] { color: var(--dsw-alias-label-primary); font-weight: 650; border-color: color-mix(in srgb, var(--local-console-accent) 42%, var(--local-console-border)); background: color-mix(in srgb, var(--local-console-panel) 82%, var(--local-console-accent)); box-shadow: 0 1px 2px rgba(15, 23, 42, .05); }
          .local-usage-metrics { gap: 12px; }
          .local-usage-metric { min-height: 82px; padding: 14px 16px; background: var(--local-console-panel); border: 1px solid var(--local-console-border); border-radius: 11px; box-shadow: 0 1px 2px rgba(15, 23, 42, .035); }
          .local-usage-metric:hover { border-color: color-mix(in srgb, var(--local-console-accent) 35%, var(--local-console-border)); box-shadow: 0 4px 14px rgba(15, 23, 42, .06); }
          .local-usage-section { padding: 16px; background: var(--local-console-panel); border: 1px solid var(--local-console-border); border-radius: 11px; }
          .local-usage-section > h3 { margin-top: 0 !important; }
          .local-usage-table tbody tr:hover { background: color-mix(in srgb, var(--local-console-panel) 78%, var(--local-console-accent)); }
          .local-usage-filter-link[aria-pressed="true"] { color: var(--local-console-accent); font-weight: 650; }
          .local-usage-trend, .local-usage-hours, .local-usage-heatmap { padding: 8px; background: var(--local-console-surface); border-radius: 8px; }
          .local-native-settings-grid { gap: 14px; margin-top: 14px; }
          .local-native-setting { gap: 7px; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; }
          .local-native-setting input, .local-native-setting select, .local-native-setting textarea { color: var(--dsw-alias-label-primary); font-weight: 400; }
          @supports not (background: color-mix(in srgb, white, black)) {
            .local-native-console-header { background: var(--local-console-panel); }
            .local-native-console-nav { background: var(--local-console-surface); }
            .local-native-console-nav [role="tab"]:hover,
            .local-native-console-nav [role="tab"][aria-selected="true"],
            .local-native-console-content-header .local-native-toolbar-button:hover,
            .local-native-connection-list-row:hover,
            .local-native-task-row:hover,
            .local-native-task-row[data-selected="true"],
            .local-native-session-import-row:hover,
            .local-native-console-layout button:not(:disabled):hover,
            .local-native-import-sources button[aria-pressed="true"],
            .local-usage-range-button:hover,
            .local-usage-range-button[aria-pressed="true"],
            .local-usage-table tbody tr:hover {
              background: var(--dsw-alias-bg-layer-2, #ffffff) !important;
            }
            .local-native-console-nav [role="tab"][aria-selected="true"],
            .local-native-task-row[data-selected="true"],
            .local-native-import-sources button[aria-pressed="true"],
            .local-usage-range-button[aria-pressed="true"] {
              border-color: var(--local-console-accent) !important;
            }
            .local-native-console-nav [role="tab"]:focus-visible,
            .local-native-task-row:focus-visible,
            .local-native-console-layout input:focus-visible,
            .local-native-console-layout select:focus-visible,
            .local-native-console-layout textarea:focus-visible {
              outline-color: var(--local-console-accent);
            }
            .local-native-badge { background: var(--local-console-surface); }
          }
          @media (prefers-reduced-motion: reduce) {
            .local-native-console-nav [role="tab"], .local-native-connection-list-row, .local-native-task-row, .local-native-session-import-row, .local-usage-metric { transition: none; }
          }
          @container native-console (max-width: 680px) {
            .local-native-connections-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(110px, .42fr) minmax(0, .58fr); gap: 12px; }
            .local-native-connection-inspector { padding: 12px 0 0; border-left: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
            .local-native-remote-form { grid-template-columns: minmax(0, 1fr); }
            .local-native-remote-form-actions { grid-column: auto; }
            .local-native-console-layout { flex-direction: column; flex-wrap: nowrap !important; }
            .local-native-console-nav { flex: 0 0 auto !important; width: 100%; padding: 8px 12px !important; overflow-x: auto !important; overflow-y: hidden !important; border-right: 0 !important; border-bottom: 1px solid var(--dsw-alias-border-l1); }
            .local-native-console-nav [role="tablist"] { flex-direction: row !important; flex-wrap: nowrap; width: max-content; }
            .local-native-console-nav [role="tab"] { flex: none; white-space: nowrap; }
            .local-native-plugin-heading { flex-direction: column; }
            .local-native-plugin-upload-heading { flex-direction: column; }
            .local-native-plugin-marketplace-toolbar { align-items: stretch; flex-direction: column; }
            .local-native-plugin-badges { justify-content: flex-start; }
            .local-native-console-main { flex: 1 1 auto !important; padding: 12px 0 0 !important; }
            .local-native-console-content-header { width: calc(100% - 24px); }
            .local-native-console-main > [role="tabpanel"] { padding: 0 12px 12px; }
            .local-native-section-label { display: none; }
            .local-native-card-grid, .local-native-settings-grid, .local-native-connection-grid, .local-native-plugin-metadata { grid-template-columns: 1fr; }
            .local-usage-table { min-width: 500px; }
            .local-usage-session-table { min-width: 650px; }
            .local-native-connection { flex-wrap: wrap; }
            .local-native-session-import-row { grid-template-columns: 36px minmax(0, 1fr); }
            .local-native-session-import-action { grid-column: 2; justify-content: flex-start; }
            .local-native-task-row { grid-template-columns: minmax(0, 1fr); }
            .local-native-task-actions { justify-content: flex-start; }
            .local-native-task-heading { flex-wrap: wrap; }
            .local-native-task-copy { flex-basis: calc(100% - 44px); }
            .local-native-task-heading > .local-native-badge { margin-left: 28px; }
          }
        `),
        open ? h('section', {
          ref: panel, className: 'local-native-console-page', 'aria-labelledby': 'local-native-console-title',
          'data-native-main': nativeMain || undefined,
        },
          h('header', {
            className: 'local-native-console-header', 'data-window-drag': nativeMain || undefined,
            style: { flexShrink: 0, display: 'flex', minWidth: 0, alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '8px 20px', borderBottom: '1px solid var(--dsw-alias-border-l1)' },
          },
            h('h2', { id: 'local-native-console-title', title: t('consoleTitle'), style: { margin: 0, fontSize: '14px', flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, t('consoleTitle')),
            h('div', { style: { display: 'flex', flex: 'none', gap: '6px' } },
              h('button', { type: 'button', className: 'local-native-toolbar-button', title: t('close'), 'aria-label': t('close'), style: windowControlStyle, onClick: close }, h(IconCloseOutlineRegular, { width: 16, height: 16, 'aria-hidden': true })))),
          h('div', { className: 'local-native-console-layout', style: { display: 'flex', flexWrap: 'nowrap', flex: '1 1 0', minHeight: 0, overflow: 'hidden' } },
          h('nav', { className: 'local-native-console-nav', 'aria-label': t('manage'), style: { flex: '0 0 184px', maxWidth: '100%', minHeight: 0, overflow: 'auto', padding: '10px 8px', boxSizing: 'border-box', borderRight: '1px solid var(--dsw-alias-border-l1)' } },
          h('div', { role: 'tablist', 'aria-label': t('manage'), style: { display: 'flex', flexDirection: 'column', gap: '3px' } },
            navigationKeys.map(key => h(React.Fragment, { key },
              key === 'connections' || key === 'plugins' || key === 'sessionImport' ? h('div', { className: 'local-native-section-label', role: 'presentation' }, t(key === 'sessionImport' ? 'groupOther' : 'groupSettings')) : null,
              h('button', {
              key, type: 'button', role: 'tab', id: `local-native-console-tab-${key}`, 'aria-selected': tab === key,
              'aria-controls': 'local-native-console-panel', style: { ...controlStyle, padding: '6px 9px', fontWeight: tab === key ? '600' : 'normal' },
              tabIndex: tab === key ? 0 : -1,
              onKeyDown: event => {
                const keys = navigationKeys;
                const index = keys.indexOf(key);
                const next = ['ArrowRight', 'ArrowDown'].includes(event.key) ? (index + 1) % keys.length : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? (index + keys.length - 1) % keys.length : event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : -1;
                if (next < 0) return;
                event.preventDefault();
                setTab(keys[next]);
                setPendingLaunch(null);
                const target = event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next];
                target.focus();
                target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
              },
              onClick: () => { setTab(key); setPendingLaunch(null); },
            }, h({
              overview: IconGaugeOutlineRegular, connections: IconLinkOutlineRegular,
              tasks: IconChecklistOutlineRegular, remoteConnections: IconGlobeOutlineRegular,
              accounts: IconUsersOutlineRegular, sessionImport: IconDownloadOutlineRegular,
              usageStatistics: IconDataOutlineRegular, configuration: IconSettingsOutlineRegular,
              plugins: IconSettingsOutlineRegular, updates: IconDownloadOutlineRegular, about: IconInfoOutlineRegular,
            }[key], { width: 16, height: 16, 'aria-hidden': true }), h('span', null, t(key))))))),
          h('main', { className: 'local-native-console-main', style: { flex: '5 1 320px', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '24px 0 0', boxSizing: 'border-box' } },
          h('div', { className: 'local-native-console-content-header', style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexShrink: 0 } },
            h('h2', { style: { margin: 0, fontSize: '17px' } }, t(tab)),
            h('button', { type: 'button', className: 'local-native-toolbar-button', style: windowControlStyle, title: t(tab === 'connections' ? 'checkConnections' : 'refresh'), 'aria-label': t(tab === 'connections' ? 'checkConnections' : 'refresh'), disabled: tab === 'connections' ? connectionLoading || connectionView.status === 'working' : panelLoading, onClick: () => tab === 'remoteConnections' ? refreshRemoteConnections() : tab === 'connections' ? setConnectionRevision(value => value + 1) : tab === 'configuration' ? (setSettingsRevision(value => value + 1), setGeneralRevision(value => value + 1)) : tab === 'updates' ? setPluginRevision(value => value + 1) : tab === 'plugins' ? (setPluginManagementRevision(value => value + 1), setPluginMarketplaceRevision(value => value + 1)) : tab === 'accounts' ? setAccountDetailsRevision(value => value + 1) : tab === 'sessionImport' ? setSessionImportRevision(value => value + 1) : tab === 'usageStatistics' ? setUsageStatisticsRevision(value => value + 1) : informationTab ? setInformationRevision(value => value + 1) : setRevision(value => value + 1) }, h(IconRefreshOutlineRegular, { width: 16, height: 16, 'aria-hidden': true }))),
          tab === 'tasks' && loading ? h('p', { role: 'status' }, t('loading')) : null,
          tab === 'tasks' && error ? h('p', { role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary)' } }, t('failed')) : null,
          h('div', { role: 'tabpanel', id: 'local-native-console-panel', 'data-panel-tab':tab, tabIndex: 0, 'aria-labelledby': `local-native-console-tab-${tab}`, 'aria-busy': panelLoading, style: { marginTop: '12px', overflow: 'auto', flex: '1 1 auto', minHeight: 0, scrollbarGutter: 'stable', overscrollBehavior: 'contain', overflowWrap: 'anywhere' } },
            h('div', { className: 'local-native-console-panel-content' }, content)),
        ))) : null,
      );
    }
    return {
      DiagnosticDisclosure,
      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'conversation'],
      bindManagementOpenEvent, validConnections, validInformation, validRemoteOwnership, remoteOwnershipMessage,
      apply(ctx) {
        campusClient.apply(ctx);
        accountLocale = () => ctx.locale.getLocale().active;
        openManagedSession = typeof ctx.uiWorkspace?.openSession === 'function' ? ctx.uiWorkspace.openSession.bind(ctx.uiWorkspace) : null;
        const sessions = ctx.sessions;
        const input = ctx.conversation?.input;
        appendTaskReference = openManagedSession && sessions?.retain && input?.requestDraftInitialization
          ? async (parentId, childId, label, current) => {
            if (!/^[a-zA-Z0-9._-]{1,256}$/.test(childId) || parentId === childId) throw Error('Invalid task reference');
            const reference = sessions.retain(parentId, { source: 'delegation-task-reference' });
            try {
              const binding = await reference.ready;
              if (!current() || binding?.sessionId !== parentId || sessions.binding(parentId) !== binding ||
                  binding.session?.openState === 'error') throw Error('Parent unavailable');
              const result = input.requestDraftInitialization(binding, {
                prompt: `${label} (session_id=${childId})`, whenDraftExists: 'append',
              });
              if (result !== 'applied') throw Error('Parent draft unavailable');
              await openManagedSession(parentId);
            } finally { reference.release(); }
          } : null;
        for (const [language, dictionary] of Object.entries(dictionaries)) ctx.effect(() => ctx.locale.register(namespace, language, dictionary));
        const layout = ctx.get?.('layout') ?? ctx.layout;
        const icon = ({ size = 16 }) => h(IconGaugeOutlineRegular, { width: size, height: size, 'aria-hidden': true });
        const t = ctx.locale.bind(namespace);
        const label = () => t('manage');
        if (typeof layout?.selectPanel === 'function') {
          ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main', key: MANAGEMENT_PANEL_ID, locale: namespace,
            inject: () => ({ nativeMain: true, onClose: () => layout.selectPanel(null) }),
          }, DelegationConsole));
          ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: MANAGEMENT_PANEL_ID, order: 5, label, locale: namespace,
          }, icon));
          ctx.effect(() => bindManagementOpenEvent(window, () => {
            nextManagementTab = 'connections';
            layout.selectPanel(MANAGEMENT_PANEL_ID);
          }));
        } else {
          // Older compositions can host the same content in their native Settings shell.
          ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: MANAGEMENT_PANEL_ID, order: 50, label, locale: namespace,
          }, DelegationConsole));
          ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
            name: 'settings.section.icon', id: MANAGEMENT_PANEL_ID,
          }, icon));
        }
      },
    };
  },
});

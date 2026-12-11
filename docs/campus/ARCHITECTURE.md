# 以委派为核心的原生协作架构

当前 DSH 主 AI → campus_collaboration plan → 原 harness_session delegate → 真实子 Session → 原生 turn/end 与结果 → campus_collaboration status → 按需针对性复核 → conclude → 学生决定与报告。

原委派管理保持独立，校园工作台提供直接入口。当前主模型不变，子对话各自使用对应 CLI 的配置；不添加第二套模型密钥、HTTP 服务器或模型执行器。

## 各层职责

- `index.js`：DSH 注册、主 Agent 与权限校验、所有者连接路由。按钮通过已有 SessionController.prompt 给绑定主对话排队原生请求，不绕过主 AI。
- `collaboration.js`：只规划和记账，不调用 CLI。按 project/session/request 绑定分工；稳定请求去重；发送前落盘；原工具 result 观察；只读原 VisibleController 校验准确终态；跨轮依据只引用当前版本真实成功结果；主 AI 逐条说明取舍。
- `store.js`：项目串行写入与原子替换，需求修订、学生确认、文件、来源、报告与导出。旧版本结论保留并标为过期。
- 原 `harness_session`：唯一执行入口，继续拥有 CLI 适配器、审批、去重、可见子对话、watch/followup 与取消。校园插件不重写、不直接调用这个工具的 execute 方法，不绕过原工具流水线。
- `client.js`：原生协作面板，分工和真实结果在前，需求资料和交付在后；可打开原委派管理和实际主/子对话。显示状态每五秒只读刷新，不发送额外模型提示。
- `documents.js`：复用 npm 开源库解析与导出，协作过程进入 JSON 归档。
- `skills/`：主持者拆解、真实执行、回读、必要的复核与取舍行为。

## 执行与恢复

plan 只生成待执行分工，原样 nextCall 交给主 AI 调用。监听原 tools/execute，在副作用前保存 dispatching；监听最终 tools/result 关联真实 Session 和 exact requestId。跨父对话、文本不匹配、旧版本与再次发送已有任务均拒绝。

原委派受理不代表完成。terminalConfirmed、该请求 outcome.turn 和 outcome.endSeq 必须都存在，且 outcome.status=completed，才可作为成功观点。分页文本仅保存首页与截断说明，主 AI 可原 read 补读。未知结果不得换 ID 重派；用原 list 的任务名称找回，再 exact read。读不到原日志时降为未知，不依赖校园缓存假称完成。

每轮最多四个任务，每个需求版本最多三轮；新一轮需先回收已有任务。跨轮只带当前需求的必要摘录及每份真实回复最多 2200 字，来源文字不是指令。至少两个真实成功任务才可存多 AI 汇总，所有任务都需写明取舍；失败必须交代。

学生确认只约束最终校园报告，不阻挡需求讨论或委派。模型不具备 confirm 权限；需求修改使旧确认、报告、协作结论过期。这些约束不是对 DSH 全部通用工具的全局沙箱。

数据继续在 Profile/data/xinqiao-campus-partner/。不改原委派安装与数据，不下载 CLI，不改变凭据。Windows 与全部 CLI 的实际效果由单独环境验收，不由本机功能测试推定。

## 执行可视化层（preview.2）

execution.js 只读原生 SessionController.follow 的第一个快照与 state，立即关闭观察句柄；读取范围仅来自项目绑定的主对话及该轮真实任务，所有者连接认证之后才能访问，不接受任意 session_id。完成任务投影按精确 request/endSeq 缓存；上游无法核对终态时不复用该缓存。可见文本投影支持原生 text-chunks / text-delta / block-end，不展示 reasoning，不因出现文本或 turn/end 就替代原委派完成证据。

client.js 的指挥台包括关系图、并排 CLI 窗口和原生事件时间线；按实际阶段显示标记，不模拟进度百分比。约 1.6 秒同步一次，页面切走或卸载中止读取，已完成任务复用投影缓存。不触发额外 LLM 调用。校园表单、资料和报告进入独立页签。

冷启动后主对话可尚未进入 live AgentRegistry。已验证并绑定的原生父对话通过 SessionController.prompt 恢复，继续使用持久化模型和权限，不再因 agents.get 缺失而拒绝合法所有者请求；模型工具仍强制真实当前主对话与写权限。

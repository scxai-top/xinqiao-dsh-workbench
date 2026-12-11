# 委派主插件的维护边界

主入口是 `tooling/dsh-harness-delegation/index.js`，由 `cordis.patch.yml` 组合进 DSH。根目录不再保留 DSH 自身 Session Controller 的复制代码。

1. `workbench-client/client.js` 注册 CLI 新建入口和唯一的 `#` 选择菜单。
2. `delegation-mention.js` 将用户选择与附件绑定到原 DeepSeek 会话，`delegation-guidance.js` 提供模型操作说明。
3. `index.js` 的 `harness_session` 工具经 `visible-controller.js` 创建、续发、读取和取消独立子会话。
4. `workbench-host/` 与 `workbench-driver/` 提供原生执行、权限映射、流式事件和恢复。`runtime.mjs`、`controller.js` 仍被入口和兼容路径导入，不是可删除的旧文件。
5. `delegation-watch.js`、`delegation-watch-store.js` 和 `dsh-notification-bridge.js` 跟踪已受理工作、合并通知、核对父回读和投递证据。
6. `client.js` 与 `management.js` 是管理界面和 owner API。`plugin-system/` 管理扩展归档和安装记录，Feature Runtime 管理运行时注册与清理。

本仓库不包含组织编排源码、测试和市场清单，也不依赖它的安装。组织项目已移至同级 `dsh-organization-orchestration/`，通过已有 Feature Host 合约接入，不复制委派核心。Remote Connections 是随主 Suite 装载的独立源码组件。

测试夹具位于 `tests/fixtures/management/`，不依赖历史研究目录。接口约定见本目录的 session-import、usage-statistics 与 feature-runtime 文档。

## Windows 平台层

`platform-runtime.js` 集中处理 Windows 路径边界、exe/JS/npm shim 启动、Git Bash 查找与严格的沙箱接受条件；不复制委派运行时。`windows-secure-storage.js` 提供 Windows CurrentUser DPAPI，不使用 macOS Keychain，也不写明文回退。打包器通过目标参数生成 os/cpu/bundle 限制和发行清单。

Windows Claude 对整个进程施加宿主沙箱，避免 POSIX shebang 无法原生执行；Qwen SDK 使用固定 SDK 的 公开 Query 类与 DSH 进程传输，其他进程适配器使用受约束 argv，不运行 `/bin/sh` 包装。Windows 部分约束只有用户显式 opt-in 且宿主标明官方 ACL runner 时接受；enforcement 仍保持 partial，通过内部对象标记传递，不接受从 JSON 伪造接受凭据。

## GitHub 更新边界

`github-updates.js` 固定原始仓库，读取 latest Release，绑定平台资产 ID 与 SHA-256；鉴权仅在 Host 内临时读取本机 gh，下载重定向不携带 API 令牌。`plugin-updates.js` 仍负责版本、revision、单次操作、归档校验和未知结果围栏。

`profile-plugin-installer.js` 从可信 ProfileContext 取得官方 CLI 与运行时，等待空闲、取得重新配置 lease，将归档保留在独立更新目录，再启动复制后的 `plugin-update-worker.mjs`。Worker 只通过 argv 调用官方 `dsh plugin --profile ... add ... --offline --ignore-scripts`，持久保存安装状态；不调用其他项目管理器替换正在运行的自身插件。安装成功只代表磁盘版本已确认，须重启 DSH 后运行新版。失败后不声称完整回滚，已进入安装而结果未知时保留证据并阻止重复安装。

## CLI 环境补齐

自动下载统一使用现有 owner 连接 API 的单项 install 动作与重新配置 lease；不新增旁路 shell、外部全局安装器或第二套配置写入。连接列表显式展示安装能力，批量入口仅选择当前平台 missing 且 canInstall 的条目，排除 broken 自定义路径与手动安装项。

批量队列由 workbench-client 的共享连接状态管理，串行调用已有 mutate，每项按实时 revision 提交，完成后重读连接与偏好。其他 owner 写入在队列运行期间被阻止；失败/未知结果停止后续项，不自动重试；停止仅在当前项返回后生效。切换页面不产生新队列。下载和 --version 仅说明安装与配置情况，不代表登录有效或模型执行验收。

安装器共性检查：npm 原生组件从主包的真实路径解析，包对外隐藏 package.json 时只读取 Node 标准搜索路径中的固定包名，且必须留在当前 candidate 内。可执行文件、Bun 和 bin 声明都核对真实路径。固定 SDK 入口优先保留；丢失时才读取 manifest.bin。托管识别比较运行时与已声明入口，允许保留合法启动参数。原生压缩包按浅层与清单名称优先级匹配，平级同名不猜测。测试可注入本机归档工具来模拟其他平台包，但不把模拟检查描述成 Windows 真机验收。

## 外部会话的模型边界

官方 Session Controller 会向所有 Agent 工厂传递原生 agentOptions。Driver 的 externalAgentOptions 只保留其中非模型设置，再加入目标后端已确认的默认模型；provider/model/reasoningEffort/serviceTier 必须整体隔离。该入口用于新建/恢复的投影回退及 Agent.options，不能仅覆盖 provider/model。已记录选择和 Host 的可信 workbenchSelection 仍受目标模型目录验证；不以自动降级掩盖过期模型。主 DeepSeek 会话完全不参与写入。

## CLI 请求协议边界

CLI 安装和 Session 创建不证明可执行请求。CLI_CATALOG 的 host-only adapterConfig 为 Grok 声明无界面 --single stdin 输入和 grok-json 输出；generic-plugin 显式传入，其他 CLI 维持原配置而非套用 Grok 参数。通用后端等待确认退出并验证 Grok EndTurn/end_turn 才投递 text，失败 JSON/内部 ID 不进对话。dontAsk 不绕过审批，无法桥接的工具请求不自动批准。stderr 仅限内存有界归类为静态错误，WARN 不冒充致命认证失败。

Grok 启动时需要写会话文件，原 ~/.grok 不属于 DSH 工作区可写范围。createGrokRuntimeExecution 不修改 policy/argv/enforcement，而为该 Agent 建立 0700 临时 GROK_HOME；所有原有配置/凭据/未知未来策略及签名保持只读链接，只有明确的日志、会话和锁等运行文件新建。释放时清理；失败关闭原 launcher，不回退无隔离执行。原凭据刷新若需要写原文件仍受原隔离约束。Windows 符号链接和真实 CLI 待用户验收，无法建立时明确拒绝，不复制明文凭据降级。

## 多 CLI 协议注册（preview.62）

cli-protocols.js 是 host-only 的每 CLI 协议清单，不对浏览器暴露启动命令。generic-plugin 缺少协议或 pendingReason 时仅注册不可运行的诊断项；安装路径和配置仍保留。已确认的协议分别声明 stdin/私有文件和 text/JSON/JSONL，不对所有 CLI 统一加 -p，也不自动重试未知结果。结构化输出仅提取最后确认完成的回复；文本在确认 exitCode=0、非空且不含终端控制输出后投递，失败 stdout 只做静态错误分类。

createCliRuntimeExecution 为有官方目录接口的 CLI 建立临时配置父目录/运行目录，保持原有/未知配置和策略文件的只读符号链接；仅列明的会话、数据库、日志等运行数据留在临时目录。Gemini 的 GEMINI_CLI_HOME 是 .gemini 的父目录；OpenCode 保持原 XDG_CONFIG_HOME 并分离 data/state/cache。原 HOME 不变，原 policy、argv、enforcement 不扩权。命名 OMP profile 不悄悄换成默认配置，未知时明确拒绝。Kiro/Devin 未猜测目录变量，运行状态权限仍需真实版本验收。

## 委派受理与安装独立（preview.63）

实现随插件打包，不由维护者机器的安装清单裁剪。executionTargets 只允许已配置、已启用且有完整协议的目标进入技能/工具枚举；assertLiveDelegationTarget 在真正新建/续聊前读取当前 Host 注册状态并解析可执行文件，不调用 CLI、不下载、不读凭据。前置条件的确定失败发生在 durable request reservation 之前，不能被误认为未知受理。

Visible controller 的 in-flight create 请求同时绑定 harness/cwd，send 绑定 text+附件 hash。并发不同负载立即冲突；display task_name 仍不是执行身份，不因改显示标题制造新任务。未知 send 阻止另一请求 ID 绕过恢复，不盲重试；重复请求和历史读取不因 CLI 随后卸载而失效。watch/通知和持久 turn/end 仍为原实现，受理/执行完成/回读/用户验收保持区分。

## 管理诊断与 Codex 分段列表（preview.64）

DiagnosticDisclosure 使用原生 details/summary，默认关闭，以中性“!”状态保留异常提示，详细诊断按需展开。数据 reading.complete、error、操作禁用逻辑不因视觉折叠而变化。

Codex thread/list 可能把同一 ID 不同历史分段分别列出，也可能包含已清理路径。列表只合并同 cwd 的 ID，最多读各分段首条64KiB元信息，核验原生sessions/archived_sessions真实路径、非符号链接、session_meta ID/cwd和读取前后文件身份。至少一个真实分段通过才保留多分段会话；真实冲突、越界或变化仍拒绝。列表不加载对话正文或激活会话，正式导入继续由原 thread/read+完整rollout复验流程确认。

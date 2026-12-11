# 鑫桥 · DSH 委派工作台

**让一个主 AI 调动多个 CLI 智能体，并让分工、执行、回收和取舍看得见。**

这是安装在 **DeepSeek Harness（DSH）** 内的原生插件。主对话继续使用原有模型，外部 CLI 在独立子会话中执行任务，结果回到主持 AI 汇总；用户保留最终判断。

当前整合版：**0.4.0-preview.2**。一个安装包包含委派执行核心、可视化指挥台和校园协作应用。

本版本项目版权主体：**湘潭市元构科技有限责任公司**。开发者、维护者：**单蔡鑫**。公开邮箱：**3239004397@qq.com**。

**© 2026 湘潭市元构科技有限责任公司。侵权必究。** 声明限于有权授权的原创贡献、整合与修改部分；依法、依许可使用、修改、分发和商用仍被允许。第三方声明继续保留，详见 [版权与来源](COPYRIGHT.md)。

机器可读身份：[PROJECT-IDENTITY.json](PROJECT-IDENTITY.json)，源码头和安装包同步携带公司、开发者及本仓库来源。

本整合项目：**https://github.com/scxai-top/xinqiao-dsh-workbench**（本版设为公开仓库）。

![委派指挥台实际界面：主 AI、两个真实 Codex 执行窗口与结果回收](docs/screenshots/delegation-command-center.png)

> 图中是 2026-12-11 在 macOS DSH 中操作得到的合成功能验收截图，来自指挥台 preview.2 基线。它展示真实 CLI 回复与终态，不是界面原型，不代表已取得真实学生收益。整合版沿用同一界面组件。

## 下载哪一个

到本仓库 **Releases → v0.4.0-preview.2**，只下载与你电脑对应的 **一个 ZIP**，解压后运行安装脚本。GitHub 自动提供的 Source code ZIP 是源码，不能直接作为 DSH 插件安装。

| 你的电脑 | 唯一需要的文件 | 验收状态 |
| --- | --- | --- |
| Apple Silicon Mac | `xinqiao-dsh-workbench-0.4.0-preview.2-macos-arm64.zip` | 本机组件已有真实模型/CLI 验收；整合包另做加载检查 |
| Windows Intel / AMD x64 | `xinqiao-dsh-workbench-0.4.0-preview.2-windows-x64.zip` | 跨平台预览，等待用户 Windows 真机验收 |
| Windows ARM64 DSH | `xinqiao-dsh-workbench-0.4.0-preview.2-windows-arm64.zip` | 跨平台预览，等待用户 Windows 真机验收 |

- Mac 双击 `install-macos.command`。
- Windows 先确保官方 `dsh` 在 PATH，再运行 `install-windows.ps1`。不要通过未知脚本更改系统执行策略。
- 安装后保存输入，完全退出并重启 DSH；左侧打开 **委派指挥台**。
- 需要 DSH `>=0.2.2-rc.1 <0.3.0`；本版未提供 Intel Mac / Linux 成品包。

安装脚本调用官方 DSH 插件管理命令。若曾安装独立校园插件 `@local/dsh-campus-partner`，会先移除其安装项，再安装整合包，防止重复注册工具；项目资料不随包移除。委派主包名仍是 `@local/dsh-harness-delegation`，原连接、对话和项目数据目录继续使用。

如果安装失败，保存错误输出，按 [安装与回退](docs/INSTALLATION.md) 重新安装原归档；脚本不宣称跨两步安装具备事务式自动回滚。

## 核心主题：真实委派

1. **主 AI 拆解问题。** 当前 DSH 对话作为主持者，将问题拆为需求分析、资料研究、方案质疑等独立任务。
2. **CLI 各自执行。** 原 `harness_session` 创建可见子会话，保留父子归属、稳定请求去重、原生权限、审批与任务跟踪。
3. **过程可见。** 指挥台展示主 AI 与各 CLI 的关系图、并排执行窗口、阶段、实际可见回复、耗时、步骤和工具事件。
4. **结果回收与复核。** 完成以精确请求的原生 `turn/end` 为依据；有实质分歧时可引用已有真实结果做针对性质疑。
5. **主 AI 说明取舍。** 各任务逐项标注采纳、保留或不采纳及原因；用户决定下一步，而不是让几个模型重复聊天充数。

指挥台按约 1.6 秒同步原生快照与可见输出，不增加模型调用；它不是交互式系统终端或逐 token 推送。CLI 没有提供中间可见输出时显示等待，不模拟命令、日志或百分比。原「委派管理」继续提供连接、全部任务和插件扩展管理。

## 校园协作作为应用模块

校园场景用于演示和实践这套委派机制：先与学生分析需求，再由多个独立任务补充思路、质疑假设和设计验证，最后帮助整理资料与形成可编辑报告。

- 「应用需求」保存目标人群、问题、交付物、限制和完成标准；未确认也能先讨论，最终报告由学生确认后生成。
- 「资料与来源」主动导入文件副本、分类、去重并登记待核验来源，不移动原件。
- 「报告与交付」保存草稿，导出 Word、Markdown、需求与协作过程 JSON、资料副本。
- TXT / MD / CSV / DOCX 可提取文本；PDF 目前只归档，没有 OCR。

校园应用在源码里独立维护，作为同一 DSH 插件的内置模块装载。本版没有宣称已经完成动态安装的通用应用市场，也不包含以前独立的组织编排项目。

## 哪些是真实验收，哪些还没有

| 范围 | 已有证据与限制 |
| --- | --- |
| 主 AI 与多 CLI 协作 | 基线已实测 DeepSeek-V4.1-Flash 主持、两个独立 Codex/GPT-6.2-Sol 子对话、真实回读与逐项取舍 |
| 可视化执行 | 基线在真实 DSH 中展示两轮共四项任务、实际回复、耗时、步骤、事件与窗口选中定位 |
| 整合安装 | 一个包同时声明与装载委派核心、指挥台和校园应用；具体检查结果见 VALIDATION |
| 其他 CLI | 原核心包含各适配器；支持注册或下载不代表已安装、已登录或真实验收，部分仍为实验/待验证 |
| Windows | 保留统一平台代码与平台包；未在 Windows 真机验收 |
| 来源和学生收益 | 来源仍待核验；未证明真实学生收益、学校认可或比赛资格 |

详见 [验收记录](docs/VALIDATION.md)、[项目介绍与材料事实](docs/MATERIAL-FACTS.md)。

## 分层维护与源码

| 路径 | 职责 |
| --- | --- |
| `tooling/dsh-harness-delegation/index.js`、`visible-controller.js` | 实际委派与可见子会话 |
| `workbench-driver/`、`workbench-host/`（主插件内） | CLI 适配、运行时、权限和恢复 |
| `management-client.js`、`management.js`（主插件内） | 原委派管理与所有者接口 |
| `campus/client.js`、`campus/execution.js`（主插件内） | 可视化指挥台和只读原生执行观察 |
| `campus/collaboration.js`、`campus/store.js`（主插件内） | 分工台账、结果关联、需求与版本 |
| `campus/documents.js`、`campus/skills/`（主插件内） | 文档导出和主持协作规则 |
| `scripts/compose-client.mjs` | 将独立维护的 UI 模块生成同一个 DSH 客户端入口 |
| `scripts/pack-suite.mjs` | 单包与平台安装 ZIP 构建 |

不复制宿主软件，不提供第二模型服务器，不接管用户账号或更换主对话模型。新增校园功能不需要重新实现委派执行器。公共接口变更仍需回归验证，模块化不能保证修改绝无相互影响。

## 开发

```sh
npm run setup
npm run prepare:client
npm test
npm run smoke
npm run pack -- macos-arm64
# 按需：npm run pack -- windows-x64
# 按需：npm run pack -- windows-arm64
```

Node.js 22+。打包器会检查安装归档白名单、锁定依赖、解压内容和入口导入。发布输出目录不能已存在；`artifacts/`、依赖、认证与运行数据均不进入 Git。源码里的统一 `client.js` 是生成结果，应修改各模块后再生成。

开发者可直接使用 `node --test tests/campus/*.test.mjs tests/integration/*.test.mjs`；这些检查不需要真实模型凭据。详细核心测试：`npm run test:core`。

## 项目来源与授权

本仓库整合维护者已有的两个项目：

- 原委派核心：`scxai-top/deepseek-harness-delegation`，基线 `529491a` / `0.1.9-preview.64`。
- 原指挥台和校园应用：`scxai-top/xinqiao-campus-team`，基线 `6d7ff8a` / `0.3.0-preview.2`。

准确来源见 [组件清单](tooling/dsh-harness-delegation/SUITE-COMPONENTS.json)。旧项目及历史保持原样，本仓库是新的整合交付入口。

原创和有权授权的修改部分按 Apache-2.0 提供，允许使用、修改、分发和商用，并按适用许可保留来源、版权、许可及修改声明。第三方 SDK、资源、商标与已有 LGPL 文件继续适用各自许可，不能一概写成作者从零原创。见 LICENSE、NOTICE、COPYRIGHT.md 及主插件内第三方声明。

本项目是独立第三方插件，非 DeepSeek、OpenAI、Anthropic 官方产品。

# 鑫桥 · DSH 委派工作台

在 DeepSeek 对话中调用独立的 Codex、Claude Code 会话，读取它们的执行结果并继续原对话。

## 当前版本与下载

当前本地开发版本：**0.1.9-preview.64**（仅本机测试，未上传 GitHub）。GitHub 已发布最新版仍是 **0.1.9-preview.55**。这是带单蔡鑫署名和项目来源的主插件，不包含组织编排。一个版本按电脑平台提供三个安装包，技术包名保持 `@local/dsh-harness-delegation`。

以下是 preview.64 的安装包命名（本轮仅构建 macOS arm64），尚未上传 GitHub；当前 GitHub 下载仍选 preview.55 的对应平台包。

| 电脑平台 | 对应安装包文件 |
| --- | --- |
| 普通 Intel / AMD Windows 电脑（x64 DSH） | `local-dsh-harness-delegation-0.1.9-preview.64-windows-x64.tgz` |
| Apple Silicon Mac | `local-dsh-harness-delegation-0.1.9-preview.64-macos-arm64.tgz` |
| 原生 Windows ARM64 + ARM64 DSH | `local-dsh-harness-delegation-0.1.9-preview.64-windows-arm64.tgz` |

不要解压 tgz，也不要下载 GitHub 的 Source code ZIP 当插件。在 DeepSeek Harness“插件 → 添加插件”选择安装包并启用。Windows 桌面实际验收仍待用户完成，详见 [Windows 指南](tooling/dsh-harness-delegation/WINDOWS.md)。DSH 兼容声明为 `>=0.2.2-rc.1 <0.3.0`。

**原始 GitHub 仓库：`scxai-top/deepseek-harness-delegation`**，地址 https://github.com/scxai-top/deepseek-harness-delegation 。开发者及原创部分版权主体为单蔡鑫；二次开发应按适用许可保留此来源信息，并另行标明修改者与本版本仓库。派生项目改名或修改自己的远程地址，不改变原始项目来源。

本机本轮目标版本为 preview.64 本地测试包；GitHub 发布包保持 preview.55。2026-12-10 已发布 preview.55，并将 8 个旧 Release 转为草稿；已发布列表仅保留本版。Git 历史和旧标签保留用于回退；草稿不是独立于仓库成员权限的私有版本。

## 本地 preview.64

- 用量和导入页的详细错误默认收起，保留轻量“!”状态，点击展开原因；保留统计不完整的真实标记和原有操作限制，不把异常伪装成成功。
- 修复 Codex 原生列表同一会话多分段被误认为身份冲突的问题：核对本机分段元信息和目录，合并同一会话，忽略已清理的旧分段；真正冲突仍拒绝。

- 委派适配随插件发布，不依赖开发者电脑是否安装该 CLI；接收者安装并配置相应 CLI 后沿同一委派工具创建独立子会话、续聊、取消和回读。缺少 CLI、关闭连接、协议待验证和驱动未就绪分别阻止新任务，不静默换模型或执行器。
- 补齐 Gemini 随包缺失的会话预设；所有已实现 CLI 的预设加入一致性检查，派发前也验证预设是否可用。
- 修复并发请求去重的内容绑定；结果未知时不允许更换请求 ID 重放。CLI 卸载后历史结果仍可回读，最新失败/取消不再显示上一轮的成功回复。
- 本轮用真实 DSH + 插件委派工具 + 本地假 CLI 验证完整请求链路和冷恢复，不下载真实 CLI，不将模拟成功描述为所有提供商已验收。

- 按 CLI 声明非交互输入/输出协议，补齐 Gemini、Pi/Oh My Pi、OpenCode、CodeBuddy、Qoder/CN、Copilot、Kiro、Hermes、Devin 的启动链路；不套用 Grok 参数，不自动批准工具。版本适配仍待用户真实验收。
- 支持已确认的配置目录覆盖：私有临时状态与原配置/认证/策略链接分离，不修改 HOME、不复制凭据、不放宽主目录写权限。Kiro/Devin 运行目录仍需实机核对，错误会明确归类。
- Cursor、Antigravity、WorkBuddy、ZCode 缺少本轮可确认的完整协议，保留安装和配置，运行入口明确“兼容待验证”，不再裸启动交互界面。
- 退出失败、空回复、终端控制输出、未完成结构化结果不冒充成功；早期 EPIPE 不掩盖原参数/认证错误，不自动重发。

- Grok 改用非交互单轮模式，通过 stdin 传入提示词、解析确认完成的 JSON 回复，避免在 DSH 管道中打开终端界面而退出。权限使用 dontAsk，不增加自动批准；复用 Grok 已有模型和登录配置。运行文件改用私有临时 GROK_HOME，已有配置/策略使用符号链接，不复制凭据，不扩大主目录写权限。
- 通用执行错误区分终端模式、参数不兼容及登录失效，空回复不再冒充成功；原始诊断与凭据不进入界面。其他 CLI 未下载或实测，仍按实验性适配范围处理。

- 隔离主对话与外部 CLI 的模型参数，修复创建 CLI 会话时不支持所选模型的错误；共用新建、切换和恢复入口使用目标 CLI 的默认值，不继承原生推理强度/Fast 参数。显式选择和真正失效的历史模型仍须通过目标验证，不静默改模型。

- 对各 CLI 安装器作离线共性修正：OpenCode/Grok 平台包兼容 pnpm 虚拟目录和隐藏 package.json 的 exports；固定入口失效时按包声明的 bin 找入口，不猜目录。
- 带 Node/Bun 启动选项和 CLI 尾部参数的托管安装仍可正确识别；Cursor 压缩包支持 cursor-agent/agent 两个已声明入口名称，同等级多个同名入口直接报错，不任意选取。
- 本次只用模拟 npm 目录、平台清单与本地生成压缩包检查；未下载其他 CLI，也不代表这些 CLI 已通过实机运行验收。

- 修复 Grok/OpenCode 在 pnpm 虚拟目录布局下找不到平台可选依赖的安装故障。缺失平台组件、包不完整、宿主安装运行时不可用分别显示原因，不再全部提示检查网络。

- 每个缺失且支持自动安装的 CLI，在连接列表上直接显示“自动下载”。Grok 明确显示为 Grok CLI，接入对应平台的原生包。
- 顶部“自动补齐 CLI 环境”可勾选缺失项目，顺序下载并自动配置；复用 DSH 的 Node/pnpm，需要 Bun 的项目使用专用 Bun，不修改系统 PATH 或其他 CLI。
- 只补齐当前平台支持且未安装的项目，不批量替换已配置的自定义路径；未知结果/失败后停止，不自动重试。可在当前项完成后停止队列，切换管理页面不重复下单。
- 不自动登录账号，不宣称已通过真实模型/CLI 验收。Hermes、WorkBuddy、ZCode 等手动项目保留明确的安装指南。

- 连接列表和详情分别滚动，列表滚到末尾仍能查看右侧选中项。
- 扩展自动下载：Gemini、Pi、Oh My Pi（随装专用 Bun）、OpenCode、Grok、CodeBuddy、Qoder、Copilot；官方原生包：Cursor、Devin、Antigravity、Qoder CN、Kiro（以平台支持为准）。Codex、Claude、Qwen、Kimi 沿用原安装机制。
- 安装位置为插件运行目录的 `tools/<CLI>/candidate-*`；管理面板显示绝对路径。不覆盖外部 CLI，下载失败清理本次候选目录。
- Hermes 的 Python/源码环境、WorkBuddy/ZCode 桌面安装仍保留官方安装指南，界面明确区分；未验证的 CLI 运行兼容性由用户验收。
- 更新页连接固定的项目 GitHub Releases，保留校验和、平台匹配和忙碌保护。私有仓库可读取本机 `gh` 登录；下载后用 DSH 官方插件安装命令替换，成功后提示重启。源码和安装包不包含 GitHub 凭据。
- 关于和更新页提供项目与发行版跳转。本次不推送代码、不发布新 Release。

## 功能

- 在 DeepSeek 主对话中输入 `#` 选择 CLI 并委派，或直接新建 CLI 会话。
- 同一子会话续聊、取消、结果回读、父子归属与重复请求保护。
- 长任务状态跟踪和合并通知；暂停主对话后等待用户继续。
- 委派管理提供连接配置、任务记录、用量、插件管理与本地归档上传。
- Codex 和 Claude Code 是当前 MVP 支持范围；其他 CLI 为实验性适配。
- “更新”从原始 GitHub Releases 读取版本、下载并校验 SHA-256，再调用当前 DSH 官方 CLI 安装；“更新”和“关于”可打开原始仓库。

## 在软件里更新

进入 **委派管理 → 更新 → 检查插件更新**，有新版时点击 **安装插件更新**。结束运行中的委派后安装，看到“需要重启”再重启 DSH。此入口更新的是鑫桥主插件。

仓库保持私有。有仓库权限的用户需在本机安装 GitHub CLI，并运行 `gh auth login -h github.com` 授权后重试检查；令牌不保存到插件配置，也不会发到界面。若未来将仓库公开，公开发行无需登录即可检查下载。不要把访问令牌放入安装包或聊天。

维护者须发布非草稿、非 prerelease 的 `v<插件版本>` Release，并上传上表三个精确命名的 tgz；每个文件须有 GitHub 提供的 SHA-256 digest。只有发布到 GitHub 的新版本才会被客户端发现，只有 Git 提交不会触发更新。

[Windows 安装](tooling/dsh-harness-delegation/WINDOWS.md) · [macOS 安装](tooling/dsh-harness-delegation/MACOS.md) · [功能范围](tooling/dsh-harness-delegation/CAPABILITIES.md) · [更新记录](RELEASE-NOTES.md)

## 源码位置

| 路径 | 用途 |
| --- | --- |
| `tooling/dsh-harness-delegation/` | 主插件源码、测试、打包入口 |
| `tooling/dsh-harness-delegation/workbench-driver/` | CLI 执行适配器 |
| `tooling/dsh-harness-delegation/workbench-host/` | 共享会话运行时 |
| `tooling/dsh-harness-delegation/plugin-system/` | 扩展清单、注册、归档和市场 |
| `tooling/dsh-harness-delegation/tests/` | 宿主加载探针和测试夹具 |
| `tooling/dsh-harness-delegation/packages/` | 主插件内部组件 |
| `docs/development/` | 维护和接口说明 |
| `docs/verification/` | 当前验证结果 |

本项目只维护委派主插件。组织编排的源码、测试、市场清单和安装包已迁至独立项目 `../dsh-organization-orchestration/`，不属于本仓库，也不再安装到当前桌面 Profile。主插件的通用扩展管理能力保留，不预装组织编排。

## 开发与打包

需要 Node.js 22 或以上。首次安装锁定的构建与测试依赖：

```sh
npm ci --prefix tooling/dsh-harness-delegation/adapter-dependencies --ignore-scripts
npm test
npm run smoke
npm run pack -- --target macos-arm64 --output /absolute/path/to/new-output-directory
# Windows 主版本：
npm run pack:windows -- --output /absolute/path/to/new-windows-x64-directory
# Windows ARM64：
npm run pack -- --target windows-arm64 --output /absolute/path/to/new-windows-arm64-directory
```

输出目录必须事先不存在。打包会生成 tgz、SHA256SUMS 和清单，并检查解压后的入口；测试、研究资料和运行数据不进入发布包。依赖与图标的许可说明随包保留。

## 仓库与回退

历史研究、一次性试验、旧截图和旧构建产物已经从当前目录清理。Git 历史保留，清理前源码恢复点见 [版本与回退](BACKUP-VERSIONS.md)。`artifacts/`、`dist/`、`deliverables/` 是本地生成目录，不上传 Git。

## 作者与授权

开发者、维护者及原创部分版权主体：**单蔡鑫**；公开联系邮箱：**3239004397@qq.com**。

有权授权的原创内容及修改部分采用 Apache-2.0：允许使用、修改、分发和商用，按许可保留适用版权、许可及来源声明，修改文件须注明变更。二次开发可使用自己的品牌并标明原项目来源，不得删除依法应保留的声明后冒称全部独立原创。

完整许可见 [LICENSE](LICENSE)，署名来源见 [NOTICE](NOTICE)，范围、二次开发示例和第三方边界见 [COPYRIGHT.md](COPYRIGHT.md)。第三方代码、图标、SDK 继续适用自己的许可，不统一改成作者所有。此前发布包不会因修改本仓库自动更新声明。

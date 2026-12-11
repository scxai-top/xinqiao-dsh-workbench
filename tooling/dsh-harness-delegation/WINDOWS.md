# Windows 版：0.1.9-preview.64（待用户实机验收）

这是 **DeepSeek Harness 委派主插件**，不是 Codex 桌面插件，也不包含组织编排。

- `windows-x64.tgz`：普通 Intel/AMD Windows 电脑。
- `windows-arm64.tgz`：原生 ARM64 DSH；不是把 x64 安装包改名。
- 按 **DSH 进程架构** 选包；ARM 电脑运行 x64 DSH 时使用 x64 包。
- 目标 Windows 10/11；DSH 合约 `>=0.2.2-rc.1 <0.3.0`。Windows UI、实际 CLI、登录与取消链路尚未验收，由用户在 Windows 确认。macOS 原安装不变。

## 安装

1. 安装对应架构的 DeepSeek Harness，并正常登录。
2. 下载本版本对应的 **tgz**。不要解压，不要下载 GitHub 的 Source code ZIP 当作插件。
3. 在 DSH “插件 → 添加插件”中选择本地 tgz（若此版本界面只接受包规格，输入文件绝对路径），启用并重启 DSH。
4. “委派管理 → 关于”应显示 **0.1.9-preview.64**。已安装插件只应有这个主插件，不自动安装组织编排。

也可以在可调用 `dsh` 的 PowerShell 中安装；路径换成你的实际下载路径：

```powershell
dsh plugin --profile desktop add "C:\Users\你的用户名\Downloads\local-dsh-harness-delegation-0.1.9-preview.64-windows-x64.tgz" --ignore-scripts --config.auto-install-peers=false
Get-FileHash "C:\Users\你的用户名\Downloads\local-dsh-harness-delegation-0.1.9-preview.64-windows-x64.tgz" -Algorithm SHA256
```

SHA256 与发行页的 `SHA256SUMS` 比较。若终端找不到 `dsh`，直接用桌面添加入口，不要套用 macOS 的 `/Applications` 路径。自定义 Profile 时替换 `desktop`，不要安装到另一个未使用的 Profile。

## CLI 接入

先在 Windows 本机完成所需 CLI 的安装和登录，再到“委派管理 → 连接”检测、配置。未验证项一律按“待上线”看待。

- **Codex**：优先使用原生 Windows `codex.exe`，或 Windows Node.js + 官方 npm 包的 JS 入口。插件通过 app-server stdio 工作，不改变 DeepSeek 父对话的模型。
- **Claude Code**：需要原生 Windows Claude CLI 及 **Git for Windows**。自动查找 Git Bash；不在标准目录时设置 `CLAUDE_CODE_GIT_BASH_PATH=C:\Program Files\Git\bin\bash.exe` 后重启 DSH。不要填写 WSL `/usr/bin/...` 路径。
- **Qwen / Gemini 等**：保留现有适配链路，Windows 验收待做；Windows npm 的 `.cmd/.ps1` 会解析到包声明的 JS bin，而不是通过 `cmd /c` 拼接用户输入。无法识别的脚本入口会报错，请配置 `.exe` 或 `[node.exe, cli.js]`。
- **Kimi**：原生下载文件使用 `.exe`。上游没有对应 Windows 归档时明确报不支持，不下载 macOS/Linux 文件冒充。
- 上游仅提供 Unix CLI 的项目不会因为本插件支持 Windows 就变成 Windows CLI；不要在 PowerShell 中照抄 `curl ... | bash`。需要 WSL 的 CLI 应在独立的 WSL DSH 环境中另行验收，不能混用两套路径与登录状态。

例如完整 argv（使用你真实安装位置，JSON 反斜线需转义）：

```json
["C:\\Program Files\\nodejs\\node.exe", "C:\\Users\\you\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js"]
```

## Windows 沙箱：请先读

本机所查 DSH 0.2.2-rc.2 官方源码的 Windows `windows-acl` 后端声明为 **partial**：它使用限制令牌/ACL，而不是 macOS Seatbelt；读取和 NTFS 硬链接别名不提供完整隔离。插件 **默认 strict，不把 partial 伪装成 full，也不自动取消沙箱**。

Codex 使用它自己的原生权限映射。需要宿主沙箱的 Claude、Qwen、Kimi 和通用 CLI，在只提供 partial 的 DSH 上默认拒绝启动。若你理解并接受 Windows 原生 ACL 的限制，可在当前 Profile 的 `cordis.patch.yml` 对现有主插件配置加入（保留其他配置，不覆盖整个文件）：

```yaml
- id: local-dsh-harness-delegation
  name: '@local/dsh-harness-delegation'
  config:
    windowsSandbox: native-acl
```

重启后可使用官方 Windows ACL 限制运行，插件会输出明确警告。改回 `strict` 即恢复默认拒绝部分约束；其他平台与未知 partial 后端仍拒绝。**不建议把原生 ACL 当作运行不可信代码的强隔离环境。**

Windows Claude 与 macOS 路径不同：Windows 对整个 Claude 原生进程施加宿主沙箱，Bash 子进程继承；运行中策略变化要求取消并重开，不复用较宽权限的旧进程。Claude 的原生状态目录也受写入约束；若提示 `.claude` 写入被拒绝，需要通过 DSH 正式机制授权你选定的 CLI 状态目录，或把 `CLAUDE_CONFIG_DIR` 放到已授权的工作区并在该目录重新完成 Claude 登录。插件不搬运密钥、不擅自添加可写根、不自动切换危险全盘权限。只读策略不能为 CLI 状态持久化伪造写权限，可能明确失败。

## 凭据与其他功能

- Windows 账号集成使用 **CurrentUser DPAPI**，加密文件保存在本 Profile 的插件数据目录；明文仅经匿名管道传给 Windows 自带 PowerShell。不能拿 macOS Keychain 文件搬到 Windows，也不能把密文复制给另一 Windows 用户来登录。
- 插件管理与归档上传继续保留；组织编排不安装。
- SSH 诊断依赖本机 `ssh.exe`；远端执行仍不在当前主插件验收范围内。
- 自动更新服务仍需配置正式发行源，本次不把按钮显示等同于自动更新已上线。

## 你在 Windows 的验收清单

1. 安装、启用、重启，确认无组织入口，管理面板正常，版本正确。
2. 检测并配置 Codex / Claude 的 Windows 可执行路径，先核对本机 CLI 登录。
3. DeepSeek 父对话用 `#` 委派一个最小任务；确认父模型不变、子会话可打开、结果可回读。
4. 同一子会话续聊；长任务取消后检查真实结束状态，不以“已点击取消”当终态。
5. 退出重开后读回同一任务，核对不会重复委派。
6. 检查中文/空格路径、文件读写、审批及问题回答。Windows ACL opt-in 情况单独记录。
7. 测插件上传、DPAPI 登录状态保存/读取/退出（可选账号服务，不影响基本委派）。

失败时记录：Windows 版本、DSH 版本及进程架构、CLI `--version`、所用 tgz 名称、操作和报错。不要发密钥、token 或完整登录配置。

## 维护构建

```powershell
npm ci --prefix tooling/dsh-harness-delegation/adapter-dependencies --ignore-scripts
npm run test:windows
npm run pack:windows -- --output "C:\build\dsh-windows-x64-new"
# ARM64：
npm run pack -- --target windows-arm64 --output "C:\build\dsh-windows-arm64-new"
```

输出目录必须不存在。Windows 不需要 macOS 的 xattr、Homebrew 或 /bin/sh；归档工具使用系统 `tar.exe`。本分支共用运行时源码，平台归档分别写入 os/cpu/bundle 限制与 MANIFEST.json，避免后续维护两份核心逻辑。

## GitHub 插件更新

在“委派管理 → 更新”检查版本，有新版时点击安装，完成后重启 DSH。更新包只从 `scxai-top/deepseek-harness-delegation` 的最新正式发布下载，并核对本机平台、版本及 SHA-256。更新页与关于页可跳转原始 GitHub 仓库。

仓库保持私有，需在本机安装 GitHub CLI 并以有仓库访问权限的账号运行 `gh auth login -h github.com`。公开仓库无需授权；访问令牌不写入安装包、界面或插件设置。下载前可以取消，进入安装后须等待结果；结果未知时先核对状态，不自动重复安装。此入口更新主插件，安装后重启生效。

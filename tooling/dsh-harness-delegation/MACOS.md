> 当前署名发行版本为 **0.1.9-preview.64**，macOS 请选择 `local-dsh-harness-delegation-0.1.9-preview.64-macos-arm64.tgz`。首次升级需安装本包，后续在“委派管理 → 更新”从 GitHub 检查并安装新版；以下 MVP 功能边界仍适用。

# macOS arm64 安装指南 · 0.1.9-preview.64 MVP

## 安装前

- 使用原生 Apple Silicon（arm64）版 macOS 和 DeepSeek Harness（DSH）。在原生终端运行 `uname -m` 应得到 `arm64`，并确认 DSH 也以 Apple 芯片架构运行。Intel、Rosetta 和其他平台不在支持范围内。
- DSH 版本须满足 `>=0.2.2-rc.1 <0.3.0`。既有实测宿主为 `0.2.2-rc.2`。
- Codex CLI 须为 `0.166.0` 或更高版本，Claude Code 须为 `2.1.310` 或更高版本。两者均需在各自 CLI 中按官方流程完成登录。插件检测版本，认证由 CLI 自行管理。
- 将 DSH 会话审批策略设为“询问/允许”。设为“从不询问”时，Claude 工具会一直等待，直到取消。这是已知限制。

## 安装与连接

1. 下载 `local-dsh-harness-delegation-0.1.9-preview.64-macos-arm64.tgz` 和 `SHA256SUMS` 到同一目录，保留 tgz 原样。在该目录校验归档。

   ```sh
   LC_ALL=C LANG=C shasum -a 256 -c SHA256SUMS
   ```

2. 打开 DSH 的“插件 → 添加插件”，输入 tgz 的完整绝对路径。可在终端运行以下命令取得路径，然后复制输出。

   ```sh
   printf '%s\n' ~/Downloads/local-dsh-harness-delegation-0.1.9-preview.64-macos-arm64.tgz
   ```

3. 添加后启用插件，重启 DSH。
4. 打开“委派管理 → 连接”并检测 Codex 和 Claude Code。已安装的 CLI 选择“一键配置”。缺少 CLI 时可用“安装并配置”，由宿主的 Node 和 pnpm 下载固定版本的官方包，或先通过官方方式安装再配置。
5. 确认连接页显示的版本符合下限，并在各 CLI 中完成登录。回到 DeepSeek 主会话，输入 `#` 可选择委派目标。可见的 Codex 或 Claude Code 会话也可作为独立会话使用。

## MVP 范围与已知限制

- MVP 支持本机 Codex 和 Claude Code。其他 CLI 为实验性。本项目仅维护委派主插件；组织编排已迁至其他项目，当前桌面不安装。
- 不支持远端执行、图片、fork 或子代理。可按现有工作区和沙箱设置委派文本与普通文件引用。
- Claude 的后台任务、MCP、Chrome 和自定义 hooks 禁用。前台 Bash 工具需要逐次审批，并受 DSH 沙箱和工作区权限限制。
- 取消回执仅表明取消请求已收到。停止以执行终态为准。请求状态为 `unknown` 时不会自动重放。

## 故障排查

- 架构不兼容时，确认 Mac 为 Apple Silicon，且 DSH 使用原生 arm64 构建。
- 找不到 CLI 时，在连接页重新检测。自定义安装位置可在插件配置中填写完整的 CLI 启动参数。
- “安装并配置”不可用时，检查宿主的 Node 和 pnpm。Claude 的 JavaScript 启动层需要 Node 22 或更高版本。下载失败时检查 npm 官方源网络与磁盘空间。
- 检测到版本但认证失败时，按对应 CLI 的官方流程登录。若环境依赖系统代理，系统代理未运行会导致 CLI 挂起。恢复代理后重新检测。
- Claude 工具一直等待时，检查 DSH 审批策略是否为“询问/允许”，并在会话中处理挂起的审批请求。

## 卸载与回滚

在 DSH 插件页停用该插件，通过插件管理器移除后重启 DSH。回滚前保存当前 Profile 数据和旧版 tgz，确认目标版本适用于该 Profile，再用“添加插件”输入旧包绝对路径，启用并重启。默认插件数据位于当前 Profile 下的 `data/local-dsh-harness-delegation`。如配置了自定义目录，以实际配置为准。保留 Profile 数据和 CLI 自有的登录、会话文件，以便恢复。

## 维护者测试与打包

在源码目录 `tooling/dsh-harness-delegation` 中运行。Suite 生成 tgz 和 `SHA256SUMS`。输出目录须为尚不存在的新路径。

```sh
node --test --test-timeout=30000 --test-reporter=tap \
  *.test.mjs controller.test.js workbench-client/*.test.mjs \
  workbench-driver/*.test.mjs workbench-host/*.test.mjs
node runtime-smoke.mjs
node package-plugin.mjs --output ../../dist/main-preview56
```

## GitHub 插件更新

在“委派管理 → 更新”检查版本，有新版时点击安装，完成后重启 DSH。更新包只从 `scxai-top/deepseek-harness-delegation` 的最新正式发布下载，并核对本机平台、版本及 SHA-256。更新页与关于页可跳转原始 GitHub 仓库。

仓库保持私有，需在本机安装 GitHub CLI 并以有仓库访问权限的账号运行 `gh auth login -h github.com`。公开仓库无需授权；访问令牌不写入安装包、界面或插件设置。下载前可以取消，进入安装后须等待结果；结果未知时先核对状态，不自动重复安装。此入口更新主插件，安装后重启生效。

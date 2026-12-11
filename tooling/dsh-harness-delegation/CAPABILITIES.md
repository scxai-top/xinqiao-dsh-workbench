> Windows 预览版：目标 x64 / ARM64，所有实际 CLI 和桌面交互待用户验收。Windows 原生 ACL 是 partial 且需明确 opt-in；Windows 说明优先参见 WINDOWS.md，下面旧 macOS 验收不能外推到 Windows。

# 主插件能力与验证范围

当前版本：`0.1.9-preview.53`。只支持 Apple Silicon macOS，DSH 兼容声明为 `>=0.2.2-rc.1 <0.3.0`。

| 能力 | 范围 |
| --- | --- |
| 主协调与独立子会话 | DeepSeek 保持父会话模型，Codex / Claude Code 独立执行 |
| 委派、续聊、取消与回读 | 受父子归属和稳定 request_id 保护，终态依据为持久化 turn/end |
| 长任务通知 | 合并状态通知、核对已读、停止后等待用户继续 |
| 任务引用 | 将现有子会话编号追加到原父会话草稿，用户自行发送 |
| 文本与普通文件 | 附件按短期可信 context 绑定；不承诺图片、fork 或递归子代理 |
| CLI 连接 | 管理本机路径、非交互检测及兼容版本；登录由 CLI 负责 |
| 插件管理与市场 | 本地归档校验、可信目录下载与安装记录；安装记录不证明代码已运行 |
| 其他 CLI | 实验性接入，真实安装、认证和协议能力需单独验收 |
| 组织编排 | 已迁至其他项目；本仓库不包含、当前桌面不安装 |

历史真实 CLI 核心回归见 `docs/verification/core-regression-20261125.md`（源码仓库路径）。本次清理后的测试、DSH 加载和桌面检查结果见仓库 `docs/verification/repository-cleanup-20261209.md`。离线测试通过不替代真实模型执行。

第三方 SDK、图标和许可证随发布包保留。账号授权、SSH 远程执行、自动更新渠道、Windows 和 Intel 不在本轮验收范围。

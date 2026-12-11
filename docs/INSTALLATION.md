# 整合安装与回退

版本 0.4.0-preview.2，稳定主包名 @local/dsh-harness-delegation。

## 新安装

下载目标平台 ZIP，核对其中的 SHA256SUMS。macOS 使用 install-macos.command；Windows 需要官方 dsh 已在 PATH，再运行 install-windows.ps1。脚本只调用官方 DSH CLI，不要求单独安装 docx/mammoth 等运行依赖，它们已随包携带。

要真正进行外部 CLI 委派，仍需用户安装、登录并配置所选 CLI。安装工作台不等于已获得各模型服务的授权和额度。

## 从当前分开的两个插件升级

旧环境可能同时有：

- @local/dsh-harness-delegation：原委派主插件。
- @local/dsh-campus-partner：独立校园插件。

整合版只有第一个包。应先通过官方 CLI 移除第二个包，再把第一个更新为整合版；不删除 Profile/data 下的项目、对话或连接配置。整合包保留相同内部服务、路由、面板键和数据目录，不能与独立校园包同时启用。

```sh
dsh plugin --profile desktop remove @local/dsh-campus-partner --offline --ignore-scripts --config.auto-install-peers=false
dsh plugin --profile desktop add /绝对路径/local-dsh-harness-delegation-0.4.0-preview.2-macos-arm64.tgz --offline --ignore-scripts --config.auto-install-peers=false
```

保存输入、退出并重启 DSH。仅磁盘安装完成不证明进程已加载新版。

## 回退

原仓库保留原始代码和原安装包。若整合包安装失败或需回退，用官方 dsh plugin add 重新安装原委派归档，随后按需要添加原校园归档，再重启。先核对主包已回到旧版、没有内置校园模块，再恢复独立校园包，以免工具重名。

脚本不是跨多包事务，移除校园包后如果主包安装失败，需按原包重新安装；不保证全自动回滚。安装记录与归档应保留，个人凭据不要导出到材料或仓库。

## GitHub 更新

整合版内的更新源指向 scxai-top/xinqiao-dsh-workbench，旧版主插件仍保留原仓库来源。整合仓库本版改为公开，公开发行包可匿名检查；正式内置更新会查找非草稿、非 GitHub prerelease 的最新 Release 与对应平台 tgz，本次预览版提供手动安装，不把预览上传写成自动更新已触发。

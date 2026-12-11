# 委派 Suite 插件生态底座

这个目录提供插件生态的三个基础对象。

- `Manifest` 描述插件身份、入口、兼容性、路由、存储命名空间、依赖和重载方式。
- `Registry` 负责发现后的注册和冲突检查，保护插件之间以及插件与 Suite 核心之间的路由和存储边界。
- `Manager` 负责安装记录、启用状态、版本升级、删除保护和原子持久化。
- 插件管理路由提供 owner-only 的 `.tgz` / `.tar.gz` 上传入口。上传归档会先校验 gzip tar 的路径、文件类型、大小、`package.json` 与 `dsh.plugin` Manifest，再计算 SHA-256 并保存到插件私有归档目录。上传只写入安装状态，返回 `restart-required`，当前进程不会在上传后直接执行新代码。

`Feature Host` 仍然负责运行时能力注入、Feature owner 仲裁和实际生命周期。`Manager` 不启动或停止 Feature，也不向 `Registry` 注册运行态对象。安装状态表示磁盘上的插件包和用户选择，运行状态表示当前进程是否完成加载，两个状态必须分开处理。

推荐的生命周期顺序如下。

```text
读取 Manifest
→ Registry 校验身份、路由、存储和依赖
→ Manager 原子写入安装状态
→ 进程启动时按 enabled 状态加载
→ Feature Host 创建运行时上下文
→ Feature 自己注册路由和存储
→ 退出时由 Feature Host 逆序清理
```

插件包应放在 `packages/` 下，每个插件拥有自己的 `package.json`、入口、descriptor、路由、存储命名空间和测试。Suite 只提供稳定宿主合约。插件不应直接导入 Suite 的内部实现，也不应写入其他插件的目录。

`reload.mode` 表示配置变化后的应用方式。`hot` 可以由后续运行时适配器实现，`restart-required` 只更新安装状态并等待宿主重启。这个字段不等于 Manager 的安装结果，也不承担运行时生命周期。

运行中的 Feature 通过显式的 `localHarnessPluginRegistry` 注入完成登记，退出时由 Feature 自己撤销登记。这样安装状态变化不会直接改写当前进程的运行态。

管理端使用 `POST /api/local-harness-plugins/upload` 上传 multipart 字段 `file`。可选的 `sha256` 字段用于对照外部校验和。在线发行源、自动更新、版本替换和回滚仍由更新模块单独负责，不由本地上传接口隐式承担。

## 插件市场

插件市场位于同一个插件管理页面的“插件市场”视图。它使用独立的市场目录缓存，不直接把远程目录当作运行时插件列表。

- `GET /api/local-harness-plugin-marketplace` 读取缓存目录和当前安装状态。
- `POST /api/local-harness-plugin-marketplace` 的 `refresh` 动作从可信目录读取发行清单。
- `POST /api/local-harness-plugin-marketplace` 的 `install` 动作按目录中的固定 `id`、版本、大小和 SHA-256 下载并导入归档。
- 下载完成后仍复用归档路径、文件类型、Manifest、大小和 SHA-256 校验。新代码继续遵循 `restart-required` 生命周期。

市场源需要由 Host 注入 `localHarnessPluginMarketplaceProvider`，或者通过环境变量配置 HTTPS 目录。环境变量方式使用 `DSH_PLUGIN_MARKETPLACE_CATALOG_URL`，可选的 `DSH_PLUGIN_MARKETPLACE_ALLOWED_ORIGINS` 用逗号分隔多个可信源。没有配置源时，市场视图仍可查看缓存和本地上传入口，但不会发起网络请求。

目录格式如下。

```json
{
  "contractVersion": "1.0.0",
  "items": [
    {
      "id": "example-plugin",
      "displayName": "Example Plugin",
      "description": "A short description",
      "version": "1.0.0",
      "publisher": "Community",
      "category": "tools",
      "dshCompatibility": ">=0.2.2-rc.1 <0.3.0",
      "hostContractVersion": "1.1.0",
      "repositoryUrl": "https://example.com/example-plugin",
      "archive": {
        "url": "https://example.com/example-plugin-1.0.0.tgz",
        "size": 1234,
        "sha256": "0000000000000000000000000000000000000000000000000000000000000000"
      }
    }
  ]
}
```

目录源只负责发布元数据和固定归档地址。插件包仍必须携带合法的 `dsh.plugin` Manifest，市场不会绕过本地上传接口的安全校验。

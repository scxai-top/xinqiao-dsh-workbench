# `@local/dsh-feature-remote-connections`

Remote Connections 的模块化源代码组件。桌面发行时由 `@local/dsh-harness-delegation` Suite 统一装载，DeepSeek 插件页保持单一顶层入口。

组件保留自己的 descriptor、Feature Runtime 注册、SSH 诊断 manager、路由、存储命名空间和测试，可以单独冷加载和验证。Suite 通过 `localHarnessFeatureRuntime` contract `1.1.0` 注入运行环境，并在 Registry 中登记路由、存储和兼容性声明。

- 组件版本：`0.2.1`
- 运行路由：`/api/local-harness-remote-connections`
- 存储命名空间：`remote-connections`
- 桌面安装方式：随 Suite 一起安装


旧版 Suite 仍通过 `localHarnessFeatureHost` 兼容键加载此组件，新版本组件开发应使用 `feature-runtime.js` 和 `localHarnessFeatureRuntime`。

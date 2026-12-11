# 当前 DSH 原生插件的复用与归属

开发者与校园适配维护者：单蔡鑫。当前产品是 `dsh-plugin/`，运行于用户已有的 DSH。

- `docx` 9.16.2：MIT，生成可编辑 Word。
- `mammoth` 1.13.1：BSD-2-Clause，提取 DOCX 文字。
- `fflate` 0.8.4：MIT，归档导出和 DOCX 压缩包大小检查。
- 依赖以锁文件固定，npm pack 将声明的库及传递依赖放入包内，其 LICENSE/COPYING 等声明随包保留。不存在统一改署名为单蔡鑫的行为。

DSH 的工具、技能、认证连接、侧栏插槽和当前模型由 DeepSeek Harness 提供，本包只使用公开的 Cordis 服务接口，不复制宿主源码。现有 DSH 委派插件保持独立，通过校园技能让主对话使用原有 `harness_session`；该委派器的既有声明与许可证不变。

旧网页尝试曾依赖 DeepTutor，现已移到 `legacy-web/`，完整旧声明见 `docs/legacy-web/` 和 `docs/upstream/`。当前原生发行包**没有依赖或打包 DeepTutor**，也不以其 Web 界面冒称 DSH 原生界面。

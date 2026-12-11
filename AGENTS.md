# 鑫桥 DSH 委派工作台整合版

单包交付，内部按委派执行核心、指挥台、校园应用维护。主模型保留；外部 CLI 仍走原 harness_session。不要重写执行器或绕过原审批、父子归属、稳定请求去重和 exact turn/end 终态。

维护 client 界面时修改 management-client.js 或 campus/client.js，然后 npm run prepare:client 生成同一个 client.js。不可直接修改生成文件。校园应用导出为 @local/dsh-harness-delegation/campus，由同一个 bundle 装载，不能同时安装旧 @local/dsh-campus-partner 以免重复注册。

源码不含个人 Profile、对话、认证、下载工具和旧组织编排项目。保留所有原始来源、版权和第三方声明。npm test 验证整合与校园流程，npm run smoke 验证核心稳定身份；核心改动还需 npm run test:core。打包 npm run pack -- macos-arm64（或 windows-x64 / windows-arm64），输出目录不能已经存在。

本版本按维护者要求将整合仓库设为公开；旧仓库可见性保持原样。文档明确 Windows/未验证 CLI 边界，合成测试不能当真实学生收益。

## 项目署名

本版本项目版权主体：湘潭市元构科技有限责任公司；开发者和维护者：单蔡鑫；公开邮箱：3239004397@qq.com。规范来源：https://github.com/scxai-top/xinqiao-dsh-workbench 。该信息只适用于有权授权的原创、整合和修改贡献。保留第三方原有版权及许可，不要求扫描工具忽略其他来源。源文件头由 npm run stamp:identity 维护。

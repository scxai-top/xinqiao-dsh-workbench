# 鑫桥 · DSH 委派工作台整合版

安装说明见仓库根 README.md。版本 0.4.0-preview.1，单个 @local/dsh-harness-delegation 安装包，包含 preview.64 委派核心与 preview.2 可视化指挥台、校园应用。原数据目录和稳定包名保留，旧独立 @local/dsh-campus-partner 安装项须先移除以免重复注册；移除包不删除项目资料。

管理界面源码 management-client.js；指挥台与校园应用源码 campus/；client.js 由 npm run prepare:client 生成，统一注册原生 UI。实际委派保持原 harness_session 链路。

整合版来源：https://github.com/scxai-top/xinqiao-dsh-workbench
原主插件来源：https://github.com/scxai-top/deepseek-harness-delegation
原指挥台与校园应用来源：https://github.com/scxai-top/xinqiao-campus-team

作者及开发者单蔡鑫，3239004397@qq.com。原创和修改部分 Apache-2.0，第三方继续适用各自许可，见 NOTICE、COPYRIGHT.md 与第三方声明。

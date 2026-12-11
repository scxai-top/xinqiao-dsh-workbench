#!/bin/zsh
set -e
cd "${0:A:h}"
launcher='/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
[[ -x "$launcher" ]] || { echo '请先安装官方 DeepSeek Harness。'; exit 1; }
archives=(local-dsh-harness-delegation-*-macos-arm64.tgz(N))
[[ ${#archives} -eq 1 ]] || { echo '请解压完整 macOS 发行包，不要混放多个版本。'; exit 1; }
shasum -a 256 -c SHA256SUMS
# Install one bundle. Standalone campus plugin must be removed first to avoid duplicate tools.
# Removal through the official CLI keeps the user's project data.
installed_plugins=$("$launcher" plugin --profile desktop list)
if [[ "$installed_plugins" == *'@local/dsh-campus-partner'* ]]; then
  "$launcher" plugin --profile desktop remove @local/dsh-campus-partner --offline --ignore-scripts --config.auto-install-peers=false
fi
"$launcher" plugin --profile desktop add "$PWD/${archives[1]}" --offline --ignore-scripts --config.auto-install-peers=false
echo '已安装鑫桥 DSH 委派工作台整合版。请保存输入，完全退出并重启 DSH。'
echo '旧委派设置、对话和校园项目数据保留。左侧打开“委派指挥台”。'
read '?按回车关闭'

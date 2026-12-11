$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$command = Get-Command dsh -ErrorAction SilentlyContinue
if (!$command) { throw '未在 PATH 找到官方 dsh，请先安装 DeepSeek Harness CLI。' }
$archives = @(Get-ChildItem -LiteralPath $PSScriptRoot -Filter 'local-dsh-harness-delegation-*-windows-*.tgz')
if ($archives.Count -ne 1) { throw '请只解压与你的 DSH 架构对应的完整 Windows 发行包。' }
$expected = ((Get-Content -LiteralPath (Join-Path $PSScriptRoot 'SHA256SUMS') -TotalCount 1) -split '\s+')[0]
if ((Get-FileHash -LiteralPath $archives[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw '安装包校验失败。' }
$installed = & $command.Source plugin --profile desktop list
if ($LASTEXITCODE -ne 0) { throw '无法读取当前插件列表。' }
if (($installed -join "`n") -match '@local/dsh-campus-partner') {
  & $command.Source plugin --profile desktop remove '@local/dsh-campus-partner' --offline --ignore-scripts --config.auto-install-peers=false
  if ($LASTEXITCODE -ne 0) { throw '旧独立校园插件移除失败；项目数据应保留，请核对后继续。' }
}
& $command.Source plugin --profile desktop add $archives[0].FullName --offline --ignore-scripts --config.auto-install-peers=false
if ($LASTEXITCODE -ne 0) { throw '整合安装失败，请保留输出并参考恢复文档。' }
Write-Host '整合版已安装，请保存输入后退出并重启 DSH。Windows 为预览版，待用户真机验收。'

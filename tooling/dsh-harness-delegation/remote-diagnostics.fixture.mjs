/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
// Local transport peer only; no SSH connection or native Harness is launched.
let script = ''
for await (const chunk of process.stdin) script += chunk
if (!script.startsWith('printf "DSH_REMOTE_DIAG_V1\\n"') || !script.includes('codex --version')) process.exit(2)
if (process.env.DSH_REMOTE_FIXTURE_HOLD === '1') setInterval(() => {}, 1000)
else {
  process.stdout.write('DSH_REMOTE_DIAG_')
  process.stdout.write('V1\nLinux\nv24.2.1\ncodex-cli 0.166.0\n2.1.259 (Claude Code)\nDSH_REMOTE_DIAG_END\n')
}

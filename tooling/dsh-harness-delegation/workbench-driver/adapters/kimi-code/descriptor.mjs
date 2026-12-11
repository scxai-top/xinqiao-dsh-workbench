/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export const kimiCodeDescriptor = Object.freeze({
  id: 'kimi-code', name: 'Kimi Code', command: 'kimi',
  discovery: { posixRoots: ['~/.kimi-code/bin', '~/.local/bin', '/usr/local/bin'], authentication: 'Run kimi to complete login and setup.' },
  installation: {
    kind: 'manual', url: 'https://code.kimi.com/kimi-code/',
    instructions: 'On macOS: curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash; then run kimi to sign in and configure models.',
  },
  capabilities: { directChat: true, delegation: true, resume: true, cancellation: true,
    tools: true, approvals: true, questions: true, files: true, images: false,
    sessionImport: false, fork: false, rollback: false },
  limitations: [
    'Registration and production dependency packaging belong to CLI-0.',
    'Requires full DSH process confinement and an existing KIMI_CODE_HOME within trusted writable roots.',
    'Read-only native persistence, secret questions, URL elicitation, media, native fork/rollback and import are unsupported.',
    'Each prompt uses a fresh ACP connection loading the same validated native identity.',
    'Requires CONTRACT 1.3.0 scoped model consumers and session-catalog.mjs packaging; real CLI/model and release admission remain unverified.',
    'Cold preflight creates an empty native catalog Session without a reference, or loads the exact saved identity; it never prompts.',
    'Live preflight reuses private ownership and the last confirmed catalog without a second writer.',
  ],
});

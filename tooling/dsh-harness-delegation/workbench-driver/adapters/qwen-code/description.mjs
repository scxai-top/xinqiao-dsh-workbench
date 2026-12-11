/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
export const qwenCodeDescription = Object.freeze({
  id: 'qwen-code',
  name: 'Qwen Code',
  sdk: { name: '@qwen-code/sdk', version: '0.1.26', node: '>=22' },
  installation: {
    kind: 'manual',
    url: 'https://github.com/QwenLM/qwen-code#installation',
    command: 'npm install -g @qwen-code/qwen-code@latest',
    after: 'Run qwen to complete login or setup.',
    versionArgv: ['--version'],
    // Native init supplies qwen_code_version; no fabricated CLI version floor.
    versionField: 'qwen_code_version',
  },
  reference: {
    commit: '646151b590baa3c4cac6e3bb84cbf5d73bb35ec9',
    icon: 'packages/adapters/qwen-code/assets/icon.svg',
    license: 'LICENSE',
  },
  capabilities: {
    persistentQuery: true, resume: true, modelCatalog: true, modelSelection: true,
    approvals: true, optionQuestions: true, interruptRequest: true,
    confirmedCancelledResult: false,
    text: true, reasoning: true, tools: true, usage: true,
    structuredFileChanges: false, nativeAttachments: false, driverTextFileReferences: true, import: false,
    fork: false, rollback: false, thinkingControl: false, fast: false,
    readOnly: false, continuousPolicyTightening: false,
  },
});

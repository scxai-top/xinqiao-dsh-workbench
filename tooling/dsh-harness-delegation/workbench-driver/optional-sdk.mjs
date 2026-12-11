/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { driverError } from './protocol.mjs';

const packages = new Set(['@qwen-code/sdk', '@agentclientprotocol/sdk', 'diff', 'smol-toml']);

// Adapters call this lazily during preflight/open, never during plugin import.
export async function loadOptionalSdk(name) {
  if (!packages.has(name)) throw new TypeError('Unregistered adapter dependency');
  try { return await import(name); }
  catch (error) {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    throw driverError('WORKBENCH_DEPENDENCY_UNAVAILABLE', `Optional dependency ${name} is not installed`);
  }
}

// Explicit development injection; its dependency directory is not released.
export function adapterTestSdkLoader() {
  const require = createRequire(new URL('../adapter-dependencies/package.json', import.meta.url));
  return name => {
    if (!packages.has(name)) throw new TypeError('Unregistered adapter dependency');
    return import(pathToFileURL(require.resolve(name)).href);
  };
}

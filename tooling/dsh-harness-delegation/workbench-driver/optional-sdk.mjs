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

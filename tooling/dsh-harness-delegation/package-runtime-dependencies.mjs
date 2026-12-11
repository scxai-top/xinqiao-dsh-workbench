/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { readFile, readdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const safe = path => typeof path === 'string' && path.length && !path.startsWith('/') &&
  !path.split('/').includes('..') && !/[:\\\0]/u.test(path);

// Preserve published runtime sources/exports byte-for-byte. The locked baseline
// includes a compiler peer which these JS adapters never import; it is not runtime.
export async function runtimeDependencies(root, manifest) {
  const source = manifest.localPackaging?.runtimeDependencySource;
  if (source === undefined) return { files: [], provenance: undefined };
  if (!safe(source)) throw Error('Invalid runtime dependency source');
  const lockBytes = await readFile(join(root, source, 'package-lock.json'));
  const lock = JSON.parse(lockBytes), files = [], packages = [];
  for (const [path, spec] of Object.entries(lock.packages)) {
    if (!path || spec.dev || spec.peer) continue;
    if (!safe(path) || !path.startsWith('node_modules/') || !spec.integrity || !spec.resolved?.startsWith('https://registry.npmjs.org/')) throw Error('Untrusted runtime dependency lock');
    const directory = join(root, source, path);
    const identity = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
    const name = path.split('node_modules/').at(-1);
    if (identity.name !== name || identity.version !== spec.version) throw Error(`Runtime dependency differs from lock: ${name}`);
    const hashes = [];
    async function walk(relative = '') {
      for (const entry of (await readdir(join(directory, relative), { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
        if (['node_modules', 'test', 'tests', '__tests__', 'fixtures', 'examples', '.github', '.DS_Store'].includes(entry.name)) continue;
        if (/\.(?:test|spec)\./u.test(entry.name)) continue;
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        if (!safe(child)) throw Error('Invalid runtime dependency file');
        const stat = await lstat(join(directory, child));
        if (stat.isDirectory()) await walk(child);
        else {
          if (!stat.isFile()) throw Error('Runtime dependency files must be regular files');
          const bytes = await readFile(join(directory, child));
          hashes.push([child, digest(bytes)]);
          files.push({ source: `${source}/${path}/${child}`, relative: `${path}/${child}` });
        }
      }
    }
    await walk();
    packages.push({ name, path, version: spec.version, integrity: spec.integrity, resolved: spec.resolved,
      files: hashes.length, sourceSha256: digest(JSON.stringify(hashes.sort(([a],[b]) => a.localeCompare(b)))) });
  }
  for (const [name, version] of Object.entries(lock.packages[''].dependencies)) {
    if (manifest.dependencies?.[name] !== version || !manifest.bundledDependencies?.includes(name) ||
        !packages.some(item => item.path === `node_modules/${name}` && item.version === version)) throw Error('Runtime dependency declaration mismatch');
  }
  return { files, provenance: { lockSha256: digest(lockBytes), packages, excludedCompilerPeers: true,
    sdkSourcesRewritten: false } };
}

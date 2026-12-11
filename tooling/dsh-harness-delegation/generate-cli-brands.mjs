import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

const referenceCommit = '646151b590baa3c4cac6e3bb84cbf5d73bb35ec9';
if (!process.argv[2]) throw new Error('Usage: node generate-cli-brands.mjs <reference-git-directory>');
const assets = {};
const svgIds = [
  'pi', 'deepseek-harness', 'omp', 'antigravity', 'kiro-cli', 'codebuddy',
  'workbuddy', 'cursor-cli', 'qoder', 'qoder-cn', 'kimi-code', 'qwen-code', 'zcode', 'devin',
];
for (const id of svgIds) {
  const source = `packages/adapters/${id}/assets/icon.svg`;
  const svg = execFileSync('git', ['-C', process.argv[2], 'show', `${referenceCommit}:${source}`], { encoding:'utf8' }).trim();
  if (!svg.startsWith('<svg ') || /<(script|foreignObject|image)\b|\bon[a-z]+\s*=|\bhref\s*=/iu.test(svg)) throw new Error('Unsafe brand SVG');
  assets[id] = { source, dataUrl:`data:image/svg+xml,${encodeURIComponent(svg)}` };
}
const pngIds = ['opencode', 'grok', 'hermes', 'copilot'];
for (const id of pngIds) {
  const source = `packages/adapters/${id}/assets/icon.png`;
  const png = execFileSync('git', ['-C', process.argv[2], 'show', `${referenceCommit}:${source}`]);
  assets[id] = { source, dataUrl:`data:image/png;base64,${png.toString('base64')}` };
}
const customSource = 'brand-assets/gemini-cli.svg';
const customSvg = (await readFile(new URL(`./${customSource}`, import.meta.url), 'utf8')).trim();
if (!customSvg.startsWith('<svg ') || /<(script|foreignObject|image)\b|\bon[a-z]+\s*=|\bhref\s*=/iu.test(customSvg)) throw new Error('Unsafe project brand SVG');
assets['gemini-cli'] = { source: customSource, dataUrl:`data:image/svg+xml,${encodeURIComponent(customSvg)}` };
await writeFile(new URL('./cli-brands.json', import.meta.url), JSON.stringify({ referenceCommit,assets }, null, 2) + '\n');
await writeFile(new URL('./CLI-BRAND-LICENSE.txt', import.meta.url),
  execFileSync('git', ['-C',process.argv[2],'show',`${referenceCommit}:LICENSE`], { encoding:'utf8' }));

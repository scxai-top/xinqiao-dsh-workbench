/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fault, record, requireText } from './util.mjs';

export const modelId = alias => `kimi.${Buffer.from(requireText(alias)).toString('base64url')}`;
export function modelAlias(id) {
  if (typeof id !== 'string' || !/^kimi\.[A-Za-z0-9_-]+$/u.test(id)) throw fault('MODEL', 'Invalid Kimi model reference');
  const alias = Buffer.from(id.slice(5), 'base64url').toString('utf8');
  if (modelId(alias) !== id) throw fault('MODEL', 'Noncanonical Kimi model reference');
  return alias;
}
export async function readConfig(home, loadSdk) {
  let content;
  try { content = await readFile(join(home, 'config.toml'), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return { models: [], defaultModel: undefined }; throw error; }
  if (content.length > 1000000) throw fault('CONFIG', 'Kimi config.toml exceeds the inspection limit');
  const { parse } = await loadSdk('smol-toml');
  let config;
  try { config = parse(content); } catch { throw fault('CONFIG', 'Kimi config.toml is invalid'); }
  return { defaultModel: config.default_model, models: Object.entries(config.models ?? {}).map(([alias, value]) => ({
    alias: requireText(alias), name: typeof value?.model === 'string' ? `${alias} (${value.model})` : alias,
  })) };
}
export function optionsById(configOptions) {
  if (!Array.isArray(configOptions)) throw fault('CONFIG', 'Native session did not advertise config options');
  const result = new Map();
  for (const option of configOptions) {
    if (!record(option) || !['model', 'thinking', 'mode'].includes(option.id)) continue;
    if (result.has(option.id) || typeof option.currentValue !== 'string' || !Array.isArray(option.options)) throw fault('CONFIG', 'Malformed native configuration');
    const choices = option.options.flatMap(item => Array.isArray(item?.options) ? item.options : [item]);
    if (choices.some(item => !record(item) || typeof item.value !== 'string' || !item.value) || new Set(choices.map(item => item.value)).size !== choices.length) throw fault('CONFIG', 'Ambiguous native configuration choices');
    result.set(option.id, { ...option, options: choices });
  }
  return result;
}
export function catalog(config, configOptions) {
  const options = configOptions ? optionsById(configOptions) : new Map();
  const model = options.get('model'), thinking = options.get('thinking');
  const models = model ? model.options.map(option => ({ alias: option.value, name: option.name || option.value })) : config.models;
  const groups = models.length ? [{ id: 'kimi-code', name: 'Kimi Code', models: models.map(item => ({
    id: modelId(item.alias), name: item.name.slice(0, 256), available: true,
    ...(model?.currentValue === item.alias && thinking ? { reasoning: {
      efforts: thinking.options.map(option => ({ id: option.value, name: option.name || option.value })),
      ...(thinking.options.some(option => option.value === thinking.currentValue) ? { defaultEffort: thinking.currentValue } : {}),
    } } : {}),
  })) }] : [];
  const chosen = model?.currentValue ?? config.defaultModel;
  return { groups, failures: [], selection: chosen && models.some(item => item.alias === chosen) ? {
    provider: 'kimi-code', model: modelId(chosen), ...(thinking ? { reasoningEffort: thinking.currentValue } : {}),
  } : undefined };
}
export function nativeCatalog(configOptions) {
  const options = optionsById(configOptions);
  const model = options.get('model'), thinking = options.get('thinking');
  if (!model || !model.options.some(option => option.value === model.currentValue) ||
      thinking && !thinking.options.some(option => option.value === thinking.currentValue)) {
    throw fault('CONFIG', 'Kimi must advertise a model catalog and confirmed current configuration');
  }
  return catalog({ models: [] }, configOptions);
}
export function validateShape(selection) {
  if (!record(selection) || selection.provider !== 'kimi-code') throw fault('MODEL', 'Kimi requires its own model selection');
  modelAlias(selection.model);
  if (selection.reasoningEffort !== undefined) requireText(selection.reasoningEffort);
}
export async function selectConfig(connection, nativeSessionId, initial, selection, request) {
  let options = optionsById(initial);
  validateShape(selection);
  const choose = async (id, value) => {
    const option = options.get(id);
    if (!option || !option.options.some(item => item.value === value)) throw fault('MODEL', `Kimi does not advertise the requested ${id}`);
    if (option.currentValue !== value) {
      const response = await request(connection.setSessionConfigOption({ sessionId: nativeSessionId, configId: id, value }), `set ${id}`);
      options = optionsById(response.configOptions);
      if (options.get(id)?.currentValue !== value) throw fault('CONFIG', `Native ${id} selection was not confirmed`);
    }
  };
  await choose('model', modelAlias(selection.model));
  if (selection.reasoningEffort !== undefined) await choose('thinking', selection.reasoningEffort);
  // Native yolo/auto is never inherited as an unattended permission policy.
  if (options.get('mode')?.currentValue !== 'default') await choose('mode', 'default');
  return [...options.values()];
}

/**
 * G04 提示与上下文层 · 提示词注册表（版本化、不可变历史、激活/回滚）
 * 权威来源：OpenAI Prompting（prompt 版本化、按版本固定引用、可回滚）；OpenAI Prompt objects（未指定版本用最新/激活版本）。
 */
import { PromptError } from './errors.mjs';
import { renderPromptTemplate } from './template.mjs';

const NAME = /^[A-Za-z0-9_.-]+$/;

/**
 * @param {{ now?: () => number }} deps
 */
function registerPrompt(prompts, now, name, definition) {
  requirePromptName(name);
  if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
    throw new PromptError('PROMPT_INVALID', '提示定义必须是对象');
  }
  const { template, system, version, description } = definition;
  if (typeof template !== 'string' || template.trim() === '') throw new PromptError('PROMPT_INVALID', '提示定义必须有非空 template');
  if (system !== undefined && (typeof system !== 'string' || system.trim() === '')) throw new PromptError('PROMPT_INVALID', 'system 必须是非空字符串');
  if (description !== undefined && typeof description !== 'string') throw new PromptError('PROMPT_INVALID', 'description 必须是字符串');
  let entry = prompts.get(name);
  if (!entry) {
    entry = { versions: new Map(), active: null };
    prompts.set(name, entry);
  }
  const next = entry.versions.size === 0 ? 1 : Math.max(...entry.versions.keys()) + 1;
  const v = version === undefined ? next : version;
  if (!Number.isInteger(v) || v < 1) throw new PromptError('INVALID_ARGUMENT', `版本号必须是正整数：${String(v)}`);
  if (entry.versions.has(v)) throw new PromptError('VERSION_CONFLICT', `提示 ${name} 的版本 v${v} 已存在，历史版本不可覆盖`);
  const def = Object.freeze({
    name,
    version: v,
    template,
    ...(system !== undefined ? { system } : {}),
    ...(description !== undefined ? { description } : {}),
    createdAt: now(),
  });
  entry.versions.set(v, def);
  entry.active = v;
  return structuredClone(def);
}

function requirePromptName(name) {
  if (typeof name !== 'string' || !NAME.test(name)) throw new PromptError('INVALID_ARGUMENT', `提示名不合法：${String(name)}（字母/数字/下划线/点/连字符）`);
  return name;
}

export function createPromptRegistry({ now = Date.now } = {}) {
  if (typeof now !== 'function') throw new PromptError('INVALID_ARGUMENT', 'now 必须是函数');
  const prompts = new Map(); // name → { versions: Map<number, def>, active: number }

  function requireName(name) {
    if (typeof name !== 'string' || !NAME.test(name)) throw new PromptError('INVALID_ARGUMENT', `提示名不合法：${String(name)}（字母/数字/下划线/点/连字符）`);
    return name;
  }

  function requirePrompt(name) {
    const entry = prompts.get(requireName(name));
    if (!entry) throw new PromptError('PROMPT_NOT_FOUND', `提示不存在：${name}`);
    return entry;
  }

  /**
   * 注册（或追加）一个提示版本。version 缺省为下一个自增整数；已存在版本不可覆盖（VERSION_CONFLICT）。
   * 新版本注册后自动成为激活版本。
   */
  const register = (name, definition) => registerPrompt(prompts, now, name, definition);

  function get(name, { version } = {}) {
    const entry = requirePrompt(name);
    const v = version ?? entry.active;
    const def = entry.versions.get(v);
    if (!def) throw new PromptError('VERSION_NOT_FOUND', `提示 ${name} 不存在版本 v${String(v)}`);
    return structuredClone(def);
  }

  function versions(name) {
    return [...requirePrompt(name).versions.keys()].sort((a, b) => a - b);
  }

  function active(name) {
    const entry = requirePrompt(name);
    return { name, version: entry.active };
  }

  /** 激活指定版本（回滚/灰度切换）：后续未固定版本的 render 使用该版本。 */
  function activate(name, version) {
    const entry = requirePrompt(name);
    if (!entry.versions.has(version)) throw new PromptError('VERSION_NOT_FOUND', `提示 ${name} 不存在版本 v${String(version)}`);
    entry.active = version;
    return { name, version };
  }

  /** 渲染提示为聊天消息：system（可选）+ user（模板渲染结果）。默认使用激活版本，可固定 version。 */
  function render(name, vars = {}, { version } = {}) {
    const def = get(name, { version });
    const messages = [];
    if (def.system !== undefined) messages.push({ role: 'system', content: renderPromptTemplate(def.system, vars) });
    messages.push({ role: 'user', content: renderPromptTemplate(def.template, vars) });
    return { name: def.name, version: def.version, messages };
  }

  return Object.freeze({ register, get, versions, active, activate, render, names: () => [...prompts.keys()] });
}

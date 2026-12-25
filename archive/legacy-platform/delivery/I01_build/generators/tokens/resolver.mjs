#!/usr/bin/env node
/**
 * 令牌/主题共享解析器（生成器与门禁共用同一实现）。
 *
 * 四层单向依赖：L1 primitives → L2 semantic（tokens/semantic/<类别>.json）→ L3 消费方 → L4 主题分片。
 * 主题 context 组合顺序：公共语义默认 → 主题 palette → 主题模式分片（light|dark/<类别>.json）。
 *
 * 导出：
 *   loadPrimitives()                 → Map<role, {type, value, description, group}>
 *   loadSemanticBase()               → { roles, themeable, fixed, legacy }
 *   listThemes()                     → string[] 主题 id（含 theme.json 的目录）
 *   loadThemePackage(id)             → { id, manifest, palette: Map, shards: { light: Map, dark: Map } }
 *   resolveContext(id, mode)         → { theme, mode, roles: Map<role, {type, raw, resolved, source}> }
 *   resolveAll()                     → resolveContext[] 全部主题 × light/dark
 *   themeableRoleList()              → string[] 可主题化角色（规范顺序）
 *   SHARD_CATEGORY_GROUP             → 分片类别 → 语义组名映射
 *   THEMEABLE_GROUPS / FIXED_GROUPS  → 组白名单/固定组
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM = path.resolve(here, '../../../..');
export const A10 = path.join(PLATFORM, 'design-system/A10_design_system');
const PRIMITIVES_FILE = path.join(A10, 'tokens/primitives.json');
const SEMANTIC_DIR = path.join(A10, 'tokens/semantic');
export const THEMES_DIR = path.join(A10, 'themes');

/** 可主题化组（主题分片只允许填这些） */
export const THEMEABLE_GROUPS = ['color', 'text', 'radius', 'elevation', 'space', 'size'];
/** 固定非主题组（主题不得填） */
export const FIXED_GROUPS = ['border', 'motion', 'z'];
/** 迁移期暂存的壳私有组（待 B 删） */
const LEGACY_GROUPS = ['layout', 'sh', 'ca'];

/** 语义分片文件 → 组名 */
const SEMANTIC_FILE_GROUP = {
  'color.json': 'color',
  'typography.json': 'text',
  'shape.json': 'radius',
  'elevation.json': 'elevation',
  'spacing.json': 'space',
  'size.json': 'size',
  'motion.json': 'motion',
  'border.json': 'border',
  'z.json': 'z',
};

/** 主题分片类别 → 语义组名 */
export const SHARD_CATEGORY_GROUP = {
  color: 'color',
  typography: 'text',
  shape: 'radius',
  elevation: 'elevation',
  spacing: 'space',
  size: 'size',
};
export const SHARD_CATEGORIES = Object.keys(SHARD_CATEGORY_GROUP);
export const MODES = ['light', 'dark'];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function flatten(node, group, prefix = [], out = new Map(), inheritedType = null) {
  const ownType = node.$type || inheritedType;
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    const next = [...prefix, key];
    if (child && typeof child === 'object' && '$value' in child) {
      out.set(next.join('.'), {
        type: child.$type || ownType,
        value: child.$value,
        description: child.$description || '',
        group,
      });
    } else if (child && typeof child === 'object') {
      flatten(child, group, next, out, ownType);
    }
  }
  return out;
}

/** L1 基础刻度 */
export function loadPrimitives() {
  const doc = readJson(PRIMITIVES_FILE);
  return flatten(doc, 'primitive');
}

/** L2 固定语义角色（不含 legacy 壳私有组） */
export function loadSemanticBase() {
  const roles = new Map();
  const legacy = new Map();
  for (const [file, group] of Object.entries(SEMANTIC_FILE_GROUP)) {
    const p = path.join(SEMANTIC_DIR, file);
    if (!fs.existsSync(p)) continue;
    const doc = readJson(p);
    flatten(doc[group], group, [group], roles);
  }
  const legacyFile = path.join(SEMANTIC_DIR, '_shell-legacy.json');
  if (fs.existsSync(legacyFile)) {
    const doc = readJson(legacyFile);
    for (const group of LEGACY_GROUPS) {
      if (doc[group]) flatten(doc[group], group, [group], legacy);
    }
  }
  const byGroup = (list, groups) => list.filter((r) => groups.includes(r.split('.')[0]));
  return {
    roles,
    themeable: byGroup([...roles.keys()], THEMEABLE_GROUPS),
    fixed: byGroup([...roles.keys()], FIXED_GROUPS),
    legacy,
  };
}

/** 主题 id 清单（含 theme.json 的目录） */
export function listThemes() {
  if (!fs.existsSync(THEMES_DIR)) return [];
  return fs
    .readdirSync(THEMES_DIR)
    .filter((d) => fs.existsSync(path.join(THEMES_DIR, d, 'theme.json')))
    .sort();
}

/** 读取单个主题包：manifest + palette + light/dark 分片（稀疏，缺失角色回退语义默认） */
export function loadThemePackage(id) {
  const themeDir = path.join(THEMES_DIR, id);
  const manifest = readJson(path.join(themeDir, 'theme.json'));
  const paletteFile = path.join(themeDir, 'palette.json');
  const palette = new Map();
  if (fs.existsSync(paletteFile)) {
    const doc = readJson(paletteFile);
    for (const [k, v] of Object.entries(doc)) {
      if (!k.startsWith('$')) palette.set(k, v);
    }
  }
  const shards = { light: new Map(), dark: new Map() };
  for (const mode of MODES) {
    for (const category of SHARD_CATEGORIES) {
      const file = path.join(themeDir, mode, `${category}.json`);
      if (!fs.existsSync(file)) continue;
      const group = SHARD_CATEGORY_GROUP[category];
      const doc = readJson(file);
      const flat = new Map();
      flatten(doc[group], group, [group], flat);
      for (const [role, entry] of flat) shards[mode].set(role, entry.value);
    }
  }
  return { id, manifest, palette, shards };
}

function resolveRaw(raw, ctx, seen = new Set()) {
  if (typeof raw === 'string' && /^\{[^}]+\}$/.test(raw.trim())) {
    const key = raw.trim().slice(1, -1);
    if (seen.has(key)) throw new Error(`主题/语义循环引用：${[...seen, key].join(' → ')}`);
    seen.add(key);
    if (key.startsWith('palette.')) {
      const paletteKey = key.slice('palette.'.length);
      if (ctx.palette.has(paletteKey)) return ctx.palette.get(paletteKey);
      throw new Error(`引用了不存在的主题色板：{${key}}`);
    }
    if (ctx.primitives.has(key)) return resolveRaw(ctx.primitives.get(key).value, ctx, seen);
    if (ctx.base.roles.has(key)) return resolveRaw(ctx.base.roles.get(key).value, ctx, seen);
    throw new Error(`引用了不存在的令牌：{${key}}`);
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const out = {};
    for (const [k, v] of Object.entries(raw)) out[k] = resolveRaw(v, ctx, seen);
    return out;
  }
  return raw;
}

/**
 * 解析单个主题×模式 context。
 * 返回 roles：Map<role, {type, raw, resolved, source}>；source 为 base / palette / shard。
 * 校验：分片只能覆盖可主题化角色；解析后角色集合严格等于 themeableRoleList()。
 */
export function resolveContext(id, mode) {
  if (!MODES.includes(mode)) throw new Error(`未知模式：${mode}（仅 light/dark）`);
  const base = loadSemanticBase();
  const primitives = loadPrimitives();
  const pkg = loadThemePackage(id);
  const ctx = { base, primitives, palette: pkg.palette };

  const merged = new Map();
  for (const role of base.themeable) {
    merged.set(role, { type: base.roles.get(role).type, raw: base.roles.get(role).value, source: 'base' });
  }
  for (const [role, raw] of pkg.shards[mode]) {
    const group = role.split('.')[0];
    if (!THEMEABLE_GROUPS.includes(group)) {
      throw new Error(`${id}·${mode}: 分片越界组 ${group}（角色 ${role}）`);
    }
    if (!merged.has(role)) throw new Error(`${id}·${mode}: 覆盖了语义层不存在的角色 ${role}`);
    merged.set(role, { type: merged.get(role).type, raw, source: 'shard' });
  }

  const roles = new Map();
  for (const [role, entry] of merged) {
    roles.set(role, { ...entry, resolved: resolveRaw(entry.raw, ctx) });
  }

  const expected = themeableRoleList();
  const got = [...roles.keys()].sort();
  const want = [...expected].sort();
  const missing = want.filter((r) => !got.includes(r));
  const extra = got.filter((r) => !want.includes(r));
  if (missing.length || extra.length) {
    throw new Error(`${id}·${mode}: 角色集合不同构（缺 ${missing.join(', ') || '无'}；多 ${extra.join(', ') || '无'}）`);
  }
  return { theme: id, mode, roles };
}

/** 全部主题 × light/dark */
export function resolveAll() {
  const out = [];
  for (const id of listThemes()) {
    for (const mode of MODES) out.push(resolveContext(id, mode));
  }
  return out;
}

/** 可主题化角色规范顺序（组序见 THEMEABLE_GROUPS） */
export function themeableRoleList() {
  return loadSemanticBase().themeable;
}

/** 解析单个原始值（别名 → primitives / palette / 同层角色；复合对象逐字段解析） */
export function resolveValue(raw, { base, primitives, palette } = {}) {
  const ctx = {
    base: base || loadSemanticBase(),
    primitives: primitives || loadPrimitives(),
    palette: palette || new Map(),
  };
  return resolveRaw(raw, ctx);
}

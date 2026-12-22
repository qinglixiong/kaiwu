#!/usr/bin/env node
/**
 * 检查主题包（A10 层内）
 * 用法：node 检查主题.mjs [--strict]
 * 规则（规则清单 R-DS-21/22）：
 *   R-DS-21 主题契约：themes/<name>/theme.json 的 name 必须与目录一致；只允许覆盖语义角色；
 *            必须覆盖核心角色集（品牌 6 + 焦点 + 控件三档 + 圆角两档 + 排版六档）；
 *            themes.css 必须与契约同步（build-themes --check）
 *   R-DS-22 主题对比度：品牌底/字、品牌字/面板底、焦点环/面板底 必须过 WCAG AA/3:1
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const strict = process.argv.includes('--strict');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const A10 = path.join(rootDir, 'design-system/A10_design_system');
const themesDir = path.join(A10, 'themes');
const errors = [];
const rows = [];

const read = (f) => JSON.parse(fs.readFileSync(path.join(A10, f), 'utf8'));
const primitives = read('tokens/primitives.json');
const semantic = read('tokens/semantic.json');
const flatten = (node, prefix = [], type = null, out = new Map()) => {
  const t = node.$type || type;
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && '$value' in v) out.set([...prefix, k].join('.'), { type: v.$type || t, value: v.$value });
    else if (v && typeof v === 'object') flatten(v, [...prefix, k], t, out);
  }
  return out;
};
const tokens = new Map([...flatten(primitives), ...flatten(semantic)]);
const resolve = (v, seen = []) => {
  if (typeof v === 'string' && /^\{[^}]+\}$/.test(v.trim())) {
    const k = v.trim().slice(1, -1);
    if (seen.includes(k)) return undefined;
    const t = tokens.get(k);
    return t ? resolve(t.value, [...seen, k]) : undefined;
  }
  return v;
};
const hexToRgb = (s) => {
  const m = String(s).trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (rgb) => {
  const c = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const REQUIRED = [
  'color.brand.bg', 'color.brand.bg-hover', 'color.brand.bg-active', 'color.brand.bg-soft', 'color.brand.text', 'color.brand.text-on',
  'color.border.focus',
  'size.control.sm', 'size.control.md', 'size.control.lg',
  'radius.control', 'radius.surface',
  'text.body', 'text.title', 'text.heading', 'text.caption', 'text.body-strong', 'text.code',
];

const themes = fs.existsSync(themesDir)
  ? fs.readdirSync(themesDir).filter((d) => fs.existsSync(path.join(themesDir, d, 'theme.json')))
  : [];
if (!themes.length) errors.push('没有任何主题包（themes/*/theme.json）');

for (const name of themes) {
  const doc = JSON.parse(fs.readFileSync(path.join(themesDir, name, 'theme.json'), 'utf8'));
  if (doc.name !== name) errors.push(`${name}: name 与目录不一致（${doc.name}）`);
  if (!/^[a-z][a-z0-9-]{1,23}$/.test(name)) errors.push(`${name}: 主题 id 须为 2-24 位小写字母/数字/连字符，描述用途而非来源`);
  const VENDOR_WORDS = ['qoder', 'vscode', 'cursor', 'github', 'ant', 'aliyun', 'vercel', 'linear', 'notion', 'figma'];
  const hit = VENDOR_WORDS.find((w) => name.includes(w));
  if (hit) errors.push(`${name}: 主题 id 不得使用外部产品名/厂商名（命中 ${hit}），来源只写进 description`);
  const walk = (node, prefix = [], out = []) => {
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith('$')) continue;
      const p = [...prefix, k];
      if (v && typeof v === 'object' && '$value' in v) out.push([p.join('.'), v.$value]);
      else if (v && typeof v === 'object') walk(v, p, out);
    }
    return out;
  };
  const overrides = new Map(walk(doc.overrides || {}));
  const darkOverrides = new Map(walk(doc.overridesDark || {}));
  const missing = REQUIRED.filter((r) => !overrides.has(r));
  if (missing.length) errors.push(`${name}: 缺核心角色 ${missing.join(', ')}`);
  for (const key of darkOverrides.keys()) {
    if (!tokens.get(key)) errors.push(`${name}: 暗色覆盖了不存在的角色 ${key}`);
    if (/^(color\.(blue|neutral|red|green|amber)|font-size|line-height|space)\./.test(key)) errors.push(`${name}: 暗色主题不得覆盖原始刻度 ${key}`);
  }
  for (const key of overrides.keys()) {
    const base = tokens.get(key);
    if (!base) errors.push(`${name}: 覆盖了语义层不存在的角色 ${key}`);
    if (/^(color\.(blue|neutral|red|green|amber)|font-size|line-height|space)\./.test(key)) errors.push(`${name}: 主题不得覆盖原始刻度 ${key}`);
  }

  const val = (k) => resolve(overrides.get(k));
  const bg = hexToRgb(val('color.brand.bg'));
  const on = hexToRgb(val('color.brand.text-on'));
  const brandText = hexToRgb(val('color.brand.text'));
  const surface = hexToRgb(val('color.bg.surface')) || hexToRgb(resolve(tokens.get('color.bg.surface')?.value));
  const focus = hexToRgb(val('color.border.focus'));
  if (bg && on) {
    const r = ratio(bg, on);
    rows.push(`${name}: 品牌底/字 ${r.toFixed(2)}:1`);
    if (r < 4.5) errors.push(`${name}: 品牌底与文字对比度 ${r.toFixed(2)} 低于 4.5`);
  }
  if (brandText && surface) {
    const r = ratio(brandText, surface);
    rows.push(`${name}: 品牌字/面板 ${r.toFixed(2)}:1`);
    if (r < 4.5) errors.push(`${name}: 品牌文字与面板对比度 ${r.toFixed(2)} 低于 4.5`);
  }
  if (focus && surface) {
    const r = ratio(focus, surface);
    rows.push(`${name}: 焦点环/面板 ${r.toFixed(2)}:1`);
    if (r < 3) errors.push(`${name}: 焦点环与面板对比度 ${r.toFixed(2)} 低于 3`);
  }

  if (darkOverrides.size) {
  const dval = (k) => resolve(darkOverrides.get(k));
  const dbg = hexToRgb(dval('color.brand.bg'));
  const don = hexToRgb(dval('color.brand.text-on'));
  const dtext = hexToRgb(dval('color.brand.text'));
  const dsurface = hexToRgb(dval('color.bg.surface'));
  const dfocus = hexToRgb(dval('color.border.focus'));
  if (dbg && don) {
    const r = ratio(dbg, don);
    rows.push(`${name}·暗: 品牌底/字 ${r.toFixed(2)}:1`);
    if (r < 4.5) errors.push(`${name}·暗: 品牌底与文字对比度 ${r.toFixed(2)} 低于 4.5`);
  }
  if (dtext && dsurface) {
    const r = ratio(dtext, dsurface);
    rows.push(`${name}·暗: 品牌字/面板 ${r.toFixed(2)}:1`);
    if (r < 4.5) errors.push(`${name}·暗: 品牌字与面板对比度 ${r.toFixed(2)} 低于 4.5`);
  }
  if (dfocus && dsurface) {
    const r = ratio(dfocus, dsurface);
    rows.push(`${name}·暗: 焦点环/面板 ${r.toFixed(2)}:1`);
    if (r < 3) errors.push(`${name}·暗: 焦点环与面板对比度 ${r.toFixed(2)} 低于 3`);
  }
  }
}

const build = spawnSync(process.execPath, [path.join(rootDir, 'delivery/I01_build/generators/themes/build.mjs'), '--check'], { encoding: 'utf8' });
if (build.status !== 0) errors.push('themes.css 与主题契约不一致（跑 build-themes.mjs）');

console.log(`主题检查：${themes.length} 个主题包（${themes.join(' / ')}）`);
rows.forEach((r) => console.log(`- ${r}`));
if (errors.length) {
  console.log(`\n不合规 ${errors.length} 项：`);
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ 契约完整、只覆语义层、对比度达标、生成物一致');
}

#!/usr/bin/env node
/** 生成主题包 CSS：themes/<name>/theme.json → tokens/generated/themes.css（[data-brand="<name>"]） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../..');
const A10 = path.join(repoRoot, 'platform/design-system/A10_design_system');
const checkOnly = process.argv.includes('--check');

const read = (f) => JSON.parse(fs.readFileSync(path.join(A10, f), 'utf8'));
const primitives = read('tokens/primitives.json');
const semantic = read('tokens/semantic.json');

const flatten = (node, prefix = [], inheritedType = null, out = new Map()) => {
  const type = node.$type || inheritedType;
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && '$value' in v) out.set([...prefix, k].join('.'), { type: v.$type || type, value: v.$value });
    else if (v && typeof v === 'object') flatten(v, [...prefix, k], type, out);
  }
  return out;
};
const tokens = new Map([...flatten(primitives), ...flatten(semantic)]);
const byCss = (p) => '--' + p.replaceAll('.', '-');

const resolve = (value, seen = []) => {
  if (typeof value === 'string' && /^\{[^}]+\}$/.test(value.trim())) {
    const key = value.trim().slice(1, -1);
    if (seen.includes(key)) throw new Error(`主题循环引用：${[...seen, key].join(' → ')}`);
    const t = tokens.get(key);
    if (!t) throw new Error(`主题引用了不存在的令牌：{${key}}`);
    return resolve(t.value, [...seen, key]);
  }
  return value;
};

const cssValue = (type, raw) => {
  const v = resolve(raw);
  if (type === 'typography') {
    const g = (k) => resolve(v[k]);
    return `${g('fontWeight')} ${g('fontSize')}/${g('lineHeight')} ${g('fontFamily')}`;
  }
  if (Array.isArray(v)) return `cubic-bezier(${v.join(',')})`;
  if (v && typeof v === 'object') {
    if (type === 'duration') return `${v.value}${v.unit}`;
    if (type === 'shadow') return `${v.offsetX} ${v.offsetY} ${v.blur} ${v.spread} ${v.color}`;
  }
  return String(v);
};

const themesDir = path.join(A10, 'themes');
const themes = fs.existsSync(themesDir)
  ? fs.readdirSync(themesDir).filter((d) => fs.existsSync(path.join(themesDir, d, 'theme.json'))).sort()
  : [];
if (!themes.length) { console.log('没有主题包（themes/*/theme.json），跳过'); process.exit(0); }

const blocks = [];
const report = [];
for (const name of themes) {
  const doc = JSON.parse(fs.readFileSync(path.join(themesDir, name, 'theme.json'), 'utf8'));
  if (doc.name !== name) throw new Error(`主题目录与 name 不一致：${name} / ${doc.name}`);
  const walk = (node, prefix = [], out = []) => {
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith('$')) continue;
      const p = [...prefix, k];
      if (v && typeof v === 'object' && '$value' in v) out.push([p.join('.'), v.$value]);
      else if (v && typeof v === 'object') walk(v, p, out);
    }
    return out;
  };
  const buildBlock = (overrides, selector) => {
    const lines = [];
    for (const [p, value] of overrides) {
      const base = tokens.get(p);
      if (!base) throw new Error(`${name}: 覆盖了语义层不存在的角色 ${p}`);
      if (p.startsWith('color.blue') || p.startsWith('space.') || p.startsWith('font-size.')) throw new Error(`${name}: 主题只能覆语义角色，不能碰原始刻度 ${p}`);
      lines.push(`  ${byCss(p)}: ${cssValue(base.type, value)};`);
    }
    return `${selector} {\n${lines.join('\n')}\n}`;
  };
  const overrides = walk(doc.overrides || {});
  blocks.push(`/* 主题包：${name} —— ${doc.description || ''} */\n${buildBlock(overrides, `[data-brand="${name}"]`)}`);
  const dark = walk(doc.overridesDark || {});
  if (dark.length) blocks.push(`/* 主题包：${name} · 暗色 */\n${buildBlock(dark, `[data-brand="${name}"][data-theme="dark"]`)}`);
  report.push(`${name}（${overrides.length}${dark.length ? ' + 暗色 ' + dark.length : ''} 个角色）`);
}

const css = `/* 自动生成：node delivery/I01_build/generators/themes/build.mjs，请勿手改 */\n${blocks.join('\n\n')}\n`;
const outFile = path.join(A10, 'tokens/generated/themes.css');

if (checkOnly) {
  const cur = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (cur !== css) { console.log('✗ themes.css 与主题契约不一致，请重跑 build-themes.mjs'); process.exit(1); }
  console.log(`✓ 主题包一致：${report.join(' / ')}`);
} else {
  fs.writeFileSync(outFile, css);
  console.log(`✓ 已生成 themes.css：${report.join(' / ')}`);
}

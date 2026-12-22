#!/usr/bin/env node
/** 对比度门禁：按 tokens/contrast.json 计算前景/背景比值，亮色与暗色各算一遍（WCAG 2.2 AA）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const A10 = path.join(root, 'design-system/A10_design_system');
const manifest = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/generated/manifest.json'), 'utf8'));
const spec = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/contrast.json'), 'utf8'));

/* 从六份外观契约里派生配对：同一状态/色调里同时出现的底色与文字色，必须满足正文级对比 */
const derived = [];
const compDir = path.join(A10, 'components');
for (const name of fs.existsSync(compDir) ? fs.readdirSync(compDir) : []) {
  const base = path.join(compDir, name, 'default');
  const ap = path.join(base, 'appearance.json');
  if (!fs.existsSync(ap)) continue;
  const c = JSON.parse(fs.readFileSync(ap, 'utf8'));
  const scan = (label, obj) => {
    if (!obj || typeof obj !== 'object') return;
    // WCAG 2.2 1.4.3 例外：禁用态不属于必须达标的文本，跳过但仍要求可辨识（由设计规范约束）
    if (/disabled/.test(label)) return;
    const bg = Object.entries(obj).find(([k]) => /\.bg$|^bg$/.test(k));
    const fg = Object.entries(obj).find(([k]) => /\.fg$|^fg$|\.text$|^text$/.test(k));
    if (!bg || !fg) return;
    const toVar = (v) => (typeof v === 'string' && v.startsWith('var(--') ? v.slice(4, -1) : null);
    const b = toVar(bg[1]);
    const f = toVar(fg[1]);
    if (b && f) derived.push({ name: `${name}·${label}`, bg: b, fg: f, min: 4.5 });
  };
  for (const [k, v] of Object.entries(c.states)) scan(`状态 ${k}`, v);
  for (const [k, v] of Object.entries(c.tone || {})) scan(`色调 ${k}`, v);
}
const seen = new Set(spec.pairs.map((p) => `${p.bg}|${p.fg}`));
const allPairs = [...spec.pairs, ...derived.filter((p) => !seen.has(`${p.bg}|${p.fg}`))];

const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : null);
const light = new Map(manifest.tokens.map((t) => [t.name, hex(t.value)]));
const dark = new Map(light);
for (const t of manifest.dark) if (hex(t.value)) dark.set(t.name, t.value);

const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

let fail = 0;
const rows = [];
for (const [theme, map] of [['亮色', light], ['暗色', dark]]) {
  for (const p of allPairs) {
    const fg = map.get(p.fg);
    const bg = map.get(p.bg);
    if (!fg || !bg) { rows.push(`${theme}｜${p.name}：令牌缺失（${p.fg} / ${p.bg}）`); fail++; continue; }
    const r = ratio(fg, bg);
    if (r + 1e-9 < p.min) { rows.push(`${theme}｜${p.name}：${r.toFixed(2)} < ${p.min}`); fail++; }
  }
}
/* 主题覆盖后同样要过：把主题里的覆盖值叠到亮色基线上再算一遍 */
const themeDir = path.join(A10, 'themes');
const themeResults = [];
if (fs.existsSync(themeDir)) {
  for (const name of fs.readdirSync(themeDir)) {
    const file = path.join(themeDir, name, 'theme.css');
    if (!fs.existsSync(file)) continue;
    const overrides = new Map();
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) overrides.set(m[1], m[2].toLowerCase());
    const merged = new Map([...light, ...overrides]);
    let bad = 0;
    for (const p of allPairs) {
      const fg = merged.get(p.fg);
      const bg = merged.get(p.bg);
      if (!fg || !bg) continue;
      const r = ratio(fg, bg);
      if (r + 1e-9 < p.min) { rows.push(`主题 ${name}｜${p.name}：${r.toFixed(2)} < ${p.min}`); fail++; bad++; }
    }
    themeResults.push(`${name}（覆盖 ${overrides.size} 个令牌，${bad ? bad + ' 项不达标' : '全达标'}）`);
  }
}
const total = allPairs.length * 2 + themeResults.length * 0;
if (fail) {
  console.log(`✗ 对比度不达标 ${fail} 处 / 共 ${total} 项`);
  for (const r of rows) console.log('  - ' + r);
  process.exit(1);
}
console.log(`✓ 对比度全部达标：${total} 项（亮/暗各 ${allPairs.length} 项${themeResults.length ? '；主题 ' + themeResults.join('、') : ''}）`);

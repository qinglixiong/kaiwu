#!/usr/bin/env node
/** 对比度门禁：按 tokens/contrast.json 计算前景/背景比值，亮色与暗色各算一遍（WCAG 2.2 AA）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const A10 = path.join(root, 'A_client/A10_design_system');
const manifest = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/generated/manifest.json'), 'utf8'));
const spec = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/contrast.json'), 'utf8'));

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
  for (const p of spec.pairs) {
    const fg = map.get(p.fg);
    const bg = map.get(p.bg);
    if (!fg || !bg) { rows.push(`${theme}｜${p.name}：令牌缺失（${p.fg} / ${p.bg}）`); fail++; continue; }
    const r = ratio(fg, bg);
    if (r + 1e-9 < p.min) { rows.push(`${theme}｜${p.name}：${r.toFixed(2)} < ${p.min}`); fail++; }
  }
}
const total = spec.pairs.length * 2;
if (fail) {
  console.log(`✗ 对比度不达标 ${fail} 处 / 共 ${total} 项`);
  for (const r of rows) console.log('  - ' + r);
  process.exit(1);
}
console.log(`✓ 对比度全部达标：${total} 项（亮/暗各 ${spec.pairs.length} 项）`);

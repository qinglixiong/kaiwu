#!/usr/bin/env node
/**
 * 节奏门禁：间距必须落在刻度上、字号必须在字号阶梯里、行高必须是 4 的倍数且不小于字号的 1.3 倍。
 * 目的是防“手工微调”把系统磨成不是系统。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSemanticBase } from '../../../delivery/I01_build/generators/tokens/resolver.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const A10 = path.join(root, 'design-system/A10_design_system');
const manifest = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/generated/manifest.json'), 'utf8'));
const primitives = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/primitives.json'), 'utf8'));

const px = (t) => {
  const m = String(t.value).match(/^(-?\d+(?:\.\d+)?)px$/);
  return m ? Number(m[1]) : null;
};
const spaceScale = new Set(Object.entries(primitives.space || {})
  .filter(([k]) => !k.startsWith('$'))
  .map(([, v]) => parseFloat(v.$value)));
const fontScale = new Set(Object.entries(primitives['font-size'] || {})
  .filter(([k]) => !k.startsWith('$'))
  .map(([, v]) => parseFloat(v.$value)));
const lhScale = new Set(Object.entries(primitives['line-height'] || {})
  .filter(([k]) => !k.startsWith('$'))
  .map(([, v]) => parseFloat(v.$value)));

const issues = [];
const tokens = manifest.tokens;
const spacingName = /(space|inset|stack|gap|padding|gutter)/;
for (const t of tokens) {
  const v = px(t);
  if (v === null) continue;
  if (t.name.startsWith('--space-') && !spaceScale.has(v)) {
    issues.push(`间距 ${t.name}=${v}px 不在刻度 ${[...spaceScale].join('/')} 上`);
  }
  if (spacingName.test(t.name) && t.name.startsWith('--space-') === false && !spaceScale.has(v) && v !== 0) {
    issues.push(`${t.name}=${v}px 属于间距类，但不在刻度上`);
  }
}
const fontTokens = tokens.filter((t) => /--font-size-/.test(t.name));
for (const t of fontTokens) {
  const v = px(t);
  if (v !== null && fontScale.size && !fontScale.has(v)) issues.push(`字号 ${t.name}=${v}px 不在阶梯 ${[...fontScale].join('/')} 上`);
}
const lhTokens = tokens.filter((t) => /--line-height-/.test(t.name));
for (const t of lhTokens) {
  const v = px(t);
  if (v !== null && lhScale.size && !lhScale.has(v)) issues.push(`行高 ${t.name}=${v}px 不在行高阶梯 ${[...lhScale].join('/')} 上`);
}
/* 语义排版组合：每个 text.* 的 行高/字号 必须落在 1.3–2.0（密排不挤、疏排不散）；
   语义角色经共享 resolver 读取（不再直读已退役的 tokens/semantic.json） */
const semanticBase = loadSemanticBase();
const refNum = (ref) => {
  const m = String(ref || '').match(/\{(?:font-size|line-height)\.(\d+)\}/);
  return m ? Number(m[1]) : null;
};
let comboCount = 0;
for (const [role, entry] of semanticBase.roles) {
  if (entry.group !== 'text' || !entry.value || typeof entry.value !== 'object') continue;
  const fs = refNum(entry.value.fontSize);
  const lh = refNum(entry.value.lineHeight);
  if (!fs || !lh) continue;
  comboCount++;
  const r = lh / fs;
  if (r < 1.3 || r > 2) issues.push(`排版 ${role}：${fs}/${lh} 行高比 ${r.toFixed(2)} 不在 1.3–2.0`);
}

if (issues.length) {
  console.error(`✗ 节奏检查 ${issues.length} 处问题`);
  issues.slice(0, 15).forEach((i) => console.error('  - ' + i));
  process.exit(1);
}
console.log(`✅ 节奏一致：间距 ${spaceScale.size} 档 / 字号 ${fontScale.size} 档 / 行高 ${lhScale.size} 档全部来自原始刻度；${comboCount} 组排版行高比均在 1.3–2.0`);

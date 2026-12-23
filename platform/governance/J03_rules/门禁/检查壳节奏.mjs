#!/usr/bin/env node
/**
 * 壳槽位节奏门禁（R-CN-15）：验收台外壳是手写结构层，但它的槽位度量不许手写裸值。
 * 同类槽位（组头/组内入口/树节点/底栏）必须共用 :root --cr-* 槽位变量；槽位变量必须指向 A10 令牌，
 * 壳契约几何变量（--cr-topbar-height 等）数值由壳自持、允许字面 px。
 * 间距/字号/行高只许 var() 或 0/auto 等关键字——加新组自动同度量，结构不靠自觉。
 * 依据：A10/guidelines/间距.md S-01（刻度封闭）S-02（同类同档）；侧栏分组头即槽位行，组间与组内同节奏。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const shellCss = path.join(root, 'delivery/I01_build/generators/derived-project/shell/shell.css');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'design-system/A10_design_system/tokens/generated/manifest.json'), 'utf8'));
const tokenNames = new Set(manifest.tokens.map((t) => t.name));
const valueOf = (name, depth = 0) => {
  if (depth > 6) return null;
  const t = manifest.tokens.find((x) => x.name === name);
  if (!t) return null;
  const m = String(t.value).match(/^(-?\d+(?:\.\d+)?)px$/);
  if (m) return Number(m[1]);
  const r = String(t.value).match(/var\((--[a-z0-9-]+)/);
  return r ? valueOf(r[1], depth + 1) : null;
};

/* 壳契约几何变量：数值由壳自持（镜像 geometry/app-shell/contract.json bindings），允许字面 px；
   其余 --cr-* 为槽位变量，必须指向 A10 令牌。 */
const GEOMETRY_VARS = new Set([
  '--cr-topbar-height', '--cr-sidebar-width', '--cr-content-max', '--cr-page-padding',
  '--cr-breakpoint-md', '--cr-breakpoint-lg',
]);

const css = fs.readFileSync(shellCss, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const issues = [];

/* 1) 槽位变量必须指向真实 A10 令牌；壳几何变量允许字面 px */
const slotDefs = [...css.matchAll(/(--cr-[a-z-]*)\s*:\s*([^;]+);/g)];
if (!slotDefs.length) issues.push('shell.css 缺 :root --cr-* 槽位变量块');
for (const [, name, val] of slotDefs) {
  if (GEOMETRY_VARS.has(name) || name.startsWith('--cr-console-')) continue;
  const m = val.match(/var\((--[a-z0-9-]+)/);
  if (!m) { issues.push(`槽位变量 ${name} 未指向令牌：${val.trim()}`); continue; }
  if (!m[1].startsWith('--cr-') && !tokenNames.has(m[1])) issues.push(`槽位变量 ${name} 指向不存在的令牌 ${m[1]}`);
}

/* 2) 度量声明不许裸 px（var fallback 内的 px 不算） */
const METRIC = /^(padding|margin|gap|row-gap|column-gap|font|font-size|line-height|min-block-size)(-[a-z]+)*$/;
const stripVars = (v) => v.replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, 'var()');
for (const [, prop, raw] of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)[;{}]/g)) {
  if (!METRIC.test(prop)) continue;
  const v = stripVars(raw);
  const px = v.match(/-?\d+(?:\.\d+)?px/g);
  if (px) issues.push(`shell.css ${prop} 写裸 px（${px.join(',')}）：槽位度量只许 var(令牌) 或 0/auto`);
}

/* 3) 侧栏同节奏：分组头本身是槽位行，组间与组内同变量、不额外加距（否则每加一组漂一次） */
if (!/\.rail__groups\s*\{[^}]*gap:\s*var\(--cr-gap\)/.test(css)) issues.push('侧栏组间节奏未与槽位同变量（.rail__groups gap）');
if (!/\.rgroup\s*\{[^}]*padding-block-end:\s*0/.test(css)) issues.push('分组存在额外 padding-block-end，破坏同节奏');
if (!/\.rgroup__body\s*\{[^}]*gap:\s*var\(--cr-gap\)/.test(css)) issues.push('组内节奏未与槽位同变量');
if (/\.cat--b\s*\{[^}]*background/.test(css)) issues.push('类别标记带底色，与纯语义色文字形态不一致');

if (issues.length) {
  console.error('壳槽位节奏门禁未通过：');
  for (const i of issues) console.error(' ✗ ' + i);
  process.exit(1);
}
console.log(`✓ R-CN-15 壳槽位节奏：${slotDefs.length} 个 --cr-* 变量（槽位变量全部指向 A10 令牌），度量无裸 px，组间与组内同节奏`);

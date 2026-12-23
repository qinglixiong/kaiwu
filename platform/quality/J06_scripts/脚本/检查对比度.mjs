#!/usr/bin/env node
/**
 * 对比度门禁：经共享 resolver 解析全部 context（<theme>-<light|dark>），
 * 按 tokens/contrast.json 全部配对计算前景/背景比值（WCAG 2.2 AA），含 shell 侧栏配对。
 * 任一 context 任一配对不达标即退出码 1。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAll } from '../../../delivery/I01_build/generators/tokens/resolver.mjs';
import { parseColor, composite, contrastRatio } from '../../../delivery/I01_build/generators/tokens/contrast.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const A10 = path.join(root, 'design-system/A10_design_system');
const spec = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/contrast.json'), 'utf8'));

const cssVar = (role) => '--' + role.replaceAll('.', '-');

let fail = 0;
const rows = [];
const minByContext = new Map();

const contexts = resolveAll();
for (const ctx of contexts) {
  const byVar = new Map([...ctx.roles.keys()].map((role) => [cssVar(role), role]));
  let min = Infinity;
  for (const pair of spec.pairs) {
    const fgRole = byVar.get(pair.fg);
    const bgRole = byVar.get(pair.bg);
    if (!fgRole || !bgRole) {
      rows.push(`${ctx.theme}·${ctx.mode}｜${pair.name}：令牌缺失（${pair.fg} / ${pair.bg}）`);
      fail++;
      continue;
    }
    const fg = parseColor(ctx.roles.get(fgRole).resolved);
    let bg = parseColor(ctx.roles.get(bgRole).resolved);
    if (!fg || !bg) {
      rows.push(`${ctx.theme}·${ctx.mode}｜${pair.name}：颜色无法解析`);
      fail++;
      continue;
    }
    if (bgRole.endsWith('.sidebar-hover')) {
      const underlay = parseColor(ctx.roles.get('color.shell.sidebar-bg').resolved);
      if (underlay) bg = composite(underlay, bg);
    }
    const r = contrastRatio(fg, bg);
    if (r < min) min = r;
    if (r + 1e-9 < pair.min) {
      rows.push(`${ctx.theme}·${ctx.mode}｜${pair.name}：${r.toFixed(2)} < ${pair.min}`);
      fail++;
    }
  }
  minByContext.set(`${ctx.theme}-${ctx.mode}`, min);
}

const total = contexts.length * spec.pairs.length;
if (fail) {
  console.log(`✗ 对比度不达标 ${fail} 处 / 共 ${total} 项`);
  for (const r of rows) console.log('  - ' + r);
  process.exit(1);
}
const mins = [...minByContext.entries()].map(([k, v]) => `${k} ${v.toFixed(2)}:1`);
console.log(`✓ 对比度全部达标：${total} 项（${contexts.length} 个 context × ${spec.pairs.length} 配对）`);
console.log(`  各 context 最低比值：${mins.join('、')}`);

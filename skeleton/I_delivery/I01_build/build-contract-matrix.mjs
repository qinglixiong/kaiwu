#!/usr/bin/env node
/** 把六份外观契约渲染成可视化矩阵（状态 / 尺寸 / 色调），令牌解析成真实值。用法：node build-contract-matrix.mjs [--check] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // 仓库根：预览产物统一放 preview/
const A10 = path.join(root, 'skeleton/A_client/A10_design_system');
const outFile = path.join(root, 'preview/views/组件契约矩阵.html');
const checkOnly = process.argv.includes('--check');

/* 解析 tokens.css：--name: value; 然后递归解析 var() */
const css = fs.readFileSync(path.join(A10, 'tokens/generated/tokens.css'), 'utf8');
const themesCss = fs.readFileSync(path.join(A10, 'tokens/generated/themes.css'), 'utf8');
const map = new Map();
for (const m of css.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) map.set(m[1], m[2].trim());
const resolve = (v, depth = 0) => {
  if (typeof v !== 'string' || depth > 8) return v;
  return v.replace(/var\(--([\w-]+)(?:,\s*([^)]*))?\)/g, (_, n, fb) => {
    const hit = map.get(n);
    return hit ? resolve(hit, depth + 1) : (fb || '');
  });
};
const isColor = (v) => /^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\(/i.test(v);

const components = ['button', 'input', 'select', 'table', 'dialog', 'tag'];
const block = (rowPairs, title) => `
    <h3>${title}</h3>
    <table><thead><tr><th>项</th><th>值</th><th>实物</th></tr></thead><tbody>
      ${rowPairs.map(([k, v]) => {
        const val = resolve(String(v)).replace(/(\d+)px（\1px）/g, '$1px');
        const hit = val.match(/#[0-9a-fA-F]{3,8}/);
        const sw = hit ? `<span class="sw" style="background:${hit[0]}"></span>` : '';
        return `<tr><td class="k">${k}</td><td class="v">${val}</td><td class="s">${sw}</td></tr>`;
      }).join('')}
    </tbody></table>`;

const body = components.map((name) => {
  const base = path.join(A10, 'components', name, 'default');
  const c = JSON.parse(fs.readFileSync(path.join(base, 'appearance.json'), 'utf8'));
  const states = Object.entries(c.states).map(([s, o]) => [s, typeof o === 'string' ? o : Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(' · ')]);
  const sizes = Object.entries(c.sizes).map(([s, o]) => [s, typeof o === 'string' ? o : Object.entries(o).map(([k, v]) => `${k}=${v}（${resolve(v)}）`).join(' · ')]);
  const tone = Object.entries(c.tone || {}).map(([t, o]) => [t, Object.entries(o).map(([k, v]) => `${k}=${v}`).join(' · ')]);
  return `<section>
    <h2>${name}<span class="meta">解剖：${c.anatomy.join(' / ')} · 令牌 ${c.tokens.length} 个</span></h2>
    ${block(states, '八态（含 not-applicable）')}
    ${block(sizes, '五档尺寸')}
    ${tone.length ? block(tone, '色调') : ''}
    ${block(Object.entries(c.layout).map(([k, v]) => [k, v]), '布局（对齐 / 圆角 / 字体 / 动效）')}
  </section>`;
}).join('\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN" data-brand="cockpit"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>组件契约矩阵</title>
<style>
${themesCss}
  :root{--line:#e3e7ee;--muted:#5b6675;--fg:#14181f}
  *{box-sizing:border-box}
  body{margin:0;padding:32px 40px;font:13px/1.6 -apple-system,"PingFang SC",sans-serif;color:var(--fg);background:#fff}
  h1{font-size:24px;margin:0 0 6px}
  .lead{color:var(--muted);margin:0 0 26px}
  section{margin:0 0 30px;page-break-inside:avoid}
  h2{font-size:16px;margin:0 0 10px;padding-bottom:6px;border-bottom:2px solid #175fd3}
  h2 .meta{font-size:12px;font-weight:400;color:var(--muted);margin-left:10px}
  h3{font-size:12px;color:var(--muted);margin:14px 0 6px;font-weight:600}
  table{width:100%;border-collapse:collapse;margin:0 0 4px}
  th{font-size:11px;text-align:left;color:var(--muted);font-weight:600;border-bottom:1px solid var(--line);padding:4px 6px}
  td{border-bottom:1px solid #f1f3f7;padding:5px 6px;vertical-align:top}
  td.k{width:120px;color:#3d4654;white-space:nowrap}
  td.v{font-family:ui-monospace,Menlo,monospace;font-size:11px;color:#2b3340;word-break:break-all}
  td.s{width:64px}
  .sw{display:inline-block;width:40px;height:16px;border:1px solid rgba(0,0,0,.12);border-radius:3px}
@media (max-width:640px){body{padding:18px 14px}h1{font-size:20px}}
</style></head><body>
<h1>组件契约矩阵</h1>
<p class="lead">由六份 appearance.json 生成，令牌已解析成真实值。这张表就是“组件长什么样”的完整答案；数字不在这里改，改契约或令牌源后重跑。</p>
${body}
</body></html>
`;

if (checkOnly) {
  const now = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (now !== html) { console.error('✗ 组件契约矩阵与契约不一致，请重跑 build-contract-matrix.mjs'); process.exit(1); }
  console.log('✓ 组件契约矩阵与契约一致：6 个组件');
} else {
  fs.writeFileSync(outFile, html);
  console.log('✓ 已生成 preview/组件契约矩阵.html（6 个组件）');
}

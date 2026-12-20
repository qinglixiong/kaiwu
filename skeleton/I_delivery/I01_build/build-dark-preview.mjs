#!/usr/bin/env node
/** 生成暗色预览页（暗色令牌 + 组件样式全部内联），供视觉回归与人工查看。用法：node build-dark-preview.mjs [--check] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const A10 = path.join(repoRoot, 'skeleton/A_client/A10_design_system');
const outFile = path.join(repoRoot, 'preview/views/暗色预览.html');
const checkOnly = process.argv.includes('--check');

/* 把暗色覆盖解析成具体值：语义令牌里 {$value: {color...}} → 从 manifest 亮色值替换 */
const manifest = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/generated/manifest.json'), 'utf8'));
const dark = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/semantic.dark.json'), 'utf8'));
const prim = JSON.parse(fs.readFileSync(path.join(A10, 'tokens/primitives.json'), 'utf8'));
const primValue = (ref) => {
  const m = String(ref).match(/^\{([\w.-]+)\}$/);
  if (!m) return ref;
  const parts = m[1].split('.');
  let node = prim;
  for (const p of parts) node = node?.[p];
  return node?.$value || ref;
};
const typeByName = new Map((manifest.tokens || []).map((t) => [t.name, t.type]));
const fmtValue = (name, v) => {
  const type = typeByName.get(`--${name}`);
  if (Array.isArray(v)) return `cubic-bezier(${v.join(',')})`;
  if (v && typeof v === 'object') {
    if (type === 'duration') return `${v.value}${v.unit}`;
    if (type === 'shadow') return `${v.offsetX} ${v.offsetY} ${v.blur} ${v.spread} ${v.color}`;
    return JSON.stringify(v);
  }
  return String(v);
};
const flat = (obj, prefix = '') => {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && '$value' in v) {
      const val = typeof v.$value === 'string' && v.$value.startsWith('{') ? primValue(v.$value) : v.$value;
      out[prefix + k] = fmtValue(prefix + k, val);
    } else if (v && typeof v === 'object') Object.assign(out, flat(v, prefix + k + '-'));
  }
  return out;
};
const overrides = flat(dark);
const tokenCss = fs.readFileSync(path.join(A10, 'tokens/generated/tokens.css'), 'utf8');
const themeCss = fs.readFileSync(path.join(A10, 'tokens/generated/themes.css'), 'utf8');
const looks = ['button', 'input', 'select', 'tag', 'table', 'dialog']
  .map((n) => fs.readFileSync(path.join(A10, 'components', n, 'default/look.css'), 'utf8')).join('\n');

const darkVars = Object.entries(overrides).map(([k, v]) => `  --${k}: ${v};`).join('\n');

const html = `<!DOCTYPE html>
<html lang="zh-CN" data-brand="cockpit" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>暗色预览</title>
<style>
${tokenCss}
:root{
${darkVars}
  color-scheme: dark;
}
${themeCss}
${looks}
body{margin:0;padding:32px 40px;background:var(--color-bg-page);color:var(--color-text-primary);font-family:var(--font-family-sans)}
h1{font:var(--text-heading);margin:0 0 4px}
.lead{color:var(--color-text-tertiary);margin:0 0 24px;font:var(--text-caption)}
h2{font:var(--text-title);margin:28px 0 10px;color:var(--color-text-primary)}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:0 0 12px}
.card{background:var(--color-bg-surface);border:1px solid var(--color-border-subtle);border-radius:var(--radius-panel);padding:16px}
@media (max-width:640px){body{padding:18px 14px}}
</style></head><body>
<h1>暗色预览</h1>
<p class="lead">同一批组件在暗色令牌下的样子。改暗色令牌后此页会跟着变，视觉回归会拦住意外变化。</p>

<h2>按钮（三档 · 五色）</h2>
<div class="row">
  <button class="button" data-size="sm">小按钮</button>
  <button class="button">默认</button>
  <button class="button" data-size="lg">大按钮</button>
  <button class="button" data-tone="danger">删除</button>
  <button class="button" data-tone="success">通过</button>
  <button class="button" data-tone="warning">注意</button>
  <button class="button" data-tone="info">说明</button>
  <button class="button" disabled>禁用</button>
</div>

<h2>表单</h2>
<div class="card" style="display:grid;gap:12px;max-width:420px">
  <label class="input"><input class="input__field" placeholder="请输入名称"></label>
  <label class="input"><input class="input__field" value="只读示例" readonly></label>
  <div class="select" role="combobox" tabindex="0" aria-haspopup="listbox" aria-expanded="false" data-state="default" aria-label="请选择">
    <span class="select__field"><span class="select__value">请选择</span></span>
    <div class="select__menu" role="listbox" hidden></div>
  </div>
</div>

<h2>标签</h2>
<div class="row">
  <span class="tag">默认</span><span class="tag" data-tone="brand">品牌</span>
  <span class="tag" data-tone="success">成功</span><span class="tag" data-tone="warning">提醒</span>
  <span class="tag" data-tone="danger">错误</span>
</div>

<h2>表格</h2>
<div class="card" style="padding:0;overflow:hidden">
<table class="table"><thead><tr><th>名称</th><th>状态</th><th>金额</th></tr></thead>
<tbody>
<tr><td>文档 001</td><td>已完成</td><td>1,280.00</td></tr>
<tr aria-selected="true"><td>文档 002</td><td>进行中</td><td>860.00</td></tr>
<tr><td>文档 003</td><td>待审核</td><td>2,400.00</td></tr>
</tbody></table>
</div>

<h2>弹窗</h2>
<div class="dialog" style="margin-bottom:24px">
  <div class="dialog__overlay"></div>
  <div class="dialog__surface">
    <div class="dialog__title">确认删除</div>
    <div class="dialog__body">删除后不可恢复，确定继续吗？</div>
    <div class="dialog__footer"><button class="button" data-tone="info">取消</button><button class="button" data-tone="danger">删除</button></div>
    <button class="dialog__close" type="button" aria-label="关闭"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
  </div>
</div>
</body></html>
`;
if (checkOnly) {
  const now = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (now !== html) { console.error('✗ 暗色预览页与暗色令牌不一致，请重跑 build-dark-preview.mjs'); process.exit(1); }
  console.log('✓ 暗色预览页与暗色令牌一致');
} else {
  fs.writeFileSync(outFile, html);
  console.log(`✓ 已生成 preview/views/暗色预览.html（覆盖 ${Object.keys(overrides).length} 个暗色令牌）`);
}

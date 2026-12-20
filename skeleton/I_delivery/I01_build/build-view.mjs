#!/usr/bin/env node
/** 生成 A01 视图层产物：shells/*.html、docs/视图契约对照表.md、dist/view-contracts.json、preview/视图层预览.html */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const A01 = path.join(repoRoot, 'skeleton/A_client/A01_view');
const A10 = path.join(repoRoot, 'skeleton/A_client/A10_design_system');
const checkOnly = process.argv.includes('--check');

const contracts = JSON.parse(fs.readFileSync(path.join(A01, 'contracts/components.json'), 'utf8'));
const tokensCss = fs.readFileSync(path.join(A10, 'tokens/generated/tokens.css'), 'utf8');
const themesCss = fs.readFileSync(path.join(A10, 'tokens/generated/themes.css'), 'utf8');
const looks = ['button', 'input', 'select', 'tag', 'table', 'dialog']
  .map((n) => fs.readFileSync(path.join(A10, 'components', n, 'default/look.css'), 'utf8')).join('\n');
const icon = (name) => fs.readFileSync(path.join(A10, `icons/svg/${name}.svg`), 'utf8').replace('<svg', '<svg width="16" height="16" aria-hidden="true"');

const samples = {
  button: { icon: icon('check'), label: '保存' },
  input: { id: 'email', label: '邮箱', hint: '用于接收通知' },
  select: { id: 'city', label: '城市', value: '遵义' },
  tag: { label: '已归档', icon: icon('close') },
  table: { caption: '订单列表', column: '订单号', cell: 'SO-2026-001' },
  dialog: { id: 'confirm', title: '确认删除', body: '删除后不可恢复。', actions: '<button class="button" type="button">取消</button>', icon: icon('close') },
};

const fill = (tpl, data) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => data[k] ?? '');

const shellsDir = path.join(A01, 'shells');
fs.mkdirSync(shellsDir, { recursive: true });

const outputs = new Map();
for (const [name, c] of Object.entries(contracts.components)) {
  outputs.set(path.join(shellsDir, `${name}.html`), fill(c.markup, samples[name] || {}) + '\n');
}

const md = [
  '<!-- 自动生成：node I_delivery/I01_build/build-view.mjs，请勿手改 -->',
  '# 视图契约对照表',
  '',
  `共 ${Object.keys(contracts.components).length} 个组件。外观在 A10，行为在 A02，本层只定结构、语义与槽位。`,
  '',
  '| 组件 | 根元素 | 角色 | 槽位 | 消费意图 | 关键约束 |',
  '|---|---|---|---|---|---|',
  ...Object.entries(contracts.components).map(([n, c]) => `| ${n} | \`<${c.element}>\` | ${c.role || '—'} | ${c.slots.join(' / ')} | ${c.intents.join(' / ')} | ${c.constraints[0]} |`),
  '',
].join('\n');
outputs.set(path.join(A01, 'docs/视图契约对照表.md'), md);

outputs.set(path.join(A01, 'dist/view-contracts.json'), JSON.stringify({
  generatedAt: 'build',
  components: Object.entries(contracts.components).map(([n, c]) => ({ component: n, ...c })),
}, null, 2) + '\n');

const sections = Object.entries(contracts.components).map(([n, c]) => {
  const html = fill(c.markup, samples[n] || {});
  return `<section class="block"><h2>${n} <span class="chip">${c.element}${c.role ? ' · ' + c.role : ''}</span></h2>${html}<details><summary>语义与约束</summary><ul>${c.constraints.map((x) => `<li>${x}</li>`).join('')}</ul><p class="mono">意图：${c.intents.join(' / ')}</p></details></section>`;
}).join('\n');

const page = `<!DOCTYPE html>
<html lang="zh-CN" data-brand="cockpit"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>A01 视图层预览</title>
<style>
${tokensCss}
${themesCss}
${looks}
body{margin:0;padding:32px 40px;background:var(--color-bg-page);color:var(--color-text-primary);font-family:var(--font-family-sans)}
h1{font:var(--text-heading);margin:0 0 4px}
.lead{color:var(--color-text-tertiary);margin:0 0 24px;font:var(--text-caption)}
.block{border:1px solid var(--color-border-subtle);border-radius:var(--radius-panel);padding:20px;margin:0 0 16px;background:var(--color-bg-surface)}
h2{font:var(--text-title);margin:0 0 14px;display:flex;gap:8px;align-items:center}
.chip{font:var(--text-caption);color:var(--color-text-tertiary);border:1px solid var(--color-border-hairline);border-radius:var(--radius-pill);padding:2px 8px}
.mono{font-family:var(--font-family-mono);font-size:12px;color:var(--color-text-secondary)}
details{margin-top:12px;color:var(--color-text-secondary)}
@media (max-width:640px){body{padding:18px 14px}}
</style></head><body>
<h1>A01 视图层 · 结构预览</h1>
<p class="lead">只呈现结构与语义：外观来自 A10 令牌，键位与焦点行为来自 A02 契约。</p>
${sections}
</body></html>
`;
outputs.set(path.join(repoRoot, 'preview/views/视图层预览.html'), page);

let stale = 0;
for (const [file, content] of outputs) {
  const exists = fs.existsSync(file);
  const same = exists && fs.readFileSync(file, 'utf8') === content;
  if (checkOnly) {
    if (!same) { console.log(`✗ ${path.relative(repoRoot, file)} 与契约不一致`); stale++; }
  } else if (!same) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`更新 ${path.relative(repoRoot, file)}`);
  }
}
if (checkOnly) {
  if (stale) { console.log(`视图生成物检查失败：${stale} 个文件不一致`); process.exit(1); }
  console.log('✓ 视图生成物一致：shells、对照表、分发包、预览页');
} else {
  console.log(`✓ 已生成 ${Object.keys(contracts.components).length} 个组件外壳、对照表、分发包与预览页`);
}

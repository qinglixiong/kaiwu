#!/usr/bin/env node
/** 生成 A01 视图层产物：templates/*.html（组件结构模板 + 页面骨架）、docs/视图契约对照表.md、dist/view-contracts.json
 *  真源只有 contracts/：components.json（组件结构）+ pages.json（页面骨架）+ apg.json（APG 白名单）。
 *  本脚本不认识具体组件名：组件外观从 A10 各组件目录的 default/look.css 自动发现，样例从契约的 sample 取。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../..');
const A01 = path.join(repoRoot, 'platform/app-shell/A01_view');
const A10 = path.join(repoRoot, 'platform/design-system/A10_design_system');
const checkOnly = process.argv.includes('--check');

const contractsDir = path.join(A01, 'contracts');
const contracts = JSON.parse(fs.readFileSync(path.join(contractsDir, 'components.json'), 'utf8'));
const pagesDoc = JSON.parse(fs.readFileSync(path.join(contractsDir, 'pages.json'), 'utf8'));
const apgDoc = JSON.parse(fs.readFileSync(path.join(contractsDir, 'apg.json'), 'utf8'));
const tokensCss = fs.readFileSync(path.join(A10, 'tokens/generated/tokens.css'), 'utf8');
const themesCss = fs.readFileSync(path.join(A10, 'tokens/generated/themes.css'), 'utf8');

/* 外观：A10 里有的组件全量带上，不在这里登记名字 */
const compRoot = path.join(A10, 'components');
const designComps = fs.existsSync(compRoot) ? fs.readdirSync(compRoot).filter((d) => fs.statSync(path.join(compRoot, d)).isDirectory()) : [];
const looks = designComps
  .map((n) => path.join(compRoot, n, 'default/look.css'))
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');

const fill = (tpl, data) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (data[k] ?? ''));

/* 页面骨架：按 pages.json 生成，不写死某一页 */
const pageShell = (name, p) => {
  const skip = `  <a class="skip-link" href="#${p.skipLink.target}">${p.skipLink.label}</a>`;
  const landmarks = p.landmarks.map((l) => {
    const attrs = [`class="page__${l.slot}"`];
    if (l.tag === 'main') attrs.push(`id="${l.slot}"`);
    if (l.role) attrs.push(`role="${l.role}"`);
    if (l.label) attrs.push(`aria-label="${l.label}"`);
    const inner = l.heading ? `\n    <${l.heading}><!-- slot: title --></${l.heading}>\n    <!-- slot: main -->\n  ` : `<!-- slot: ${l.slot} -->`;
    return `  <${l.tag} ${attrs.join(' ')}>${inner}</${l.tag}>`;
  });
  /* 三态槽放进 main 内部末尾：状态是主内容的一部分，不是另一块地 */
  const states = p.states.map((s) => {
    const attrs = [`class="page__state"`, `data-state="${s.id}"`];
    if (s.role) attrs.push(`role="${s.role}"`);
    return `    <${s.tag} ${attrs.join(' ')}><!-- slot: ${s.slot} --></${s.tag}>`;
  });
  const mainAt = landmarks.findIndex((l) => l.startsWith('  <main'));
  if (mainAt >= 0) landmarks[mainAt] = landmarks[mainAt].replace(/\n  <\/main>$/, '\n' + states.join('\n') + '\n  </main>');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<!-- 自动生成：node delivery/I01_build/generators/view/build.mjs（来自 contracts/pages.json · ${name}），请勿手改 -->
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${p.title}</title></head>
<body data-page="${name}">
${skip}
${landmarks.join('\n')}
</body>
</html>
`;
};

const outputs = new Map();
const templatesDir = path.join(A01, 'templates');
fs.mkdirSync(templatesDir, { recursive: true });

for (const [name, c] of Object.entries(contracts.components)) {
  outputs.set(path.join(templatesDir, `${name}.html`), fill(c.markup, c.sample || {}) + '\n');
}
for (const [name, p] of Object.entries(pagesDoc.pages || {})) {
  outputs.set(path.join(templatesDir, `page.${name}.html`), pageShell(name, p));
}

const rows = Object.entries(contracts.components).map(([n, c]) =>
  `| ${n} | \`<${c.element}>\` | ${c.role || '—'} | ${c.apg} | ${c.nameFrom.join(' / ')} | ${c.slots.join(' / ')} | ${c.intents.join(' / ') || '—'} |`);
const pageRows = Object.entries(pagesDoc.pages || {}).map(([n, p]) =>
  `| ${n} | ${p.landmarks.map((l) => l.tag).join(' / ')} | ${p.skipLink.label} → #${p.skipLink.target} | ${p.states.map((s) => s.id).join(' / ')} |`);

const md = [
  '<!-- 自动生成：node delivery/I01_build/generators/view/build.mjs，请勿手改 -->',
  '# 视图契约对照表',
  '',
  `共 ${Object.keys(contracts.components).length} 个组件、${Object.keys(pagesDoc.pages || {}).length} 个页面骨架。外观在 A10，行为在 A02，本层只定结构、语义与槽位。`,
  '',
  '## 组件',
  '',
  '| 组件 | 根元素 | 角色 | APG 模式 | 可读名称来源 | 槽位 | 消费意图 |',
  '|---|---|---|---|---|---|---|',
  ...rows,
  '',
  '## 页面骨架',
  '',
  '| 页面 | landmar区域 | 跳转主内容 | 三态槽 |',
  '|---|---|---|---|',
  ...(pageRows.length ? pageRows : ['| 暂无 | — | — | — |']),
  '',
  `APG 白名单与出处见 \`contracts/apg.json\`（${apgDoc.source}）。`,
  '',
].join('\n');
outputs.set(path.join(A01, 'docs/视图契约对照表.md'), md);

outputs.set(path.join(A01, 'dist/view-contracts.json'), JSON.stringify({
  generatedAt: 'build',
  schema: contracts.$schema,
  pagesSchema: pagesDoc.$schema,
  components: Object.entries(contracts.components).map(([n, c]) => ({ component: n, ...c })),
  pages: Object.entries(pagesDoc.pages || {}).map(([n, p]) => ({ page: n, ...p })),
}, null, 2) + '\n');

const blocks = Object.entries(contracts.components).map(([n, c]) => {
  const html = fill(c.markup, c.sample || {});
  const apg = apgDoc.patterns[c.apg];
  return `<section class="block"><h2>${n} <span class="chip">${c.element}${c.role ? ' · ' + c.role : ''} · ${c.apg}</span></h2>${html}<details><summary>语义与约束</summary><ul>${c.constraints.map((x) => `<li>${x}</li>`).join('')}</ul><p class="mono">APG：${apg ? apg.zh : '未登记'} · 可读名称来源：${c.nameFrom.join(' / ')} · 意图：${c.intents.join(' / ') || '—'}</p></details></section>`;
}).join('\n');
const pageBlocks = Object.entries(pagesDoc.pages || {}).map(([n, p]) => `<section class="block"><h2>页面骨架 ${n} <span class="chip">${p.landmarks.length} 个 landmark · ${p.states.length} 态</span></h2><pre class="mono">${outputs.get(path.join(templatesDir, `page.${n}.html`)).replace(/[<>&]/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[m]))}</pre></section>`).join('\n');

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
.mono{font-family:var(--font-family-mono);font-size:12px;color:var(--color-text-secondary);white-space:pre-wrap}
details{margin-top:12px;color:var(--color-text-secondary)}
@media (max-width:640px){body{padding:18px 14px}}
</style></head><body>
<h1>A01 视图层 · 结构预览</h1>
<p class="lead">只呈现结构与语义：外观来自 A10 令牌，键位与焦点行为来自 A02 契约。</p>
${blocks}
${pageBlocks}
</body></html>
`;

outputs.set(path.join(A01, 'dist/preview.html'), page);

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
  console.log('✓ 视图生成物一致：templates（含页面骨架）、对照表、分发包、预览页');
} else {
  console.log(`✓ 已生成 ${Object.keys(contracts.components).length} 个组件结构模板、${Object.keys(pagesDoc.pages || {}).length} 个页面骨架、对照表、分发包与预览页`);
}

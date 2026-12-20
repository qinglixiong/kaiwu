#!/usr/bin/env node
/**
 * 生成预览门户：一个入口 + 按层分组 + 视图隔离加载。
 * 产物：
 *   preview/index.html          门户壳（手写模板在本文件内，生成时注入清单）
 *   preview/assets/views.js     视图数据（每个视图的完整 HTML，已内联样式/图标）
 *   preview/manifest.json       视图清单（机器可读，门禁与后续层接入依据）
 * 用法：node build-portal.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const previewDir = path.join(repoRoot, 'preview');
const viewsDir = path.join(previewDir, 'views');
const checkOnly = process.argv.includes('--check');

/* 视图清单：新增一层 = 在这里加一条，门户与门禁自动带上 */
const VIEWS = [
  { id: 'design-system', layer: 'A10', layerName: '设计系统层', title: '设计系统', desc: '令牌、字号、控件、弹窗、主题切换', file: '设计系统预览.html' },
  { id: 'dark', layer: 'A10', layerName: '设计系统层', title: '暗色预览', desc: '同一套组件的暗色令牌表现', file: '暗色预览.html' },
  { id: 'icons', layer: 'A10', layerName: '设计系统层', title: '图标总览', desc: '按类别浏览全部图标', file: '图标总览.html' },
  { id: 'contracts', layer: 'A10', layerName: '设计系统层', title: '组件契约矩阵', desc: '六组件的结构、状态、可访问性约束', file: '组件契约矩阵.html' },
  { id: 'view', layer: 'A01', layerName: '视图层', title: '视图层预览', desc: '外壳、文档、空态、错误态', file: '视图层预览.html' },
  { id: 'interaction', layer: 'A02', layerName: '交互层', title: '交互契约矩阵', desc: '意图、键位、焦点、组件模式', file: '交互契约矩阵.html' },
];

const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

/** 把视图页的外部样式与图片内联，保证 iframe srcdoc 与发布包都能独立工作 */
function inlineAssets(html, baseDir) {
  let out = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
    const m = tag.match(/href=["']([^"']+)["']/i);
    if (!m) return tag;
    const file = path.resolve(baseDir, m[1]);
    if (!fs.existsSync(file)) throw new Error(`样式引用的文件不存在：${m[1]}（${path.relative(repoRoot, file)}）`);
    return `<style>\n${fs.readFileSync(file, 'utf8')}\n</style>`;
  });
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const m = tag.match(/src=["']([^"']+)["']/i);
    if (!m || /^(data:|https?:)/i.test(m[1])) return tag;
    const file = path.resolve(baseDir, m[1]);
    if (!fs.existsSync(file)) throw new Error(`图片文件不存在：${m[1]}`);
    const mime = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    return tag.replace(m[0], `src="data:${mime};base64,${fs.readFileSync(file).toString('base64')}"`);
  });
  return out;
}

const loaded = [];
const errors = [];
for (const v of VIEWS) {
  const file = path.join(viewsDir, v.file);
  if (!fs.existsSync(file)) { errors.push(`缺视图文件：views/${v.file}`); continue; }
  const html = inlineAssets(fs.readFileSync(file, 'utf8'), viewsDir);
  const leaking = html.match(/(?:src|href)=["']\.\.?\//);
  if (leaking) errors.push(`views/${v.file} 仍引用相对路径 ${leaking[0]}，无法在门户中独立加载`);
  loaded.push({ ...v, html });
}
if (errors.length) {
  errors.forEach((e) => console.log(`- ${e}`));
  process.exit(1);
}

const manifest = {
  $description: '预览门户视图清单：由 build-portal.mjs 生成，新增层在此登记',
  generatedAt: new Date().toISOString().slice(0, 10),
  views: VIEWS.map(({ id, layer, layerName, title, desc, file }) => ({ id, layer, layerName, title, desc, file })),
};
const manifestJson = JSON.stringify(manifest, null, 2) + '\n';
const viewsJs = `window.__VIEWS__ = ${JSON.stringify(Object.fromEntries(loaded.map((v) => [v.id, v.html])))}, window.__MANIFEST__ = ${JSON.stringify(manifest)};\n`;

const layers = [];
for (const v of VIEWS) {
  let g = layers.find((l) => l.layer === v.layer);
  if (!g) layers.push((g = { layer: v.layer, layerName: v.layerName, views: [] }));
  g.views.push(v);
}
const navHtml = layers.map((g) => `
    <div class="group">
      <div class="group__label"><span>${g.layer}</span>${g.layerName}</div>
      ${g.views.map((v) => `<button class="nav" type="button" data-view="${v.id}">${v.title}</button>`).join('\n      ')}
    </div>`).join('');

const portal = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>分层重构 · 预览入口</title>
<style>
  :root{
    --bg:#fdfdfd; --surface:#fff; --border:#e6e6e6; --border-strong:#dddddd;
    --text:#141414; --text-2:#636261; --text-3:#706f6a;
    --brand:#4b6f5a; --brand-soft:#f2f4f2; --hover:#f6f6f6;
    --r-control:6px; --r-surface:10px;
  }
  *{box-sizing:border-box}
  html,body{height:100%}
  body{margin:0;background:var(--bg);color:var(--text);font:12px/20px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;display:flex}
  .side{inline-size:240px;flex:0 0 240px;background:var(--surface);border-inline-end:1px solid var(--border);display:flex;flex-direction:column;min-height:100%}
  .brand{display:flex;align-items:center;gap:8px;padding:16px 16px 14px;border-block-end:1px solid var(--border)}
  .dot{inline-size:8px;block-size:8px;border-radius:50%;background:var(--brand);flex:0 0 auto}
  .brand b{display:block;font-size:14px;line-height:20px}
  .brand small{display:block;color:var(--text-3);font-size:11px;line-height:16px}
  .nav-list{padding:10px 8px;overflow:auto;flex:1}
  .group{margin-block-end:12px}
  .group__label{display:flex;align-items:center;gap:6px;padding:6px 8px;color:var(--text-3);font-size:11px;letter-spacing:.02em}
  .group__label span{display:inline-block;padding:0 5px;border:1px solid var(--border);border-radius:4px;color:var(--text-2);font-size:10px;line-height:15px}
  .nav{display:block;inline-size:100%;text-align:start;padding:7px 10px;border:0;border-radius:var(--r-control);background:transparent;color:var(--text-2);font:inherit;cursor:pointer}
  .nav:hover{background:var(--hover);color:var(--text)}
  .nav[aria-current="page"]{background:var(--brand-soft);color:var(--brand);font-weight:600}
  .side__foot{padding:10px 16px 14px;border-block-start:1px solid var(--border);color:var(--text-3);font-size:11px;line-height:16px}
  main{flex:1;min-inline-size:0;display:flex;flex-direction:column}
  .top{display:flex;align-items:flex-end;gap:12px;padding:14px 20px 12px;background:var(--surface);border-block-end:1px solid var(--border)}
  .top h1{margin:0;font-size:16px;line-height:24px;font-weight:600}
  .top p{margin:2px 0 0;color:var(--text-3);font-size:11px;line-height:16px}
  .chip{margin-inline-start:auto;padding:2px 8px;border:1px solid var(--border);border-radius:999px;color:var(--text-2);font-size:11px;white-space:nowrap}
  iframe{flex:1;inline-size:100%;border:0;background:#fff}
  @media (max-width:760px){
    body{display:block}
    .side{inline-size:auto;border-inline-end:0;border-block-end:1px solid var(--border)}
    .brand{padding:12px 14px 10px}
    .nav-list{display:flex;gap:6px;overflow:auto;padding:8px 12px}
    .group{display:contents}
    .group__label{display:none}
    .nav{inline-size:auto;white-space:nowrap;border:1px solid var(--border);border-radius:999px;padding:5px 12px}
    .side__foot{display:none}
    .top{padding:10px 14px}
    iframe{block-size:calc(100vh - 168px)}
  }
</style>
</head>
<body>
<aside class="side">
  <div class="brand"><span class="dot" aria-hidden="true"></span><div><b>分层重构</b><small>预览入口 · 逐层验收</small></div></div>
  <nav class="nav-list" aria-label="视图">${navHtml}
  </nav>
  <div class="side__foot">全部视图由生成器产出<br>新增一层 = 加一条清单</div>
</aside>
<main>
  <header class="top">
    <div><h1 id="title"></h1><p id="desc"></p></div>
    <span class="chip" id="layer"></span>
  </header>
  <iframe id="stage" title="视图预览"></iframe>
</main>
<script src="assets/views.js"></script>
<script>
  const views = window.__VIEWS__ || {};
  const manifest = window.__MANIFEST__ || { views: [] };
  const stage = document.getElementById('stage');
  const titleEl = document.getElementById('title');
  const descEl = document.getElementById('desc');
  const layerEl = document.getElementById('layer');
  const navs = [...document.querySelectorAll('.nav')];

  function render(id, push) {
    const v = manifest.views.find((x) => x.id === id) || manifest.views[0];
    if (!v) return;
    titleEl.textContent = v.title;
    descEl.textContent = v.desc;
    layerEl.textContent = v.layer + ' · ' + v.layerName;
    stage.srcdoc = views[v.id] || '<p style="font:14px sans-serif;padding:24px">视图缺失：' + v.id + '</p>';
    navs.forEach((b) => b.setAttribute('aria-current', String(b.dataset.view === v.id)));
    if (push) history.replaceState(null, '', '#/' + v.layer.toLowerCase() + '/' + v.id);
    document.title = v.title + ' · 分层重构预览';
  }

  navs.forEach((b) => b.addEventListener('click', () => render(b.dataset.view, true)));
  const fromHash = () => {
    const m = location.hash.match(/^#\\/[^/]+\\/([\\w-]+)$/);
    return m ? m[1] : manifest.views[0] && manifest.views[0].id;
  };
  window.addEventListener('hashchange', () => render(fromHash(), false));
  render(fromHash(), false);
</script>
</body>
</html>
`;

const writes = [
  [path.join(previewDir, 'index.html'), portal],
  [path.join(previewDir, 'manifest.json'), manifestJson],
  [path.join(previewDir, 'assets/views.js'), viewsJs],
];

let mismatched = 0;
for (const [file, content] of writes) {
  const rel = path.relative(repoRoot, file);
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (checkOnly) {
    if (old !== content) { console.log(`✗ ${rel} 与生成结果不一致（跑 build-portal.mjs）`); mismatched++; }
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`✓ ${rel}（${(content.length / 1024).toFixed(0)} KB）`);
  }
}
if (checkOnly) {
  if (mismatched) process.exit(1);
  console.log(`✓ 预览门户与 ${VIEWS.length} 个视图一致`);
}

#!/usr/bin/env node
/**
 * 生成预览门户（AI 开发验收台）：一个入口，按层分组，视图与文档都在里面。
 * 产物：
 *   preview/index.html        门户壳（模板在本文件内，注入清单）
 *   preview/assets/views.js   全部可看内容（视图页 / 层文档 / 门禁规则），已内联样式
 *   preview/manifest.json     清单：层、条目、计数，供门禁与后续层接入
 * 用法：node build-portal.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const previewDir = path.join(repoRoot, 'preview');
const viewsDir = path.join(previewDir, 'views');
const skeleton = path.join(repoRoot, 'skeleton');
const checkOnly = process.argv.includes('--check');

/* 十层：分组与顺序的唯一来源 */
const LAYERS = [
  { id: 'A01', name: '视图层', dir: 'A_client/A01_view', rule: 'R-VW' },
  { id: 'A02', name: '交互层', dir: 'A_client/A02_interaction', rule: 'R-IX' },
  { id: 'A03', name: '状态层', dir: 'A_client/A03_state' },
  { id: 'A04', name: '用例层', dir: 'A_client/A04_use_case' },
  { id: 'A05', name: '计算层', dir: 'A_client/A05_compute' },
  { id: 'A06', name: '数据访问层', dir: 'A_client/A06_data_access' },
  { id: 'A07', name: '本地存储层', dir: 'A_client/A07_local_storage' },
  { id: 'A08', name: '渲染层', dir: 'A_client/A08_rendering' },
  { id: 'A09', name: '平台适配层', dir: 'A_client/A09_platform_adapter' },
  { id: 'A10', name: '设计系统层', dir: 'A_client/A10_design_system', rule: 'R-DS' },
];

/* 已接入的验收视图：新增一层预览 = 加一条 */
const VIEWS = [
  { id: 'design-system', layer: 'A10', title: '设计系统', desc: '令牌、字号、控件、弹窗、主题切换', file: '设计系统预览.html' },
  { id: 'dark', layer: 'A10', title: '暗色预览', desc: '同一套组件的暗色令牌表现', file: '暗色预览.html' },
  { id: 'icons', layer: 'A10', title: '图标总览', desc: '按类别浏览全部图标', file: '图标总览.html' },
  { id: 'contracts', layer: 'A10', title: '组件契约矩阵', desc: '六组件的结构、状态、可访问性约束', file: '组件契约矩阵.html' },
  { id: 'view', layer: 'A01', title: '视图层预览', desc: '外壳、文档、空态、错误态', file: '视图层预览.html' },
  { id: 'interaction', layer: 'A02', title: '交互契约矩阵', desc: '意图、键位、焦点、组件模式', file: '交互契约矩阵.html' },
];

const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

function inlineAssets(html, baseDir) {
  let out = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
    const m = tag.match(/href=["']([^"']+)["']/i);
    if (!m) return tag;
    const file = path.resolve(baseDir, m[1]);
    if (!fs.existsSync(file)) throw new Error(`样式引用的文件不存在：${m[1]}`);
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

/* ---------- 极简 Markdown → HTML（标题/段落/列表/表格/代码/引用） ---------- */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inlineMd(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
}

function mdToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\|[\s:|-]+\|$/.test(l.trim());
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (/^```/.test(line)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { out.push(`<h${h[1].length}>${inlineMd(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^---+\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${inlineMd(buf.join(' '))}</blockquote>`);
      continue;
    }
    if (line.trim().startsWith('|') && lines[i + 1] && isTableSep(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inlineMd(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inlineMd(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) buf.push(lines[i++].replace(/^[-*]\s+/, ''));
      out.push(`<ul>${buf.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) buf.push(lines[i++].replace(/^\d+\.\s+/, ''));
      out.push(`<ol>${buf.map((x) => `<li>${inlineMd(x)}</li>`).join('')}</ol>`);
      continue;
    }
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|[-*]\s|\d+\.\s|\|)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inlineMd(buf.join(' '))}</p>`);
  }
  return out.join('\n');
}

const docStyle = `
  *{box-sizing:border-box}
  body{margin:0;background:#fff;color:#141414;font:13px/22px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}
  .doc{max-inline-size:860px;margin:0 auto;padding:28px 40px 64px}
  .doc__meta{color:#706f6a;font-size:11px;line-height:16px;margin-block-end:20px;padding-block-end:12px;border-block-end:1px solid #e6e6e6}
  h1{font-size:22px;line-height:32px;margin:8px 0 16px;font-weight:600}
  h2{font-size:16px;line-height:26px;margin:28px 0 10px;font-weight:600;padding-block-end:6px;border-block-end:1px solid #eeeeeb}
  h3{font-size:14px;line-height:22px;margin:20px 0 8px;font-weight:600}
  h4{font-size:13px;line-height:20px;margin:16px 0 6px;font-weight:600}
  p{margin:8px 0}
  ul,ol{margin:8px 0;padding-inline-start:22px}
  li{margin:3px 0}
  code{white-space:nowrap;background:#f6f6f6;border:1px solid #eeeeeb;border-radius:4px;padding:0 4px;font:12px/20px ui-monospace,SFMono-Regular,Menlo,monospace}
  pre{background:#f9f9f9;border:1px solid #eeeeeb;border-radius:8px;padding:12px 14px;overflow:auto}
  pre code{background:none;border:0;padding:0}
  blockquote{margin:10px 0;padding:8px 12px;border-inline-start:3px solid #4b6f5a;background:#f2f4f2;color:#3f5d4c;border-radius:0 6px 6px 0}
  hr{border:0;border-block-start:1px solid #e6e6e6;margin:20px 0}
  a{color:#4b6f5a}
  .table-wrap{overflow:auto;margin:12px 0;border:1px solid #e6e6e6;border-radius:8px}
  table{border-collapse:collapse;inline-size:100%;font-size:12px;line-height:18px}
  th,td{padding:7px 10px;border-block-end:1px solid #eeeeeb;text-align:start;vertical-align:top}
  th{background:#f9f9f9;font-weight:600;white-space:nowrap}
  tr:last-child td{border-block-end:0}
`;

function docPage(title, subtitle, html) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${docStyle}</style></head><body><div class="doc"><div class="doc__meta">${esc(title)} · ${esc(subtitle)}</div>${html}</div></body></html>`;
}

/* ---------- 收集内容 ---------- */
const entries = [];
const pages = {};
const errors = [];

for (const v of VIEWS) {
  const file = path.join(viewsDir, v.file);
  if (!fs.existsSync(file)) { errors.push(`缺视图文件：views/${v.file}`); continue; }
  const html = inlineAssets(fs.readFileSync(file, 'utf8'), viewsDir);
  if (/(?:src|href)=["']\.\.?\//.test(html)) errors.push(`views/${v.file} 仍有相对路径引用`);
  pages[v.id] = html;
  entries.push({ id: v.id, layer: v.layer, kind: 'view', title: v.title, desc: v.desc });
}

const rulesMd = path.join(skeleton, 'J_governance/J03_rules/规则清单.md');
const ruleRows = {};
if (fs.existsSync(rulesMd)) {
  for (const line of fs.readFileSync(rulesMd, 'utf8').split('\n')) {
    const m = line.match(/^\|\s*(R-[A-Z]+-\d+)\s*\|/);
    if (!m) continue;
    const pre = m[1].replace(/-\d+$/, '');
    (ruleRows[pre] ||= []).push(line);
  }
}

const docDir = path.join(skeleton, 'J_governance/J02_docs/层内结构');
for (const layer of LAYERS) {
  const readme = path.join(skeleton, layer.dir, 'README.md');
  if (fs.existsSync(readme)) {
    const title = `${layer.id} ${layer.name} · README`;
    const id = `doc-${layer.id.toLowerCase()}-readme`;
    pages[id] = docPage(title, `层目录：skeleton/${layer.dir}`, mdToHtml(fs.readFileSync(readme, 'utf8')));
    entries.push({ id, layer: layer.id, kind: 'doc', title: '层 README', desc: '职责、边界、依赖与完成检查' });
  } else {
    errors.push(`缺 ${layer.dir}/README.md`);
  }

  const std = fs.existsSync(docDir) ? fs.readdirSync(docDir).find((f) => f.startsWith(`${layer.id}_`)) : null;
  if (std) {
    const title = `${layer.id} ${layer.name} · 层内结构标准`;
    const id = `doc-${layer.id.toLowerCase()}-standard`;
    pages[id] = docPage(title, `来源：J_governance/J02_docs/层内结构/${std}`, mdToHtml(fs.readFileSync(path.join(docDir, std), 'utf8')));
    entries.push({ id, layer: layer.id, kind: 'doc', title: '层内结构标准', desc: '目录、职责与验收口径' });
  }

  if (layer.rule && ruleRows[layer.rule]) {
    const rows = ruleRows[layer.rule];
    const intro = `本层机器门禁共 ${rows.length} 条，编号前缀 ${layer.rule}。任何一条失败，统一检查即不通过。\n\n| 编号 | 规则 | 检查方式 |\n|---|---|---|\n`;
    const body = rows.map((l) => {
      const c = l.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
      return `| \`${c[0]}\` | ${c[1]} | ${c[3]} |`;
    }).join('\n');
    const title = `${layer.id} ${layer.name} · 门禁规则`;
    const id = `rules-${layer.id.toLowerCase()}`;
    pages[id] = docPage(title, `来源：J_governance/J03_rules/规则清单.md（${layer.rule} 前缀）`, mdToHtml(intro + body));
    entries.push({ id, layer: layer.id, kind: 'rules', title: `门禁规则 ${rows.length} 条`, desc: '本层机器可检的约束' });
  }
}

if (errors.length) {
  errors.forEach((e) => console.log(`- ${e}`));
  process.exit(1);
}

/* ---------- 组装 ---------- */
const manifest = {
  $description: '验收台清单：层、视图、文档、门禁规则。由 build-portal.mjs 生成。',
  generatedAt: new Date().toISOString().slice(0, 10),
  layers: LAYERS.map((l) => {
    const items = entries.filter((e) => e.layer === l.id);
    return {
      id: l.id, name: l.name,
      status: items.some((e) => e.kind === 'view') ? 'ready' : 'pending',
      counts: {
        views: items.filter((e) => e.kind === 'view').length,
        docs: items.filter((e) => e.kind === 'doc').length,
        rules: items.filter((e) => e.kind === 'rules').length,
      },
    };
  }),
  entries: entries.map(({ id, layer, kind, title, desc }) => ({ id, layer, kind, title, desc })),
};

const viewsJs = `window.__VIEWS__ = ${JSON.stringify(pages)}, window.__MANIFEST__ = ${JSON.stringify(manifest)};\n`;

const kindLabel = { view: '视图', doc: '文档', rules: '门禁' };
const navHtml = manifest.layers.map((l) => {
  const items = manifest.entries.filter((e) => e.layer === l.id);
  const rows = items.map((e) => `<button class="nav" type="button" data-view="${e.id}"><span class="nav__kind">${kindLabel[e.kind]}</span><span class="nav__label">${e.title}</span></button>`).join('\n        ');
  const pending = l.status === 'pending' ? '<span class="layer__state">待接入</span>' : '';
  return `
      <section class="layer">
        <div class="layer__head"><span class="layer__code">${l.id}</span><span class="layer__name">${l.name}</span>${pending}</div>
        ${rows}
      </section>`;
}).join('');

const ready = manifest.layers.filter((l) => l.status === 'ready').length;

const portal = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>分层重构 · 验收台</title>
<style>
  :root{
    --canvas:#eef1f5; --panel:#fff; --border:#e6e6e6; --border-soft:#eeeeeb;
    --text:#141414; --text-2:#636261; --text-3:#706f6a;
    --brand:#4b6f5a; --brand-soft:#f2f4f2; --hover:#f6f6f6;
    --radius:10px; --shadow:0 1px 2px rgb(15 19 25 / 6%);
  }
  *{box-sizing:border-box}
  html,body{height:100%}
  body{margin:0;padding:2px;gap:2px;display:flex;flex-direction:column;background:var(--canvas);color:var(--text);font:12px/20px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}
  .panel{background:var(--panel);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow)}
  .topbar{flex:none;display:flex;align-items:center;gap:10px;block-size:44px;padding:0 12px;min-inline-size:0}
  .brand{display:flex;align-items:center;gap:8px;min-inline-size:0}
  .brand__mark{inline-size:8px;block-size:8px;border-radius:2px;background:var(--brand);flex:0 0 auto}
  .brand b{font-size:13px;font-weight:600;white-space:nowrap}
  .brand small{color:var(--text-3);font-size:11px;white-space:nowrap}
  .crumb{display:flex;align-items:center;gap:6px;color:var(--text-3);font-size:11px;min-inline-size:0;overflow:hidden;white-space:nowrap}
  .crumb b{color:var(--text-2);font-weight:500}
  .topbar__right{margin-inline-start:auto;display:flex;align-items:center;gap:8px;color:var(--text-3);font-size:11px;white-space:nowrap}
  .pill{padding:2px 8px;border:1px solid var(--border);border-radius:999px;background:#fff}
  .body{flex:1;min-height:0;display:flex;gap:2px}
  .rail{flex:0 0 232px;display:flex;flex-direction:column;min-height:0;overflow:hidden}
  .rail__head{flex:none;padding:10px 12px 8px;color:var(--text-3);font-size:11px;border-block-end:1px solid var(--border-soft)}
  .rail__scroll{flex:1;min-height:0;overflow:auto;padding:8px}
  .layer{margin-block-end:10px}
  .layer__head{display:flex;align-items:center;gap:6px;padding:4px 8px;color:var(--text-2);font-size:11px}
  .layer__code{display:inline-block;min-inline-size:28px;text-align:center;padding:0 4px;border:1px solid var(--border);border-radius:4px;font-size:10px;line-height:15px;color:var(--text-2)}
  .layer__name{font-weight:600;font-size:11px;color:var(--text-2)}
  .layer__state{margin-inline-start:auto;color:#a3a29b;font-size:10px}
  .nav{display:flex;align-items:center;gap:8px;inline-size:100%;text-align:start;padding:5px 8px 5px 34px;border:0;border-radius:6px;background:transparent;color:var(--text-2);font:inherit;cursor:pointer;position:relative}
  .nav:hover{background:var(--hover);color:var(--text)}
  .nav[aria-current="page"]{background:var(--brand-soft);color:var(--brand);font-weight:600}
  .nav[aria-current="page"]::before{content:"";position:absolute;inset-inline-start:12px;inline-size:6px;block-size:6px;border-radius:2px;background:var(--brand)}
  .nav__kind{flex:0 0 auto;font-size:10px;color:#a3a29b;min-inline-size:30px}
  .nav[aria-current="page"] .nav__kind{color:var(--brand)}
  .nav__label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rail__foot{flex:none;padding:8px 12px;border-block-start:1px solid var(--border-soft);color:var(--text-3);font-size:10px;line-height:15px}
  .main{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden}
  .main__head{flex:none;display:flex;align-items:center;gap:10px;padding:10px 16px;border-block-end:1px solid var(--border-soft)}
  .main__head h1{margin:0;font-size:14px;line-height:22px;font-weight:600}
  .main__head p{margin:1px 0 0;color:var(--text-3);font-size:11px;line-height:16px}
  .main__kind{margin-inline-start:auto;color:var(--text-2);font-size:11px;border:1px solid var(--border);border-radius:999px;padding:1px 8px;white-space:nowrap}
  iframe{flex:1;inline-size:100%;border:0;background:#fff}
  @media (max-width:820px){
    body{padding:0;gap:0}
    .panel{border-radius:0;border-inline:0;box-shadow:none}
    .topbar{block-size:42px}
    .brand small,.topbar__right{display:none}
    .body{display:block;overflow:auto}
    .rail{flex:none;border-block-end:1px solid var(--border)}
    .rail__scroll{max-block-size:216px}
    .nav{padding-inline-start:8px}
    .nav[aria-current="page"]::before{display:none}
    .rail__foot{display:none}
    .main{min-block-size:70vh}
    iframe{block-size:70vh}
  }
</style>
</head>
<body>
  <header class="topbar panel">
    <div class="brand"><span class="brand__mark" aria-hidden="true"></span><b>分层重构</b><small>验收台</small></div>
    <div class="crumb" id="crumb"></div>
    <div class="topbar__right"><span class="pill">${ready}/${manifest.layers.length} 层已接入</span><span>${manifest.entries.length} 个条目</span></div>
  </header>
  <div class="body">
    <aside class="rail panel">
      <div class="rail__head">按层浏览 · 视图 / 文档 / 门禁</div>
      <div class="rail__scroll" id="nav">${navHtml}
      </div>
      <div class="rail__foot">全部内容由生成器产出<br>新增一层 = 清单加一条</div>
    </aside>
    <main class="main panel">
      <div class="main__head">
        <div><h1 id="title"></h1><p id="desc"></p></div>
        <span class="main__kind" id="kind"></span>
      </div>
      <iframe id="stage" title="内容"></iframe>
    </main>
  </div>
<script src="assets/views.js"></script>
<script>
  const pages = window.__VIEWS__ || {};
  const manifest = window.__MANIFEST__ || { layers: [], entries: [] };
  const stage = document.getElementById('stage');
  const titleEl = document.getElementById('title');
  const descEl = document.getElementById('desc');
  const kindEl = document.getElementById('kind');
  const crumbEl = document.getElementById('crumb');
  const navs = [...document.querySelectorAll('.nav')];
  const KIND = { view: '验收视图', doc: '文档', rules: '门禁规则' };

  function render(id, push) {
    const e = manifest.entries.find((x) => x.id === id) || manifest.entries[0];
    if (!e) return;
    const layer = manifest.layers.find((l) => l.id === e.layer);
    titleEl.textContent = e.title;
    descEl.textContent = e.desc || '';
    kindEl.textContent = KIND[e.kind] || e.kind;
    crumbEl.innerHTML = '<span>分层重构</span><span>/</span><b>' + e.layer + ' ' + (layer ? layer.name : '') + '</b><span>/</span><span>' + e.title + '</span>';
    stage.srcdoc = pages[e.id] || '<p style="font:14px sans-serif;padding:24px">内容缺失：' + e.id + '</p>';
    navs.forEach((b) => {
      const on = b.dataset.view === e.id;
      b.setAttribute('aria-current', String(on));
      if (on) b.scrollIntoView({ block: 'nearest' });
    });
    if (push) history.replaceState(null, '', '#/' + e.layer.toLowerCase() + '/' + e.id);
    document.title = e.title + ' · 分层重构验收台';
  }

  navs.forEach((b) => b.addEventListener('click', () => render(b.dataset.view, true)));
  const fromHash = () => {
    const m = location.hash.match(/^#\\/[^/]+\\/([\\w-]+)$/);
    return m ? m[1] : manifest.entries[0] && manifest.entries[0].id;
  };
  window.addEventListener('hashchange', () => render(fromHash(), false));
  render(fromHash(), false);
</script>
</body>
</html>
`;

const writes = [
  [path.join(previewDir, 'index.html'), portal],
  [path.join(previewDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n'],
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
  console.log(`✓ 门户与 ${manifest.layers.length} 层 / ${manifest.entries.length} 个条目一致`);
}

#!/usr/bin/env node
// 生成 A02 交互契约派生物：中文对照表、对外分发包、可视化矩阵页
// 用法：node delivery/I01_build/generators/interaction/build.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const layer = path.join(root, 'platform/design-system/A02_interaction');
const check = process.argv.includes('--check');

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const intentsDoc = read(path.join(layer, 'contracts/intents.json'));
const keysDoc = read(path.join(layer, 'contracts/keys.json'));
const focusDoc = read(path.join(layer, 'contracts/focus.json'));
const patternsDoc = fs.existsSync(path.join(layer, 'contracts/patterns.json'))
  ? read(path.join(layer, 'contracts/patterns.json'))
  : { patterns: [] };

const raw = ['intents', 'keys', 'focus']
  .map((n) => fs.readFileSync(path.join(layer, `contracts/${n}.json`), 'utf8'))
  .join('\n');
const checksum = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);

const scopeById = new Map((keysDoc.scopes || []).map((s) => [s.id, s]));

// 扫行为层与测试，标记每个意图是否已有实现与测试
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(mjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}
const impl = new Map();
for (const file of walk(path.join(layer, 'behaviors'))) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/dispatch\(\s*['"]([a-z][a-zA-Z0-9_.]*)['"]/g)) {
    if (!impl.has(m[1])) impl.set(m[1], path.relative(layer, file));
  }
}
const testText = walk(path.join(layer, 'tests'))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');
const implOf = (id) => impl.get(id) || null;
const testedOf = (id) => (testText.includes(id) ? true : false);
const keysOf = (intentId) =>
  (keysDoc.scopes || []).flatMap((s) =>
    (s.bindings || [])
      .filter((b) => b.intent === intentId)
      .map((b) => `${b.key}（${s.zh}）`)
  );

// ---- 1. 中文对照表 ----
const byOwner = new Map();
for (const it of intentsDoc.intents) {
  if (!byOwner.has(it.owner)) byOwner.set(it.owner, []);
  byOwner.get(it.owner).push(it);
}
const ownerZh = { global: '全局', button: '按钮', input: '输入框', select: '下拉', table: '表格', dialog: '对话框', tag: '标签', form: '表单', navigation: '导航' };

let md = `# A02 交互契约对照表（生成物，勿手改）\n\n`;
md += `> 来源：\`design-system/A02_interaction/contracts/{intents,keys,focus}.json\`（校验和 ${checksum}）。\n`;
md += `> 生成器：\`delivery/I01_build/generators/interaction/build.mjs\`；重生成不一致即红灯。\n\n`;
md += `意图 ${intentsDoc.intents.length} 个 · 键位作用域 ${keysDoc.scopes.length} 个 · 键位 ${keysDoc.scopes.reduce((n, s) => n + s.bindings.length, 0)} 条 · 焦点表面 ${focusDoc.surfaces.length} 个\n\n`;

for (const [owner, list] of byOwner) {
  md += `## ${ownerZh[owner] || owner}（${owner}）\n\n`;
  md += `| 意图 | 中文 | 触发 | 反馈 | 阶段 | 键位 | 实现 | 测试 |\n|---|---|---|---|---|---|---|---|\n`;
  for (const it of list) {
    const keys = keysOf(it.id).join('；') || '—';
    const implPath = implOf(it.id) || '—';
    const tested = testedOf(it.id) ? '✓' : '—';
    md += `| \`${it.id}\` | ${it.zh} | ${it.trigger.join(' / ')} | ${it.feedback.mode} | ${it.stage} | ${keys} | ${implPath} | ${tested} |\n`;
  }
  md += `\n`;
}

md += `## 键位作用域\n\n`;
md += `| 作用域 | 中文 | 优先级 | 键位 | 意图 | 条件 | 说明 |\n|---|---|---|---|---|---|---|\n`;
for (const s of keysDoc.scopes) {
  for (const b of s.bindings) {
    md += `| ${s.id} | ${s.zh} | ${s.priority} | \`${b.key}\` | \`${b.intent}\` | ${(b.when || []).join(' + ') || '—'} | ${b.zh} |\n`;
  }
}
md += `\n## 焦点策略\n\n`;
md += `| 表面 | 中文 | 顺序 | 初始焦点 | 陷阱 | 归还 | 可见 |\n|---|---|---|---|---|---|---|\n`;
for (const s of focusDoc.surfaces) {
  md += `| ${s.id} | ${s.zh} | ${s.order} | ${s.initial} | ${s.trap} | ${s.restore} | ${s.visible} |\n`;
}
md += `\n## 行业模式对标\n\n`;
md += `| 组件 | 模式 | 必需键 | 来源 |\n|---|---|---|---|\n`;
for (const p of patternsDoc.patterns) {
  md += `| ${p.component} | ${p.pattern} | ${(p.keys || []).join(' / ') || '—'} | ${p.url} |\n`;
}
md += `\n## 保留键（不得占用）\n\n`;
md += keysDoc.reserved.map((r) => `- \`${r.key}\` — ${r.zh}（${r.why}）`).join('\n') + '\n';

// ---- 2. 对外分发包 ----
const bundle = {
  $meta: {
    layer: 'A02',
    zh: '交互契约包',
    version: intentsDoc.version,
    checksum,
    principle: intentsDoc.principle,
    note: '只含意图、键位、焦点三份契约；不含状态、业务规则、界面实现。',
  },
  intents: intentsDoc.intents,
  keys: { version: keysDoc.version, precedence: keysDoc.precedence, scopes: keysDoc.scopes },
  focus: focusDoc.surfaces,
};

// ---- 3. 可视化矩阵页 ----
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dataJson = JSON.stringify({
  checksum,
  version: intentsDoc.version,
  intents: intentsDoc.intents.map((it) => ({
    id: it.id, zh: it.zh, owner: it.owner, ownerZh: ownerZh[it.owner] || it.owner,
    stage: it.stage, trigger: it.trigger, mode: it.feedback.mode,
    keys: keysOf(it.id), payload: Object.keys(it.payload || {}),
    impl: implOf(it.id), tested: testedOf(it.id),
  })),
  scopes: keysDoc.scopes.map((s) => ({
    id: s.id, zh: s.zh, priority: s.priority,
    bindings: s.bindings.map((b) => ({ key: b.key, intent: b.intent, when: b.when || [], zh: b.zh, stage: b.stage })),
  })),
  focus: focusDoc.surfaces,
  reserved: keysDoc.reserved,
  patterns: patternsDoc.patterns.map((p) => ({ component: p.component, pattern: p.pattern, keys: p.keys || [], url: p.url, note: p.note, focus: p.focus || null })),
  shortcutPolicy: keysDoc.shortcutPolicy || null,
}).replace(/</g, '\\u003c');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>A02 交互契约矩阵</title>
<style>
  :root{
    --brand:#175fd3; --brand-weak:#e8f0fd; --text:#1b2330; --text-2:#5b6879; --text-3:#8b97a6;
    --bg:#f6f7f9; --surface:#fff; --line:#e4e8ee; --mono:ui-monospace,SFMono-Regular,Menlo,monospace;
    --radius:12px;
  }
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}
  header{padding:28px 20px 20px;background:var(--surface);border-bottom:1px solid var(--line)}
  .wrap{max-width:1080px;margin:0 auto}
  h1{margin:0 0 6px;font-size:22px;letter-spacing:.2px}
  .sub{color:var(--text-2);font-size:13px}
  .stats{display:flex;gap:18px;flex-wrap:wrap;margin-top:14px}
  .stat{font-size:13px;color:var(--text-2)}
  .stat b{display:block;font-size:20px;color:var(--text);font-weight:600}
  .search{margin-top:16px;position:relative}
  .search input{width:100%;padding:11px 14px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:var(--bg);outline:none}
  .search input:focus{border-color:var(--brand);background:#fff;box-shadow:0 0 0 3px var(--brand-weak)}
  main{padding:22px 20px 60px}
  h2{font-size:16px;margin:0 0 12px;display:flex;align-items:center;gap:8px}
  h2 .tag{font-size:11px;font-weight:500;color:var(--text-2);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:2px 8px}
  section{margin-bottom:30px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:10px}
  .card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:13px 14px}
  .card .id{font-family:var(--mono);font-size:12.5px;color:var(--brand);word-break:break-all}
  .card .zh{font-size:15px;font-weight:600;margin:3px 0 8px}
  .chips{display:flex;flex-wrap:wrap;gap:6px}
  .chip{font-size:11.5px;color:var(--text-2);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:1px 8px}
  .chip.key{font-family:var(--mono);color:var(--text);background:#fff}
  .chip.p0{color:#0b6b3a;background:#e8f6ee;border-color:#cbe9d8}
  .chip.p1{color:#175fd3;background:#e8f0fd;border-color:#cfe0fb}
  .chip.p2{color:#8a5a00;background:#fdf3e2;border-color:#f3e2c2}
  .chip.p3{color:#6b7280;background:#f2f4f7;border-color:#e3e7ed}
  .chip.ok{color:#0b6b3a;background:#e8f6ee;border-color:#cbe9d8}
  .chip.mono{font-family:var(--mono);font-size:11px}
  .card .payload{margin-top:8px;font-size:12px;color:var(--text-3)}
  table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
  th,td{padding:9px 11px;text-align:left;font-size:13px;border-bottom:1px solid var(--line);vertical-align:top}
  th{background:#fafbfc;color:var(--text-2);font-weight:600;white-space:nowrap}
  td.mono{font-family:var(--mono);font-size:12px}
  tr:last-child td{border-bottom:none}
  .scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:var(--radius)}
  .scope{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:13px 14px;margin-bottom:10px}
  .scope h3{margin:0 0 8px;font-size:14px;display:flex;gap:8px;align-items:center}
  .scope h3 .p{font-size:11px;color:var(--text-3);font-weight:500}
  .kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px 18px;font-size:13px}
  .kv div span{color:var(--text-3);margin-right:6px}
  .empty{color:var(--text-3);font-size:13px;padding:18px;text-align:center}
  footer{color:var(--text-3);font-size:12px;padding:0 20px 40px;max-width:1080px;margin:0 auto}
  @media (max-width:520px){header{padding:22px 16px 16px}main{padding:18px 16px 48px}.grid{grid-template-columns:1fr}}
</style>
</head>
<body>
<header><div class="wrap">
  <h1>A02 交互契约矩阵</h1>
  <div class="sub">人的动作 → 意图。本页由三份契约自动生成，校验和 <span style="font-family:var(--mono)">${checksum}</span> · 版本 ${esc(intentsDoc.version)}</div>
  <div class="stats">
    <div class="stat"><b>${intentsDoc.intents.length}</b>意图</div>
    <div class="stat"><b>${keysDoc.scopes.reduce((n, s) => n + s.bindings.length, 0)}</b>键位</div>
    <div class="stat"><b>${keysDoc.scopes.length}</b>作用域</div>
    <div class="stat"><b>${focusDoc.surfaces.length}</b>焦点表面</div>
    <div class="stat"><b>${patternsDoc.patterns.length}</b>对标模式</div>
    <div class="stat"><b>${intentsDoc.intents.filter((it) => implOf(it.id)).length}/${intentsDoc.intents.length}</b>已实现</div>
    <div class="stat"><b>${intentsDoc.intents.filter((it) => testedOf(it.id)).length}</b>有测试</div>
  </div>
  <div class="search"><input id="q" type="search" placeholder="搜意图、中文、键位…（例：Esc、表格、提交）" autocomplete="off"></div>
</div></header>
<main class="wrap">
  <section>
    <h2>意图字典 <span class="tag">按组件分组 · 键位自动关联</span></h2>
    <div class="grid" id="intents"></div>
    <div class="empty" id="empty" hidden>没有匹配的意图</div>
  </section>
  <section>
    <h2>键位作用域 <span class="tag">内层优先，数值大者先接收</span></h2>
    <div id="scopes"></div>
  </section>
  <section>
    <h2>焦点策略 <span class="tag">每个表面五个必答字段</span></h2>
    <div class="scroll"><table>
      <thead><tr><th>表面</th><th>顺序</th><th>初始焦点</th><th>陷阱</th><th>归还</th><th>可见</th></tr></thead>
      <tbody id="focus"></tbody>
    </table></div>
  </section>
  <section>
    <h2>行业模式对标 <span class="tag">每个组件声明 APG 模式与必需键，门禁逐项核对</span></h2>
    <div class="scroll"><table>
      <thead><tr><th>组件</th><th>模式</th><th>必需键</th><th>说明</th></tr></thead>
      <tbody id="patterns"></tbody>
    </table></div>
  </section>
  <section>
    <h2>保留键 <span class="tag">浏览器/系统占用，禁止绑定</span></h2>
    <div class="chips" id="reserved"></div>
  </section>
</main>
<footer>来源：design-system/A02_interaction/contracts/{intents,keys,focus}.json · 生成器：delivery/I01_build/generators/interaction/build.mjs · 手改即被门禁拦下</footer>
<script>
const DATA = ${dataJson};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $ = (id) => document.getElementById(id);

function intentCard(it){
  const keys = it.keys.length ? it.keys.map(k=>'<span class="chip key">'+esc(k)+'</span>').join('') : '<span class="chip">仅指针</span>';
  const payload = it.payload.length ? '<div class="payload">载荷：'+it.payload.map(esc).join(' · ')+'</div>' : '';
  return '<div class="card" data-text="'+esc([it.id,it.zh,it.ownerZh,it.keys.join(' '),it.trigger.join(' ')].join(' ').toLowerCase())+'">'
    +'<div class="id">'+esc(it.id)+'</div><div class="zh">'+esc(it.zh)+'</div>'
    +'<div class="chips"><span class="chip">'+esc(it.ownerZh)+'</span>'
    +it.trigger.map(t=>'<span class="chip">'+esc(t)+'</span>').join('')
    +'<span class="chip '+it.stage.toLowerCase()+'">'+esc(it.stage)+' '+esc(it.mode)+'</span>'
    +keys+'</div>'
    +'<div class="chips" style="margin-top:8px">'
    +(it.impl?'<span class="chip ok">已实现</span>':'<span class="chip">未实现</span>')
    +(it.tested?'<span class="chip ok">有测试</span>':'<span class="chip">无测试</span>')
    +(it.impl?'<span class="chip mono">'+esc(it.impl.replace('behaviors/',''))+'</span>':'')
    +'</div>'+payload+'</div>';
}

function render(filter){
  const q=(filter||'').trim().toLowerCase();
  let n=0;
  $('intents').innerHTML = DATA.intents.map(it=>{
    const card=intentCard(it);
    if(!q) {n++; return card;}
    const hit = card.includes('data-text="') && card.split('data-text="')[1].split('"')[0].includes(q);
    if(hit) n++;
    return hit?card:'';
  }).join('');
  $('empty').hidden = n>0;
}

$('scopes').innerHTML = DATA.scopes.map(s=>{
  const rows = s.bindings.map(b=>'<tr><td class="mono">'+esc(b.key)+'</td><td class="mono">'+esc(b.intent)+'</td><td>'+esc((b.when||[]).join(' + ')||'—')+'</td><td>'+esc(b.zh)+'</td></tr>').join('');
  return '<div class="scope"><h3>'+esc(s.zh)+' <span class="mono" style="font-size:12px;color:var(--text-2)">'+esc(s.id)+'</span><span class="p">优先级 '+s.priority+'</span></h3>'
    +'<div class="scroll"><table><thead><tr><th>键</th><th>意图</th><th>条件</th><th>说明</th></tr></thead><tbody>'+rows+'</tbody></table></div></div>';
}).join('');

$('focus').innerHTML = DATA.focus.map(f=>'<tr><td><b>'+esc(f.zh)+'</b><br><span class="mono" style="font-size:11px;color:var(--text-3)">'+esc(f.id)+'</span></td><td>'+esc(f.order)+'</td><td>'+esc(f.initial)+'</td><td>'+esc(f.trap)+'</td><td>'+esc(f.restore)+'</td><td>'+esc(f.visible)+'</td></tr>').join('');

$('patterns').innerHTML = DATA.patterns.map(p=>'<tr><td><b>'+esc(p.component)+'</b></td><td class="mono">'+esc(p.pattern)+'</td><td>'+(p.keys.length?p.keys.map(k=>'<span class="chip key">'+esc(k)+'</span>').join(' '):'—')+'</td><td>'+esc(p.note||'')+'</td></tr>').join('');

$('reserved').innerHTML = DATA.reserved.map(r=>'<span class="chip key">'+esc(r.key)+'</span><span class="chip">'+esc(r.zh)+'</span>').join('');

render('');
$('q').addEventListener('input', e=>render(e.target.value));
</script>
</body>
</html>
`;

const outputs = [
  [path.join(layer, 'docs/交互契约对照表.md'), md],
  [path.join(layer, 'dist/interaction-contracts.json'), JSON.stringify(bundle, null, 2) + '\n'],
];

let drift = 0;
for (const [file, content] of outputs) {
  const exists = fs.existsSync(file);
  const current = exists ? fs.readFileSync(file, 'utf8') : null;
  if (check) {
    if (current !== content) {
      console.error(`✗ 生成物不一致：${path.relative(root, file)}`);
      drift++;
    }
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`${exists ? '更新' : '新建'} ${path.relative(root, file)}`);
  }
}
if (check) {
  if (drift) {
    console.error(`交互契约生成物检查失败：${drift} 个文件与契约不一致，跑 node delivery/I01_build/generators/interaction/build.mjs 重生成。`);
    process.exit(1);
  }
  console.log('交互契约生成物检查通过：对照表、分发包、矩阵页与契约一致。');
}

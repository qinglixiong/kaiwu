import { planFromManifest, studioMilestoneProgress, type StudioContext, type StudioDraft, type StudioPlan, type StudioProject, type StudioMilestoneProgress } from './core.ts';

export function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const CSS = `
:root{color-scheme:light;--bg:#f6f4ef;--surface:#fff;--ink:#1f2925;--muted:#5c6a63;--line:#dfe5df;--accent:#1f6f5c;--accent-soft:#e3f0eb;--warm:#b45a2a;--radius:16px;--shadow:0 10px 30px rgba(31,41,37,.07);font-family:"Avenir Next","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);line-height:1.65;-webkit-font-smoothing:antialiased}a{color:inherit;text-decoration:none}
.shell{width:min(1120px,calc(100% - 40px));margin:0 auto}
.topbar{position:sticky;top:0;z-index:10;background:rgba(246,244,239,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.topbar-inner{display:flex;align-items:center;justify-content:space-between;height:64px;gap:16px}
.brand{display:inline-flex;align-items:center;gap:10px;font-weight:600;letter-spacing:-.01em}.brand-mark{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:var(--ink);color:#fff;font-size:14px;font-weight:600}
.nav{display:flex;gap:6px;flex-wrap:wrap}.nav a{padding:7px 12px;border-radius:999px;color:var(--muted);font-size:13px}.nav a:hover{color:var(--ink)}.nav a.is-active{background:var(--ink);color:#fff}
.ws-pill{font-size:12px;color:var(--muted);border:1px solid var(--line);background:var(--surface);padding:5px 10px;border-radius:999px;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
main{padding:36px 0 70px}
.hero{padding:22px 0 28px;max-width:780px}.eyebrow{margin:0 0 10px;color:var(--accent);font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase}
h1{margin:0;font-size:clamp(30px,5vw,46px);line-height:1.14;letter-spacing:-.03em}h2{margin:0;font-size:22px;letter-spacing:-.02em}h3{margin:0;font-size:17px}
.lead{margin:14px 0 0;color:var(--muted);font-size:16px;max-width:640px}
.grid{display:grid;gap:18px}.grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}.grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:22px;box-shadow:var(--shadow)}
.card h3{margin-bottom:8px}.card p{margin:0;color:var(--muted);font-size:14px}
.section{margin-top:34px}.section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:16px}
.meta{color:var(--muted);font-size:12px}.tag{display:inline-block;padding:3px 9px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:600}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid var(--line);color:var(--muted);background:var(--bg)}
.badge.approved{background:#e3f0eb;border-color:#bfdccf;color:#1f6f5c}.badge.open{background:#fbf1e6;border-color:#efd6bd;color:#9a4f21}.badge.unknown{background:#f0f0f0;color:#555}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 16px;border-radius:12px;border:1px solid var(--ink);background:var(--ink);color:#fff;font:inherit;font-size:14px;font-weight:500;cursor:pointer}.btn:hover{opacity:.92}.btn.secondary{background:transparent;color:var(--ink)}.btn.ghost{border-color:var(--line);background:var(--surface);color:var(--ink)}.btn.small{padding:6px 11px;font-size:12px;border-radius:9px}
form{margin:0}.field{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}.field label{font-size:12px;font-weight:600;color:var(--muted)}
input[type=text],input[type=search],textarea,select{width:100%;padding:11px 13px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit;font-size:14px;outline:none}textarea{min-height:96px;resize:vertical}input:focus,textarea:focus,select:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.row{display:flex;gap:12px;flex-wrap:wrap}.row>*{flex:1;min-width:180px}
.project-card{display:flex;flex-direction:column;gap:8px;transition:transform .16s ease,border-color .16s ease}.project-card:hover{transform:translateY(-2px);border-color:var(--accent)}
.project-card .foot{display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:8px;flex-wrap:wrap}
.entry{display:flex;gap:12px;padding:13px 0;border-top:1px solid var(--line)}.entry:first-child{border-top:0}.entry input[type=checkbox]{margin-top:5px;width:16px;height:16px;accent-color:var(--accent)}.entry-body{flex:1;min-width:0}.entry-title{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px}.entry-id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--muted)}
.notice{padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--surface);font-size:13px;color:var(--muted);margin-bottom:16px}.notice.warn{background:#fbf1e6;border-color:#efd6bd;color:#7a3f19}.notice.ok{background:#e3f0eb;border-color:#bfdccf;color:#1f5c4b}
.empty{padding:34px 20px;border:1px dashed var(--line);border-radius:var(--radius);text-align:center;background:var(--surface)}.empty p{color:var(--muted);margin:6px 0 0}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}th,td{padding:12px 14px;text-align:left;font-size:13px;border-top:1px solid var(--line);vertical-align:top}th{border-top:0;background:var(--bg);color:var(--muted);font-size:12px;font-weight:600}
.kv{display:grid;grid-template-columns:120px 1fr;gap:8px 14px;font-size:13px}.kv dt{color:var(--muted)}.kv dd{margin:0;word-break:break-all}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
footer{border-top:1px solid var(--line);padding:20px 0 30px;color:var(--muted);font-size:12px}
@media(max-width:860px){.grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:620px){.shell{width:min(calc(100% - 28px),1120px)}.grid-2,.grid-3{grid-template-columns:1fr}.topbar-inner{height:auto;padding:10px 0;align-items:flex-start;flex-direction:column}.ws-pill{max-width:100%}}
`;

export function layout(title: string, active: 'projects' | 'capabilities' | 'workspace', body: string, workspaceRoot?: string): string {
  const nav = (key: string, href: string, label: string): string => `<a href="${href}" class="${active === key ? 'is-active' : ''}">${label}</a>`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(title)} · Kaiwu Studio</title>
<style>${CSS}</style>
</head>
<body>
<header class="topbar"><div class="shell topbar-inner">
  <a class="brand" href="/"><span class="brand-mark">K</span><span>Kaiwu Studio</span></a>
  <nav class="nav">${nav('projects', '/', '项目')}${nav('capabilities', '/capabilities', '平台能力')}${nav('workspace', '/workspace', '工作区')}</nav>
  <span class="ws-pill" title="${escapeHtml(workspaceRoot ?? '')}">${workspaceRoot ? escapeHtml(workspaceRoot) : '未选择工作区'}</span>
</div></header>
<main><div class="shell">${body}</div></main>
<footer><div class="shell">Kaiwu Studio · 平台内嵌本地工作区 · 决策与上下文写回项目/工作区，不依赖账号或云端数据库</div></footer>
</body></html>`;
}

export interface CatalogEntry {
  asset: string;
  version?: string;
  source?: string;
  side?: string;
  kind?: string;
  summary?: string;
  contractSurface?: boolean;
  dependencies?: unknown[];
}

export function renderWorkspaceSetup(error?: string): string {
  return layout('选择工作区', 'workspace', `
    <section class="hero"><p class="eyebrow">本地工作区</p><h1>先选择一个工作区</h1><p class="lead">Studio 读取本地工作区中的项目与决策，不创建云端账号。可以初始化一个新工作区，或填入已有工作区目录。</p></section>
    ${error ? `<div class="notice warn">${escapeHtml(error)}</div>` : ''}
    <div class="grid grid-2">
      <form class="card" method="post" action="/workspace/init">
        <h3>初始化新工作区</h3><p>创建一个目录，生成 .kaiwu/ 本地登记与 projects/。</p>
        <div class="field" style="margin-top:14px"><label for="path">工作区目录</label><input id="path" name="path" type="text" required placeholder="/Users/you/Kaiwu" value=""/></div>
        <div class="field"><label for="name">工作区名称</label><input id="name" name="name" type="text" placeholder="My Workspace"/></div>
        <button class="btn" type="submit">初始化并打开</button>
      </form>
      <form class="card" method="post" action="/workspace/open">
        <h3>打开已有工作区</h3><p>填入已初始化的工作区根目录，直接读取其中项目。</p>
        <div class="field" style="margin-top:14px"><label for="open-path">工作区目录</label><input id="open-path" name="path" type="text" required placeholder="/Users/you/Kaiwu"/></div>
        <button class="btn secondary" type="submit">打开工作区</button>
      </form>
    </div>`, undefined);
}

export function renderDashboard(workspaceRoot: string, projects: StudioProject[], templates: ReadonlyArray<{ kind: string }>): string {
  const approvedCount = projects.filter((project) => project.context?.entries.some((entry) => entry.kind === 'approved-decision')).length;
  const cards = projects.length === 0
    ? `<div class="empty"><h3>还没有项目</h3><p>在上方输入一句需求，Studio 会生成未批准的上下文，由你确认后再创建独立项目。</p></div>`
    : `<div class="grid grid-3">${projects.map((project) => {
      const context = project.context;
      const approved = context?.entries.filter((entry) => entry.kind === 'approved-decision').length ?? 0;
      const total = context?.entries.length ?? 0;
      return `<a class="card project-card" href="/projects/${encodeURIComponent(project.memberId)}">
        <div class="row" style="align-items:center;justify-content:space-between"><span class="tag">${escapeHtml(project.manifest.kind)}</span><span class="meta">${escapeHtml(project.memberId)}</span></div>
        <h3>${escapeHtml(project.manifest.name)}</h3>
        <p>${escapeHtml(project.manifest.description ?? '独立项目')}</p>
        <div class="foot"><span class="meta">${context ? `已批准 ${approved}/${total} 条` : '无项目上下文'}</span><span class="meta">${escapeHtml(project.manifest.projectId.slice(0, 8))}…</span></div>
      </a>`;
    }).join('')}</div>`;

  return layout('项目', 'projects', `
    <section class="hero"><p class="eyebrow">平台内嵌 · 本地运行 · 无账号</p><h1>把想法变成可确认、可执行的项目定义</h1><p class="lead">先由 Studio 生成未批准的 AI 建议，再由你显式批准；只有已批准决策才会用于创建独立项目。</p></section>
    <div class="grid grid-2">
      <form class="card" method="post" action="/plan">
        <h3>从一句需求开始</h3><p>描述你想做的产品；Studio 只生成建议，不会自动批准或直接写源码。</p>
        <div class="field" style="margin-top:14px"><label for="requirement">自然语言需求</label><textarea id="requirement" name="requirement" required placeholder="例如：我想做一个个人博客官网，展示文章并支持搜索"></textarea></div>
        <div class="row">
          <div class="field"><label for="name">项目名称（slug，可选）</label><input id="name" name="name" type="text" placeholder="自动从需求推导"/></div>
          <div class="field"><label for="template">模板提示</label><select id="template" name="template">${templates.map((item) => `<option value="${escapeHtml(item.kind)}">${escapeHtml(item.kind)}</option>`).join('')}</select></div>
        </div>
        <button class="btn" type="submit">生成未批准上下文</button>
      </form>
      <div class="card">
        <h3>当前工作区</h3>
        <dl class="kv" style="margin-top:12px">
          <dt>工作区</dt><dd class="mono">${escapeHtml(workspaceRoot)}</dd>
          <dt>项目</dt><dd>${projects.length} 个（${approvedCount} 个已有批准决策）</dd>
          <dt>能力目录</dt><dd><a href="/capabilities" style="text-decoration:underline">浏览平台能力与版本</a></dd>
        </dl>
        <div class="notice" style="margin-top:16px">项目、上下文与决策都写回工作区/项目文件；Studio 不另建项目数据库。</div>
      </div>
    </div>
    <section class="section"><div class="section-head"><div><p class="eyebrow">自动发现</p><h2>工作区中的项目</h2></div><span class="meta">从 kaiwu.workspace.json / 本地登记与项目 Manifest 读取</span></div>${cards}</section>
  `, workspaceRoot);
}

function entryBadge(entry: { kind: string; status: string }): string {
  const cls = entry.kind === 'approved-decision' ? 'approved' : entry.kind === 'unknown' ? 'unknown' : 'open';
  return `<span class="badge ${cls}">${escapeHtml(entry.kind)} / ${escapeHtml(entry.status)}</span>`;
}

function stepBadges(step: StudioMilestoneProgress): string {
  const task = step.taskStatus === 'completed' ? '<span class="badge approved">已完成</span>' : step.taskStatus === 'open' ? '<span class="badge open">未开工</span>' : '<span class="badge unknown">未登记任务</span>';
  const acceptance = step.acceptanceStatus === 'passed' ? '<span class="badge approved">验收通过</span>' : step.acceptanceStatus === 'failed' ? '<span class="badge unknown">验收未通过</span>' : step.acceptanceStatus === 'pending' ? '<span class="badge open">待验收</span>' : '<span class="badge unknown">未登记验收</span>';
  return task + ' ' + acceptance;
}

function renderPlanSection(plan: StudioPlan, context?: StudioContext): string {
  const steps = studioMilestoneProgress(plan, context);
  const list = (items: readonly string[]): string => `<ul style="margin:6px 0 0;padding-left:18px">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
  return `<div class="card">
    <div class="section-head" style="margin-bottom:8px"><div><p class="eyebrow" style="margin-bottom:4px">技术规划 · AI 技术主控维护</p><h3>${escapeHtml(plan.summary)}</h3></div><span class="badge approved">${escapeHtml(plan.source)}</span></div>
    <div class="grid grid-2" style="margin-top:14px">
      <div><h3>产品范围</h3><p class="meta">目标用户：${escapeHtml(plan.targetUsers.join('、') || '待确认')}</p><p class="meta" style="margin-top:6px">首期场景</p>${list(plan.coreScenarios)}<p class="meta" style="margin-top:8px">不做范围</p>${list(plan.outOfScope)}</div>
      <div><h3>模块与目录结构</h3><table style="margin-top:8px"><thead><tr><th>模块</th><th>职责</th><th>目录 / 入口</th></tr></thead><tbody>${plan.modules.map((mod) => `<tr><td><strong>${escapeHtml(mod.id)}</strong><div class="meta">${escapeHtml(mod.name)}</div></td><td>${escapeHtml(mod.responsibility)}</td><td class="mono">${escapeHtml(mod.directory)}<br>${escapeHtml(mod.entrypoint)}</td></tr>`).join('')}</tbody></table></div>
    </div>
    <div class="grid grid-2" style="margin-top:14px">
      <div><h3>数据与契约约束</h3>${list(plan.dataAndContracts)}<h3 style="margin-top:12px">验证命令</h3>${list(plan.verification)}</div>
      <div><h3>分步推演</h3><p class="meta">按里程碑顺序推进；状态取自 project-context 的 task-&lt;id&gt; / acc-&lt;id&gt;。</p><table style="margin-top:8px"><thead><tr><th>步骤</th><th>里程碑与切片</th><th>验收条件</th><th>状态</th></tr></thead><tbody>${steps.map((step) => `<tr><td><strong>第 ${step.step} 步</strong><div class="meta">共 ${step.total} 步</div></td><td><strong>${escapeHtml(step.id)}</strong><div>${escapeHtml(step.title)}</div><div class="meta">${escapeHtml(step.slice)}</div></td><td>${escapeHtml(step.acceptance)}</td><td>${stepBadges(step)}</td></tr>`).join('')}</tbody></table><p class="meta">规划来源：${escapeHtml(plan.source === 'ai' ? 'AI 技术主控定制' : 'Studio 基线模板切片')}${plan.source === 'baseline' ? '（尚未按本需求定制）' : ''}</p></div>
    </div>
  </div>`;
}

export function renderDraft(name: string, draft: StudioDraft, templates: ReadonlyArray<{ kind: string }>, error?: string): string {
  const context = draft.context;
  const approvable = context.entries.filter((entry) => ['ai-suggestion', 'user-requirement', 'assumption'].includes(entry.kind) && entry.status === 'open');
  const approved = context.entries.filter((entry) => entry.kind === 'approved-decision' && entry.status === 'approved');
  const templateDefault = draft.template;
  return layout('批准建议', 'projects', `
    <section class="hero"><p class="eyebrow">草稿 · 规划待确认</p><h1>${escapeHtml(context.intent)}</h1><p class="lead">先确认产品决策，再按技术规划创建独立项目；技术方案由 AI 技术主控维护，不需要你选择目录或框架。</p></section>
    ${error ? `<div class="notice warn">${escapeHtml(error)}</div>` : ''}
    <section class="section"><div class="section-head"><div><p class="eyebrow">第一步 · 查看规划</p><h2>产品与技术方案</h2></div><span class="meta">模板：${escapeHtml(draft.template)} · 模块 ${draft.plan.modules.length} 个</span></div>
      ${renderPlanSection(draft.plan, draft.context)}
    </section>
    <div class="grid grid-2" style="align-items:start;margin-top:24px">
      <div class="card">
        <h3>上下文条目</h3>
        <p>${context.entries.length} 条；其中 ${approvable.length} 条可由用户显式批准。</p>
        <div style="margin-top:12px">${context.entries.map((entry) => `<div class="entry"><div class="entry-body"><div class="entry-title">${entryBadge(entry)}<span class="entry-id">${escapeHtml(entry.id)}</span></div><div>${escapeHtml(entry.statement)}</div>${entry.approvedBy ? `<div class="meta">批准人：${escapeHtml(entry.approvedBy)}</div>` : ''}</div></div>`).join('')}</div>
      </div>
      <form class="card" method="post" action="/drafts/${encodeURIComponent(name)}/approve">
        <h3>第二步 · 显式批准并创建项目</h3>
        <p>勾选你认可的产品决策；批准后它们会变成 approved-decision 并记录批准人。创建项目会按上面的技术规划生成模块目录与骨架。</p>
        <div style="margin-top:12px">${approvable.map((entry) => `<label class="entry" style="cursor:pointer"><input type="checkbox" name="ids" value="${escapeHtml(entry.id)}"/><span class="entry-body"><span class="entry-title">${entryBadge(entry)}<span class="entry-id">${escapeHtml(entry.id)}</span></span><span>${escapeHtml(entry.statement)}</span></span></label>`).join('')}</div>
        <div class="field" style="margin-top:14px"><label for="approvedBy">批准人（必填）</label><input id="approvedBy" name="approvedBy" type="text" required placeholder="你的名字"/></div>
        <div class="field"><label for="template">创建模板（仅当“建议模板”未批准时使用）</label><select id="template" name="template">${templates.map((item) => `<option value="${escapeHtml(item.kind)}" ${item.kind === templateDefault ? 'selected' : ''}>${escapeHtml(item.kind)}</option>`).join('')}</select></div>
        <div class="notice" style="margin-bottom:12px">已批准 ${approved.length} 条产品决策；至少需要一条用户显式批准。</div>
        <button class="btn" type="submit">批准所选并创建独立项目</button>
      </form>
    </div>
    <div style="margin-top:18px"><a class="btn secondary small" href="/">返回项目</a></div>`, undefined);
}

export function renderProject(project: StudioProject, previewAvailable: boolean, error?: string): string {
  const context = project.context;
  const plan = planFromManifest(project.manifest);
  const approvable = context?.entries.filter((entry) => ['ai-suggestion', 'user-requirement', 'assumption'].includes(entry.kind) && entry.status === 'open') ?? [];
  const approved = context?.entries.filter((entry) => entry.kind === 'approved-decision') ?? [];
  return layout(project.manifest.name, 'projects', `
    <section class="hero"><p class="eyebrow">独立项目 · 自动发现</p><h1>${escapeHtml(project.manifest.name)}</h1><p class="lead">${escapeHtml(project.manifest.description ?? '')}</p>
      <div class="row" style="margin-top:16px;max-width:620px"><a class="btn secondary small" href="/">返回项目</a>${previewAvailable ? `<a class="btn small" href="/preview/${encodeURIComponent(project.memberId)}/" target="_blank" rel="noreferrer">打开项目预览</a>` : ''}</div>
    </section>
    ${error ? `<div class="notice warn">${escapeHtml(error)}</div>` : ''}
    ${plan ? `<section class="section"><div class="section-head"><div><p class="eyebrow">已落盘规划</p><h2>项目结构</h2></div><span class="meta">模块 ${project.manifest.modules.length} 个 · 里程碑 ${plan.milestones.length} 个</span></div>${renderPlanSection(plan, context)}</section>` : '<div class="notice">这个项目由旧版流程创建，尚无 Studio 技术规划；建议补充规划后再改模块结构。</div>'}
    <div class="grid grid-2" style="align-items:start">
      <div class="card">
        <h3>工程身份</h3>
        <dl class="kv" style="margin-top:12px">
          <dt>projectId</dt><dd class="mono">${escapeHtml(project.manifest.projectId)}</dd>
          <dt>kind</dt><dd>${escapeHtml(project.manifest.kind)}</dd>
          <dt>根目录</dt><dd class="mono">${escapeHtml(project.rootPath)}</dd>
          <dt>上下文</dt><dd>${context ? `${context.entries.length} 条 · 已批准 ${approved.length} 条` : '暂无'}</dd>
        </dl>
        <div class="notice" style="margin-top:16px">项目由 kaiwu.project.json 标识；移动或重命名不改变 projectId。</div>
      </div>
      <div class="card">
        <h3>项目上下文</h3>
        ${context ? `<div style="margin-top:12px">${context.entries.map((entry) => `<div class="entry"><div class="entry-body"><div class="entry-title">${entryBadge(entry)}<span class="entry-id">${escapeHtml(entry.id)}</span></div><div>${escapeHtml(entry.statement)}</div>${entry.approvedBy ? `<div class="meta">批准人：${escapeHtml(entry.approvedBy)}</div>` : ''}</div></div>`).join('')}</div>` : '<p>这个项目还没有 Studio 上下文。</p>'}
      </div>
    </div>
    ${approvable.length ? `<section class="section"><div class="card"><h3>继续批准未决建议</h3><form method="post" action="/projects/${encodeURIComponent(project.memberId)}/approve" style="margin-top:12px">${approvable.map((entry) => `<label class="entry" style="cursor:pointer"><input type="checkbox" name="ids" value="${escapeHtml(entry.id)}"/><span class="entry-body"><span class="entry-title">${entryBadge(entry)}<span class="entry-id">${escapeHtml(entry.id)}</span></span><span>${escapeHtml(entry.statement)}</span></span></label>`).join('')}<div class="field" style="margin-top:12px"><label for="approvedBy">批准人</label><input id="approvedBy" name="approvedBy" type="text" required/></div><button class="btn" type="submit">批准所选</button></form></div></section>` : ''}
  `, project.rootPath);
}

export function renderCapabilities(entries: CatalogEntry[], query: string): string {
  const q = query.trim().toLowerCase();
  const visible = entries.filter((entry) => !q || [entry.asset, entry.summary, entry.kind, entry.side, entry.source].join(' ').toLowerCase().includes(q));
  return layout('平台能力', 'capabilities', `
    <section class="hero"><p class="eyebrow">真实平台能力 · 来自资产目录</p><h1>平台现在有什么能力</h1><p class="lead">这里只读取平台权威资产目录，不维护第二份能力清单。共 ${entries.length} 项，当前显示 ${visible.length} 项。</p></section>
    <form class="card" method="get" action="/capabilities" style="margin-bottom:18px"><div class="row" style="align-items:flex-end"><div class="field" style="margin:0;flex:3"><label for="q">搜索能力</label><input id="q" name="q" type="search" value="${escapeHtml(query)}" placeholder="名称、职责、类型、消费侧…"/></div><button class="btn secondary" type="submit" style="flex:0 0 auto">搜索</button></div></form>
    ${visible.length === 0 ? `<div class="empty"><h3>没有匹配的能力</h3><p>换一个关键词试试。</p></div>` : `<table><thead><tr><th>能力</th><th>版本</th><th>消费侧 / 类型</th><th>职责</th></tr></thead><tbody>${visible.map((entry) => `<tr><td><strong>${escapeHtml(entry.asset)}</strong><div class="meta mono">${escapeHtml(entry.source ?? '')}</div></td><td>${escapeHtml(entry.version ?? '')}</td><td>${escapeHtml(entry.side ?? '')} / ${escapeHtml(entry.kind ?? '')}</td><td>${escapeHtml(entry.summary ?? '')}</td></tr>`).join('')}</tbody></table>`}
  `, undefined);
}

export function renderWorkspace(workspaceRoot: string, projects: StudioProject[]): string {
  return layout('工作区', 'workspace', `
    <section class="hero"><p class="eyebrow">本地工作区</p><h1>工作区与自动发现</h1><p class="lead">Studio 直接读取本地工作区 Manifest 与项目文件；没有云端账号，也没有第二份项目清单。</p></section>
    <div class="grid grid-2" style="align-items:start">
      <div class="card"><h3>当前工作区</h3><dl class="kv" style="margin-top:12px"><dt>根目录</dt><dd class="mono">${escapeHtml(workspaceRoot)}</dd><dt>项目数</dt><dd>${projects.length}</dd><dt>发现方式</dt><dd>kaiwu.workspace.json + .kaiwu/workspace.local.json + kaiwu.project.json</dd></dl></div>
      <form class="card" method="post" action="/workspace/open"><h3>切换工作区</h3><p>填入另一个本地工作区目录。</p><div class="field" style="margin-top:12px"><label for="path">工作区目录</label><input id="path" name="path" type="text" required placeholder="/Users/you/OtherWorkspace"/></div><button class="btn secondary" type="submit">打开</button></form>
    </div>
    <section class="section"><div class="section-head"><h2>项目</h2></div>${projects.length === 0 ? '<div class="empty"><p>工作区还没有项目。</p></div>' : `<table><thead><tr><th>成员</th><th>名称</th><th>类型</th><th>projectId</th><th>上下文</th></tr></thead><tbody>${projects.map((project) => `<tr><td><a href="/projects/${encodeURIComponent(project.memberId)}" style="text-decoration:underline">${escapeHtml(project.memberId)}</a></td><td>${escapeHtml(project.manifest.name)}</td><td>${escapeHtml(project.manifest.kind)}</td><td class="mono">${escapeHtml(project.manifest.projectId)}</td><td>${project.context ? `${project.context.entries.length} 条` : '暂无'}</td></tr>`).join('')}</tbody></table>`}</section>
  `, workspaceRoot);
}

export function renderError(title: string, message: string, workspaceRoot?: string): string {
  return layout(title, 'projects', `<section class="hero"><p class="eyebrow">出错了</p><h1>${escapeHtml(title)}</h1><p class="lead">${escapeHtml(message)}</p><p style="margin-top:18px"><a class="btn secondary" href="/">返回项目</a></p></section>`, workspaceRoot);
}

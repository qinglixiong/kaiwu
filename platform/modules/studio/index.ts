/** Studio 模块入口（第三层）：在统一应用内完成需求 → 规划 → 显式批准 → 按方案创建独立项目。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';
import { draftPath, readStudioDraft, studioMilestoneProgress, type StudioContext, type StudioPlan, type StudioMilestoneProgress } from '../../studio/core.ts';
import type { TemplateResourceSource } from '../../tools/create-product.ts';

function entryBadge(entry: { kind: string; status: string }): string {
  const tone = entry.kind === 'approved-decision' ? 'ok' : entry.kind === 'unknown' ? 'warn' : 'neutral';
  return badge(`${entry.kind} / ${entry.status}`, tone);
}

function taskBadge(step: StudioMilestoneProgress): string {
  if (step.taskStatus === 'completed') return badge('已完成', 'ok');
  if (step.taskStatus === 'open') return badge('未开工');
  return badge('未登记任务', 'warn');
}

function acceptanceBadge(step: StudioMilestoneProgress): string {
  if (step.acceptanceStatus === 'passed') return badge('验收通过', 'ok');
  if (step.acceptanceStatus === 'failed') return badge('验收未通过', 'danger');
  if (step.acceptanceStatus === 'pending') return badge('待验收');
  return badge('未登记验收', 'warn');
}

function renderSteps(context: StudioContext, plan: StudioPlan): string {
  const steps = studioMilestoneProgress(plan, context);
  const done = steps.filter((step) => step.taskStatus === 'completed').length;
  const rows = steps
    .map((step) => `<tr>
      <td><strong>第 ${step.step} 步</strong><div class="kw-muted">共 ${step.total} 步</div></td>
      <td><strong>${esc(step.id)}</strong><div class="kw-muted">${esc(step.title)}</div></td>
      <td>${esc(step.slice)}</td>
      <td>${esc(step.acceptance)}</td>
      <td>${taskBadge(step)}${acceptanceBadge(step)}</td>
    </tr>`)
    .join('');
  const source = plan.source === 'ai' ? badge('AI 技术主控定制', 'ok') : badge('基线模板切片', 'warn');
  const gap = plan.source === 'baseline'
    ? '<p class="kw-muted">这些切片由 Studio 基线生成器按需求模板产出，还不是针对本需求的定制推演；换成 AI 技术主控定制的规划（source=ai）后会逐条贴合本需求。</p>'
    : '<p class="kw-muted">这些切片来自 AI 技术主控维护的定制规划。</p>';
  return `<div class="kw-inline"><h3>分步推演</h3>${badge(`共 ${steps.length} 步`)}${badge(`已完成 ${done} 步`, done > 0 ? 'ok' : 'neutral')}${source}</div>
    <p class="kw-muted">按里程碑顺序推进：前一步没有通过验收，后一步不开始。验收条件为规划原文，本页只展示任务与验收状态，不自行判定是否通过。</p>
    <table class="kw-table"><thead><tr><th>步骤</th><th>里程碑</th><th>交付切片</th><th>验收条件</th><th>状态</th></tr></thead><tbody>${rows}</tbody></table>
    ${gap}`;
}

function renderPlan(context: StudioContext, plan: StudioPlan): string {
  const list = (items: readonly string[]): string => `<ul class="kw-list">${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
  const modules = plan.modules.map((mod) => `<tr><td><strong>${esc(mod.id)}</strong><div class="kw-muted">${esc(mod.name)}</div></td><td>${esc(mod.responsibility)}</td><td><code>${esc(mod.directory)}</code><div class="kw-muted"><code>${esc(mod.entrypoint)}</code></div></td></tr>`).join('');
  const directories = plan.directories.map((dir) => `<li><code>${esc(dir.path)}</code><span class="kw-muted">${esc(dir.purpose)}</span></li>`).join('');
  return `<div class="kw-stack">
    <div class="kw-inline"><h2 class="kw-section-title">技术规划</h2>${badge(plan.source === 'ai' ? 'AI 技术主控方案' : 'Studio 基线方案')}${badge(`模块 ${plan.modules.length} 个`)}${badge(`里程碑 ${plan.milestones.length} 个`)}</div>
    <p class="kw-muted">${esc(plan.summary)}</p>
    <div class="kw-grid">
      <div class="kw-card"><h3>目标用户</h3>${list(plan.targetUsers)}</div>
      <div class="kw-card"><h3>首期场景</h3>${list(plan.coreScenarios)}</div>
      <div class="kw-card"><h3>首期范围</h3>${list(plan.inScope)}</div>
      <div class="kw-card"><h3>不做范围</h3>${list(plan.outOfScope)}</div>
    </div>
    <h3>模块与职责</h3>
    <table class="kw-table"><thead><tr><th>模块</th><th>职责</th><th>目录 / 入口</th></tr></thead><tbody>${modules}</tbody></table>
    <h3>目录规划</h3>
    <ul class="kw-list">${directories}</ul>
    <div class="kw-grid">
      <div class="kw-card"><h3>数据与契约</h3>${list(plan.dataAndContracts)}</div>
      <div class="kw-card"><h3>验证方式</h3>${list(plan.verification)}</div>
    </div>
    ${renderSteps(context, plan)}
  </div>`;
}

function renderDraftDetail(ctx: AppContext, name: string): ModulePageResult | null {
  if (!ctx.workspace) return null;
  const source: TemplateResourceSource | undefined = ctx.resourcesRoot === undefined ? undefined : { root: ctx.resourcesRoot };
  const draft = readStudioDraft(draftPath(ctx.workspace.rootPath, name), source);
  if (!draft) {
    return { title: '创建应用', html: pageHead('创建应用', '草稿详情') + emptyState('草稿不存在或已失效。', '<a class="kw-btn is-secondary is-md" href="#/studio.start">返回创建应用</a>') };
  }
  const approvable = draft.context.entries.filter((entry) => ['ai-suggestion', 'user-requirement', 'assumption'].includes(entry.kind) && entry.status === 'open');
  const approved = draft.context.entries.filter((entry) => entry.kind === 'approved-decision' && entry.status === 'approved');
  const entryRows = draft.context.entries.map((entry) => `<li>${entryBadge(entry)}<span class="kw-inline">${esc(entry.statement)}</span>${entry.approvedBy ? `<span class="kw-meta">批准人：${esc(entry.approvedBy)}</span>` : ''}</li>`).join('');
  const approvalForm = approvable.length
    ? `<form class="kw-form kw-card" data-kw-post action="/api/studio/drafts/${encodeURIComponent(draft.name)}/approve">
        <h2 class="kw-section-title">2 显式批准产品决策</h2>
        <p class="kw-muted">勾选你认可的产品范围与模板建议，并填写批准人。AI 建议、假设和任务不能被当作已批准需求。</p>
        <div class="kw-stack">${approvable.map((entry) => `<label class="kw-inline" style="flex-direction:row;align-items:flex-start"><input type="checkbox" name="ids" value="${esc(entry.id)}" style="width:auto"/><span>${entryBadge(entry)} ${esc(entry.statement)}</span></label>`).join('')}</div>
        <label>批准人（必填）<input name="approvedBy" type="text" required placeholder="你的名字"/></label>
        <button class="kw-btn is-primary is-md" type="submit">批准所选产品决策</button>
        <p class="kw-form-error" role="alert"></p>
      </form>`
    : '<div class="kw-empty"><p>没有待批准的条目。</p></div>';
  const createForm = approved.length > 0
    ? `<form class="kw-form kw-card" data-kw-post action="/api/studio/drafts/${encodeURIComponent(draft.name)}/create">
        <h2 class="kw-section-title">3 按规划创建独立项目</h2>
        <p class="kw-muted">将按上方技术规划写入 kaiwu.project.json、创建模块目录与入口骨架，并把任务和验收写入 project-context.json；项目会创建在独立 Git 仓库中。</p>
        <button class="kw-btn is-primary is-md" type="submit">按已批准规划创建独立项目</button>
        <p class="kw-form-error" role="alert"></p>
      </form>`
    : '<div class="kw-empty"><p>还没有用户显式批准的产品决策；完成第 2 步后，创建项目按钮才会出现。</p></div>';
  return {
    title: '创建应用',
    html: pageHead('创建应用', `草稿 ${draft.name} · 模板 ${draft.template}`, '<a class="kw-btn is-md" href="#/studio.start">返回创建应用</a>')
      + `<div class="kw-stack">
          <div class="kw-card"><div class="kw-inline"><h2 class="kw-section-title">1 产品需求与规划</h2>${badge(draft.context.intent)}</div>${renderPlan(draft.context, draft.plan)}</div>
          <div class="kw-card"><h2 class="kw-section-title">产品上下文（用户决策）</h2><ul class="kw-list">${entryRows}</ul></div>
          ${approvalForm}
          ${createForm}
        </div>`,
  };
}

function renderStart(ctx: AppContext, params?: Readonly<Record<string, string>>): ModulePageResult {
  const draftName = params?.draft?.trim();
  if (draftName) {
    const detail = renderDraftDetail(ctx, draftName);
    if (detail) return detail;
  }
  if (!ctx.workspace) {
    return {
      title: '创建应用',
      html: pageHead('创建应用', 'Studio · 规划 → 确认 → 按方案创建独立项目')
        + emptyState('尚未打开本地工作区。请先初始化工作区，再用 --workspace 指定给统一应用：node kaiwu.ts workspace init --dir <目录> && node kaiwu.ts app --workspace <目录>', '<a class="kw-btn is-primary is-md" href="#/workspace.overview">查看工作区入口</a>'),
    };
  }

  const templates = ctx.profiles.length
    ? `<ul class="kw-list">${ctx.profiles.map((profile) => `<li><strong>${esc(profile.kind)}</strong>${badge(profile.projectKind)}<span class="kw-meta">模板 ${esc(profile.templateId)} @ ${esc(profile.templateVersion)}</span></li>`).join('')}</ul>`
    : emptyState('没有可用的产品模板。');
  const pending = ctx.pendingStudioDrafts.length
    ? `<ul class="kw-list">${ctx.pendingStudioDrafts.map((draft) => `<li><a class="kw-link" href="#/studio.start?draft=${encodeURIComponent(draft.name)}"><strong>${esc(draft.name)}</strong></a><span class="kw-muted">${esc(draft.intent)}</span><span class="kw-meta">${badge(`规划模块 ${draft.planModules}`, 'ok')}${badge(`待确认 ${draft.openEntries}`)}${badge(`已批准 ${draft.approvedDecisions}`, draft.approvedDecisions > 0 ? 'ok' : 'warn')}</span></li>`).join('')}</ul>`
    : emptyState('还没有待确认的规划草稿。');
  const projects = ctx.studioDrafts.length
    ? `<ul class="kw-list">${ctx.studioDrafts.map((draft) => `<li><strong>${esc(draft.memberId)}</strong><span class="kw-muted">${esc(draft.intent)}</span><span class="kw-meta">${badge(`规划模块 ${draft.planModules ?? 0}`, draft.hasPlan ? 'ok' : 'warn')}${badge(`已批准决策 ${draft.approvedDecisions}`, draft.approvedDecisions > 0 ? 'ok' : 'warn')}${badge(`待确认 ${draft.openEntries}`)}${badge(`待验收 ${draft.acceptancePending}`)}</span></li>`).join('')}</ul>`
    : emptyState('还没有带产品上下文的项目。');

  const html = pageHead('创建应用', 'Studio · 先规划，再确认，后按方案创建', '<a class="kw-btn is-md" href="#/projects.list">查看已有项目</a>')
    + `<div class="kw-card">
        <div class="kw-inline"><h2 class="kw-section-title">从一句需求开始</h2>${badge('不写源码，先生成规划')}</div>
        <p class="kw-muted">Studio 生成未批准的产品上下文和可校验的技术规划（产品范围、模块边界、目录结构、验证方式与切片里程碑）。技术方案由 AI 技术主控维护，你只需要确认业务范围并填写批准人。</p>
        <form class="kw-form" data-kw-post action="/api/studio/drafts" method="post" style="margin-top:12px">
          <label>自然语言需求<textarea name="requirement" required placeholder="例如：我想做一个个人博客官网，展示文章并支持搜索"></textarea></label>
          <div class="kw-form-row">
            <label>项目名称（slug，可选）<input name="name" type="text" placeholder="自动从需求推导"/></label>
            <label>模板提示<select name="template">${ctx.profiles.map((profile) => `<option value="${esc(profile.kind)}">${esc(profile.kind)}</option>`).join('')}</select></label>
          </div>
          <button class="kw-btn is-primary is-md" type="submit">生成规划草案</button>
          <p class="kw-form-error" role="alert"></p>
        </form>
      </div>
      <div class="kw-grid">
        <div class="kw-card"><h2 class="kw-section-title">工作区</h2><dl class="kw-dl" style="margin-top:8px"><dt>工作区</dt><dd><code>${esc(ctx.workspace.rootPath)}</code></dd><dt>待确认草稿</dt><dd>${ctx.pendingStudioDrafts.length} 个</dd><dt>已有项目</dt><dd>${ctx.workspace.members.filter((member) => member.kind === 'project').length} 个</dd></dl></div>
        <div class="kw-card"><h2 class="kw-section-title">工作流</h2><ol class="kw-list"><li><strong>1 描述目标</strong><span class="kw-muted">生成产品上下文 + 技术规划，尚未批准</span></li><li><strong>2 确认规划</strong><span class="kw-muted">勾选批准的产品决策，填写批准人</span></li><li><strong>3 创建项目</strong><span class="kw-muted">按规划生成模块目录、清单、任务与验收</span></li></ol></div>
      </div>
      <h2 class="kw-section-title">待确认草稿（${ctx.pendingStudioDrafts.length}）</h2>${pending}
      <h2 class="kw-section-title">已有产品上下文（${ctx.studioDrafts.length}）</h2>${projects}
      <h2 class="kw-section-title">可用产品模板（${ctx.profiles.length}）</h2>${templates}`;
  return { title: '创建应用', html };
}

export const studioModule: KaiwuModule = {
  registration: {
    id: 'studio',
    titleKey: 'nav.studio',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'studio.start', path: '/studio', titleKey: 'page.studio', iconId: 'plus', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.studio', kind: 'page', labelKey: '创建应用', iconId: 'plus', order: 20, target: { routeId: 'studio.start' } }],
      },
    ],
  },
  pages: { 'studio.start': renderStart },
};
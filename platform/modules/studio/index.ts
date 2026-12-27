/** Studio 模块入口（第三层）：在统一应用内展示创建应用所需的真实模板与产品上下文概览。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

function renderStart(ctx: AppContext): ModulePageResult {
  const profiles = ctx.profiles.length
    ? `<ul class="kw-list">${ctx.profiles.map((profile) => `<li><strong>${esc(profile.kind)}</strong>${badge(profile.projectKind)}<span class="kw-meta">模板 ${esc(profile.templateId)} @ ${esc(profile.templateVersion)}</span></li>`).join('')}</ul>`
    : emptyState('没有可用的产品模板。');

  const drafts = ctx.studioDrafts.length
    ? `<ul class="kw-list">${ctx.studioDrafts.map((draft) => `<li><strong>${esc(draft.memberId)}</strong><span class="kw-meta">${esc(draft.intent)}</span>${badge(`已批准决策 ${draft.approvedDecisions}`, draft.approvedDecisions > 0 ? 'ok' : 'warn')}${badge(`待确认 ${draft.openEntries}`)}${badge(`待验收 ${draft.acceptancePending}`)}</li>`).join('')}</ul>`
    : emptyState('还没有带产品上下文的项目。');

  const html = pageHead('创建应用', 'Studio · 先理解真实界面与页面结构，再确认创建', '<a class="kw-btn is-primary is-md" href="#/projects.list">查看已有项目</a>')
    + `<div class="kw-grid">
        <div class="kw-card"><h2>1 描述目标</h2><p class="kw-muted">用自然语言说明想做什么，不需要先选择框架、数据库或云服务。</p></div>
        <div class="kw-card"><h2>2 查看真实预览</h2><p class="kw-muted">先看到可交互的页面与结构，再调整页面、导航与功能。</p></div>
        <div class="kw-card"><h2>3 确认创建</h2><p class="kw-muted">AI 形成产品蓝图与风险说明后，由你显式批准并创建独立项目。</p></div>
      </div>
      <h2 class="kw-section-title">可用产品模板（${ctx.profiles.length}）</h2>${profiles}
      <h2 class="kw-section-title">已有产品上下文（${ctx.studioDrafts.length}）</h2>${drafts}
      <div class="kw-alert">完整的分步创建与审批流程由平台内嵌 Studio 内核提供（<code>platform/studio</code>），当前统一应用页面先接入其真实数据概览；分步表单将在后续施工中直接嵌入本 Shell。</div>`;
  return { title: '创建应用', html };
}

export const studioModule: KaiwuModule = {
  registration: {
    id: 'studio',
    titleKey: 'nav.studio',
    slots: ['rail', 'content'],
    routes: [{ id: 'studio.start', path: '/studio', titleKey: 'page.studio', iconId: 'plus', tab: 'single' }],
    navItems: [{ id: 'nav.studio', moduleId: 'studio', routeId: 'studio.start', labelKey: '创建应用', iconId: 'plus', placement: 'rail', order: 20 }],
  },
  pages: { 'studio.start': renderStart },
};

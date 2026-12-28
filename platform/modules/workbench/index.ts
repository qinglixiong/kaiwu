/** 工作台模块（第三层）：进入统一应用后的首页，只展示真实工作区与项目数据。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

function renderHome(ctx: AppContext): ModulePageResult {
  const projects = (ctx.workspace?.members ?? []).filter((member) => member.kind === 'project');
  const workspaceCard = ctx.workspace
    ? `<div class="kw-card"><h2>当前工作区</h2><p><strong>${esc(ctx.workspace.name)}</strong></p><p class="kw-muted">${esc(ctx.workspace.rootPath)}</p><p class="kw-muted">${projects.length} 个项目 · ${ctx.workspace.members.length} 个成员</p></div>`
    : `<div class="kw-card"><h2>尚未打开工作区</h2><p class="kw-muted">启动时指定本地工作区，或在终端初始化：</p><pre class="kw-code-block">node kaiwu.ts workspace init ./my-workspace</pre><p class="kw-muted">然后运行：<code>node kaiwu.ts app --workspace ./my-workspace</code></p></div>`;

  const recent = projects.length
    ? `<ul class="kw-list">${projects.slice(0, 5).map((project) => `<li><strong>${esc(project.name ?? project.memberId)}</strong>${badge(project.projectKind ?? project.kind)}${project.hasContext ? badge('含产品上下文', 'ok') : ''}${project.exists ? '' : badge('路径缺失', 'danger')}<span class="kw-meta">${esc(project.path)}</span></li>`).join('')}</ul>`
    : emptyState('还没有项目。可以从“创建应用”开始，先看真实预览再确认创建。', '<a class="kw-btn is-primary is-md" href="#/studio.start">创建应用</a>');

  const html = pageHead('工作台', '真实本地数据 · Local 模式', '<a class="kw-btn is-primary is-md" href="#/studio.start">创建应用</a>')
    + `<div class="kw-grid">
        <div class="kw-card"><h2>下一步</h2><p class="kw-muted">从想法开始，先看真实预览和页面结构，再确认创建独立项目。</p><p style="margin-top:8px"><a class="kw-btn is-primary is-md" href="#/studio.start">开始创建应用</a></p></div>
        ${workspaceCard}
        <div class="kw-card"><h2>待处理</h2><p class="kw-muted">没有需要你确认的事项。</p></div>
      </div>
      <h2 class="kw-section-title">最近项目</h2>
      ${recent}`;
  return { title: '工作台', html };
}

export const workbenchModule: KaiwuModule = {
  registration: {
    id: 'workbench',
    titleKey: 'nav.workbench',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'workbench.home', path: '/', titleKey: 'page.workbench', iconId: 'home', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.workbench', kind: 'page', labelKey: '工作台', iconId: 'home', order: 10, target: { routeId: 'workbench.home' } }],
      },
    ],
  },
  pages: { 'workbench.home': renderHome },
};

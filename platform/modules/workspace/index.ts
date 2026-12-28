/** Workspace 模块（第三层）：工作空间与成员状态。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

function renderWorkspace(ctx: AppContext): ModulePageResult {
  if (!ctx.workspace) {
    return {
      title: '工作空间',
      html: pageHead('工作空间', 'Local 模式')
        + emptyState('尚未打开本地工作区。在终端运行：node kaiwu.ts workspace init <目录>，然后用 node kaiwu.ts app --workspace <目录> 启动。'),
    };
  }
  const ws = ctx.workspace;
  const rows = ws.members.length
    ? `<table class="kw-table"><thead><tr><th>成员</th><th>类型</th><th>范围</th><th>Git</th><th>路径</th><th>诊断</th></tr></thead><tbody>${ws.members.map((member) => `<tr>
        <td><strong>${esc(member.name ?? member.memberId)}</strong></td>
        <td>${esc(member.kind)}</td>
        <td>${esc(member.scope)}</td>
        <td>${badge(member.git, member.git === 'root' ? 'ok' : member.git === 'missing' ? 'danger' : 'warn')}</td>
        <td><code>${esc(member.path)}</code></td>
        <td>${member.diagnostics.length ? badge(`${member.diagnostics.length} 条`, 'danger') : badge('正常', 'ok')}</td>
      </tr>`).join('')}</tbody></table>`
    : emptyState('工作区还没有成员。可在终端运行 node kaiwu.ts workspace add <项目路径>。');

  const diagnostics = ws.diagnostics.length
    ? `<h2 class="kw-section-title">工作区诊断（${ws.diagnostics.length}）</h2><ul class="kw-list">${ws.diagnostics.map((item) => `<li>${badge(item.severity, item.severity === 'error' ? 'danger' : 'warn')}<span>${esc(item.message)}</span></li>`).join('')}</ul>`
    : '';

  return {
    title: '工作空间',
    html: pageHead('工作空间', `${ws.name} · ${ws.members.length} 个成员`)
      + `<div class="kw-grid">
          <div class="kw-card"><h2>工作区标识</h2><p><code>${esc(ws.workspaceId)}</code></p><p class="kw-muted">${esc(ws.rootPath)}</p></div>
          <div class="kw-card"><h2>成员概况</h2><p>${ws.members.filter((m) => m.kind === 'project').length} 个项目 · ${ws.members.filter((m) => m.kind !== 'project').length} 个其它成员</p><p class="kw-muted">事实源为 kaiwu.workspace.json 与 .kaiwu/workspace.local.json</p></div>
        </div>
        <h2 class="kw-section-title">成员</h2>${rows}${diagnostics}`,
  };
}

export const workspaceModule: KaiwuModule = {
  registration: {
    id: 'workspace',
    titleKey: 'nav.workspace',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'workspace.overview', path: '/workspace', titleKey: 'page.workspace', iconId: 'layers', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.workspace', kind: 'page', labelKey: '工作空间', iconId: 'layers', order: 30, target: { routeId: 'workspace.overview' } }],
      },
    ],
  },
  pages: { 'workspace.overview': renderWorkspace },
};

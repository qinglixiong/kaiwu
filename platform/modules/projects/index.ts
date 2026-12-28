/** Projects 模块（第三层）：项目列表、项目概览入口与项目详情检查器（Right Overlay）。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

function renderList(ctx: AppContext): ModulePageResult {
  if (!ctx.workspace) {
    return { title: '我的项目', html: pageHead('我的项目', 'Local 模式') + emptyState('尚未打开本地工作区，无法发现项目。') };
  }
  const projects = ctx.workspace.members.filter((member) => member.kind === 'project');
  if (projects.length === 0) {
    return {
      title: '我的项目',
      html: pageHead('我的项目', '0 个项目') + emptyState('工作区里还没有项目。可以从“创建应用”开始创建第一个项目。', '<a class="kw-btn is-primary is-md" href="#/studio.start">创建应用</a>'),
    };
  }
  const rows = projects.map((project) => `<tr>
      <td><strong>${esc(project.name ?? project.memberId)}</strong>${project.hasContext ? ` ${badge('含产品上下文', 'ok')}` : ''}${project.hasPlan ? ` ${badge(`规划模块 ${project.planModules?.length ?? 0}`, 'ok')}` : ''}</td>
      <td>${badge(project.projectKind ?? project.kind)}</td>
      <td>${badge(project.git, project.git === 'root' ? 'ok' : project.git === 'missing' ? 'danger' : 'warn')}</td>
      <td><code>${esc(project.path)}</code></td>
      <td>${project.diagnostics.length ? badge(`${project.diagnostics.length} 条诊断`, 'danger') : badge('正常', 'ok')}</td>
      <td><button class="kw-btn" type="button" data-overlay-kind="inspector" data-resource-id="project:${esc(project.memberId)}">详情</button></td>
    </tr>`).join('');
  return {
    title: '我的项目',
    html: pageHead('我的项目', `${projects.length} 个项目 · 独立 Git 仓库`, '<a class="kw-btn is-primary is-md" href="#/studio.start">创建应用</a>')
      + `<table class="kw-table"><thead><tr><th>项目</th><th>类型</th><th>Git</th><th>路径</th><th>状态</th><th></th></tr></thead><tbody>${rows}</tbody></table>`,
  };
}

function renderInspector(ctx: AppContext, resourceId: string): ModulePageResult | null {
  if (!resourceId.startsWith('project:')) return null;
  const memberId = resourceId.slice('project:'.length);
  const project = ctx.workspace?.members.find((member) => member.memberId === memberId && member.kind === 'project');
  if (!project) return { title: '项目详情', html: `<p class="kw-muted">工作区中没有找到项目 <code>${esc(memberId)}</code>。</p>` };
  const diagnostics = project.diagnostics.length
    ? `<ul class="kw-list">${project.diagnostics.map((item) => `<li>${badge(item.severity, item.severity === 'error' ? 'danger' : 'warn')}<span>${esc(item.message)}</span></li>`).join('')}</ul>`
    : '<p class="kw-muted">没有诊断问题。</p>';
  const html = `<dl class="kw-dl">
      <dt>项目名称</dt><dd>${esc(project.name ?? project.memberId)}</dd>
      <dt>项目 ID</dt><dd><code>${esc(project.projectId ?? '（未声明）')}</code></dd>
      <dt>类型</dt><dd>${esc(project.projectKind ?? project.kind)}</dd>
      <dt>位置</dt><dd><code>${esc(project.absolutePath)}</code></dd>
      <dt>Git 边界</dt><dd>${esc(project.git)}</dd>
      <dt>产品上下文</dt><dd>${project.hasContext ? '已存在 project-context.json' : '尚未生成'}</dd>
      <dt>技术规划</dt><dd>${project.hasPlan ? `已写入 kaiwu.project.json（模块：${esc(project.planModules?.join('、') ?? '')}）` : '尚无技术规划'}</dd>
      <dt>最近更新</dt><dd>${esc(project.updatedAt ?? '未知')}</dd>
    </dl>
    <h3 class="kw-section-title">诊断</h3>${diagnostics}`;
  return { title: '项目详情', html };
}

export const projectsModule: KaiwuModule = {
  registration: {
    id: 'projects',
    titleKey: 'nav.projects',
    slots: ['primary-nav', 'main', 'detail-panel'],
    routes: [{ id: 'projects.list', path: '/projects', titleKey: 'page.projects', iconId: 'folder', tab: 'multi' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.projects', kind: 'page', labelKey: '我的项目', iconId: 'folder', order: 40, target: { routeId: 'projects.list' } }],
      },
    ],
  },
  pages: { 'projects.list': renderList },
  overlay: (ctx, kind, resourceId) => (kind === 'inspector' ? renderInspector(ctx, resourceId) : null),
};

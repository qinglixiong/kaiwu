/** Projects 模块（第三层）：项目列表、项目概览入口与项目详情检查器（Right Overlay）。 */
import * as React from 'react';
import { RBadge, RButton, REmptyState, RPageHead, ReactListTemplate, ReactTable, reactPage } from '../../app/react-ui.ts';
import { staticColumn } from '../../app/ui.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

const h = React.createElement;

function renderList(ctx: AppContext): ModulePageResult {
  if (!ctx.workspace) {
    return reactPage('我的项目', h(React.Fragment, null,
      h(RPageHead, { title: '我的项目', subtitle: 'Local 模式' }),
      h(REmptyState, { message: '尚未打开本地工作区，无法发现项目。' })));
  }
  const projects = ctx.workspace.members.filter((member) => member.kind === 'project');
  const headerWithActions = h('div', { className: 'kw-page-head' },
    h('h1', null, '我的项目'),
    h('span', { className: 'kw-sub' }, projects.length === 0 ? '0 个项目' : `${projects.length} 个项目 · 独立 Git 仓库`),
    h('div', { className: 'kw-actions' }, h(RButton, { href: '#/studio.start' }, '创建应用')));
  if (projects.length === 0) {
    return reactPage('我的项目', h(ReactListTemplate, {
      id: 'projects-list',
      'aria-label': '我的项目',
      state: 'empty',
      header: h('div', { className: 'kw-page-head' }, h('h1', null, '我的项目'), h('span', { className: 'kw-sub' }, '0 个项目')),
      stateTitle: '工作区里还没有项目',
      stateDescription: '可以从“创建应用”开始创建第一个项目。',
      stateAction: h(RButton, { href: '#/studio.start' }, '创建应用'),
    }));
  }
  const table = h(ReactTable, {
    columns: [
      staticColumn('name', '项目'),
      staticColumn('kind', '类型'),
      staticColumn('git', 'Git'),
      staticColumn('path', '路径'),
      staticColumn('diagnostics', '状态'),
      staticColumn('actions', '操作'),
    ],
    rows: projects.map((project) => ({
      id: project.memberId,
      name: project.name ?? project.memberId,
      hasContext: project.hasContext,
      hasPlan: project.hasPlan,
      planModules: project.planModules?.length ?? 0,
      kind: project.projectKind ?? project.kind,
      git: project.git,
      path: project.path,
      diagnostics: project.diagnostics.length,
    })),
    rowKey: 'id',
    'aria-label': '项目列表',
    renderCell: (row: Record<string, unknown>, col: { field: string }) => {
      switch (col.field) {
        case 'name': return h(React.Fragment, null,
          h('strong', null, String(row['name'])),
          row['hasContext'] ? [' ', h(RBadge, { key: 'ctx', tone: 'ok' }, '含产品上下文')] : null,
          row['hasPlan'] ? [' ', h(RBadge, { key: 'plan', tone: 'ok' }, `规划模块 ${row['planModules']}`)] : null);
        case 'kind': return h(RBadge, null, String(row['kind']));
        case 'git': {
          const git = String(row['git']);
          return h(RBadge, { tone: git === 'root' ? 'ok' : git === 'missing' ? 'danger' : 'warn' }, git);
        }
        case 'path': return h('code', null, String(row['path']));
        case 'diagnostics': return Number(row['diagnostics']) > 0
          ? h(RBadge, { tone: 'danger' }, `${row['diagnostics']} 条诊断`)
          : h(RBadge, { tone: 'ok' }, '正常');
        case 'actions': return h(RButton, { 'data-overlay-kind': 'inspector', 'data-resource-id': `project:${row['id']}` }, '详情');
        default: return '';
      }
    },
  });
  return reactPage('我的项目', h(ReactListTemplate, {
    id: 'projects-list',
    'aria-label': '我的项目',
    state: 'normal',
    header: headerWithActions,
    collection: table,
    footer: h('span', { className: 'kw-muted' }, `共 ${projects.length} 个项目 · 按工作区登记顺序`),
  }));
}

function renderInspector(ctx: AppContext, resourceId: string): ModulePageResult | null {
  if (!resourceId.startsWith('project:')) return null;
  const memberId = resourceId.slice('project:'.length);
  const project = ctx.workspace?.members.find((member) => member.memberId === memberId && member.kind === 'project');
  if (!project) {
    return reactPage('项目详情', h('p', { className: 'kw-muted' }, '工作区中没有找到项目 ', h('code', null, memberId), '。'));
  }
  const diagnostics = project.diagnostics.length
    ? h('ul', { className: 'kw-list' }, project.diagnostics.map((item, index) => h('li', { key: index },
      h(RBadge, { tone: item.severity === 'error' ? 'danger' : 'warn' }, item.severity),
      h('span', null, item.message))))
    : h('p', { className: 'kw-muted' }, '没有诊断问题。');
  return reactPage('项目详情', h(React.Fragment, null,
    h('dl', { className: 'kw-dl' },
      h('dt', null, '项目名称'), h('dd', null, project.name ?? project.memberId),
      h('dt', null, '项目 ID'), h('dd', null, h('code', null, project.projectId ?? '（未声明）')),
      h('dt', null, '类型'), h('dd', null, project.projectKind ?? project.kind),
      h('dt', null, '位置'), h('dd', null, h('code', null, project.absolutePath)),
      h('dt', null, 'Git 边界'), h('dd', null, project.git),
      h('dt', null, '产品上下文'), h('dd', null, project.hasContext ? '已存在 project-context.json' : '尚未生成'),
      h('dt', null, '技术规划'), h('dd', null, project.hasPlan ? `已写入 kaiwu.project.json（模块：${project.planModules?.join('、') ?? ''}）` : '尚无技术规划'),
      h('dt', null, '最近更新'), h('dd', null, project.updatedAt ?? '未知')),
    h('h3', { className: 'kw-section-title' }, '诊断'),
    diagnostics));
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

/** Workspace 模块（第三层）：工作空间与成员状态。 */
import * as React from 'react';
import { RBadge, REmptyState, RPageHead, ReactTable, reactPage } from '../../app/react-ui.ts';
import { staticColumn } from '../../app/ui.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

const h = React.createElement;

function renderWorkspace(ctx: AppContext): ModulePageResult {
  if (!ctx.workspace) {
    return reactPage('工作空间', h(React.Fragment, null,
      h(RPageHead, { title: '工作空间', subtitle: 'Local 模式' }),
      h(REmptyState, { message: '尚未打开本地工作区。在终端运行：node kaiwu.ts workspace init <目录>，然后用 node kaiwu.ts app --workspace <目录> 启动。' })));
  }
  const ws = ctx.workspace;
  const rows = ws.members.length
    ? h(ReactTable, {
      columns: [
        staticColumn('name', '成员'),
        staticColumn('kind', '类型'),
        staticColumn('scope', '范围'),
        staticColumn('git', 'Git'),
        staticColumn('path', '路径'),
        staticColumn('diagnostics', '诊断'),
      ],
      rows: ws.members.map((member) => ({
        id: member.memberId,
        name: member.name ?? member.memberId,
        kind: member.kind,
        scope: member.scope,
        git: member.git,
        path: member.path,
        diagnostics: member.diagnostics.length,
      })),
      rowKey: 'id',
      'aria-label': '工作区成员',
      renderCell: (row: Record<string, unknown>, col: { field: string }) => {
        switch (col.field) {
          case 'name': return h('strong', null, String(row['name']));
          case 'git': {
            const git = String(row['git']);
            return h(RBadge, { tone: git === 'root' ? 'ok' : git === 'missing' ? 'danger' : 'warn' }, git);
          }
          case 'path': return h('code', null, String(row['path']));
          case 'diagnostics': return Number(row['diagnostics']) > 0
            ? h(RBadge, { tone: 'danger' }, `${row['diagnostics']} 条`)
            : h(RBadge, { tone: 'ok' }, '正常');
          default: return String(row[col.field] ?? '');
        }
      },
    })
    : h(REmptyState, { message: '工作区还没有成员。可在终端运行 node kaiwu.ts workspace add <项目路径>。' });

  const diagnostics = ws.diagnostics.length
    ? h(React.Fragment, null,
      h('h2', { className: 'kw-section-title' }, `工作区诊断（${ws.diagnostics.length}）`),
      h('ul', { className: 'kw-list' }, ws.diagnostics.map((item, index) => h('li', { key: index },
        h(RBadge, { tone: item.severity === 'error' ? 'danger' : 'warn' }, item.severity),
        h('span', null, item.message)))))
    : null;

  return reactPage('工作空间', h(React.Fragment, null,
    h(RPageHead, { title: '工作空间', subtitle: `${ws.name} · ${ws.members.length} 个成员` }),
    h('div', { className: 'kw-grid' },
      h('div', { className: 'kw-card' },
        h('h2', null, '工作区标识'),
        h('p', null, h('code', null, ws.workspaceId)),
        h('p', { className: 'kw-muted' }, ws.rootPath)),
      h('div', { className: 'kw-card' },
        h('h2', null, '成员概况'),
        h('p', null, `${ws.members.filter((m) => m.kind === 'project').length} 个项目 · ${ws.members.filter((m) => m.kind !== 'project').length} 个其它成员`),
        h('p', { className: 'kw-muted' }, '事实源为 kaiwu.workspace.json 与 .kaiwu/workspace.local.json'))),
    h('h2', { className: 'kw-section-title' }, '成员'),
    rows,
    diagnostics));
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

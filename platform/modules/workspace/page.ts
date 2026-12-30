/**
 * 工作空间页面（route module）：`load` 只摘真实工作区事实，`view` 只吃数据。
 */
import * as React from 'react';
import { RBadge, REmptyState, RPageHead, ReactTable } from '../../app/renderers/react/ui.ts';
import { staticColumn } from '../../app/ui.ts';
import type { AppContext, ModuleRoutePage } from '../../app/types.ts';

const h = React.createElement;

export interface WorkspaceMemberFacts {
  id: string;
  name: string;
  kind: string;
  scope: string;
  git: string;
  path: string;
  diagnostics: number;
}

export interface WorkspaceDiagnosticFacts {
  severity: string;
  message: string;
}

export interface WorkspaceData {
  workspace: { id: string; name: string; rootPath: string } | null;
  members: WorkspaceMemberFacts[];
  diagnostics: WorkspaceDiagnosticFacts[];
}

export const workspaceOverview: ModuleRoutePage<WorkspaceData> = {
  title: '工作空间',
  load(ctx: AppContext): WorkspaceData {
    const ws = ctx.workspace;
    if (!ws) return { workspace: null, members: [], diagnostics: [] };
    return {
      workspace: { id: ws.workspaceId, name: ws.name, rootPath: ws.rootPath },
      members: ws.members.map((member) => ({
        id: member.memberId,
        name: member.name ?? member.memberId,
        kind: member.kind,
        scope: member.scope,
        git: member.git,
        path: member.path,
        diagnostics: member.diagnostics.length,
      })),
      diagnostics: ws.diagnostics.map((item) => ({ severity: item.severity, message: item.message })),
    };
  },
  view(data: WorkspaceData): React.ReactNode {
    const ws = data.workspace;
    if (ws === null) {
      return h(React.Fragment, null,
        h(RPageHead, { title: '工作空间', subtitle: 'Local 模式' }),
        h(REmptyState, { message: '尚未打开本地工作区。在终端运行：node kaiwu.ts workspace init <目录>，然后用 node kaiwu.ts app --workspace <目录> 启动。' }));
    }
    const rows = data.members.length
      ? h(ReactTable, {
        columns: [
          staticColumn('name', '成员'),
          staticColumn('kind', '类型'),
          staticColumn('scope', '范围'),
          staticColumn('git', 'Git'),
          staticColumn('path', '路径'),
          staticColumn('diagnostics', '诊断'),
        ],
        rows: data.members,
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

    const diagnostics = data.diagnostics.length
      ? h(React.Fragment, null,
        h('h2', { className: 'kw-section-title' }, `工作区诊断（${data.diagnostics.length}）`),
        h('ul', { className: 'kw-list' }, data.diagnostics.map((item, index) => h('li', { key: index },
          h(RBadge, { tone: item.severity === 'error' ? 'danger' : 'warn' }, item.severity),
          h('span', null, item.message)))))
      : null;

    return h(React.Fragment, null,
      h(RPageHead, { title: '工作空间', subtitle: `${ws.name} · ${data.members.length} 个成员` }),
      h('div', { className: 'kw-grid' },
        h('div', { className: 'kw-card' },
          h('h2', null, '工作区标识'),
          h('p', null, h('code', null, ws.id)),
          h('p', { className: 'kw-muted' }, ws.rootPath)),
        h('div', { className: 'kw-card' },
          h('h2', null, '成员概况'),
          h('p', null, `${data.members.filter((member) => member.kind === 'project').length} 个项目 · ${data.members.filter((member) => member.kind !== 'project').length} 个其它成员`),
          h('p', { className: 'kw-muted' }, '事实源为 kaiwu.workspace.json 与 .kaiwu/workspace.local.json'))),
      h('h2', { className: 'kw-section-title' }, '成员'),
      rows,
      diagnostics);
  },
};

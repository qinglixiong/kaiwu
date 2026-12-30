/**
 * 项目列表页面（route module）：`load` 摘出项目事实，`view` 只吃数据。
 *
 * 项目详情的检查器仍走模块 `overlay` 通道（详情面板），与列表页面的数据面互不影响。
 */
import * as React from 'react';
import { appHref } from '../../app/links.ts';
import { RBadge, RButton, REmptyState, RPageHead, ReactListTemplate, ReactTable } from '../../app/renderers/react/ui.ts';
import { staticColumn } from '../../app/ui.ts';
import type { AppContext, ModuleRoutePage } from '../../app/types.ts';

const h = React.createElement;

export interface ProjectListFacts {
  id: string;
  name: string;
  hasContext: boolean;
  hasPlan: boolean;
  planModules: number;
  kind: string;
  git: string;
  path: string;
  diagnostics: number;
}

export interface ProjectListData {
  workspaceOpen: boolean;
  projects: ProjectListFacts[];
  /** 链接由上下文按应用形态生成。 */
  links: { create: string };
}

export const projectsList: ModuleRoutePage<ProjectListData> = {
  title: '我的项目',
  load(ctx: AppContext): ProjectListData {
    const ws = ctx.workspace;
    const links = { create: appHref(ctx, 'studio.start') };
    if (!ws) return { workspaceOpen: false, projects: [], links };
    return {
      workspaceOpen: true,
      links,
      projects: ws.members
        .filter((member) => member.kind === 'project')
        .map((project) => ({
          id: project.memberId,
          name: project.name ?? project.memberId,
          hasContext: project.hasContext,
          hasPlan: project.hasPlan === true,
          planModules: project.planModules?.length ?? 0,
          kind: project.projectKind ?? project.kind,
          git: project.git,
          path: project.path,
          diagnostics: project.diagnostics.length,
        })),
    };
  },
  view(data: ProjectListData): React.ReactNode {
    if (!data.workspaceOpen) {
      return h(React.Fragment, null,
        h(RPageHead, { title: '我的项目', subtitle: 'Local 模式' }),
        h(REmptyState, { message: '尚未打开本地工作区，无法发现项目。' }));
    }
    const projects = data.projects;
    const headerWithActions = h('div', { className: 'kw-page-head' },
      h('h1', null, '我的项目'),
      h('span', { className: 'kw-sub' }, projects.length === 0 ? '0 个项目' : `${projects.length} 个项目 · 独立 Git 仓库`),
      h('div', { className: 'kw-actions' }, h(RButton, { href: data.links.create }, '创建应用')));
    if (projects.length === 0) {
      return h(ReactListTemplate, {
        id: 'projects-list',
        'aria-label': '我的项目',
        state: 'empty',
        header: h('div', { className: 'kw-page-head' }, h('h1', null, '我的项目'), h('span', { className: 'kw-sub' }, '0 个项目')),
        stateTitle: '工作区里还没有项目',
        stateDescription: '可以从“创建应用”开始创建第一个项目。',
        stateAction: h(RButton, { href: data.links.create }, '创建应用'),
      });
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
      rows: projects,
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
    return h(ReactListTemplate, {
      id: 'projects-list',
      'aria-label': '我的项目',
      state: 'normal',
      header: headerWithActions,
      collection: table,
      footer: h('span', { className: 'kw-muted' }, `共 ${projects.length} 个项目 · 按工作区登记顺序`),
    });
  },
};

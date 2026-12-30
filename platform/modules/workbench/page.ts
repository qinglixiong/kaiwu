/**
 * 工作台页面（route module）：数据装载在服务端，视图是纯框架组件。
 *
 * 这份文件是页面数据化的范式样板：`load` 只把上下文里真实存在的事实摘成可序列化数据，
 * `view` 只吃数据、不读上下文，因此同一个视图既能输出首屏，也能在客户端渲染。
 */
import * as React from 'react';
import { appHref } from '../../app/links.ts';
import { RBadge, RButton, REmptyState, RPageHead } from '../../app/renderers/react/ui.ts';
import type { AppContext, ModuleRoutePage } from '../../app/types.ts';

const h = React.createElement;

export interface WorkbenchProjectFacts {
  id: string;
  name: string;
  kind: string;
  hasContext: boolean;
  exists: boolean;
  path: string;
}

export interface WorkbenchData {
  workspace: { name: string; rootPath: string; projectCount: number; memberCount: number } | null;
  projects: WorkbenchProjectFacts[];
  /** 链接由上下文按应用形态生成，视图不硬编码路由形态。 */
  links: { create: string };
}

export const workbenchHome: ModuleRoutePage<WorkbenchData> = {
  title: '工作台',
  load(ctx: AppContext): WorkbenchData {
    const members = ctx.workspace?.members ?? [];
    const projects = members.filter((member) => member.kind === 'project');
    return {
      workspace: ctx.workspace === null || ctx.workspace === undefined
        ? null
        : {
            name: ctx.workspace.name,
            rootPath: ctx.workspace.rootPath,
            projectCount: projects.length,
            memberCount: ctx.workspace.members.length,
          },
      projects: projects.map((project) => ({
        id: project.memberId,
        name: project.name ?? project.memberId,
        kind: project.projectKind ?? project.kind,
        hasContext: project.hasContext,
        exists: project.exists,
        path: project.path,
      })),
      links: { create: appHref(ctx, 'studio.start') },
    };
  },
  view(data: WorkbenchData): React.ReactNode {
    const createAction = h(RButton, { href: data.links.create }, '创建应用');
    const workspaceCard = data.workspace === null
      ? h('div', { className: 'kw-card' },
          h('h2', null, '尚未打开工作区'),
          h('p', { className: 'kw-muted' }, '启动时指定本地工作区，或在终端初始化：'),
          h('pre', { className: 'kw-code-block' }, 'node kaiwu.ts workspace init ./my-workspace'),
          h('p', { className: 'kw-muted' }, '然后运行：', h('code', null, 'node kaiwu.ts app --workspace ./my-workspace')))
      : h('div', { className: 'kw-card' },
          h('h2', null, '当前工作区'),
          h('p', null, h('strong', null, data.workspace.name)),
          h('p', { className: 'kw-muted' }, data.workspace.rootPath),
          h('p', { className: 'kw-muted' }, `${data.workspace.projectCount} 个项目 · ${data.workspace.memberCount} 个成员`));

    const recent = data.projects.length > 0
      ? h('ul', { className: 'kw-list' }, data.projects.slice(0, 5).map((project) => h('li', { key: project.id },
          h('strong', null, project.name),
          h(RBadge, null, project.kind),
          project.hasContext ? h(RBadge, { tone: 'ok' }, '含产品上下文') : null,
          project.exists ? null : h(RBadge, { tone: 'danger' }, '路径缺失'),
          h('span', { className: 'kw-meta' }, project.path))))
      : h(REmptyState, { message: '还没有项目。可以从“创建应用”开始，先看真实预览再确认创建。', action: createAction });

    return h(React.Fragment, null,
      h(RPageHead, { title: '工作台', subtitle: '真实本地数据 · Local 模式', actions: createAction }),
      h('div', { className: 'kw-grid' },
        h('div', { className: 'kw-card' },
          h('h2', null, '下一步'),
          h('p', { className: 'kw-muted' }, '从想法开始，先看真实预览和页面结构，再确认创建独立项目。'),
          h('div', { className: 'kw-inline' }, h(RButton, { href: data.links.create }, '开始创建应用'))),
        workspaceCard,
        h('div', { className: 'kw-card' }, h('h2', null, '待处理'), h('p', { className: 'kw-muted' }, '没有需要你确认的事项。'))),
      h('h2', { className: 'kw-section-title' }, '最近项目'),
      recent);
  },
};

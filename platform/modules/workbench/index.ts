/** 工作台模块（第三层）：进入统一应用后的首页，只展示真实工作区与项目数据。 */
import * as React from 'react';
import { RBadge, RButton, REmptyState, RPageHead, reactPage } from '../../app/react-ui.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

const h = React.createElement;

function renderHome(ctx: AppContext): ModulePageResult {
  const projects = (ctx.workspace?.members ?? []).filter((member) => member.kind === 'project');
  const createAction = h(RButton, { href: '#/studio.start' }, '创建应用');
  const workspaceCard = ctx.workspace
    ? h('div', { className: 'kw-card' },
        h('h2', null, '当前工作区'),
        h('p', null, h('strong', null, ctx.workspace.name)),
        h('p', { className: 'kw-muted' }, ctx.workspace.rootPath),
        h('p', { className: 'kw-muted' }, `${projects.length} 个项目 · ${ctx.workspace.members.length} 个成员`))
    : h('div', { className: 'kw-card' },
        h('h2', null, '尚未打开工作区'),
        h('p', { className: 'kw-muted' }, '启动时指定本地工作区，或在终端初始化：'),
        h('pre', { className: 'kw-code-block' }, 'node kaiwu.ts workspace init ./my-workspace'),
        h('p', { className: 'kw-muted' }, '然后运行：', h('code', null, 'node kaiwu.ts app --workspace ./my-workspace')));

  const recent = projects.length
    ? h('ul', { className: 'kw-list' }, projects.slice(0, 5).map((project) => h('li', { key: project.memberId },
        h('strong', null, project.name ?? project.memberId),
        h(RBadge, null, project.projectKind ?? project.kind),
        project.hasContext ? h(RBadge, { tone: 'ok' }, '含产品上下文') : null,
        project.exists ? null : h(RBadge, { tone: 'danger' }, '路径缺失'),
        h('span', { className: 'kw-meta' }, project.path))))
    : h(REmptyState, { message: '还没有项目。可以从“创建应用”开始，先看真实预览再确认创建。', action: createAction });

  const react = h(React.Fragment, null,
    h(RPageHead, { title: '工作台', subtitle: '真实本地数据 · Local 模式', actions: createAction }),
    h('div', { className: 'kw-grid' },
      h('div', { className: 'kw-card' },
        h('h2', null, '下一步'),
        h('p', { className: 'kw-muted' }, '从想法开始，先看真实预览和页面结构，再确认创建独立项目。'),
        h('div', { className: 'kw-inline' }, h(RButton, { href: '#/studio.start' }, '开始创建应用'))),
      workspaceCard,
      h('div', { className: 'kw-card' }, h('h2', null, '待处理'), h('p', { className: 'kw-muted' }, '没有需要你确认的事项。'))),
    h('h2', { className: 'kw-section-title' }, '最近项目'),
    recent);
  return reactPage('工作台', react);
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

/** Projects 模块（第三层）：项目列表、项目概览入口与项目详情检查器（Right Overlay）。 */
import * as React from 'react';
import { RBadge } from '../../app/react-ui.ts';
import { reactPage } from '../../app/react-page.ts';
import { projectsList } from './page.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

const h = React.createElement;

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
  pages: { 'projects.list': projectsList },
  overlay: (ctx, kind, resourceId) => (kind === 'inspector' ? renderInspector(ctx, resourceId) : null),
};

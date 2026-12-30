/**
 * 项目详情检查器（右浮层）：与页面同一形态，`load` 在服务端求值，`view` 两端共用。
 *
 * 本文件只能引用浏览器可用的模块；工作区事实由 `load` 从上下文取，视图只吃数据。
 */
import * as React from 'react';
import { RBadge } from '../../app/renderers/react/ui.ts';
import type { AppContext, ModuleOverlay } from '../../app/types.ts';

const h = React.createElement;

export interface ProjectInspectorData {
  memberId: string;
  found: boolean;
  name: string;
  projectId: string;
  kind: string;
  path: string;
  git: string;
  hasContext: boolean;
  hasPlan: boolean;
  planModules: readonly string[];
  updatedAt: string;
  diagnostics: readonly { severity: string; message: string }[];
}

function loadInspector(ctx: AppContext, kind: string, resourceId: string): ProjectInspectorData | null {
  if (kind !== 'inspector' || !resourceId.startsWith('project:')) return null;
  const memberId = resourceId.slice('project:'.length);
  const project = ctx.workspace?.members.find((member) => member.memberId === memberId && member.kind === 'project');
  if (!project) {
    return {
      memberId, found: false, name: '', projectId: '', kind: '', path: '', git: '',
      hasContext: false, hasPlan: false, planModules: [], updatedAt: '', diagnostics: [],
    };
  }
  return {
    memberId,
    found: true,
    name: project.name ?? project.memberId,
    projectId: project.projectId ?? '（未声明）',
    kind: project.projectKind ?? project.kind,
    path: project.absolutePath,
    git: project.git,
    hasContext: project.hasContext === true,
    hasPlan: project.hasPlan === true,
    planModules: project.planModules ?? [],
    updatedAt: project.updatedAt ?? '未知',
    diagnostics: project.diagnostics.map((item) => ({ severity: item.severity, message: item.message })),
  };
}

function viewInspector(data: ProjectInspectorData): React.ReactNode {
  if (!data.found) {
    return h('p', { className: 'kw-muted' }, '工作区中没有找到项目 ', h('code', null, data.memberId), '。');
  }
  const diagnostics = data.diagnostics.length
    ? h('ul', { className: 'kw-list' }, data.diagnostics.map((item, index) => h('li', { key: index },
      h(RBadge, { tone: item.severity === 'error' ? 'danger' : 'warn' }, item.severity),
      h('span', null, item.message))))
    : h('p', { className: 'kw-muted' }, '没有诊断问题。');
  return h(React.Fragment, null,
    h('dl', { className: 'kw-dl' },
      h('dt', null, '项目名称'), h('dd', null, data.name),
      h('dt', null, '项目 ID'), h('dd', null, h('code', null, data.projectId)),
      h('dt', null, '类型'), h('dd', null, data.kind),
      h('dt', null, '位置'), h('dd', null, h('code', null, data.path)),
      h('dt', null, 'Git 边界'), h('dd', null, data.git),
      h('dt', null, '产品上下文'), h('dd', null, data.hasContext ? '已存在 project-context.json' : '尚未生成'),
      h('dt', null, '技术规划'), h('dd', null, data.hasPlan ? `已写入 kaiwu.project.json（模块：${data.planModules.join('、')}）` : '尚无技术规划'),
      h('dt', null, '最近更新'), h('dd', null, data.updatedAt)),
    h('h3', { className: 'kw-section-title' }, '诊断'),
    diagnostics);
}

export const projectInspector: ModuleOverlay<ProjectInspectorData> = {
  title: '项目详情',
  load: loadInspector,
  view: viewInspector,
};

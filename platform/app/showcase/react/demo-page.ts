/**
 * 预览样例页：标题、动作、表格用平台组件产出，容器类只用 `.demo-*`。
 *
 * 侧栏外壳（console）与分区外壳（partition）的预览共用这一份样例，
 * 避免两种外壳各自写一套演示内容；外壳差异只体现在「这些块落哪个区」。
 */
import * as React from 'react';
import { ShellDemoActions, ShellDemoTable } from './shell-page.ts';
import type { ConsoleNavButton, ConsoleNavSection } from '../../../frontend/shells/implementations/console/src/assembly.ts';

export const DEMO_CSS = `
html, body { height: 100%; margin: 0; }
body { background: var(--kw-s-color-surface-canvas); font-family: var(--kw-s-font-family-text); color: var(--kw-s-color-label-primary); }
.demo-stack { display: flex; flex-direction: column; gap: var(--kw-s-space-field); }
.demo-title { font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); }
.demo-sub { margin: var(--kw-s-space-inline) 0 var(--kw-s-space-field); color: var(--kw-s-color-label-secondary); }
.demo-actions { display: flex; gap: var(--kw-s-space-inline); flex-wrap: wrap; }
`;

const DEMO_ACTIONS = [
  { icon: 'plus', label: '新建' },
  { icon: 'download', label: '导出', variant: 'plain' as const },
  { icon: 'filter', label: '筛选', variant: 'text' as const },
  { icon: 'trash-2', label: '删除', variant: 'plain' as const, tone: 'danger' as const },
];

const DEMO_ROWS: ReadonlyArray<Record<string, string>> = [
  { name: '产品迭代看板', state: '正常', updated: '今天 09:12' },
  { name: '客户交付门户', state: '正常', updated: '今天 08:46' },
  { name: '官网视觉改版', state: '进行中', updated: '昨天 18:20' },
  { name: '供应链价格台账', state: '正常', updated: '昨天 16:05' },
  { name: '移动端工作台', state: '正常', updated: '12 月 28 日' },
];

/**
 * 页头块：标题 + 一组动作。
 * `anchor` 为真时把 `data-kw-slot="page-header"` 打在标题上（整页样例用），
 * 否则由外壳的槽位容器提供锚点（分区外壳用）。
 */
export function DemoPageHeader({ title, anchor = false, compact = false }: { title?: string | undefined; anchor?: boolean | undefined; compact?: boolean | undefined }): React.ReactElement {
  // 紧凑形（`page-head-compact`）是「标题 + 图标动作」一行：契约给它的高度是 32，
  // 塞卡片外框与带文案的动作行就会顶出这条带。但动作不能整排消失——主操作在窄端
  // 没有别的入口，所以换成图标按钮（文案进 aria-label / title）。
  if (compact) {
    return React.createElement('div', { className: 'demo-title is-compact', ...(anchor ? { 'data-kw-slot': 'page-header' } : {}) },
      React.createElement('span', { className: 'demo-title-text' }, title ?? '概览'),
      React.createElement(ShellDemoActions, { iconOnly: true, actions: DEMO_ACTIONS }));
  }
  return React.createElement('section', { className: 'kw-card' },
    React.createElement('div', { className: 'demo-title', ...(anchor ? { 'data-kw-slot': 'page-header' } : {}) }, title ?? '概览'),
    React.createElement(ShellDemoActions, { actions: DEMO_ACTIONS }));
}

/**
 * 主内容块：一张表。
 * `rows` 由外壳按档注入（每档布局给一套和它对标产品相符的记录），不给则用共享样例；
 * 表格本身是平台组件，不因为换档换一套表格实现。
 */
export function DemoMain({ rows }: { rows?: ReadonlyArray<Record<string, string>> | undefined } = {}): React.ReactElement {
  return React.createElement(ShellDemoTable, { rows: rows ?? DEMO_ROWS });
}

/** 单页样例：页头 + 主内容，各自带槽位锚点（侧栏外壳直接把整页交给外壳的 page 通道）。 */
export function DemoPage({ caseValues }: { caseValues?: Readonly<Record<string, string>> | undefined } = {}): React.ReactElement {
  return React.createElement('div', { className: 'demo-stack' },
    React.createElement(DemoPageHeader, { title: caseValues?.title, anchor: true }),
    React.createElement('div', { 'data-kw-slot': 'main' }, React.createElement(DemoMain)));
}

/** 样例导航树：侧栏外壳与分区外壳共用同一份演示数据，避免两份样例各写一遍。 */
export function demoNavSections(variant: string): ConsoleNavSection[] {
  const stateVariant = variant === 'states';
  const workItems: ConsoleNavButton[] = [
    { id: 'overview', routeId: 'workbench.home', label: '概览', iconId: 'home', ...(stateVariant ? {} : { active: true }) },
    { id: 'projects', routeId: 'projects.list', label: '项目', iconId: 'folder', badge: '6', subtitle: '本地工作区' },
    {
      id: 'assets-group', routeId: 'assets.catalog', label: '资产', iconId: 'layers', expanded: true,
      children: [
        { id: 'assets-layouts', routeId: 'assets.catalog?kind=layouts', label: '布局', iconId: 'layout-grid', ...(stateVariant ? { active: true } : {}) },
        { id: 'assets-components', routeId: 'assets.catalog?kind=components', label: '组件', iconId: 'package' },
      ],
    },
    { id: 'analytics', routeId: 'workbench.analytics', label: '数据分析', iconId: 'chart-column', state: 'planned', badge: '规划中' },
    { id: 'archived', routeId: 'projects.archived', label: '已归档', iconId: 'file-text', state: 'disabled' },
  ];
  const insightItems: ConsoleNavButton[] = [
    { id: 'tables', routeId: 'workspace.tables', label: '数据表', iconId: 'table' },
    { id: 'media', routeId: 'workspace.media', label: '视觉素材', iconId: 'image' },
    { id: 'members', routeId: 'workspace.members', label: '成员', iconId: 'users' },
  ];
  const systemItems: ConsoleNavButton[] = [
    { id: 'settings', routeId: 'settings.general', label: '设置', iconId: 'settings' },
    { id: 'help', routeId: 'help.overview', label: '帮助', iconId: 'circle-help' },
  ];
  return [
    { id: 'workspace', label: '工作', items: workItems },
    { id: 'insight', label: '洞察', items: insightItems },
    { id: 'system', label: '系统', system: true, items: systemItems },
  ];
}

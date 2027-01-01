/** 顶栏 + 内容区布局的平台预览渲染适配器：经 topnav React 官方绑定与组件 React 绑定渲染，不含第二套壳结构或样式。 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TOPNAV_ASSET_STYLESHEETS } from '../../assets.ts';
import { renderIconSprite, resolveAppIconName } from '../../icons.ts';
import { createTopnavShellBinding, type TopnavShellReactModel } from '../../../frontend/shells/implementations/topnav/src/bindings/react.ts';
import {
  type TopnavAccountMenuItem,
  type TopnavNavItem,
  type TopnavNavSection,
  type TopnavTopAction,
} from '../../../frontend/shells/implementations/topnav/src/assembly.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../../public/contracts/asset-preview/src/index.ts';
import { ShellDemoActions, ShellDemoTable } from './shell-page.ts';
import { previewDocumentHtml } from '../model/preview-document.ts';

const { TopnavShell } = createTopnavShellBinding(React);

const DEMO_CSS = `
html, body { height: 100%; margin: 0; }
body { background: var(--kw-s-color-surface-canvas); font-family: var(--kw-s-font-family-text); color: var(--kw-s-color-label-primary); }
.demo-stack { display: flex; flex-direction: column; gap: var(--kw-s-space-field); padding: var(--kw-s-space-card); }
.demo-head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--kw-s-space-field); flex-wrap: wrap; }
.demo-title { font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); margin: 0; }
.demo-sub { margin: var(--kw-s-space-inline) 0 0; color: var(--kw-s-color-label-secondary); font-size: var(--kw-s-font-body); }
.demo-actions { display: flex; gap: var(--kw-s-space-inline); flex-wrap: wrap; }
.demo-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--kw-s-space-field); }
.demo-stat { padding: var(--kw-s-space-card); }
.demo-stat-label { color: var(--kw-s-color-label-secondary); font-size: var(--kw-s-font-label); }
.demo-stat-value { margin-top: var(--kw-s-space-inline); font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); }
`;

/** 示例内容区：表面用公共表面原语 .kw-card / .kw-panel，按钮与表格由组件 React 绑定产出，容器类只用 .demo-*。 */
function demoPage(caseValues?: Readonly<Record<string, string>>): React.ReactElement {
  return React.createElement('div', { className: 'demo-stack' },
    React.createElement('header', { className: 'demo-head' },
      React.createElement('div', null,
        React.createElement('h1', { className: 'demo-title', 'data-kw-slot': 'page-header' }, caseValues?.title ?? '概览')),
      React.createElement(ShellDemoActions, { actions: [
        { icon: 'plus', label: '新建' },
        { icon: 'download', label: '导出', variant: 'plain' },
      ] })),
    React.createElement('section', { className: 'demo-stats', 'aria-label': '工作区概览' },
      [
        { label: '进行中项目', value: '12' },
        { label: '本周更新', value: '36' },
        { label: '已发布资产', value: '26' },
      ].map((stat) => React.createElement('div', { key: stat.label, className: 'kw-panel demo-stat' },
        React.createElement('div', { className: 'demo-stat-label' }, stat.label),
        React.createElement('div', { className: 'demo-stat-value' }, stat.value)))),
    React.createElement('div', { 'data-kw-slot': 'main' },
      React.createElement(ShellDemoTable, { rows: [
        { name: '产品迭代看板', state: '正常', updated: '今天 09:12' },
        { name: '客户交付门户', state: '正常', updated: '昨天 18:40' },
        { name: '官网视觉改版', state: '进行中', updated: '昨天 17:12' },
        { name: '供应链价格台账', state: '正常', updated: '昨天 15:30' },
      ] })));
}

const SHELL_ICON_IDS: readonly string[] = [
  'package', 'layout-grid', 'layers', 'home', 'folder', 'menu', 'sun', 'moon', 'x', 'user',
  'circle-help', 'chevron-down', 'plus', 'download', 'filter', 'refresh-cw', 'chart-column',
  'file-text', 'table', 'image', 'users', 'settings', 'trash-2',
];

function navSectionsFor(variant: string): TopnavNavSection[] {
  const stateVariant = variant === 'states';
  const workItems: TopnavNavItem[] = [
    { id: 'overview', routeId: 'workbench.home', label: '概览', iconId: 'home', ...(stateVariant ? {} : { active: true }) },
    { id: 'projects', routeId: 'projects.list', label: '项目', iconId: 'folder', badge: '6' },
    {
      id: 'assets-group', routeId: 'assets.catalog', label: '资产', iconId: 'layers', expanded: stateVariant,
      children: [
        { id: 'assets-layouts', routeId: 'assets.catalog?kind=layouts', label: '布局', iconId: 'layout-grid', ...(stateVariant ? { active: true } : {}) },
        { id: 'assets-components', routeId: 'assets.catalog?kind=components', label: '组件', iconId: 'package' },
        { id: 'assets-templates', routeId: 'assets.catalog?kind=templates', label: '页面模板', iconId: 'file-text', state: 'planned' },
      ],
    },
    { id: 'tables', routeId: 'workspace.tables', label: '数据表', iconId: 'table' },
    { id: 'members', routeId: 'workspace.members', label: '成员', iconId: 'users' },
  ];
  const systemItems: TopnavNavItem[] = [
    { id: 'settings', routeId: 'settings.general', label: '设置', iconId: 'settings' },
    { id: 'help', routeId: 'help.overview', label: '帮助', iconId: 'circle-help' },
  ];
  return [
    { id: 'workspace', label: '工作', items: stateVariant ? [...workItems, { id: 'analytics', routeId: 'workbench.analytics', label: '数据分析', iconId: 'chart-column', state: 'planned', badge: '规划中' }, { id: 'archived', routeId: 'projects.archived', label: '已归档', iconId: 'file-text', state: 'disabled' }] : workItems },
    { id: 'system', label: '系统', system: true, items: systemItems },
  ];
}

function shellModel(story: AssetPreviewStory): { model: Omit<TopnavShellReactModel, 'page' | 'overlay' | 'icon'>; spriteIds: string[] } {
  const variant = String(story.props?.variant ?? 'overview');
  const navSections = navSectionsFor(variant);
  const topActions: TopnavTopAction[] = [
    { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
    { id: 'export', label: '导出', iconId: 'download' },
    { id: 'filter', label: '筛选', iconId: 'filter' },
    { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
  ];
  const accountMenuItems: TopnavAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: '/workspace/overview/' },
    { id: 'projects', label: '我的项目', href: '/projects/list/' },
    { id: 'logout', label: '退出登录', href: '/workbench/home/', danger: true },
  ];
  const navIconIds = navSections.flatMap((section) => section.items.flatMap((item) => [item.iconId, ...(item.children ?? []).map((child) => child.iconId)]));
  const spriteIds = [...new Set([
    ...SHELL_ICON_IDS,
    ...topActions.flatMap((item) => (item.iconId ? [item.iconId] : [])),
    ...navIconIds,
  ])];
  return {
    spriteIds,
    model: {
    appTitle: '开物 Kaiwu',
    documentTitle: 'Kaiwu',
    workspaceName: '产品研发工作区',
    projectCount: 6,
    projectTitle: '开物 · 演示',
    projectSwitcher: {
      label: '开物 · 演示',
      iconId: 'layout-grid',
      items: [
        { id: 'demo', label: '演示工作区', checked: true, href: '/workspace/overview/' },
        { id: 'delivery', label: '客户交付', href: '/workspace/overview/' },
      ],
    },
    accountName: variant === 'states' ? '体验账号' : '演示用户',
    accountSubtitle: 'Local · 资产预览',
    accountInitial: variant === 'states' ? '体' : '演',
    accountMenuItems,
    navSections,
    topActions,
    pageTitle: '概览',
    overlayTitle: '详情',
    },
  };
}

/** 由统一应用按 frontendDir 注入资产根，渲染器消费 topnav React 绑定与组件 React 绑定。 */
export function createTopnavPreviewRenderer(frontendDir: string): AssetPreviewRenderer {
  return (story, options) => {
    const icon = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): React.ReactElement => {
      const className = iconOptions?.className === undefined ? 'kw-icon' : `kw-icon ${iconOptions.className}`;
      return React.createElement('svg', {
        className, 'data-size': iconOptions?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      }, React.createElement('use', { href: `#icon-${resolveAppIconName(iconId, frontendDir)}` }));
    };
    const { model, spriteIds } = shellModel(story);
    const dark = options.theme === 'dark';
    const topActions = (model.topActions ?? []).map((action) => action.id === 'theme'
      ? { ...action, iconId: dark ? 'sun' : 'moon', label: dark ? '浅色' : '深色', pressed: dark }
      : action);
    const family = options.themeFamily ?? 'cockpit-theme';
    const theme = `${family.replace(/-theme$/, '')}${dark ? '-dark' : ''}`;
    // 状态故事默认展开第一个带子项的分组菜单：分组菜单带展开箭头与状态项，是壳层菜单的完整形态。
    const groupSection = (model.navSections ?? []).find((section) => (section.items ?? []).some((item) => (item.children ?? []).length > 0));
    const firstGroup = groupSection === undefined ? undefined : (groupSection.items ?? []).find((item) => (item.children ?? []).length > 0);
    const firstGroupKey = firstGroup === undefined ? 'project-menu' : `group:${firstGroup.id}`;
    const stateProps = {
      ...(story.props?.variant === 'states' ? { openMenu: firstGroupKey } : {}),
      ...(story.props?.variant === 'mobile' ? { drawerOpen: true } : {}),
    };
    const overlay = React.createElement('p', null, '右浮层槽位：详情、检查器、任务面板等由宿主注入。');
    const shellMarkup = renderToStaticMarkup(React.createElement(TopnavShell as unknown as React.FC<Record<string, unknown>>, {
      ...model,
      ...stateProps,
      topActions,
      theme,
      page: demoPage(options.caseValues),
      overlay,
      icon,
    }));
    const spriteHtml = renderIconSprite(spriteIds, frontendDir);
    const iconNames: Record<string, string> = {};
    for (const id of spriteIds) iconNames[id] = resolveAppIconName(id, frontendDir);
    return previewDocumentHtml({
      title: 'Kaiwu · 概览',
      theme,
      stylesheets: TOPNAV_ASSET_STYLESHEETS,
      css: DEMO_CSS,
      spriteHtml,
      shellMarkup,
      payload: {
        layout: 'topnav',
        theme,
        themeFamily: family,
        model: { ...model, ...stateProps },
        topActions,
        iconNames,
        // 预览载荷是 JSON：页面内容以标记形式传，客户端把它包成节点交给外壳。
        pageMarkup: renderToStaticMarkup(demoPage(options.caseValues)),
        overlayMarkup: renderToStaticMarkup(overlay),
      },
    });
  };
}

export function topnavPreviewIconIds(): readonly string[] {
  return SHELL_ICON_IDS;
}
/** Console 布局的平台预览渲染适配器：经 console React 官方绑定与组件 React 绑定渲染，不含第二套壳结构或样式。 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ASSET_STYLESHEETS } from '../../assets.ts';
import { renderIconSprite, resolveAppIconName } from '../../icons.ts';
import { createConsoleShellBinding, type ConsoleShellReactModel } from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import type { ConsoleAccountMenuItem, ConsoleNavButton, ConsoleNavSection, ConsoleTabView, ConsoleTopAction } from '../../../frontend/shells/implementations/console/src/assembly.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../../public/contracts/asset-preview/src/index.ts';
import { ShellDemoActions, ShellDemoTable } from './shell-page.ts';
import { previewDocumentHtml } from '../model/preview-document.ts';

const { ConsoleShell } = createConsoleShellBinding(React);

const DEMO_CSS = `
html, body { height: 100%; margin: 0; }
body { background: var(--kw-s-color-surface-canvas); font-family: var(--kw-s-font-family-text); color: var(--kw-s-color-label-primary); }
.demo-stack { display: flex; flex-direction: column; gap: var(--kw-s-space-field); }
.demo-title { font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); }
.demo-sub { margin: var(--kw-s-space-inline) 0 var(--kw-s-space-field); color: var(--kw-s-color-label-secondary); }
.demo-actions { display: flex; gap: var(--kw-s-space-inline); flex-wrap: wrap; }
`;

/** 示例内容区：表面用公共表面原语 .kw-card，按钮与表格由组件 React 绑定产出，容器类只用 .demo-*。 */
function demoPage(caseValues?: Readonly<Record<string, string>>): React.ReactElement {
  return React.createElement('div', { className: 'demo-stack' },
    React.createElement('section', { className: 'kw-card' },
      React.createElement('div', { className: 'demo-title', 'data-kw-slot': 'page-header' }, caseValues?.title ?? '概览'),
      React.createElement(ShellDemoActions, { actions: [
        { icon: 'plus', label: '新建' },
        { icon: 'download', label: '导出', variant: 'plain' },
        { icon: 'filter', label: '筛选', variant: 'text' },
        { icon: 'trash-2', label: '删除', variant: 'plain', tone: 'danger' },
      ] })),
    React.createElement('div', { 'data-kw-slot': 'main' },
      React.createElement(ShellDemoTable, { rows: [
        { name: '产品迭代看板', state: '正常', updated: '今天 09:12' },
        { name: '客户交付门户', state: '正常', updated: '今天 08:46' },
        { name: '官网视觉改版', state: '进行中', updated: '昨天 18:20' },
        { name: '供应链价格台账', state: '正常', updated: '昨天 16:05' },
        { name: '移动端工作台', state: '正常', updated: '12 月 28 日' },
      ] })));
}

const SHELL_ICON_IDS: readonly string[] = [
  'package', 'layout-grid', 'ellipsis', 'trash-2', 'panel-left', 'panel-left-open', 'panel-left-close',
  'menu', 'sun', 'moon', 'x', 'user', 'circle-help', 'chevron-down', 'plus', 'download', 'filter', 'save', 'refresh-cw',
];

function navSectionsFor(variant: string): ConsoleNavSection[] {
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

function shellModel(story: AssetPreviewStory, frontendDir: string): { model: Omit<ConsoleShellReactModel, 'page' | 'overlay' | 'icon'>; spriteIds: string[] } {
  const variant = String(story.props?.variant ?? 'overview');
  const navSections = navSectionsFor(variant);
  const topActions: ConsoleTopAction[] = [
    { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
    { id: 'export', label: '导出', iconId: 'download' },
    { id: 'filter', label: '筛选', iconId: 'filter' },
    { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
  ];
  const accountMenuItems: ConsoleAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: '/workspace/overview/' },
    { id: 'projects', label: '我的项目', href: '/projects/list/' },
    { id: 'logout', label: '退出登录', href: '/workbench/home/', danger: true },
  ];
  const tabs: ConsoleTabView[] = [
    { id: 'local::workbench.home', viewId: 'workbench.home', title: '概览', iconId: 'home', active: true, pinned: true },
    { id: 'local::projects.list', viewId: 'projects.list', title: '项目', iconId: 'folder', active: false },
    { id: 'local::assets.catalog', viewId: 'assets.catalog', title: '资产', iconId: 'package', active: false },
  ];
  const navIconIds = navSections.flatMap((section) => section.items.flatMap((item) => [item.iconId, ...(item.children ?? []).map((child) => child.iconId)]));
  const spriteIds = [...new Set([
    ...SHELL_ICON_IDS,
    ...topActions.flatMap((item) => (item.iconId ? [item.iconId] : [])),
    ...tabs.flatMap((tab) => (tab.iconId ? [tab.iconId] : [])),
    ...navIconIds,
    'save', 'refresh-cw',
  ])];
  return {
    spriteIds: spriteIds,
    model: {
    appTitle: '开物 Kaiwu',
    documentTitle: 'Kaiwu',
    workspaceName: '产品研发工作区',
    projectCount: 6,
    railTitle: '开物 · 演示',
    railSwitcher: {
      label: '开物 · 演示',
      iconId: 'layout-grid',
      href: '/workspace/overview/',
      items: [
        { id: 'demo', label: '演示工作区', checked: true, href: '/workspace/overview/' },
        { id: 'delivery', label: '客户交付', href: '/workspace/overview/' },
      ],
    },
    accountName: story.props?.variant === 'states' ? '体验账号' : '演示用户',
    accountSubtitle: 'Local · 资产预览',
    accountInitial: story.props?.variant === 'states' ? '体' : '演',
    accountMenuItems,
    navSections,
    topActions,
    saveLabel: '已自动保存',
    toolbar: [
      { id: 'filter', label: '筛选', iconId: 'filter', pressed: true },
      { id: 'group', label: '分组', iconId: 'layers' },
    ],
    viewToggle: [
      { id: 'list', label: '列表', active: true },
      { id: 'table', label: '表格' },
      { id: 'card', label: '卡片' },
    ],
    pageTitle: '概览',
    tabs,
    statuses: [
      { level: 'normal', iconId: 'save', label: '存储：本地', detail: '已保存到工作区' },
      { level: 'normal', iconId: 'refresh-cw', label: '已同步', detail: '刚刚' },
    ],
    overlayTitle: '详情',
    },
  };
}

/** 由统一应用按 frontendDir 注入资产根，渲染器消费 console React 绑定与组件 React 绑定。 */
export function createConsolePreviewRenderer(frontendDir: string): AssetPreviewRenderer {
  return (story, options) => {
    const icon = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): React.ReactElement => {
      const className = iconOptions?.className === undefined ? 'kw-icon' : `kw-icon ${iconOptions.className}`;
      return React.createElement('svg', {
        className, 'data-size': iconOptions?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      }, React.createElement('use', { href: `#icon-${resolveAppIconName(iconId, frontendDir)}` }));
    };
    const { model, spriteIds } = shellModel(story, frontendDir);
    const dark = options.theme === 'dark';
    const family = options.themeFamily ?? 'cockpit-theme';
    const theme = `${family.replace(/-theme$/, '')}${dark ? '-dark' : ''}`;
    const topActions = (model.topActions ?? []).map((action) => action.id === 'theme'
      ? { ...action, iconId: dark ? 'sun' : 'moon', label: dark ? '浅色' : '深色', pressed: dark }
      : action);
    // 故事状态用模型声明，不靠预览脚本点出来：手机故事直接以抽屉打开态出标记。
    const stateProps = story.props?.variant === 'mobile' ? { drawerOpen: true, narrow: true } : {};
    const overlay = React.createElement('p', null, '右浮层槽位：详情、检查器、任务面板等由宿主注入。');
    const shellMarkup = renderToStaticMarkup(React.createElement(ConsoleShell as unknown as React.FC<Record<string, unknown>>, {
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
      stylesheets: ASSET_STYLESHEETS,
      css: DEMO_CSS,
      spriteHtml,
      shellMarkup,
      payload: {
        layout: 'console',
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

export function consolePreviewIconIds(): readonly string[] {
  return SHELL_ICON_IDS;
}
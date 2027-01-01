/** Console 布局的平台预览渲染适配器：经 console React 官方绑定与组件 React 绑定渲染，不含第二套壳结构或样式。 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ASSET_STYLESHEETS } from '../../assets.ts';
import { renderIconSprite, resolveAppIconName } from '../../icons.ts';
import { createConsoleShellBinding, type ConsoleShellReactModel } from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import type { ConsoleAccountMenuItem, ConsoleNavButton, ConsoleNavSection, ConsoleTabView, ConsoleTopAction } from '../../../frontend/shells/implementations/console/src/assembly.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../../public/contracts/asset-preview/src/index.ts';
import { DEMO_CSS, DemoPage, demoNavSections } from './demo-page.ts';
import { previewDocumentHtml } from '../model/preview-document.ts';

const { ConsoleShell } = createConsoleShellBinding(React);

const SHELL_ICON_IDS: readonly string[] = [
  'package', 'layout-grid', 'ellipsis', 'trash-2', 'panel-left', 'panel-left-open', 'panel-left-close',
  'menu', 'sun', 'moon', 'search', 'settings', 'x', 'user', 'circle-help', 'chevron-down', 'plus', 'download', 'filter', 'save', 'refresh-cw',
];

function shellModel(story: AssetPreviewStory, frontendDir: string): { model: Omit<ConsoleShellReactModel, 'page' | 'overlay' | 'icon'>; spriteIds: string[] } {
  const variant = String(story.props?.variant ?? 'overview');
  const navSections = demoNavSections(variant);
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
      page: DemoPage({ caseValues: options.caseValues }),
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
        pageMarkup: renderToStaticMarkup(DemoPage({ caseValues: options.caseValues })),
        overlayMarkup: renderToStaticMarkup(overlay),
      },
    });
  };
}

export function consolePreviewIconIds(): readonly string[] {
  return SHELL_ICON_IDS;
}
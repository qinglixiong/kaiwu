/** 顶栏 + 内容区布局的平台预览渲染适配器：只消费 topnav 公开装配器与 svg-icons，不含第二套壳结构或样式。 */
import { TOPNAV_ASSET_STYLESHEETS } from '../assets.ts';
import { renderIcon, renderIconSprite } from '../icons.ts';
import {
  renderTopnavShell,
  type TopnavAccountMenuItem,
  type TopnavNavItem,
  type TopnavNavSection,
  type TopnavShellModel,
  type TopnavTopAction,
} from '../../frontend/layouts/topnav/src/assembly.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../public/contracts/asset-preview/src/index.ts';

const DEMO_CSS = `
html, body { height: 100%; margin: 0; }
body { background: var(--kw-s-color-surface-canvas); font-family: var(--kw-s-font-family-text); color: var(--kw-s-color-label-primary); }
.demo-stack { display: flex; flex-direction: column; gap: var(--kw-s-space-field); padding: var(--kw-s-space-card); }
.demo-head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--kw-s-space-field); flex-wrap: wrap; }
.demo-title { font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); margin: 0; }
.demo-sub { margin: var(--kw-s-space-inline) 0 0; color: var(--kw-s-color-label-secondary); font-size: var(--kw-s-font-body); }
.demo-actions { display: flex; gap: var(--kw-s-space-inline); flex-wrap: wrap; }
.demo-panel { padding: var(--kw-s-space-card); }
.demo-table { width: 100%; border-collapse: collapse; font-size: var(--kw-s-font-body); }
.demo-table thead tr { color: var(--kw-s-color-label-secondary); text-align: left; }
.demo-table th { padding: var(--kw-s-space-field) var(--kw-s-space-card); font-weight: var(--kw-s-weight-heading); }
.demo-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--kw-s-space-field); }
.demo-stat { padding: var(--kw-s-space-card); }
.demo-stat-label { color: var(--kw-s-color-label-secondary); font-size: var(--kw-s-font-label); }
.demo-stat-value { margin-top: var(--kw-s-space-inline); font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); }
`;

const DEMO_PAGE_HTML = `<div class="demo-stack">
  <header class="demo-head">
    <div>
      <h1 class="demo-title">概览</h1>
      <p class="demo-sub">顶栏 + 内容区布局：主导航、项目切换与账号入口共用一条顶栏，内容区通栏工作。</p>
    </div>
    <div class="demo-actions">
      <button type="button" class="kw-btn is-md is-primary"><svg class="kw-icon" data-size="md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-plus"></use></svg><span>新建</span></button>
      <button type="button" class="kw-btn is-md is-secondary"><svg class="kw-icon" data-size="md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-download"></use></svg><span>导出</span></button>
    </div>
  </header>
  <section class="demo-stats" aria-label="工作区概览">
    <div class="kw-panel demo-stat"><div class="demo-stat-label">进行中项目</div><div class="demo-stat-value">12</div></div>
    <div class="kw-panel demo-stat"><div class="demo-stat-label">本周更新</div><div class="demo-stat-value">36</div></div>
    <div class="kw-panel demo-stat"><div class="demo-stat-label">已发布资产</div><div class="demo-stat-value">26</div></div>
  </section>
  <section class="kw-panel demo-panel" style="padding:0;overflow:hidden">
    <table class="demo-table">
      <thead><tr><th>名称</th><th>状态</th><th>更新时间</th></tr></thead>
      <tbody>
        <tr><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left">产品迭代看板</td><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left;color:var(--kw-s-color-state-success)">正常</td><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left;color:var(--kw-s-color-label-tertiary)">今天 09:12</td></tr>
        <tr><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left">客户交付门户</td><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left;color:var(--kw-s-color-state-success)">正常</td><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left;color:var(--kw-s-color-label-tertiary)">昨天 18:40</td></tr>
      </tbody>
    </table>
  </section>
</div>`;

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

function shellModel(story: AssetPreviewStory, frontendDir: string): TopnavShellModel {
  const variant = String(story.props?.variant ?? 'overview');
  const navSections = navSectionsFor(variant);
  const topActions: TopnavTopAction[] = [
    { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
    { id: 'export', label: '导出', iconId: 'download' },
    { id: 'filter', label: '筛选', iconId: 'filter' },
    { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
  ];
  const accountMenuItems: TopnavAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: '#/workspace.overview' },
    { id: 'projects', label: '我的项目', href: '#/projects.list' },
    { id: 'logout', label: '退出登录', href: '#/workbench.home', danger: true },
  ];
  const navIconIds = navSections.flatMap((section) => section.items.flatMap((item) => [item.iconId, ...(item.children ?? []).map((child) => child.iconId)]));
  const spriteIds = [...new Set([
    ...SHELL_ICON_IDS,
    ...topActions.flatMap((item) => (item.iconId ? [item.iconId] : [])),
    ...navIconIds,
  ])];
  return {
    appTitle: '开物 Kaiwu',
    documentTitle: 'Kaiwu',
    workspaceName: '产品研发工作区',
    projectCount: 6,
    projectTitle: '开物 · 演示',
    projectSwitcher: {
      label: '开物 · 演示',
      iconId: 'layout-grid',
      items: [
        { id: 'demo', label: '演示工作区', checked: true, href: '#/workspace.overview' },
        { id: 'delivery', label: '客户交付', href: '#/workspace.overview' },
      ],
    },
    accountName: variant === 'states' ? '体验账号' : '演示用户',
    accountSubtitle: 'Local · 资产预览',
    accountInitial: variant === 'states' ? '体' : '演',
    accountMenuItems,
    navSections,
    topActions,
    pageTitle: '概览',
    pageHtml: DEMO_PAGE_HTML,
    stylesheets: TOPNAV_ASSET_STYLESHEETS,
    spriteHtml: renderIconSprite(spriteIds, frontendDir),
    appCss: DEMO_CSS,
    theme: 'cockpit',
    boot: {},
    clientScript: '',
    overlayTitle: '详情',
    overlayHtml: '<p>右浮层槽位：详情、检查器、任务面板等由宿主注入。</p>',
  };
}

/** 由统一应用按 frontendDir 注入资产根，渲染器只消费资产公开装配器。 */
export function createTopnavPreviewRenderer(frontendDir: string): AssetPreviewRenderer {
  return (story, options) => {
    const icon = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): string => renderIcon(iconId, {
      ...(iconOptions?.size === undefined ? {} : { size: iconOptions.size }),
      ...(iconOptions?.className === undefined ? {} : { className: iconOptions.className }),
      frontendDir,
    });
    const model = shellModel(story, frontendDir);
    const dark = options.theme === 'dark';
    const prelude = story.props?.variant === 'mobile'
      ? "var toggle=document.querySelector('#nav-toggle');if(toggle)toggle.click();"
      : '';
    const themed: TopnavShellModel = {
      ...model,
      theme: dark ? 'cockpit-dark' : 'cockpit',
      topActions: (model.topActions ?? []).map((action) => action.id === 'theme'
        ? { ...action, iconId: dark ? 'sun' : 'moon', label: dark ? '浅色' : '深色', pressed: dark }
        : action),
      clientScript: `(function(){${prelude}var btn=document.querySelector('[data-top-action="theme"]');if(btn){btn.addEventListener('click',function(){var dark=document.documentElement.dataset.theme!=='cockpit-dark';document.documentElement.dataset.theme=dark?'cockpit-dark':'cockpit';btn.setAttribute('aria-pressed',String(dark));var label=btn.querySelector('.kw-toolbar-label');if(label)label.textContent=dark?'浅色':'深色';});}})();`,
    };
    return renderTopnavShell(themed, icon);
  };
}

export function topnavPreviewIconIds(): readonly string[] {
  return SHELL_ICON_IDS;
}
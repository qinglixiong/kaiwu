/** Console 布局的平台预览渲染适配器：只消费 console 公开装配器与 svg-icons，不含第二套壳结构或样式。 */
import { ASSET_STYLESHEETS } from '../assets.ts';
import { renderIcon, renderIconSprite } from '../icons.ts';
import { renderConsoleShell, type ConsoleAccountMenuItem, type ConsoleNavButton, type ConsoleNavSection, type ConsoleShellModel, type ConsoleTabView, type ConsoleTopAction } from '../../frontend/layouts/console/src/assembly.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../public/contracts/asset-preview/src/index.ts';

const DEMO_CSS = `
html, body { height: 100%; margin: 0; }
body { background: var(--kw-s-color-surface-canvas); font-family: var(--kw-s-font-family-text); color: var(--kw-s-color-label-primary); }
.demo-stack { display: flex; flex-direction: column; gap: var(--kw-s-space-field); }
.demo-title { font-size: var(--kw-s-font-heading-2); font-weight: var(--kw-s-weight-heading); }
.demo-table { width: 100%; border-collapse: collapse; font-size: var(--kw-s-font-body); }
.demo-table thead tr { color: var(--kw-s-color-label-secondary); text-align: left; }
.demo-table th { padding: var(--kw-s-space-field) var(--kw-s-space-card); font-weight: var(--kw-s-weight-heading); }
`;

const DEMO_PAGE_HTML = `<div class="demo-stack">
  <section class="kw-card" style="padding:var(--kw-s-space-card)">
    <div class="demo-title">概览</div>
    <p style="color:var(--kw-s-color-label-secondary);margin:var(--kw-s-space-inline) 0 var(--kw-s-space-field)">同一份令牌驱动的壳与组件：换主题只翻颜色，几何不动。</p>
    <div style="display:flex;gap:var(--kw-s-space-inline);flex-wrap:wrap">
      <button type="button" class="kw-btn is-md is-primary"><svg class="kw-icon" data-size="md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-plus"></use></svg><span>新建</span></button>
      <button type="button" class="kw-btn is-md is-secondary"><svg class="kw-icon" data-size="md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-download"></use></svg><span>导出</span></button>
      <button type="button" class="kw-btn is-md is-ghost"><svg class="kw-icon" data-size="md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-filter"></use></svg><span>筛选</span></button>
      <button type="button" class="kw-btn is-md is-danger"><svg class="kw-icon" data-size="md" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-trash-2"></use></svg><span>删除</span></button>
    </div>
  </section>
  <section class="kw-panel" style="padding:0;overflow:hidden">
    <table class="demo-table">
      <thead><tr><th>名称</th><th>状态</th><th>更新时间</th></tr></thead>
      <tbody><tr><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left">产品迭代看板</td><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left;color:var(--kw-s-color-state-success)">正常</td><td style="padding:var(--kw-s-space-field) var(--kw-s-space-card);text-align:left;color:var(--kw-s-color-label-tertiary)">今天 09:12</td></tr></tbody>
    </table>
  </section>
</div>`;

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

function shellModel(story: AssetPreviewStory, frontendDir: string): ConsoleShellModel {
  const variant = String(story.props?.variant ?? 'overview');
  const navSections = navSectionsFor(variant);
  const topActions: ConsoleTopAction[] = [
    { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
    { id: 'export', label: '导出', iconId: 'download' },
    { id: 'filter', label: '筛选', iconId: 'filter' },
    { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
  ];
  const accountMenuItems: ConsoleAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: '#/workspace.overview' },
    { id: 'projects', label: '我的项目', href: '#/projects.list' },
    { id: 'logout', label: '退出登录', href: '#/workbench.home', danger: true },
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
  const icon = (iconId: string, options?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): string => renderIcon(iconId, {
    ...(options?.size === undefined ? {} : { size: options.size }),
    ...(options?.className === undefined ? {} : { className: options.className }),
    frontendDir,
  });
  return {
    appTitle: '开物 Kaiwu',
    documentTitle: 'Kaiwu',
    workspaceName: '产品研发工作区',
    projectCount: 6,
    railTitle: '开物 · 演示',
    railSwitcher: {
      label: '开物 · 演示',
      iconId: 'layout-grid',
      href: '#/workspace.overview',
      items: [
        { id: 'demo', label: '演示工作区', checked: true, href: '#/workspace.overview' },
        { id: 'delivery', label: '客户交付', href: '#/workspace.overview' },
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
    pageHtml: DEMO_PAGE_HTML,
    tabs,
    statuses: [
      { level: 'normal', iconId: 'save', label: '存储：本地', detail: '已保存到工作区' },
      { level: 'normal', iconId: 'refresh-cw', label: '已同步', detail: '刚刚' },
    ],
    stylesheets: ASSET_STYLESHEETS,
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
export function createConsolePreviewRenderer(frontendDir: string): AssetPreviewRenderer {
  return (story, options) => {
    const icon = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): string => renderIcon(iconId, {
      ...(iconOptions?.size === undefined ? {} : { size: iconOptions.size }),
      ...(iconOptions?.className === undefined ? {} : { className: iconOptions.className }),
      frontendDir,
    });
    const model = shellModel(story, frontendDir);
    const dark = options.theme === 'dark';
    const themed: ConsoleShellModel = {
      ...model,
      theme: dark ? 'cockpit-dark' : 'cockpit',
      topActions: (model.topActions ?? []).map((action) => action.id === 'theme'
        ? { ...action, iconId: dark ? 'sun' : 'moon', label: dark ? '浅色' : '深色', pressed: dark }
        : action),
      clientScript: `(function(){var btn=document.querySelector('[data-top-action="theme"]');if(btn){btn.addEventListener('click',function(){var dark=document.documentElement.dataset.theme!=='cockpit-dark';document.documentElement.dataset.theme=dark?'cockpit-dark':'cockpit';btn.setAttribute('aria-pressed',String(dark));var label=btn.querySelector('.kw-toolbar-label');if(label)label.textContent=dark?'浅色':'深色';});}${story.props?.variant === 'mobile' ? "var toggle=document.querySelector('#rail-toggle');if(toggle)toggle.click();" : ''}})();`,
    };
    return renderConsoleShell(themed, icon);
  };
}

export function consolePreviewIconIds(): readonly string[] {
  return SHELL_ICON_IDS;
}
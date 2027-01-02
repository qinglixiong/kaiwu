/**
 * 分区外壳的平台预览渲染适配器：把一份形态声明渲染成能看的真界面，而不是骨架格子。
 *
 * 分区只负责「哪一块落在哪个区」；槽位内容用平台零件产出：
 * 导航树、页签、顶栏动作、状态栏复用 console 实现导出的零件，页头与主内容复用 `demo-page.ts` 的共享样例。
 * 这些零件的外观目前仍在 `console/appearance/shell.css` 里，所以这里并列加载两份样式栈，
 * 不另写一套自绘样式；把它们抽成跨外壳共享的外观资产，是绑定层收敛阶段的事。
 */
import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ASSET_STYLESHEETS, PARTITION_ASSET_STYLESHEETS } from '../../assets.ts';
import { renderIconSprite, resolveAppIconName } from '../../icons.ts';
import { collectUsedIcons } from '../../../frontend/icons/svg-icons/src/sprite.ts';
import {
  createPartitionModel,
  createPartitionShellBinding,
  evaluateSlots,
  partitionLayoutOf,
  type PartitionLayout,
  type PartitionReactApi,
  type PartitionSlotContext,
} from '../../../frontend/shells/implementations/partition/src/index.ts';
import {
  createConsoleShellBinding,
} from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import type {
  ConsoleNavButton,
  ConsoleNavSection,
  ConsoleTabView,
  ConsoleTopAction,
} from '../../../frontend/shells/implementations/console/src/assembly.ts';
import { shellFormsDir } from '../../../frontend/shells/registry.ts';
import type { PartitionCell } from '../../../frontend/shells/implementations/partition/src/assembly.ts';
import type { AssetPreviewRenderer, AssetPreviewView } from '../../../public/contracts/asset-preview/src/index.ts';
import { DemoPageHeader, DemoMain, DEMO_CSS, demoNavSections } from './demo-page.ts';
import { DEFAULT_FIXTURE, fixtureFor, type LayoutFixture, type LayoutFixtureNavItem } from '../model/layout-fixtures.ts';
import { previewDocumentHtml } from '../model/preview-document.ts';

const PartitionShell = createPartitionShellBinding(React as unknown as PartitionReactApi);
const { ConsoleNavSections, ConsoleTabs, ConsoleStatuses, ConsoleTopActions } = createConsoleShellBinding(React);

const PREVIEW_CSS = `
${DEMO_CSS}
.kw-pt-main, .kw-pt-page { padding: var(--kw-s-space-field); min-height: 0; overflow: auto; }
.kw-pt-bottomnav { display: flex; align-items: center; justify-content: space-around; gap: var(--kw-s-space-inline); height: 100%; }
.kw-pt-bottomnav .kw-btn { flex-direction: column; gap: 2px; font-size: var(--kw-s-font-caption); }
.kw-pt-navbutton { display: inline-flex; align-items: center; gap: var(--kw-s-space-inline); }
.kw-pt-brand { display: flex; align-items: center; gap: var(--kw-s-space-inline); padding-inline: var(--kw-s-space-field); }
.kw-pt-detail { display: flex; flex: 1 1 auto; flex-direction: column; gap: var(--kw-s-space-inline); padding: var(--kw-s-space-field); min-inline-size: 0; }
.kw-pt-detail strong { font-size: var(--kw-s-font-body); color: var(--kw-s-color-label-primary); }
/* 字段组按内容成组排，不横跨整条横带：详情是「一批字段」，不是一段铺满的正文。 */
.kw-pt-detail-row { display: flex; justify-content: space-between; gap: var(--kw-s-space-field); max-inline-size: 420px; font-size: var(--kw-s-font-caption); color: var(--kw-s-color-label-secondary); }
/* 预览就是这套界面本身：外壳占满视口，不加任何会挤占几何的调试栏。
   求值结论、来源与许可证属于审计信息，看它是另一张页面：/assets/diagnose/<外壳>。 */
#preview-root { height: 100%; }
.kw-preview-shell { height: 100%; }
/* 客户端接管后多一层挂载节点：它就是预览画布，撑满且不加任何说明区。 */
.kw-preview-partition { height: 100%; }
`;

/**
 * 雪碧图不再手抄一份清单：清单一定会和演示内容走散——档位换了语汇、加了图标，
 * 清单没跟上，页面上就出现空白格（图标名指向一个打不出来的 symbol）。
 * 所以按最终标记里真实引用到的 `#icon-*` 收口；未收录的名字由 `resolveAppIconName` 当场报错，不静默出空图标。
 */

/** 演示内容适配：一份 fixture 同时喂导航树、页签、状态栏与页面块，四者不会互相走样。 */
function navButtonsOf(items: readonly LayoutFixtureNavItem[], depth = 0): readonly ConsoleNavButton[] {
  return items.map((item) => ({
    id: item.id,
    routeId: item.id,
    label: item.label,
    iconId: item.icon,
    ...(item.active === true ? { active: true } : {}),
    ...(item.children === undefined ? {} : { children: navButtonsOf(item.children, depth + 1) }),
  }));
}

function navSectionsOf(fx: LayoutFixture): readonly ConsoleNavSection[] {
  return fx.sections.map((section) => ({ id: section.id, label: section.label, items: navButtonsOf(section.items) }));
}

function tabsOf(fx: LayoutFixture): readonly ConsoleTabView[] {
  return fx.tabs.map((tab) => ({
    id: `local::${tab.id}`,
    viewId: tab.id,
    title: tab.title,
    iconId: tab.icon,
    active: tab.active === true,
    ...(tab.active === true ? { pinned: true } : {}),
  }));
}

function statusesOf(fx: LayoutFixture) {
  return fx.status.map((item) => ({ level: 'normal' as const, iconId: item.icon, label: item.label, detail: item.detail }));
}

function rowsOf(fx: LayoutFixture): ReadonlyArray<Record<string, string>> {
  return fx.rows.map((row) => ({ name: row.name, state: row.state, updated: row.updated }));
}

const TOP_ACTIONS: readonly ConsoleTopAction[] = [
  { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
  { id: 'export', label: '导出', iconId: 'download' },
  { id: 'filter', label: '筛选', iconId: 'filter' },
];



/** 形态声明的读取结果按进程缓存：同一份 json 在每次预览请求里只解析一遍。 */
const layoutCache = new Map<string, PartitionLayout>();

function layoutOf(frontendDir: string, form: string): PartitionLayout {
  const cached = layoutCache.get(form);
  if (cached) return cached;
  const file = path.join(shellFormsDir(frontendDir), form, 'form.json');
  if (!fs.existsSync(file)) throw new Error(`没有这个形态资产：${file}`);
  // 尺寸在算法层：外壳只声明有哪几套，算法文件才是栅格与轨道。
  const layoutsDir = path.join(shellFormsDir(frontendDir), form, 'layouts');
  const algorithms = fs.existsSync(layoutsDir)
    ? fs.readdirSync(layoutsDir).filter((name) => name.endsWith('.json')).sort()
      .map((name) => JSON.parse(fs.readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown)
    : [];
  const layout = partitionLayoutOf(JSON.parse(fs.readFileSync(file, 'utf8')) as unknown, algorithms);
  if (layout.id !== form) throw new Error(`外壳声明的 id（${layout.id}）与资产目录（${form}）不一致`);
  layoutCache.set(form, layout);
  return layout;
}

type IconRenderer = (iconId: string, options?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) => React.ReactElement;

function iconRenderer(frontendDir: string): IconRenderer {
  return (iconId, options) => {
    const className = options?.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`;
    return React.createElement('svg', {
      className, 'data-size': options?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
    }, React.createElement('use', { href: `#icon-${resolveAppIconName(iconId, frontendDir)}` }));
  };
}

/** 分区里的项目切换：同一个槽位落侧区是带图标的切换器，落顶区只是紧凑版本。 */
function projectSwitch(icon: IconRenderer, fx: LayoutFixture, iconOnly = false): React.ReactElement {
  if (iconOnly) {
    return React.createElement('a', {
      className: 'kw-project-switch is-icon', href: '/workspace/overview/', title: fx.product, 'aria-label': '切换项目',
    }, React.createElement('span', { className: 'kw-project-mark' }, icon('layout-grid', { size: 'sm' })));
  }
  return React.createElement('a', { className: 'kw-project-switch', href: '/workspace/overview/' },
    React.createElement('span', { className: 'kw-project-mark' }, icon('layout-grid', { size: 'sm' })),
    React.createElement('span', { className: 'kw-nav-label' }, fx.product),
    React.createElement('span', { className: 'kw-project-chevron' }, icon('chevron-down', { size: 'xs' })));
}

/** 账号：顶带优先，落侧区时同样只有头像 + 名字 + 展开箭头。 */
function accountBar(icon: IconRenderer, fx: LayoutFixture, iconOnly = false): React.ReactElement {
  if (iconOnly) {
    return React.createElement('div', { className: 'kw-account-bar is-icon' },
      React.createElement('span', { className: 'kw-account-trigger', title: fx.account },
        React.createElement('span', { className: 'kw-account-avatar' }, fx.account.slice(0, 1))));
  }
  return React.createElement('div', { className: 'kw-account-bar' },
    React.createElement('span', { className: 'kw-account-trigger' },
      React.createElement('span', { className: 'kw-account-avatar' }, fx.account.slice(0, 1)),
      React.createElement('span', { className: 'kw-nav-label' }, fx.account),
      React.createElement('span', { className: 'kw-account-chevron' }, icon('chevron-down', { size: 'xs' }))));
}

/**
 * 全局搜索：行业惯例是一枚带快捷键提示的搜索按钮（点开是命令面板），不是一个常驻输入框。
 * 区域只给得出图标宽时就只留图标，语义不变。
 */
function searchEntry(icon: IconRenderer, iconOnly = false): React.ReactElement {
  if (iconOnly) {
    return React.createElement('button', { type: 'button', className: 'kw-btn is-ghost is-md', 'aria-label': '搜索' },
      icon('search', { size: 'sm' }));
  }
  return React.createElement('button', { type: 'button', className: 'kw-pt-search', 'aria-label': '全局搜索' },
    icon('search', { size: 'sm' }),
    React.createElement('span', { className: 'kw-pt-search-label' }, '搜索'),
    React.createElement('kbd', { className: 'kw-pt-search-key' }, '⌘K'));
}

/** 帮助与设置：顶带里的单图标入口，落在账号菜单左边。 */
function iconEntry(icon: IconRenderer, iconId: string, label: string): React.ReactElement {
  return React.createElement('button', { type: 'button', className: 'kw-btn is-ghost is-md', 'aria-label': label, title: label },
    icon(iconId, { size: 'sm' }));
}

/**
 * 二级导航：当前分区展开后的子项。
 * 落侧区时是一段缩进列表；落顶带或底带没有纵向空间，由推导规则并进主导航，不在这里硬塞。
 */
function secondaryNav(icon: IconRenderer, fx: LayoutFixture, iconOnly = false): React.ReactElement {
  const sections: readonly ConsoleNavSection[] = navSectionsOf(fx);
  const group = sections.find((section) => section.items.some((item) => item.children !== undefined));
  const parent = group?.items.find((item) => item.children !== undefined);
  const children: readonly ConsoleNavButton[] = parent?.children ?? [];
  if (iconOnly) {
    return React.createElement('nav', { className: 'kw-pt-railicons', 'aria-label': '二级导航' },
      ...children.map((item) => React.createElement('span', {
        key: item.id, className: 'kw-btn is-ghost is-md', title: item.label, 'aria-label': item.label,
      }, icon(item.iconId ?? 'menu', { size: 'sm' }))));
  }
  return React.createElement('nav', { className: 'kw-pt-subnav', 'aria-label': `${parent?.label ?? '当前分区'}内的二级导航` },
    React.createElement('span', { className: 'kw-pt-subnav-title' }, parent?.label ?? '当前分区'),
    ...children.map((item) => React.createElement('a', {
      key: item.id, className: `kw-pt-subnav-item${item.active === true ? ' is-active' : ''}`, href: '/#',
    }, icon(item.iconId ?? 'menu', { size: 'sm' }), React.createElement('span', { className: 'kw-nav-label' }, item.label))));
}

/**
 * 主导航：同一个槽位在四种区域形状下长出四种形态。
 * 侧区是完整导航树（可展开），顶带放不下就收成一个按钮，底带是一排图标，内容区退化成按钮。
 */
function primaryNav(context: PartitionSlotContext, icon: IconRenderer, fx: LayoutFixture): React.ReactElement {
  const sections: readonly ConsoleNavSection[] = navSectionsOf(fx);
  const first = sections[0]?.items ?? [];
  const links = (items: readonly ConsoleNavButton[], limit: number): React.ReactElement[] => items.slice(0, limit).map((item) => React.createElement('a', {
    key: item.id, className: `kw-btn is-ghost is-md${item.active === true ? ' is-active' : ''}`, href: '/#',
  }, icon(item.iconId ?? 'menu', { size: 'sm' }), React.createElement('span', { className: 'kw-nav-label' }, item.label)));
  // 分支名就是契约里的形态 id：这里写错，预览里每种容器都会退回入口按钮，「每套长相」就看不出来了。
  switch (context.slot.presentation) {
    case 'nav-tree':
      return React.createElement(ConsoleNavSections as unknown as React.FC<Record<string, unknown>>, {
        sections: context.main ? sections.slice(0, 1) : sections,
        icon,
      });
    case 'nav-rail':
      return railIcons(icon, fx);
    case 'nav-bar':
      // 横排导航：宽而矮的带放得下一排完整导航项，明面上限 3 项（契约 maxItems）。
      return React.createElement('nav', { className: 'kw-pt-nav-inline', 'aria-label': '主导航' }, ...links(first, 3));
    case 'nav-bar-icons':
      // 底栏图标导航：明面上限 5 项。
      return React.createElement('nav', { className: 'kw-pt-bottomnav', 'aria-label': '主导航' }, ...links(first, 5));
    default:
      return React.createElement('button', { type: 'button', className: 'kw-btn is-plain is-md kw-pt-navbutton' },
        icon('menu', { size: 'sm' }),
        React.createElement('span', { className: 'kw-nav-label' }, '导航'));
  }
}

/** 窄图标条：没有槽位承载一级分区图标时，由外壳实现自己渲一排图标（不新增槽位）。 */
function railIcons(icon: IconRenderer, fx: LayoutFixture = DEFAULT_FIXTURE): React.ReactElement {
  const sections: readonly ConsoleNavSection[] = navSectionsOf(fx);
  const icons = sections.flatMap((section) => section.items).slice(0, 6);
  return React.createElement('nav', { className: 'kw-pt-railicons', 'aria-label': '一级分区' },
    ...icons.map((item, index) => React.createElement('span', {
      key: item.id, className: `kw-btn is-ghost is-md${index === 0 ? ' is-active' : ''}`,
      title: item.label, 'aria-label': item.label,
    }, icon(item.iconId ?? 'menu', { size: 'sm' }))));
}

/**
 * 详情面板：页面级从区，真实内容由页面自己声明，外壳只给容器。
 * 预览给一块示意，是为了能看出这个位置装什么——空着就分不出「装了」和「漏了」。
 */
function detailPanel(fx: LayoutFixture): React.ReactElement {
  const first = fx.rows[0];
  const rows: readonly { label: string; value: string }[] = [
    { label: '选中项', value: first?.name ?? '—' },
    { label: '状态', value: first?.state ?? '—' },
    { label: '更新时间', value: first?.updated ?? '—' },
  ];
  return React.createElement('div', { className: 'kw-pt-detail' },
    React.createElement('strong', null, '详情'),
    ...rows.map((row) => React.createElement('div', { key: row.label, className: 'kw-pt-detail-row' },
      React.createElement('span', null, row.label),
      React.createElement('span', null, row.value))));
}

/**
 * 槽位 → 内容。未知槽位返回 null（占位但不出内容），不静默退回骨架标签。
 *
 * 「长成什么样」只认契约给这个槽位选定的形态（`context.slot.presentation`），不按区宽自己判断：
 * 形态是求值结果，预览再按宽度猜一遍就成了第二个求值器，宽窄一变两处结论就会打架。
 */
function slotContent(context: PartitionSlotContext, icon: IconRenderer, fx: LayoutFixture): unknown {
  const presentation = context.slot.presentation;
  switch (context.slot.id) {
    case 'project-switcher':
    case 'brand':
      return projectSwitch(icon, fx, presentation === 'switcher-icon');
    case 'primary-nav':
      return primaryNav(context, icon, fx);
    case 'secondary-nav':
      // 侧栏里的二级导航是缩进列表；退成图标轨时只留图标与提示。
      return secondaryNav(icon, fx, presentation === 'nav-rail');
    case 'detail-panel':
      return presentation === 'inspector-drawer' ? null : detailPanel(fx);
    case 'search':
      return searchEntry(icon, presentation === 'search-icon');
    case 'help':
      return iconEntry(icon, 'circle-help', '帮助');
    case 'settings':
      return iconEntry(icon, 'settings', '设置');
    case 'notifications':
      return React.createElement('button', { type: 'button', className: 'kw-btn is-ghost is-md', 'aria-label': '通知' }, icon('bell', { size: 'sm' }));
    case 'user-menu':
      return accountBar(icon, fx, presentation === 'account-avatar');
    case 'topbar':
      return React.createElement(ConsoleTopActions as unknown as React.FC<Record<string, unknown>>, { items: TOP_ACTIONS, icon });
    case 'tabs':
      return React.createElement(ConsoleTabs as unknown as React.FC<Record<string, unknown>>, { tabs: tabsOf(fx), icon });
    case 'page-header':
      return React.createElement('div', { className: 'kw-pt-page' }, React.createElement(DemoPageHeader, { title: fx.title, compact: presentation === 'page-head-compact' }));
    case 'main':
      return React.createElement('div', { className: 'kw-pt-main' }, React.createElement(DemoMain as unknown as React.FC<{ rows?: ReadonlyArray<Record<string, string>> }>, { rows: rowsOf(fx) }));
    case 'footer':
      return React.createElement(ConsoleStatuses as unknown as React.FC<Record<string, unknown>>, { statuses: statusesOf(fx), icon });
    default:
      return null;
  }
}

export function createPartitionPreviewRenderer(frontendDir: string): AssetPreviewRenderer {
  return (view: AssetPreviewView, options) => {
    // 画哪个形态由宿主传入的资产身份决定：形态就是资产，不在视图 props 里再记一遍。
    const form = options.asset ?? (typeof view.props?.form === 'string' ? view.props.form : undefined);
    if (form === undefined) throw new Error('分区外壳预览缺少资产身份：要知道预览哪一种形态');
    const layout = layoutOf(frontendDir, form);
    const dark = options.theme === 'dark';
    const family = options.themeFamily ?? 'cockpit-theme';
    const theme = `${family.replace(/-theme$/, '')}${dark ? '-dark' : ''}`;
    const icon = iconRenderer(frontendDir);
    const algorithm = options.algorithm ?? layout.defaultLayout;
    // 演示内容按「外壳族 + 布局档」取：换档就是换一套信息架构，不只是换个排法。
    const fx = fixtureFor(form, algorithm);
    // 模型算一次：首屏标记与客户端接管吃的是同一份结果，所以两张画面不可能不一致。
    const model = createPartitionModel(layout, options.end, algorithm);
    const slotMarkup: Record<string, string> = {};
    const fillMarkup: Record<string, string> = {};
    const shellMarkup = renderToStaticMarkup(React.createElement(PartitionShell as unknown as React.FC<Record<string, unknown>>, {
      layout,
      algorithm,
      // 端 → 断点：不接这一步几何就永远按桌面画，手机视口里横向溢出。
      breakpoint: options.end,
      renderSlot: (context: PartitionSlotContext) => {
        // 槽位内容只以标记形态跨线：客户端接管时把同一段标记塞回同一个锚点，
        // 于是「互动的是真界面」而不是「互动的是另一份重写的界面」。
        const node = slotContent(context, icon, fx);
        if (node === null || node === undefined) return null;
        slotMarkup[context.slot.id] = renderToStaticMarkup(node as React.ReactElement);
        return node;
      },
      // 只有图标条（density: icon）才自填充图标；其余空区保持空，等槽位补齐后落真内容。
      renderRegionFill: (cell: PartitionCell) => {
        if (cell.density !== 'icon') return null;
        const node = railIcons(icon, fx);
        fillMarkup[cell.regionId] = renderToStaticMarkup(node as React.ReactElement);
        return node;
      },
    }));
    const usedIcons = [
      ...new Set([
        ...collectUsedIcons(shellMarkup),
        ...Object.values(slotMarkup).flatMap((html) => collectUsedIcons(html)),
        ...Object.values(fillMarkup).flatMap((html) => collectUsedIcons(html)),
      ]),
    ].sort();
    const spriteHtml = renderIconSprite(usedIcons, frontendDir);
    const iconNames: Record<string, string> = {};
    for (const name of usedIcons) iconNames[name] = resolveAppIconName(name, frontendDir);
    return previewDocumentHtml({
      title: `Kaiwu · ${layout.title}`,
      theme,
      stylesheets: [...ASSET_STYLESHEETS, ...PARTITION_ASSET_STYLESHEETS],
      css: PREVIEW_CSS,
      spriteHtml,
      shellMarkup: `<div class="kw-preview-shell">${shellMarkup}</div>`,
      payload: {
        layout: 'partition',
        theme,
        themeFamily: family,
        form,
        iconNames,
        shellModel: model,
        slotMarkup,
        fillMarkup,
      },
    });
  };
}

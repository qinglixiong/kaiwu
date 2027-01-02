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
import {
  createPartitionShellBinding,
  evaluateSlots,
  partitionLayoutOf,
  type PartitionLayout,
  type PartitionReactApi,
  type PartitionSlotContext,
} from '../../../frontend/shells/implementations/partition/src/index.ts';
import { SHELL_SLOT_DEFINITIONS, type ShellBreakpoint } from '../../../public/contracts/shell-slots/src/index.ts';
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
   求值结论只在 ?trail=1 时出现，并且是浮层——外壳的宽高不因为打开调试而变。 */
#preview-root { height: 100%; }
.kw-preview-shell { height: 100%; }
.kw-pt-trail {
  position: fixed;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 9999;
  max-block-size: 45vh;
  overflow: auto;
  border-top: 1px solid var(--kw-s-color-line);
  background: var(--kw-s-color-surface-sunken);
  box-shadow: 0 -8px 24px rgb(0 0 0 / 18%);
  padding: var(--kw-s-space-field);
}
.kw-pt-trail-title { margin: 0 0 var(--kw-s-space-inline); font-size: var(--kw-s-font-caption); color: var(--kw-s-color-label-secondary); font-weight: 500; }
.kw-pt-trail table { inline-size: 100%; border-collapse: collapse; font-size: var(--kw-s-font-caption); }
.kw-pt-trail th, .kw-pt-trail td { text-align: start; padding: 2px var(--kw-s-space-inline); border-bottom: 1px solid var(--kw-s-color-line); white-space: nowrap; }
.kw-pt-trail th { font-weight: 500; color: var(--kw-s-color-label-secondary); }
.kw-pt-trail td { color: var(--kw-s-color-label-primary); }
.kw-pt-trail .is-note { color: var(--kw-s-color-label-secondary); }
`;

const ICON_IDS: readonly string[] = [
  'layout-grid', 'menu', 'search', 'bell', 'circle-help', 'settings', 'user', 'chevron-down', 'plus', 'download', 'filter', 'trash-2',
  'home', 'folder', 'layers', 'package', 'chart-column', 'file-text', 'table', 'image', 'users', 'settings', 'circle-help',
  'save', 'refresh-cw', 'panel-left', 'ellipsis', 'sun', 'moon', 'x', 'panel-left-open', 'panel-left-close',
];

const TOP_ACTIONS: readonly ConsoleTopAction[] = [
  { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
  { id: 'export', label: '导出', iconId: 'download' },
  { id: 'filter', label: '筛选', iconId: 'filter' },
];

const TABS: readonly ConsoleTabView[] = [
  { id: 'local::workbench.home', viewId: 'workbench.home', title: '概览', iconId: 'home', active: true, pinned: true },
  { id: 'local::projects.list', viewId: 'projects.list', title: '项目', iconId: 'folder', active: false },
  { id: 'local::assets.catalog', viewId: 'assets.catalog', title: '资产', iconId: 'package', active: false },
];

const STATUSES = [
  { level: 'normal' as const, iconId: 'save', label: '存储：本地', detail: '已保存到工作区' },
  { level: 'normal' as const, iconId: 'refresh-cw', label: '已同步', detail: '刚刚' },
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
function projectSwitch(icon: IconRenderer, iconOnly = false): React.ReactElement {
  if (iconOnly) {
    return React.createElement('a', {
      className: 'kw-project-switch is-icon', href: '/workspace/overview/', title: '开物 · 演示', 'aria-label': '切换项目',
    }, React.createElement('span', { className: 'kw-project-mark' }, icon('layout-grid', { size: 'sm' })));
  }
  return React.createElement('a', { className: 'kw-project-switch', href: '/workspace/overview/' },
    React.createElement('span', { className: 'kw-project-mark' }, icon('layout-grid', { size: 'sm' })),
    React.createElement('span', { className: 'kw-nav-label' }, '开物 · 演示'),
    React.createElement('span', { className: 'kw-project-chevron' }, icon('chevron-down', { size: 'xs' })));
}

/** 账号：顶带优先，落侧区时同样只有头像 + 名字 + 展开箭头。 */
function accountBar(icon: IconRenderer, iconOnly = false): React.ReactElement {
  if (iconOnly) {
    return React.createElement('div', { className: 'kw-account-bar is-icon' },
      React.createElement('span', { className: 'kw-account-trigger', title: '演示用户' },
        React.createElement('span', { className: 'kw-account-avatar' }, '演')));
  }
  return React.createElement('div', { className: 'kw-account-bar' },
    React.createElement('span', { className: 'kw-account-trigger' },
      React.createElement('span', { className: 'kw-account-avatar' }, '演'),
      React.createElement('span', { className: 'kw-nav-label' }, '演示用户'),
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
function secondaryNav(icon: IconRenderer, iconOnly = false): React.ReactElement {
  const sections: readonly ConsoleNavSection[] = demoNavSections('overview');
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
function primaryNav(context: PartitionSlotContext, icon: IconRenderer): React.ReactElement {
  const sections: readonly ConsoleNavSection[] = demoNavSections('overview');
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
      return railIcons(icon);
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
function railIcons(icon: IconRenderer): React.ReactElement {
  const sections: readonly ConsoleNavSection[] = demoNavSections('overview');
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
function detailPanel(): React.ReactElement {
  const rows: readonly { label: string; value: string }[] = [
    { label: '选中项', value: '产品迭代看板' },
    { label: '状态', value: '正常' },
    { label: '更新时间', value: '今天 09:12' },
  ];
  return React.createElement('div', { className: 'kw-pt-detail' },
    React.createElement('strong', null, '详情'),
    ...rows.map((row) => React.createElement('div', { key: row.label, className: 'kw-pt-detail-row' },
      React.createElement('span', null, row.label),
      React.createElement('span', null, row.value))));
}

/** 槽位 → 内容。未知槽位返回 null（占位但不出内容），不静默退回骨架标签。 */
function slotContent(context: PartitionSlotContext, icon: IconRenderer): unknown {
  // 区域只给得出图标宽度时，槽位不是被裁掉，而是自己退成图标形态——语义不变，呈现随空间变。
  const iconOnly = context.density === 'icon';
  switch (context.slot.id) {
    case 'project-switcher':
    case 'brand':
      return projectSwitch(icon, iconOnly);
    case 'primary-nav':
      return iconOnly ? railIcons(icon) : primaryNav(context, icon);
    case 'secondary-nav':
      return secondaryNav(icon, iconOnly);
    case 'detail-panel':
      return iconOnly ? null : detailPanel();
    case 'search':
      return searchEntry(icon, iconOnly);
    case 'help':
      return iconEntry(icon, 'circle-help', '帮助');
    case 'settings':
      return iconEntry(icon, 'settings', '设置');
    case 'notifications':
      return React.createElement('button', { type: 'button', className: 'kw-btn is-ghost is-md', 'aria-label': '通知' }, icon('bell', { size: 'sm' }));
    case 'user-menu':
      return accountBar(icon, iconOnly);
    case 'topbar':
      return React.createElement(ConsoleTopActions as unknown as React.FC<Record<string, unknown>>, { items: TOP_ACTIONS, icon });
    case 'tabs':
      return React.createElement(ConsoleTabs as unknown as React.FC<Record<string, unknown>>, { tabs: TABS, icon });
    case 'page-header':
      return React.createElement('div', { className: 'kw-pt-page' }, React.createElement(DemoPageHeader, { title: '概览' }));
    case 'main':
      return React.createElement('div', { className: 'kw-pt-main' }, React.createElement(DemoMain));
    case 'footer':
      return React.createElement(ConsoleStatuses as unknown as React.FC<Record<string, unknown>>, { statuses: STATUSES, icon });
    default:
      return null;
  }
}

/**
 * 求值结论：把这套布局在当前断点下**真实算出来的**落位、形态、排除与降级摊开给人看。
 *
 * 只读 `evaluateSlots` 的结果，不在这里重算任何一条规则——预览如果自己挑形态，
 * 它就会和真实页面给出两个答案，那份预览也就没有验收价值了。
 */
function trailHtml(layout: PartitionLayout, algorithmId: string, breakpoint: ShellBreakpoint): string {
  const escape = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const labelOf = (slot: string): string => SHELL_SLOT_DEFINITIONS.find((item) => item.id === slot)?.label ?? slot;
  const rows = evaluateSlots(layout, breakpoint, algorithmId).map((slot) => {
    const notes: string[] = [];
    if (slot.floating) notes.push('浮层承载');
    if (slot.outcome.kind === 'infeasible') notes.push('空间不足，这里放不了这个槽位');
    if (slot.outcome.kind === 'infeasible') notes.push('这个容器没有属于它的形态，不可承载');
    if (slot.spaceCertainty === 'shared-unknown') notes.push('与同段槽位共享预算，静态不证明');
    if (slot.feasibility === 'provisional') notes.push('空间结论仅为暂定');
    if (slot.feasibility === 'failed') notes.push('空间结论：不成立');
    if (slot.granted !== undefined && slot.granted.length > 0) notes.push(`授权降级：放弃 ${slot.granted.map((grant) => grant.capability).join('、')}`);
    if (slot.rejected.length > 0) notes.push(`排除 ${slot.rejected.length} 种形态`);
    return `<tr><th>${escape(labelOf(slot.slot))}</th><td>${escape(slot.region)}</td><td>${escape(slot.outcome.kind === 'infeasible' ? `不可承载（最近：${slot.outcome.nearest.join(' / ')}）` : slot.outcome.presentation)}</td><td class="is-note">${escape(notes.join(' · ') || '—')}</td></tr>`;
  }).join('');
  return `<section class="kw-pt-trail" aria-label="槽位落位">
<p class="kw-pt-trail-title">槽位落位 · ${escape(algorithmId)} · ${escape(breakpoint)}（${evaluateSlots(layout, breakpoint, algorithmId).length} 个槽位）</p>
<table><thead><tr><th>槽位</th><th>容器</th><th>形态</th><th>说明</th></tr></thead><tbody>${rows}</tbody></table>
</section>`;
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
    const shellMarkup = renderToStaticMarkup(React.createElement(PartitionShell as unknown as React.FC<Record<string, unknown>>, {
      layout,
      // 点名了哪套布局就画哪套；缺省由外壳自己的默认档兜底。
      ...(options.algorithm === undefined ? {} : { algorithm: options.algorithm }),
      // 端 → 断点：不接这一步几何就永远按桌面画，手机视口里横向溢出。
      breakpoint: options.end,
      renderSlot: (context: PartitionSlotContext) => slotContent(context, icon),
      // 只有图标条（density: icon）才自填充图标；其余空区保持空，等槽位补齐后落真内容。
      renderRegionFill: (cell: PartitionCell) => (cell.density === 'icon' ? railIcons(icon) : null),
    }));
    const breakpoint: ShellBreakpoint = options.end;
    // 调试结论默认不出现：预览要能当作真界面看。
    const trail = options.trail === true ? trailHtml(layout, options.algorithm ?? layout.defaultLayout, breakpoint) : '';
    const spriteHtml = renderIconSprite(ICON_IDS, frontendDir);
    const iconNames: Record<string, string> = {};
    for (const id of ICON_IDS) iconNames[id] = resolveAppIconName(id, frontendDir);
    return previewDocumentHtml({
      title: `Kaiwu · ${layout.title}`,
      theme,
      stylesheets: [...ASSET_STYLESHEETS, ...PARTITION_ASSET_STYLESHEETS],
      css: PREVIEW_CSS,
      spriteHtml,
      shellMarkup: `<div class="kw-preview-shell">${shellMarkup}</div>${trail}`,
      payload: { layout: 'partition', theme, themeFamily: family, form, iconNames },
    });
  };
}

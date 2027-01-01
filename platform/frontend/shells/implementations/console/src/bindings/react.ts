/**
 * console 布局的 React 19 官方薄绑定：注入 React API（createElement），不 import React、不内置框架运行时。
 * 结构直接由 ConsoleShellModel 生成 React 元素，并保持与 legacy HTML 装配器相同的 DOM 契约（id / class / data-* / aria-*），
 * 以便统一应用切换到框架消费时，现有壳样式、状态机与交互运行时无需改动。
 */
import type {
  ConsoleNavButton,
  ConsoleNavContext,
  ConsoleNavSection,
  ConsoleShellLabels,
  ConsoleShellModel,
  ConsoleStatusView,
  ConsoleTabView,
  ConsoleToolbarItem,
  ConsoleTopAction,
  ConsoleViewToggleItem,
  ConsoleIconSize,
} from '../assembly.ts';

export interface ConsoleReactApi {
  createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  Fragment?: unknown;
  /** 外壳交互状态（折叠、抽屉、菜单、溢出）由组件自己持有，不依赖任何全局运行时脚本。 */
  useState?<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void];
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useRef?<T>(initial: T): { current: T };
}

export type ConsoleReactNode = unknown;
export type ConsoleReactIconRenderer = (iconId: string, options?: { size?: ConsoleIconSize; className?: string }) => ConsoleReactNode;

export interface ConsoleShellReactModel extends Omit<ConsoleShellModel, 'pageHtml' | 'spriteHtml' | 'overlayHtml' | 'stylesheets' | 'appCss' | 'boot' | 'clientScript'> {
  /** 页面内容（框架节点）。 */
  page?: ConsoleReactNode;
  /** 迁移期宿主：直接作为 #page 的内部 HTML（不额外包一层节点）。 */
  /** 内联图标 sprite（框架节点，可选）。 */
  sprite?: ConsoleReactNode;
  /** 右浮层内容（框架节点，可选）。 */
  overlay?: ConsoleReactNode;
  /** 迁移期宿主：直接作为 #overlay-body 的内部 HTML。 */
  /** 右浮层显隐：由框架入口的浮层状态决定，不在标记里写死。 */
  overlayOpen?: boolean;
  overlayTitle?: string;
  /** 初始收起态（宽屏侧栏）；故事与静态快照用，运行时由点击切换。 */
  collapsed?: boolean;
  /** 初始抽屉显隐（窄屏主导航）；故事与静态快照用。 */
  drawerOpen?: boolean;
  /** 初始窄屏形态（抽屉）。服务端与预览按端声明，客户端再按视口变更接续。 */
  narrow?: boolean;
  /** 图标渲染器：只产出框架节点，不返回 HTML 字符串。 */
  icon: ConsoleReactIconRenderer;
  /** 覆盖跳转链接等可选标签。 */
  labels?: Partial<ConsoleShellLabels>;
}

const DEFAULT_LABELS: ConsoleShellLabels = {
  workspace: '工作区',
  project: '项目',
  account: '本地用户',
  skipToContent: '跳到主内容',
  primaryNav: '主导航',
  tabs: '已打开的页面',
  globalStatus: '全局状态',
  close: '关闭',
  closeAllTabs: '关闭全部标签',
  hideRail: '隐藏侧栏',
  toggleRail: '收起侧栏',
  expandRail: '展开侧栏',
  openRail: '打开导航',
  closeRail: '关闭导航',
  overlay: '详情',
  moreActions: '更多页面动作',
  resizePanel: '调整面板宽度',
  search: '搜索',
  help: '帮助',
  settings: '设置',
};

function navStateClass(item: ConsoleNavButton, active: boolean): string {
  const state = item.state ?? 'default';
  return `kw-btn is-ghost is-md kw-nav-row${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}${item.subtitle ? ' has-subtitle' : ''}`;
}

/** 创建绑定到指定 React 运行时的 Console Shell 组件集合。 */
export function createConsoleShellBinding(React: ConsoleReactApi): {
  ConsoleShell: (props: ConsoleShellReactModel) => ConsoleReactNode;
  ConsoleNavButton: (props: { item: ConsoleNavButton; icon: ConsoleReactIconRenderer; depth?: number }) => ConsoleReactNode;
  ConsoleNavContext: (props: { context: ConsoleNavContext; icon: ConsoleReactIconRenderer }) => ConsoleReactNode;
  ConsoleContentBreadcrumb: (props: { context: ConsoleNavContext | undefined; icon: ConsoleReactIconRenderer }) => ConsoleReactNode;
  ConsoleNavSections: (props: { sections: readonly ConsoleNavSection[]; icon: ConsoleReactIconRenderer }) => ConsoleReactNode;
  ConsoleTabs: (props: { tabs: readonly ConsoleTabView[]; icon: ConsoleReactIconRenderer }) => ConsoleReactNode;
  ConsoleStatuses: (props: { statuses: readonly ConsoleStatusView[]; icon: ConsoleReactIconRenderer }) => ConsoleReactNode;
  ConsoleTopActions: (props: { items: readonly ConsoleTopAction[]; icon: ConsoleReactIconRenderer; labels?: ConsoleShellLabels }) => ConsoleReactNode;
  ConsoleToolbar: (props: { items: readonly ConsoleToolbarItem[]; icon: ConsoleReactIconRenderer }) => ConsoleReactNode;
  ConsoleViewToggle: (props: { items: readonly ConsoleViewToggleItem[] }) => ConsoleReactNode;
} {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createConsoleShellBinding 需要注入 React.createElement');
  }
  const h = (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): ConsoleReactNode =>
    React.createElement(type, props, ...children.flat(Infinity));

  function useShellState<T>(initial: T): [T, (next: T | ((prev: T) => T)) => void] {
    if (typeof React.useState !== 'function') throw new TypeError('createConsoleShellBinding 需要注入 React.useState：外壳交互状态由组件持有');
    return React.useState(initial);
  }
  function useShellEffect(effect: () => void | (() => void), deps: readonly unknown[]): void {
    if (typeof React.useEffect !== 'function') throw new TypeError('createConsoleShellBinding 需要注入 React.useEffect：外壳副作用由组件持有');
    React.useEffect(effect, deps);
  }
  function useShellRef<T>(initial: T): { current: T } {
    if (typeof React.useRef !== 'function') throw new TypeError('createConsoleShellBinding 需要注入 React.useRef');
    return React.useRef(initial);
  }
  const emitShellEvent = (name: string, detail?: Record<string, unknown>): void => {
    document.dispatchEvent(new CustomEvent(name, { detail: detail ?? {} }));
  };

  function navLabel(item: ConsoleNavButton, icon: ConsoleReactIconRenderer): ConsoleReactNode {
    const badge = item.badge
      ? h('span', {
          className: `kw-nav-badge${item.badge === '·' ? ' is-dot' : ''}`,
          'aria-label': item.badge === '·' ? '有新内容' : item.badge,
        }, item.badge === '·' ? undefined : item.badge)
      : null;
    if (item.subtitle) {
      return h('span', { className: 'label' },
        icon(item.iconId, { size: 'sm' }),
        h('span', { className: 'kw-nav-copy' },
          h('span', { className: 'kw-nav-title-line' }, h('span', { className: 'kw-nav-label' }, item.label), badge),
          h('span', { className: 'kw-nav-subtitle' }, item.subtitle)));
    }
    return h('span', { className: 'label' }, icon(item.iconId, { size: 'sm' }), h('span', { className: 'kw-nav-label' }, item.label), badge);
  }

  interface NavToggleProps {
    /** 分组展开态覆盖（由外壳组件持有；独立使用时省略即按模型声明渲染）。 */
    expandedGroups?: Readonly<Record<string, boolean>>;
    onToggleGroup?: (id: string) => void;
  }

  function NavButton({ item, icon, depth = item.depth ?? 0, expandedGroups = {}, onToggleGroup = () => {} }: { item: ConsoleNavButton; icon: ConsoleReactIconRenderer; depth?: number } & NavToggleProps): ConsoleReactNode {
    const children = item.children ?? [];
    if (children.length > 0) {
      const active = item.active === true;
      const hasActive = item.activeTrail === true;
      const expanded = expandedGroups[item.id] === undefined ? item.expanded !== false : expandedGroups[item.id] === true;
      const groupBase: ConsoleNavButton = {
        id: item.id,
        routeId: item.routeId,
        label: item.label,
        iconId: item.iconId,
        ...(item.href === undefined ? {} : { href: item.href }),
        ...(item.state === undefined ? {} : { state: item.state }),
      };
      return h('div', { className: 'kw-nav-group' },
        h('button', {
          type: 'button',
          className: `${navStateClass(groupBase, active)} is-group${hasActive ? ' has-active' : ''}`,
          'data-group': item.id,
          'data-depth': depth,
          'aria-expanded': String(expanded),
          title: item.label,
          onClick: (event: Event) => { event.preventDefault(); onToggleGroup(item.id); },
        }, navLabel(groupBase, icon), icon('chevron-down', { size: 'xs', className: `kw-nav-chevron${expanded ? '' : ' is-closed'}` })),
        h('div', {
          className: `kw-nav-children${expanded ? ' is-open' : ''}`,
          // 二级导航就是主导航里展开的那一段子项：槽位锚点打在这里，不另起一块重复的子项列表。
          'data-kw-slot': 'secondary-nav',
        },
          h('div', { className: 'kw-nav-children-inner' },
            children.map((child, index) => h(React.Fragment ?? 'div', { key: child.id ?? index }, NavButton({ item: child, icon, depth: depth + 1, expandedGroups, onToggleGroup }))))));
    }
    const active = item.active === true;
    const state = item.state ?? 'default';
    const common: Record<string, unknown> = {
      className: navStateClass(item, active),
      'data-nav': item.id,
      'data-route': item.routeId,
      'data-depth': depth,
      ...(active ? { 'aria-current': 'page' } : {}),
      title: item.subtitle ? `${item.label} — ${item.subtitle}` : item.label,
    };
    if (state !== 'default') {
      return h('span', { ...common, ...(state === 'planned' ? { 'aria-disabled': 'true' } : {}) }, navLabel(item, icon));
    }
    const href = item.href ?? `#/${item.routeId}`;
    return h('a', { ...common, href }, navLabel(item, icon));
  }

  function NavContextBlock({ context, icon }: { context: ConsoleNavContext; icon: ConsoleReactIconRenderer }): ConsoleReactNode {
    const crumbs = context.breadcrumb.map((crumb, index) => {
      const sep = index > 0 ? h('span', { className: 'kw-crumb-sep', 'aria-hidden': 'true' }, '/') : null;
      if (crumb.current) return [sep, h('span', { className: 'kw-crumb is-current', 'aria-current': 'page' }, crumb.label)];
      return [sep, crumb.href ? h('a', { className: 'kw-crumb', href: crumb.href }, crumb.label) : h('span', { className: 'kw-crumb' }, crumb.label)];
    }).flat();
    const back = context.backHref
      ? h('a', { className: 'kw-btn is-ghost is-sm kw-nav-back', href: context.backHref },
          icon('arrow-left', { size: 'xs' }), h('span', null, context.backLabel ?? '返回'))
      : null;
    return h('div', { className: 'kw-nav-context', 'data-nav-context': '' },
      back,
      h('div', { className: 'kw-nav-context-title' }, icon(context.iconId ?? 'folder', { size: 'sm' }), h('span', null, context.title)),
      h('nav', { className: 'kw-nav-crumbs', 'aria-label': '面包屑' }, crumbs));
  }

  function ContentBreadcrumb({ context, icon }: { context: ConsoleNavContext | undefined; icon: ConsoleReactIconRenderer }): ConsoleReactNode {
    if (!context) return null;
    const crumbs = context.breadcrumb.map((crumb, index) => {
      const sep = index > 0 ? h('span', { className: 'kw-crumb-sep', 'aria-hidden': 'true' }, '/') : null;
      if (crumb.current) return [sep, h('span', { className: 'kw-crumb is-current', 'aria-current': 'page' }, crumb.label)];
      return [sep, crumb.href ? h('a', { className: 'kw-crumb', href: crumb.href }, crumb.label) : h('span', { className: 'kw-crumb' }, crumb.label)];
    }).flat();
    const back = context.backHref
      ? h('a', { className: 'kw-btn is-ghost is-sm kw-crumb-back', href: context.backHref },
          icon('arrow-left', { size: 'xs' }), h('span', null, context.backLabel ?? '返回'))
      : null;
    return h('nav', { className: 'kw-content-breadcrumb', 'data-nav-breadcrumb': '', 'aria-label': '面包屑' }, back, crumbs);
  }

  function NavSections({ sections, icon, ...toggle }: { sections: readonly ConsoleNavSection[]; icon: ConsoleReactIconRenderer } & NavToggleProps): ConsoleReactNode {
    return sections.map((section, index) => h('div', {
      key: section.id ?? index,
      className: `kw-nav-section${section.system ? ' is-system' : ''}`,
      ...(section.id ? { 'data-section': section.id } : {}),
    },
      section.label ? h('div', { className: 'kw-nav-section-label' }, section.label) : null,
      section.items.map((item, itemIndex) => h(React.Fragment ?? 'div', { key: item.id ?? itemIndex }, NavButton({ item, icon, ...toggle })))));
  }

  function TopActions({ items, icon, labels = DEFAULT_LABELS, hiddenIds = [], moreOpen = false, onToggleMore = () => {}, onPickMore = () => {} }: {
    items: readonly ConsoleTopAction[];
    icon: ConsoleReactIconRenderer;
    labels?: ConsoleShellLabels;
    /** 放不下的动作（组件测量后持有），渲染为「更多」菜单项。 */
    hiddenIds?: readonly string[];
    moreOpen?: boolean;
    onToggleMore?: () => void;
    onPickMore?: (id: string) => void;
  }): ConsoleReactNode {
    if (items.length === 0) return null;
    const overflow = items.filter((item) => hiddenIds.includes(item.id));
    return [
      ...items.map((item) => {
        const inner = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, h('span', { className: 'label kw-toolbar-label' }, item.label)];
        const cls = `kw-btn is-ghost is-sm${item.active ? ' is-active' : ''}`;
        const attrs: Record<string, unknown> = {
          className: cls,
          'data-top-action': item.id,
          'data-action-id': item.id,
          ...(item.keep ? { 'data-keep': 'true' } : {}),
          title: item.label,
          'aria-label': item.label,
          ...(item.pressed === undefined ? {} : { 'aria-pressed': String(item.pressed) }),
        };
        const node = item.href
          ? h('a', { ...attrs, href: item.href }, inner)
          : h('button', { ...attrs, type: 'button' }, inner);
        return h('span', {
          key: item.id, className: 'kw-top-action-slot',
          ...(item.keep ? { 'data-keep': 'true' } : {}),
          ...(hiddenIds.includes(item.id) ? { hidden: true } : {}),
        }, node);
      }),
      h('span', { key: '__top-more', className: 'kw-top-more', id: 'top-more', hidden: overflow.length === 0 },
        h('button', {
          type: 'button', className: 'kw-btn is-ghost is-sm is-icon-only', id: 'top-more-btn',
          title: labels.moreActions, 'aria-label': labels.moreActions, 'aria-haspopup': 'menu',
          'aria-expanded': String(moreOpen),
          onClick: (event: Event) => { event.preventDefault(); onToggleMore(); },
        }, icon('ellipsis', { size: 'sm' })),
        h('div', { className: 'kw-top-more-menu kw-panel', id: 'top-more-menu', role: 'menu', hidden: !moreOpen },
          overflow.map((item) => h('button', {
            key: item.id, type: 'button', className: 'kw-menu-item', role: 'menuitem', 'data-top-more-for': item.id,
            onClick: (event: Event) => { event.preventDefault(); onPickMore(item.id); },
          }, [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, h('span', { className: 'label' }, item.label)])))),
    ];
  }

  function Toolbar({ items, icon }: { items: readonly ConsoleToolbarItem[]; icon: ConsoleReactIconRenderer }): ConsoleReactNode {
    if (items.length === 0) return null;
    return h('div', { className: 'kw-toolbar-float', 'data-shell-insert': 'canvas-toolbar', role: 'toolbar', 'aria-label': '页面工具' },
      items.map((item, index) => {
        const body = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, h('span', { className: 'label kw-toolbar-label' }, item.label)];
        const cls = `kw-btn is-ghost is-sm${item.pressed ? ' is-active' : ''}`;
        const attrs: Record<string, unknown> = {
          className: cls,
          ...(item.id ? { 'data-toolbar-action': item.id } : {}),
          ...(item.pressed === undefined ? {} : { 'aria-pressed': String(item.pressed) }),
          title: item.label,
          'aria-label': item.label,
        };
        return item.href
          ? h('a', { key: item.id ?? index, ...attrs, href: item.href }, body)
          : h('button', { key: item.id ?? index, ...attrs, type: 'button' }, body);
      }));
  }

  function ViewToggle({ items }: { items: readonly ConsoleViewToggleItem[] }): ConsoleReactNode {
    if (items.length === 0) return null;
    return h('div', { className: 'kw-view-toggle', role: 'group', 'aria-label': '视图切换' },
      items.map((item) => h('button', {
        key: item.id, type: 'button', className: `kw-view-toggle-item${item.active ? ' is-active' : ''}`,
        'aria-pressed': String(item.active === true), 'data-view-toggle': item.id,
      }, item.label)));
  }

  function Tabs({ tabs, icon }: { tabs: readonly ConsoleTabView[]; icon: ConsoleReactIconRenderer }): ConsoleReactNode {
    return tabs.map((tab) => h('div', {
      key: tab.id, className: `kw-tab${tab.active ? ' is-active' : ''}`, 'data-tab': tab.id,
      title: tab.pinned ? `${tab.title}（固定，不可关闭）` : tab.title,
    },
      h('a', { className: 'kw-tab-main', href: tab.href, ...(tab.active ? { 'aria-current': 'page' } : {}) },
        icon(tab.iconId ?? 'house', { size: 'sm' }), h('span', { className: 'kw-tab-name' }, tab.title)),
      tab.pinned ? null : h('button', {
        type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close',
        'aria-label': `关闭 ${tab.title}`, title: `关闭 ${tab.title}`,
        onClick: (event: Event) => { event.preventDefault(); event.stopPropagation(); emitShellEvent('kw:tabs-close', { id: tab.id }); },
      }, icon('x', { size: 'xs' }))));
  }

  function Statuses({ statuses, icon }: { statuses: readonly ConsoleStatusView[]; icon: ConsoleReactIconRenderer }): ConsoleReactNode {
    return statuses.map((item, index) => [
      index > 0 ? h('span', { key: `sep-${index}`, className: 'kw-status-sep', 'aria-hidden': 'true' }, '·') : null,
      h('span', {
        key: `status-${index}`, className: 'kw-status-item', 'data-level': item.level, 'data-stale': String(item.stale === true),
        title: item.detail, 'aria-label': `${item.label}：${item.detail}`,
      }, icon(item.iconId, { size: 'sm' }), h('span', { className: 'kw-status-label' }, item.label)),
    ].flat());
  }

  function RailHead({ model, icon, labels, switcherOpen, onToggleSwitcher, onPickSwitcher, onCloseRail }: {
    model: ConsoleShellReactModel;
    icon: ConsoleReactIconRenderer;
    labels: ConsoleShellLabels;
    switcherOpen: boolean;
    onToggleSwitcher: () => void;
    onPickSwitcher: (item: { id?: string | undefined; href?: string | undefined }) => void;
    onCloseRail: () => void;
  }): ConsoleReactNode {
    const switcher = model.railSwitcher;
    let brand: ConsoleReactNode;
    if (switcher) {
      const iconName = switcher.iconId ?? 'layout-grid';
      const inner = [
        h('span', { className: 'kw-project-mark', 'aria-hidden': 'true' }, icon(iconName, { size: 'sm' })),
        h('span', { className: 'kw-nav-label' }, switcher.label),
        icon('chevron-down', { size: 'xs', className: 'kw-project-chevron' }),
      ];
      brand = switcher.href
        ? h('a', { className: 'kw-btn is-ghost is-md kw-project-switch', href: switcher.href, 'aria-label': switcher.label, 'data-kw-slot': 'project-switcher brand' }, inner)
        : h('button', {
            type: 'button', className: 'kw-btn is-ghost is-md kw-project-switch', 'aria-label': switcher.label, 'data-kw-slot': 'project-switcher brand',
            ...(switcher.items && switcher.items.length > 0 ? {
              'aria-haspopup': 'menu', 'aria-expanded': String(switcherOpen), id: 'rail-switcher-btn',
              onClick: (event: Event) => { event.preventDefault(); event.stopPropagation(); onToggleSwitcher(); },
            } : {}),
          }, inner);
    } else {
      brand = h('span', { className: 'kw-rail-title', 'data-kw-slot': 'brand' }, model.railTitle);
    }
    const switcherMenu = switcher?.items && switcher.items.length > 0
      ? h('div', { className: 'kw-top-more-menu kw-panel kw-rail-switcher-menu', id: 'rail-switcher-menu', role: 'menu', hidden: !switcherOpen },
          switcher.items.map((item, index) => item.href
            ? h('a', {
                key: item.id ?? index, className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio',
                'aria-checked': String(item.checked === true), href: item.href,
                onClick: () => onPickSwitcher(item),
              }, item.label)
            : h('button', {
                key: item.id ?? index, type: 'button', className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio',
                'aria-checked': String(item.checked === true), 'data-switcher-id': item.id,
                onClick: () => onPickSwitcher(item),
              }, item.label)))
      : null;
    return h('div', { className: 'kw-rail-head kw-row' },
      brand, switcherMenu,
      h('button', {
        type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-rail-close', id: 'rail-close',
        'aria-label': labels.hideRail, title: labels.hideRail,
        onClick: (event: Event) => { event.preventDefault(); onCloseRail(); },
      }, icon('x', { size: 'sm' })));
  }

  function AccountBar({ model, footerNav, icon, labels, open, onToggle, onPickAccount }: {
    model: ConsoleShellReactModel;
    footerNav: ConsoleReactNode;
    icon: ConsoleReactIconRenderer;
    labels: ConsoleShellLabels;
    open: boolean;
    onToggle: () => void;
    onPickAccount: (item: { id?: string | undefined; href?: string | undefined }) => void;
  }): ConsoleReactNode {
    const items = model.accountMenuItems ?? [];
    const trigger = h('button', {
      type: 'button', className: 'kw-btn is-ghost is-md kw-account-trigger', id: 'account-trigger', 'data-kw-slot': 'user-menu',
      'aria-label': `${labels.account}：${model.accountName}`, title: model.accountSubtitle,
      ...(items.length > 0 ? {
        'aria-haspopup': 'menu', 'aria-expanded': String(open),
        onClick: (event: Event) => { event.preventDefault(); event.stopPropagation(); onToggle(); },
      } : {}),
    },
      h('span', { className: 'kw-account-avatar is-initial', 'aria-hidden': 'true' }, model.accountInitial),
      h('span', { className: 'kw-nav-label' }, model.accountName),
      icon('chevron-down', { size: 'xs', className: 'kw-account-chevron' }));
    const menu = items.length > 0
      ? h('div', { className: 'kw-top-more-menu kw-panel kw-account-menu', id: 'account-menu', role: 'menu', hidden: !open },
          items.map((item, index) => item.href
            ? h('a', {
                key: item.id ?? index, className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', href: item.href,
                onClick: () => onPickAccount(item),
              }, item.label)
            : h('button', {
                key: item.id ?? index, type: 'button', className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem',
                'data-account-action': item.id,
                onClick: () => onPickAccount(item),
              }, item.label)))
      : null;
    return h('div', { className: 'kw-rail-foot kw-account-bar', id: 'nav-footer' }, footerNav, trigger, menu);
  }

  function ConsoleShell(model: ConsoleShellReactModel): ConsoleReactNode {
    const labels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
    const navSections = model.navSections ?? [{ items: model.navItems ?? [] }];
    const footerNav = (model.footerNavItems ?? []).map((item, index) => h(React.Fragment ?? 'div', { key: item.id ?? index }, NavButton({ item, icon: model.icon, expandedGroups: {}, onToggleGroup: () => {} })));

    const [narrow, setNarrow] = useShellState(model.narrow === true);
    const [collapsed, setCollapsed] = useShellState(model.collapsed === true);
    const [drawerOpen, setDrawerOpen] = useShellState(model.drawerOpen === true);
    const [previewOpen, setPreviewOpen] = useShellState(false);
    const [accountOpen, setAccountOpen] = useShellState(false);
    const [switcherOpen, setSwitcherOpen] = useShellState(false);
    const [moreOpen, setMoreOpen] = useShellState(false);
    const [overflowIds, setOverflowIds] = useShellState<readonly string[]>([]);
    const [expandedGroups, setExpandedGroups] = useShellState<Record<string, boolean>>({});
    const [overlayWidth, setOverlayWidth] = useShellState(0);
    const previewTimer = useShellRef<ReturnType<typeof setTimeout> | null>(null);
    const dragState = useShellRef<{ x: number; width: number } | null>(null);

    // 浮层焦点：打开时记住触发点（属性 + 元素），关闭后按属性重查再归还，避免重渲染换掉节点导致焦点丢到 body。
    const overlayOpen = model.overlayOpen === true;
    const overlayReturnFocus = useShellRef<{ key: string; element: Element | null } | null>(null);
    useShellEffect(() => {
      if (typeof document === 'undefined') return;
      const onClick = (event: Event): void => {
        const trigger = event.target instanceof Element ? event.target.closest('[data-overlay-kind]') : null;
        if (trigger === null) return;
        const key = [trigger.getAttribute('data-overlay-kind'), trigger.getAttribute('data-resource-id')].filter((part) => part).join('|');
        overlayReturnFocus.current = { key, element: trigger };
      };
      document.addEventListener('click', onClick, true);
      return () => document.removeEventListener('click', onClick, true);
    }, []);
    useShellEffect(() => {
      if (typeof document === 'undefined') return;
      if (overlayOpen) {
        document.getElementById('overlay-close')?.focus();
        return;
      }
      const previous = overlayReturnFocus.current;
      overlayReturnFocus.current = null;
      if (previous === null) return;
      const [kind, resourceId] = previous.key.split('|');
      const reQueried = kind
        ? document.querySelector(`[data-overlay-kind="${kind}"]${resourceId ? `[data-resource-id="${resourceId}"]` : ''}`)
        : null;
      const target = reQueried ?? (previous.element !== null && document.contains(previous.element) ? previous.element : null);
      if (target instanceof HTMLElement) target.focus();
    }, [overlayOpen]);

    // 抽屉（窄屏导航）按模态面板处理：展开后焦点进入关闭键，收起后回到开启键。
    const drawerWasOpen = useShellRef(false);
    useShellEffect(() => {
      if (typeof document === 'undefined') return;
      if (drawerOpen) {
        drawerWasOpen.current = true;
        document.getElementById('rail-close')?.focus();
        return;
      }
      if (!drawerWasOpen.current) return;
      drawerWasOpen.current = false;
      document.getElementById('rail-toggle')?.focus();
    }, [drawerOpen]);

    // 分组默认展开态来自模型声明；用户点开/点收的覆盖值只存在组件状态里。
    const groupDefaults: Record<string, boolean> = {};
    const collectGroups = (items: readonly ConsoleNavButton[]): void => {
      items.forEach((item) => {
        const children = item.children ?? [];
        if (children.length === 0) return;
        groupDefaults[item.id] = item.expanded !== false;
        collectGroups(children);
      });
    };
    navSections.forEach((section) => collectGroups(section.items));

    const closePreview = (): void => {
      if (previewTimer.current !== null) { clearTimeout(previewTimer.current); previewTimer.current = null; }
      setPreviewOpen(false);
    };
    const openPreview = (): void => {
      if (narrow || !collapsed) return;
      if (previewTimer.current !== null) { clearTimeout(previewTimer.current); previewTimer.current = null; }
      setPreviewOpen(true);
    };
    const schedulePreviewClose = (): void => {
      if (narrow || !collapsed) return;
      if (previewTimer.current !== null) clearTimeout(previewTimer.current);
      previewTimer.current = setTimeout(() => { previewTimer.current = null; setPreviewOpen(false); }, 180);
    };

    // 视口跨断点时切换形态：宽屏停靠（可折叠），窄屏抽屉。
    useShellEffect(() => {
      const media = window.matchMedia('(max-width: 768px)');
      const sync = (): void => setNarrow(media.matches);
      sync();
      media.addEventListener('change', sync);
      return () => { media.removeEventListener('change', sync); };
    }, []);

    useShellEffect(() => { if (!narrow) setDrawerOpen(false); }, [narrow]);
    useShellEffect(() => { if (!collapsed || narrow) setPreviewOpen(false); }, [collapsed, narrow]);
    useShellEffect(() => () => { if (previewTimer.current !== null) clearTimeout(previewTimer.current); }, []);

    // 菜单与抽屉的全局收口：点外部关闭、Esc 逐层关闭、窄屏点导航叶项后收起抽屉。
    useShellEffect(() => {
      const onDocumentClick = (event: Event): void => {
        const target = event.target instanceof Element ? event.target : null;
        if (target === null) return;
        if (target.closest('#top-more') === null) setMoreOpen(false);
        if (target.closest('#account-trigger') === null && target.closest('#account-menu') === null) setAccountOpen(false);
        if (target.closest('#rail-switcher-btn') === null && target.closest('#rail-switcher-menu') === null) setSwitcherOpen(false);
        if (narrow && target.closest('a.kw-nav-row[data-route]') !== null) setDrawerOpen(false);
      };
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return;
        if (accountOpen) { setAccountOpen(false); return; }
        if (switcherOpen) { setSwitcherOpen(false); return; }
        if (moreOpen) { setMoreOpen(false); return; }
        if (narrow && drawerOpen) { event.preventDefault(); setDrawerOpen(false); return; }
        if (previewOpen) { setPreviewOpen(false); return; }
        if (!narrow && !collapsed) setCollapsed(true);
      };
      document.addEventListener('click', onDocumentClick);
      document.addEventListener('keydown', onKeyDown);
      return () => {
        document.removeEventListener('click', onDocumentClick);
        document.removeEventListener('keydown', onKeyDown);
      };
    }, [narrow, accountOpen, switcherOpen, moreOpen, drawerOpen, previewOpen, collapsed]);

    // 顶栏动作带溢出：宽度量测走组件状态，不直接改 DOM。
    const slotWidths = useShellRef<Record<string, number>>({});
    useShellEffect(() => {
      const center = document.getElementById('top-actions');
      if (center === null) return;
      const measure = (): void => {
        const slots = Array.from(center.querySelectorAll('.kw-top-action-slot')) as HTMLElement[];
        if (slots.length === 0) { setOverflowIds([]); return; }
        slots.forEach((slot) => {
          const id = slot.getAttribute('data-top-action') ?? slot.querySelector('[data-top-action]')?.getAttribute('data-top-action') ?? '';
          if (id === '' || slot.hasAttribute('hidden')) return;
          slotWidths.current[id] = slot.getBoundingClientRect().width;
        });
        const available = center.clientWidth;
        if (available <= 0) return;
        const moreReserve = 36;
        const gap = 4;
        const optional = slots
          .map((slot) => ({
            id: slot.getAttribute('data-top-action') ?? slot.querySelector('[data-top-action]')?.getAttribute('data-top-action') ?? '',
            keep: slot.hasAttribute('data-keep'),
          }))
          .filter((slot) => slot.id !== '' && !slot.keep);
        let used = optional.reduce((total, slot) => total + (slotWidths.current[slot.id] ?? 0) + gap, 0);
        const hidden: string[] = [];
        for (let index = optional.length - 1; index >= 0 && used > available - moreReserve; index -= 1) {
          const slot = optional[index];
          if (slot === undefined) break;
          hidden.unshift(slot.id);
          used -= (slotWidths.current[slot.id] ?? 0) + gap;
        }
        setOverflowIds(hidden);
      };
      measure();
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { window.requestAnimationFrame(measure); }) : null;
      observer?.observe(center);
      window.addEventListener('resize', measure);
      return () => {
        observer?.disconnect();
        window.removeEventListener('resize', measure);
      };
    }, [model.topActions]);

    const toggleRail = (): void => {
      if (narrow) { setDrawerOpen((open) => !open); return; }
      closePreview();
      setCollapsed((value) => !value);
    };
    const closeRail = (): void => {
      if (narrow) { setDrawerOpen(false); return; }
      closePreview();
      setCollapsed(true);
    };
    const toggleGroup = (id: string): void => {
      setExpandedGroups((prev) => ({ ...prev, [id]: !(prev[id] === undefined ? groupDefaults[id] === true : prev[id]) }));
    };
    const pickTopAction = (id: string): void => {
      setMoreOpen(false);
      const slot = document.querySelector(`#top-actions [data-top-action="${id}"]`);
      if (!(slot instanceof HTMLElement || slot instanceof HTMLAnchorElement)) return;
      if (slot instanceof HTMLAnchorElement && slot.getAttribute('href')) {
        const href = slot.getAttribute('href') ?? '';
        window.location.hash = href.startsWith('#') ? href : `#${href}`;
        return;
      }
      slot.click();
    };
    const pickAccount = (item: { id?: string | undefined; href?: string | undefined }): void => {
      setAccountOpen(false);
      if (item.id !== undefined) emitShellEvent('kw:account-action', { id: item.id });
    };
    const pickSwitcher = (item: { id?: string | undefined; href?: string | undefined }): void => {
      setSwitcherOpen(false);
      if (item.id !== undefined) emitShellEvent('kw:project-select', { id: item.id });
    };

    const railToggleIcon = narrow
      ? model.icon(drawerOpen ? 'panel-left' : 'menu')
      : model.icon(collapsed ? 'panel-left-open' : 'panel-left');
    const railToggleLabel = narrow
      ? (drawerOpen ? labels.closeRail : labels.openRail)
      : (collapsed ? labels.expandRail : labels.toggleRail);

    const railNode = h('aside', {
      className: `kw-rail kw-panel${narrow ? ' is-drawer' : ''}`,
      id: 'rail', 'data-region': 'side',
      'data-collapsed': String(narrow ? true : collapsed),
      'data-open': String(narrow ? drawerOpen : collapsed && previewOpen),
      'data-workspace': model.workspaceName, 'data-projects': String(model.projectCount),
      'aria-label': labels.primaryNav,
      onMouseEnter: () => openPreview(),
      onMouseLeave: () => schedulePreviewClose(),
    },
      h(RailHead, {
        model, icon: model.icon, labels,
        switcherOpen, onToggleSwitcher: () => setSwitcherOpen((open) => !open),
        onPickSwitcher: pickSwitcher, onCloseRail: closeRail,
      }),
      h('div', { className: 'kw-rail-scroll' },
        h('nav', { className: 'kw-nav', id: 'nav-main', 'aria-label': labels.primaryNav, 'data-kw-slot': 'primary-nav' },
          model.navContext ? h(NavContextBlock, { context: model.navContext, icon: model.icon }) : null,
          h(NavSections, { sections: navSections, icon: model.icon, expandedGroups, onToggleGroup: toggleGroup }))),
      h(AccountBar, {
        model, footerNav, icon: model.icon, labels,
        open: accountOpen, onToggle: () => setAccountOpen((open) => !open), onPickAccount: pickAccount,
      }));

    const tabs = Tabs({ tabs: model.tabs, icon: model.icon });
    const statuses = Statuses({ statuses: model.statuses, icon: model.icon });
    const topActions = TopActions({
      items: model.topActions ?? [], icon: model.icon, labels,
      hiddenIds: overflowIds, moreOpen,
      onToggleMore: () => setMoreOpen((open) => !open),
      onPickMore: pickTopAction,
    });
    const toolbar = Toolbar({ items: model.toolbar ?? [], icon: model.icon });
    const viewToggle = ViewToggle({ items: model.viewToggle ?? [] });
    const saveChip = model.saveLabel ? h('span', { className: 'kw-save-chip' }, model.saveLabel) : null;
    // 顶栏右侧工具簇：全局搜索先于通知与账号，帮助与设置贴着账号左边，是各家控制台的一致次序。
    const topTools = h('div', { className: 'kw-topbar-tools' },
      h('button', {
        type: 'button', className: 'kw-topsearch', id: 'global-search', 'data-kw-slot': 'search',
        'aria-label': labels.search, title: labels.search,
        onClick: (event: Event) => { event.preventDefault(); emitShellEvent('kw:search-open'); },
      },
        model.icon('search', { size: 'sm' }),
        h('span', { className: 'kw-topsearch-label' }, labels.search),
        h('kbd', { className: 'kw-topsearch-key' }, '⌘K')),
      h('button', {
        type: 'button', className: 'kw-btn is-md is-ghost is-icon-only', id: 'help-entry', 'data-kw-slot': 'help',
        'aria-label': labels.help, title: labels.help,
        onClick: (event: Event) => { event.preventDefault(); emitShellEvent('kw:help-open'); },
      }, model.icon('circle-help', { size: 'sm' })),
      h('button', {
        type: 'button', className: 'kw-btn is-md is-ghost is-icon-only', id: 'settings-entry', 'data-kw-slot': 'settings',
        'aria-label': labels.settings, title: labels.settings,
        onClick: (event: Event) => { event.preventDefault(); emitShellEvent('kw:settings-open'); },
      }, model.icon('settings', { size: 'sm' })));
    const overlayPanelStyle = overlayWidth > 0 ? { width: `${overlayWidth}px` } : undefined;

    return [
      model.sprite ?? null,
      h('a', { key: 'skip', className: 'kw-sr-only', href: '#main-content' }, labels.skipToContent),
      h('div', { key: 'shell', className: 'kw-shell', id: 'shell' },
        h('div', { className: 'kw-body' },
          h('div', {
            className: 'kw-rail-space', id: 'rail-space', 'aria-hidden': 'true',
            style: { width: narrow || collapsed ? '0px' : 'var(--kw-c-rail-width)' },
          }),
          narrow ? null : railNode,
          h('div', {
            className: 'kw-drawer', id: 'nav-drawer', 'data-region': 'drawer',
            'data-open': String(narrow && drawerOpen), 'aria-hidden': String(!(narrow && drawerOpen)),
          },
            h('div', {
              className: 'kw-drawer-backdrop', role: 'presentation', id: 'nav-drawer-backdrop',
              onClick: () => setDrawerOpen(false),
            }),
            h('div', { className: 'kw-drawer-panel kw-panel', id: 'nav-drawer-panel' }, narrow ? railNode : null)),
          h('div', { className: 'kw-main-col' },
            h('div', { className: 'kw-topbar-band kw-panel', 'data-region': 'header' },
              h('div', { className: 'kw-row kw-topbar', role: 'banner' },
                h('div', { className: 'kw-topbar-lead', id: 'topbar-lead' },
                  h('div', { className: 'kw-topbar-window-controls', 'aria-hidden': 'true' }),
                  h('button', {
                    type: 'button', className: 'kw-btn is-md is-ghost is-icon-only kw-topbar-toggle', id: 'rail-toggle',
                    'aria-label': railToggleLabel, title: railToggleLabel,
                    'aria-expanded': String(narrow ? drawerOpen : !collapsed), 'aria-controls': 'rail',
                    onClick: (event: Event) => { event.preventDefault(); toggleRail(); },
                    onMouseEnter: () => openPreview(),
                    onMouseLeave: () => schedulePreviewClose(),
                    onFocus: () => openPreview(),
                    onBlur: () => schedulePreviewClose(),
                  }, railToggleIcon)),
                h('div', { className: 'kw-top-center', id: 'top-actions', 'data-kw-slot': 'topbar' }, topActions),
                h('div', { className: 'kw-topbar-actions' }, topTools, saveChip))),
            h('div', { className: 'kw-tabs kw-panel', 'data-region': 'tabstrip' },
              h('div', { className: 'kw-tabbar kw-row' },
                h('nav', { className: 'kw-tabstrip', id: 'tabs', 'aria-label': labels.tabs, 'data-kw-slot': 'tabs' }, tabs),
                h('button', {
                  type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close-all', id: 'tab-close-all',
                  title: labels.closeAllTabs, 'aria-label': labels.closeAllTabs, hidden: model.tabs.length <= 1,
                  onClick: (event: Event) => { event.preventDefault(); emitShellEvent('kw:tabs-close-all'); },
                }, model.icon('trash-2', { size: 'sm' })))),
            h('main', { className: 'kw-center kw-panel', id: 'main-content', 'data-region': 'content', tabIndex: -1, role: 'main' },
              model.contentTracks === undefined
                ? [model.navContext ? h(ContentBreadcrumb, { context: model.navContext, icon: model.icon }) : null, toolbar, viewToggle, h('div', { id: 'page' }, model.page)]
                : h('div', {
                    className: 'kw-content-grid',
                    'data-kw-layout': model.contentTracks.layoutId,
                    style: { display: 'grid', gridTemplateColumns: model.contentTracks.columns, gap: 'var(--sh-gap)', minHeight: 0 },
                  },
                  model.contentTracks.cells.map((cell) => h('div', {
                    key: cell.region,
                    className: 'kw-content-region',
                    'data-layout-region': cell.region,
                    style: { minWidth: 0, minHeight: 0, overflow: cell.scroll === 'scroll' ? 'auto' : 'hidden' },
                  }, cell.content === 'page'
                    ? [model.navContext ? h(ContentBreadcrumb, { context: model.navContext, icon: model.icon }) : null, toolbar, viewToggle, h('div', { id: 'page' }, model.page)]
                    : (cell.node === undefined
                      ? null
                      : h('div', { className: 'kw-content-detail' }, cell.node as React.ReactNode)))))),
            h('div', { className: 'kw-bottom-wrap kw-panel', id: 'bottom-wrap', 'data-region': 'bottom' },
              h('div', { className: 'kw-row' },
                h('span', { className: 'kw-status', id: 'bottom', role: 'contentinfo', 'aria-label': labels.globalStatus, 'data-kw-slot': 'footer' }, statuses)))),
          h('div', { className: 'kw-right', id: 'overlay', 'data-region': 'overlay', hidden: model.overlayOpen !== true },
            h('aside', {
              className: 'kw-right-panel', id: 'overlay-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'overlay-title', 'data-kw-slot': 'overlay detail-panel',
              ...(overlayPanelStyle === undefined ? {} : { style: overlayPanelStyle }),
            },
              h('div', {
                className: 'kw-right-handle', id: 'overlay-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': labels.resizePanel,
                onPointerDown: (event: PointerEvent) => {
                  const panel = document.getElementById('overlay-panel');
                  if (panel === null) return;
                  dragState.current = { x: event.clientX, width: panel.getBoundingClientRect().width };
                  event.currentTarget instanceof Element ? event.currentTarget.classList.add('is-active') : undefined;
                  if (event.currentTarget instanceof Element && typeof event.currentTarget.setPointerCapture === 'function') {
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }
                  event.preventDefault();
                },
                onPointerMove: (event: PointerEvent) => {
                  const drag = dragState.current;
                  if (drag === null) return;
                  const max = Math.min(720, Math.max(280, window.innerWidth * 0.7));
                  const width = Math.max(280, Math.min(max, drag.width + (drag.x - event.clientX)));
                  setOverlayWidth(width);
                },
                onPointerUp: (event: PointerEvent) => {
                  dragState.current = null;
                  if (event.currentTarget instanceof Element) event.currentTarget.classList.remove('is-active');
                },
                onPointerCancel: (event: PointerEvent) => {
                  dragState.current = null;
                  if (event.currentTarget instanceof Element) event.currentTarget.classList.remove('is-active');
                },
              }),
              h('div', { className: 'kw-right-head' },
                h('h2', { className: 'kw-right-title', id: 'overlay-title' }, model.overlayTitle ?? labels.overlay),
                h('button', {
                  className: 'kw-btn is-sm is-ghost is-icon-only', type: 'button', id: 'overlay-close',
                  'aria-label': labels.close, title: labels.close,
                  onClick: (event: Event) => { event.preventDefault(); emitShellEvent('kw:overlay-close', { reason: 'button' }); },
                }, model.icon('x', { size: 'sm' }))),
              h('div', { className: 'kw-right-body', id: 'overlay-body' }, model.overlay ?? null))))),
    ];
  }

  return {
    ConsoleShell,
    ConsoleNavButton: NavButton,
    ConsoleNavContext: NavContextBlock,
    ConsoleContentBreadcrumb: ContentBreadcrumb,
    ConsoleNavSections: NavSections,
    ConsoleTabs: Tabs,
    ConsoleStatuses: Statuses,
    ConsoleTopActions: TopActions,
    ConsoleToolbar: Toolbar,
    ConsoleViewToggle: ViewToggle,
  };
}
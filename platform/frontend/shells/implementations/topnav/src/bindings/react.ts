/**
 * topnav 布局的 React 19 官方薄绑定：注入 React API（createElement），不 import React、不内置框架运行时。
 * 直接从 TopnavShellModel 生成 React 元素，保持与 legacy HTML 装配器相同的 DOM 契约（id / class / data-* / aria-*）。
 */
import type {
  TopnavAccountMenuItem,
  TopnavIconSize,
  TopnavNavContext,
  TopnavNavItem,
  TopnavNavSection,
  TopnavProjectSwitcher,
  TopnavShellLabels,
  TopnavShellModel,
  TopnavTopAction,
} from '../assembly.ts';

export interface TopnavReactApi {
  createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  Fragment?: unknown;
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}

/** 顶栏菜单的单一打开态：同一时刻只展开一个分组菜单，键为分组 id 或内置菜单名。 */
interface TopnavMenuState {
  open: string | null;
  toggle: (key: string) => void;
}

export type TopnavReactNode = unknown;
export type TopnavReactIconRenderer = (iconId: string, options?: { size?: TopnavIconSize; className?: string }) => TopnavReactNode;

export interface TopnavShellReactModel extends Omit<TopnavShellModel, 'pageHtml' | 'spriteHtml' | 'overlayHtml' | 'stylesheets' | 'appCss' | 'boot' | 'clientScript'> {
  page?: TopnavReactNode;
  /** 迁移期宿主：直接作为 #page 的内部 HTML（不额外包一层节点）。 */
  sprite?: TopnavReactNode;
  overlay?: TopnavReactNode;
  /** 迁移期宿主：直接作为 #overlay-body 的内部 HTML。 */
  /** 右浮层显隐：由框架入口的浮层状态决定。 */
  overlayOpen?: boolean;
  /** 初始打开的菜单键（`group:<id>` / `local-nav` / `project-menu` / `account-menu`）；缺省全部收起。 */
  openMenu?: string | null;
  /** 初始抽屉显隐（窄屏主导航）；缺省收起。 */
  drawerOpen?: boolean;
  icon: TopnavReactIconRenderer;
  labels?: Partial<TopnavShellLabels>;
}

const DEFAULT_LABELS: TopnavShellLabels = {
  workspace: '工作区',
  project: '项目',
  account: '本地用户',
  skipToContent: '跳到主内容',
  primaryNav: '主导航',
  overlay: '详情',
  close: '关闭',
  openNav: '打开主导航',
  closeNav: '关闭主导航',
  resizePanel: '调整面板宽度',
  search: '搜索',
  help: '帮助',
  settings: '设置',
};

export function createTopnavShellBinding(React: TopnavReactApi): {
  TopnavShell: (props: TopnavShellReactModel) => TopnavReactNode;
  TopnavNav: (props: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext }) => TopnavReactNode;
  TopnavDrawerNav: (props: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext }) => TopnavReactNode;
  TopnavBreadcrumb: (props: { context: TopnavNavContext | undefined; icon: TopnavReactIconRenderer }) => TopnavReactNode;
  TopnavTopActions: (props: { items: readonly TopnavTopAction[]; icon: TopnavReactIconRenderer }) => TopnavReactNode;
} {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createTopnavShellBinding 需要注入 React.createElement');
  }
  const Fragment = React.Fragment ?? 'div';
  const useStateImpl = React.useState?.bind(React);
  const useEffect = React.useEffect?.bind(React);
  /** 无 React 运行时（纯标记渲染场景）时退化为静态初始值，组件仍可产出同一份标记。 */
  function useState<S>(initial: S): [S, (next: S | ((prev: S) => S)) => void] {
    return useStateImpl === undefined ? [initial, () => {}] : useStateImpl<S>(initial);
  }
  const h = (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): TopnavReactNode =>
    React.createElement(type, props, ...children.flat(Infinity));

  function badgeNode(item: TopnavNavItem): TopnavReactNode {
    if (!item.badge) return null;
    return h('span', {
      className: `kw-nav-badge${item.badge === '·' ? ' is-dot' : ''}`,
      'aria-label': item.badge === '·' ? '有新内容' : item.badge,
    }, item.badge === '·' ? undefined : item.badge);
  }

  function navLabel(item: TopnavNavItem, icon: TopnavReactIconRenderer): TopnavReactNode {
    return h('span', { className: 'label' },
      icon(item.iconId, { size: 'sm' }),
      h('span', { className: 'kw-nav-label' }, item.label),
      badgeNode(item));
  }

  function navStateClass(item: TopnavNavItem, active: boolean, extra = ''): string {
    const state = item.state ?? 'default';
    return `kw-btn is-ghost ${extra} kw-nav-row tn-nav-link${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}`;
  }

  function panelItems(items: readonly TopnavNavItem[], icon: TopnavReactIconRenderer, depth = 0): TopnavReactNode {
    return items.map((child, index) => {
      const children = child.children ?? [];
      const state = child.state ?? 'default';
      const active = child.active === true;
      const href = child.href ?? `#/${child.routeId}`;
      const attrs: Record<string, unknown> = {
        'data-nav': child.id, 'data-route': child.routeId,
        ...(child.active === true ? { 'aria-current': 'page' } : {}),
      };
      if (children.length > 0) {
        const label = state !== 'default'
          ? h('span', { className: `kw-menu-item is-${state} tn-subgroup-link`, 'aria-disabled': 'true' }, child.label)
          : h('a', { className: `kw-menu-item tn-subgroup-link${active ? ' is-active' : ''}`, href, ...attrs }, child.label, badgeNode(child));
        return h('div', { key: child.id ?? index, className: 'tn-subgroup', 'data-depth': depth, 'data-group': child.id },
          label,
          h('div', { className: 'tn-subgroup-children' }, panelItems(children, icon, depth + 1)));
      }
      if (state !== 'default') {
        return h('span', { key: child.id ?? index, className: `kw-menu-item is-${state}`, role: 'menuitem', 'aria-disabled': 'true' }, child.label);
      }
      return h('a', { key: child.id ?? index, className: `kw-menu-item${active ? ' is-active' : ''}`, role: 'menuitem', href, ...attrs }, child.label, badgeNode(child));
    });
  }

  function DesktopNavItem({ item, icon, menu }: { item: TopnavNavItem; icon: TopnavReactIconRenderer; menu: TopnavMenuState }): TopnavReactNode {
    const children = item.children ?? [];
    if (children.length > 0) {
      const active = item.active === true;
      const hasActive = item.activeTrail === true;
      const key = `group:${item.id}`;
      const expanded = menu.open === key;
      return h('div', { className: 'tn-menu', 'data-group': item.id },
        h('button', {
          type: 'button', className: `${navStateClass(item, active, 'is-sm is-group')}${hasActive ? ' has-active' : ''}`, 'data-group': item.id,
          'data-tn-menu-trigger': '', 'aria-haspopup': 'menu', 'aria-expanded': String(expanded), title: item.label,
          onClick: (event: Event): void => { event.stopPropagation(); menu.toggle(key); },
        }, navLabel(item, icon), h('span', { className: 'tn-chevron', 'aria-hidden': 'true' }, icon('chevron-down', { size: 'xs' }))),
        h('div', { className: 'tn-menu-panel kw-panel', role: 'menu', hidden: !expanded }, panelItems(children, icon)));
    }
    const state = item.state ?? 'default';
    const active = item.active === true;
    const attrs: Record<string, unknown> = {
      className: navStateClass(item, active, 'is-sm'),
      'data-nav': item.id, 'data-route': item.routeId,
      ...(active ? { 'aria-current': 'page' } : {}),
      title: item.label,
    };
    if (state !== 'default') return h('span', { ...attrs, 'aria-disabled': 'true' }, navLabel(item, icon));
    const href = item.href;
    return h('a', { ...attrs, href }, navLabel(item, icon));
  }

  function desktopNavSections(sections: readonly TopnavNavSection[], icon: TopnavReactIconRenderer, menu: TopnavMenuState): TopnavReactNode {
    return sections.map((section, index) => h('div', {
      key: section.id ?? index,
      className: `tn-nav-section${section.system ? ' is-system' : ''}`,
      ...(section.id ? { 'data-section': section.id } : {}),
    }, section.items.map((item, itemIndex) => h(Fragment, { key: item.id ?? itemIndex }, h(DesktopNavItem, { item, icon, menu })))));
  }

  function desktopNav(
    sections: readonly TopnavNavSection[],
    icon: TopnavReactIconRenderer,
    context?: TopnavNavContext,
    menu: TopnavMenuState = { open: null, toggle: () => {} },
  ): TopnavReactNode {
    if (!context) return desktopNavSections(sections, icon, menu);
    const primary = sections.filter((section) => !section.system);
    const secondary = sections.filter((section) => section.system);
    const body = primary.map((section, index) => h('div', {
      key: section.id ?? index, className: 'tn-local-section', ...(section.id ? { 'data-section': section.id } : {}),
    },
      section.label ? h('div', { className: 'tn-subgroup-heading' }, section.label) : null,
      panelItems(section.items, icon)));
    const back = context.backHref
      ? h('a', { className: 'kw-menu-item tn-local-back', role: 'menuitem', href: context.backHref },
          icon('arrow-left', { size: 'xs' }), h('span', null, context.backLabel ?? '返回'))
      : null;
    const active = primary.length > 0;
    const labelItem: TopnavNavItem = { id: 'local', routeId: '', label: context.title, iconId: context.iconId ?? 'box' };
    const classItem = primary[0]?.items[0] ?? labelItem;
    return [
      h('div', { key: 'local', className: 'tn-nav-section tn-local-nav', 'data-section': 'local' },
        h('div', { className: 'tn-menu', 'data-group': 'local-nav' },
          h('button', {
            type: 'button', className: navStateClass(classItem, active, 'is-sm is-group'),
            'data-tn-menu-trigger': '', 'data-local-nav-trigger': '', 'aria-haspopup': 'menu',
            'aria-expanded': String(menu.open === 'local-nav'), title: context.title,
            onClick: (event: Event): void => { event.stopPropagation(); menu.toggle('local-nav'); },
          }, navLabel(labelItem, icon), h('span', { className: 'tn-chevron', 'aria-hidden': 'true' }, icon('chevron-down', { size: 'xs' }))),
          h('div', { className: 'tn-menu-panel kw-panel tn-local-panel', role: 'menu', hidden: menu.open !== 'local-nav' }, back, body))),
      h(Fragment, { key: 'secondary' }, desktopNavSections(secondary, icon, menu)),
    ];
  }

  function drawerNavItem(item: TopnavNavItem, icon: TopnavReactIconRenderer, depth = 0): TopnavReactNode {
    const children = item.children ?? [];
    if (children.length > 0) {
      return h('div', { className: 'tn-drawer-group' },
        h('div', { className: 'tn-drawer-group-label', 'data-depth': depth },
          h('span', { className: 'label' }, icon(item.iconId, { size: 'sm' }), h('span', { className: 'kw-nav-label' }, item.label))),
        h('div', { className: 'tn-drawer-children' }, children.map((child, index) => h(Fragment, { key: child.id ?? index }, drawerNavItem(child, icon, depth + 1)))));
    }
    const state = item.state ?? 'default';
    const active = item.active === true;
    const attrs: Record<string, unknown> = {
      'data-nav': item.id, 'data-route': item.routeId, 'data-depth': depth,
      ...(active ? { 'aria-current': 'page' } : {}),
      title: item.label,
    };
    const cls = `${navStateClass(item, active, 'is-md')}${depth > 0 ? ' is-nested' : ''}`;
    if (state !== 'default') return h('span', { ...attrs, className: cls, 'aria-disabled': 'true' }, navLabel(item, icon));
    const href = item.href;
    return h('a', { ...attrs, className: cls, href }, navLabel(item, icon));
  }

  function DrawerNav({ sections, icon, context, labels = DEFAULT_LABELS }: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext | undefined; labels?: TopnavShellLabels }): TopnavReactNode {
    const head = context
      ? h('div', { className: 'tn-drawer-context' },
          context.backHref
            ? h('a', { className: 'kw-btn is-ghost is-sm tn-drawer-back', href: context.backHref },
                icon('arrow-left', { size: 'xs' }), h('span', null, context.backLabel ?? '返回'))
            : null,
          h('div', { className: 'tn-drawer-context-title' }, icon(context.iconId ?? 'box', { size: 'sm' }), h('span', null, context.title)))
      : null;
    return [
      head,
      ...sections.map((section, index) => h('section', {
        key: section.id ?? index,
        className: `tn-drawer-section${section.system ? ' is-system' : ''}`,
        ...(section.id ? { 'data-section': section.id } : {}),
        'aria-label': section.label ?? labels.primaryNav,
      },
        section.label ? h('div', { className: 'tn-drawer-section-label' }, section.label) : null,
        section.items.map((item, itemIndex) => h(Fragment, { key: item.id ?? itemIndex }, drawerNavItem(item, icon))))),
    ];
  }

  function TopActions({ items, icon }: { items: readonly TopnavTopAction[]; icon: TopnavReactIconRenderer }): TopnavReactNode {
    return items.map((item, index) => {
      const inner = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, h('span', { className: 'label kw-toolbar-label' }, item.label)];
      const cls = `kw-btn is-ghost is-sm tn-action${item.active ? ' is-active' : ''}`;
      const attrs: Record<string, unknown> = {
        className: cls, 'data-top-action': item.id, 'data-action-id': item.id,
        ...(item.keep ? { 'data-keep': 'true' } : {}),
        title: item.label, 'aria-label': item.label,
        ...(item.pressed === undefined ? {} : { 'aria-pressed': String(item.pressed) }),
      };
      return item.href
        ? h('a', { key: item.id ?? index, ...attrs, href: item.href }, inner)
        : h('button', { key: item.id ?? index, ...attrs, type: 'button' }, inner);
    });
  }

  function projectArea(model: TopnavShellReactModel, icon: TopnavReactIconRenderer, labels: TopnavShellLabels, menuState: TopnavMenuState): TopnavReactNode {
    const switcher = model.projectSwitcher;
    if (!switcher) return h('span', { className: 'tn-project-title', title: model.projectTitle, 'data-kw-slot': 'project-switcher brand' }, model.projectTitle);
    const iconName = switcher.iconId ?? 'layout-grid';
    const inner = [
      h('span', { className: 'kw-project-mark', 'aria-hidden': 'true' }, icon(iconName, { size: 'sm' })),
      h('span', { className: 'kw-nav-label' }, switcher.label),
      icon('chevron-down', { size: 'xs', className: 'kw-project-chevron' }),
    ];
    if (switcher.href) {
      return h('a', { className: 'kw-btn is-ghost is-sm tn-project-switch', href: switcher.href, 'aria-label': `${labels.project}：${switcher.label}`, 'data-kw-slot': 'project-switcher brand' }, inner);
    }
    const hasMenu = Boolean(switcher.items && switcher.items.length > 0);
    const trigger = h('button', {
      type: 'button', className: 'kw-btn is-ghost is-sm tn-project-switch', id: 'project-switcher-btn',
      'aria-label': `${labels.project}：${switcher.label}`, 'data-kw-slot': 'project-switcher brand',
      ...(hasMenu ? {
        'aria-haspopup': 'menu', 'aria-expanded': String(menuState.open === 'project-menu'),
        onClick: (event: Event): void => { event.stopPropagation(); menuState.toggle('project-menu'); },
      } : {}),
    }, inner);
    const menu = hasMenu
      ? h('div', { className: 'tn-menu-panel kw-panel tn-menu-end', id: 'project-menu', role: 'menu', hidden: menuState.open !== 'project-menu' },
          (switcher.items ?? []).map((item, index) => item.href
            ? h('a', { key: item.id ?? index, className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio', 'aria-checked': String(item.checked === true), href: item.href }, item.label)
            : h('button', { key: item.id ?? index, type: 'button', className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio', 'aria-checked': String(item.checked === true), 'data-switcher-id': item.id }, item.label)))
      : null;
    return h('div', { className: 'tn-menu' }, trigger, menu);
  }

  function accountArea(model: TopnavShellReactModel, icon: TopnavReactIconRenderer, labels: TopnavShellLabels, menuState: TopnavMenuState): TopnavReactNode {
    const items = model.accountMenuItems ?? [];
    const trigger = h('button', {
      type: 'button', className: 'kw-btn is-ghost is-sm tn-account-trigger', id: 'account-trigger',
      'aria-label': `${labels.account}：${model.accountName}`, title: model.accountSubtitle, 'data-kw-slot': 'user-menu',
      ...(items.length > 0 ? {
        'aria-haspopup': 'menu', 'aria-expanded': String(menuState.open === 'account-menu'),
        onClick: (event: Event): void => { event.stopPropagation(); menuState.toggle('account-menu'); },
      } : {}),
    },
      h('span', { className: 'kw-account-avatar is-initial', 'aria-hidden': 'true' }, model.accountInitial),
      h('span', { className: 'kw-nav-label' }, model.accountName),
      icon('chevron-down', { size: 'xs', className: 'tn-chevron' }));
    const menu = items.length > 0
      ? h('div', { className: 'tn-menu-panel kw-panel tn-menu-end', id: 'account-menu', role: 'menu', hidden: menuState.open !== 'account-menu' },
          items.map((item, index) => item.href
            ? h('a', { key: item.id ?? index, className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', href: item.href }, item.label)
            : h('button', { key: item.id ?? index, type: 'button', className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', 'data-account-action': item.id }, item.label)))
      : null;
    return h('div', { className: 'tn-menu' }, trigger, menu);
  }

  function Breadcrumb({ context, icon }: { context: TopnavNavContext | undefined; icon: TopnavReactIconRenderer }): TopnavReactNode {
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
    return h('nav', { className: 'tn-breadcrumb', 'data-nav-breadcrumb': '', 'aria-label': '面包屑' }, back, crumbs);
  }

  function TopnavShell(model: TopnavShellReactModel): TopnavReactNode {
    const labels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
    const sections = model.navSections ?? [];
    // 壳层交互状态：菜单单一打开态、抽屉显隐、浮层宽度；SSR 时初始值即静态标记。
    // 初始打开态由模型声明（视图与静态快照用），运行时由点击切换。
    const [openMenu, setOpenMenu] = useState<string | null>(model.openMenu ?? null);
    const [drawerOpen, setDrawerOpen] = useState(model.drawerOpen === true);
    const [panelWidth, setPanelWidth] = useState(0);
    const menu: TopnavMenuState = { open: openMenu, toggle: (key: string): void => setOpenMenu((prev) => (prev === key ? null : key)) };

    if (useEffect !== undefined) {
      useEffect(() => {
        const onClick = (event: Event): void => {
          const target = event.target instanceof Element ? event.target : null;
          if (target === null) return;
          if (target.closest('.tn-menu-panel') !== null || target.closest('.tn-menu') === null) setOpenMenu(null);
        };
        const onKey = (event: KeyboardEvent): void => {
          if (event.key !== 'Escape') return;
          setOpenMenu(null);
          setDrawerOpen(false);
        };
        document.addEventListener('click', onClick);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('click', onClick);
          document.removeEventListener('keydown', onKey);
        };
      }, []);
    }

    const drawerLabel = drawerOpen ? labels.closeNav : labels.openNav;
    return [
      model.sprite ?? null,
      h('a', { key: 'skip', className: 'kw-sr-only', href: '#main-content' }, labels.skipToContent),
      h('div', {
        key: 'shell', className: 'kw-shell tn-shell', id: 'shell', 'data-shell-layout': 'topnav',
        'data-workspace': model.workspaceName, 'data-projects': String(model.projectCount),
      },
        h('header', { className: 'tn-header kw-panel', 'data-region': 'header', role: 'banner' },
          h('div', { className: 'tn-header-lead' },
            h('button', {
              type: 'button', className: 'kw-btn is-ghost is-md is-icon-only tn-nav-toggle', id: 'nav-toggle',
              'aria-label': drawerLabel, title: drawerLabel, 'aria-controls': 'nav-drawer', 'aria-expanded': String(drawerOpen),
              onClick: (): void => setDrawerOpen((prev) => !prev),
            }, model.icon('menu', { size: 'md' })),
            projectArea(model, model.icon, labels, menu)),
          h('nav', { className: 'tn-nav', id: 'nav-main', 'aria-label': labels.primaryNav, 'data-slot': 'primary-nav', 'data-kw-slot': 'primary-nav' },
            desktopNav(sections, model.icon, model.navContext, menu)),
          h('div', { className: 'tn-header-actions' },
            h('div', { className: 'tn-actions', role: 'group', 'aria-label': '全局动作', 'data-kw-slot': 'topbar' }, TopActions({ items: model.topActions ?? [], icon: model.icon })),
            // 顶栏里没有侧区可放的地方：搜索、帮助、设置三个入口按统一次序挤在动作组与账号之间。
            h('div', { className: 'tn-tools' },
              h('button', {
                type: 'button', className: 'kw-btn is-ghost is-md is-icon-only tn-tool', 'data-kw-slot': 'search',
                'aria-label': labels.search, title: `${labels.search}（⌘K）`,
              }, model.icon('search', { size: 'sm' })),
              h('button', {
                type: 'button', className: 'kw-btn is-ghost is-md is-icon-only tn-tool', 'data-kw-slot': 'help',
                'aria-label': labels.help, title: labels.help,
              }, model.icon('circle-help', { size: 'sm' })),
              h('button', {
                type: 'button', className: 'kw-btn is-ghost is-md is-icon-only tn-tool', 'data-kw-slot': 'settings',
                'aria-label': labels.settings, title: labels.settings,
              }, model.icon('settings', { size: 'sm' }))),
            accountArea(model, model.icon, labels, menu))),
        h('main', { className: 'tn-content kw-panel', id: 'main-content', 'data-region': 'content', tabIndex: -1, role: 'main' },
          model.contentTracks === undefined
            ? [h(Breadcrumb, { context: model.navContext, icon: model.icon }), h('div', { id: 'page' }, model.page)]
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
                ? [h(Breadcrumb, { context: model.navContext, icon: model.icon }), h('div', { id: 'page' }, model.page)]
                : (cell.node === undefined
                  ? null
                  : h('div', { className: 'kw-content-detail' }, cell.node as React.ReactNode)))))),
        h('div', {
          className: 'tn-drawer', id: 'nav-drawer', 'data-region': 'drawer',
          'data-open': String(drawerOpen), 'aria-hidden': String(!drawerOpen),
        },
          h('div', { className: 'tn-drawer-backdrop', id: 'nav-drawer-backdrop', onClick: (): void => setDrawerOpen(false) }),
          h('aside', { className: 'tn-drawer-panel kw-panel', id: 'nav-drawer-panel', 'aria-label': labels.primaryNav },
            h('div', { className: 'tn-drawer-head' },
              h('span', { className: 'tn-drawer-title' }, labels.primaryNav),
              h('button', {
                type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only', id: 'nav-drawer-close',
                'aria-label': labels.closeNav, title: labels.closeNav, onClick: (): void => setDrawerOpen(false),
              }, model.icon('x', { size: 'sm' }))),
            h('div', {
              className: 'tn-drawer-scroll',
              onClick: (event: Event): void => {
                const target = event.target instanceof Element ? event.target : null;
                if (target !== null && target.closest('a[href]') !== null) setDrawerOpen(false);
              },
            },
              h('nav', { className: 'tn-drawer-nav', 'aria-label': labels.primaryNav },
                h(DrawerNav, { sections, icon: model.icon, context: model.navContext, labels }))))),
        h('div', { className: 'tn-right', id: 'overlay', 'data-region': 'overlay', hidden: model.overlayOpen !== true },
          h('aside', {
            className: 'tn-right-panel', id: 'overlay-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'overlay-title',
            'data-kw-slot': 'overlay detail-panel',
            ...(panelWidth > 0 ? { style: { width: `${panelWidth}px` } } : {}),
          },
            h('div', {
              className: 'tn-right-handle', id: 'overlay-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': labels.resizePanel,
              onPointerDown: (event: Event): void => {
                const pointer = event as PointerEvent;
                const panel = document.getElementById('overlay-panel');
                if (panel === null) return;
                const startX = pointer.clientX;
                const startWidth = panel.getBoundingClientRect().width;
                const onMove = (move: PointerEvent): void => {
                  setPanelWidth(Math.max(280, Math.min(window.innerWidth - 48, startWidth + (startX - move.clientX))));
                };
                const onUp = (): void => {
                  document.removeEventListener('pointermove', onMove);
                  document.removeEventListener('pointerup', onUp);
                };
                document.addEventListener('pointermove', onMove);
                document.addEventListener('pointerup', onUp);
              },
            }),
            h('div', { className: 'tn-right-head' },
              h('h2', { className: 'tn-right-title', id: 'overlay-title' }, model.overlayTitle ?? labels.overlay),
              h('button', {
                className: 'kw-btn is-sm is-ghost is-icon-only', type: 'button', id: 'overlay-close',
                'aria-label': labels.close, title: labels.close,
                onClick: (): void => {
                  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('kw:overlay-close', { detail: { reason: 'button' } }));
                },
              }, model.icon('x', { size: 'sm' }))),
            h('div', { className: 'tn-right-body', id: 'overlay-body' }, model.overlay ?? null)))),
    ];
  }

  return {
    TopnavShell,
    TopnavNav: ({ sections, icon, context }: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext }) => desktopNav(sections, icon, context),
    TopnavDrawerNav: ({ sections, icon, context }: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext }) => DrawerNav({ sections, icon, context, labels: DEFAULT_LABELS }),
    TopnavBreadcrumb: Breadcrumb,
    TopnavTopActions: TopActions,
  };
}
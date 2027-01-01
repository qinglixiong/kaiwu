/**
 * topnav 布局的 Vue 3 原生薄绑定：使用 Vue `defineComponent` + `ref` 与 `h` 渲染，
 * DOM id / class / data-* / aria-* 契约与 `bindings/react.ts` 一致，消费同一份外观 CSS。
 */
import { defineComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import { vh } from '../../../../../bindings/adapters/vue/index.ts';
import type {
  TopnavNavContext, TopnavNavItem, TopnavNavSection, TopnavShellLabels, TopnavTopAction,
} from '../assembly.ts';

export type ShellIconNode = (iconId: string, options?: { size?: string; className?: string }) => unknown;

export interface TopnavShellVueModel {
  appTitle: string;
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  projectTitle: string;
  projectSwitcher?: { label: string; iconId?: string; href?: string; items?: readonly { id: string; label: string; checked?: boolean; href?: string }[] };
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  accountMenuItems?: readonly { id: string; label: string; href?: string; danger?: boolean }[];
  navSections?: readonly TopnavNavSection[];
  navContext?: TopnavNavContext;
  topActions?: readonly TopnavTopAction[];
  page?: unknown;
  contentTracks?: { layoutId: string; columns: string; cells: readonly { region: string; scroll: 'scroll' | 'fixed'; content: 'page' | 'detail'; node?: unknown }[] };
  icon: ShellIconNode;
  labels?: Partial<TopnavShellLabels>;
  openMenu?: string | null;
  drawerOpen?: boolean;
  overlayOpen?: boolean;
  overlay?: unknown;
  overlayTitle?: string;
}

const DEFAULT_LABELS: TopnavShellLabels = {
  workspace: '工作区', project: '项目', account: '本地用户', skipToContent: '跳到主内容', primaryNav: '主导航',
  overlay: '详情', close: '关闭', openNav: '打开导航', closeNav: '关闭导航', resizePanel: '调整面板宽度',
  search: '搜索', help: '帮助', settings: '设置',
};

function badgeNode(item: TopnavNavItem): unknown {
  if (!item.badge) return null;
  return vh('span', { className: `kw-nav-badge${item.badge === '·' ? ' is-dot' : ''}`, 'aria-label': item.badge === '·' ? '有新内容' : item.badge }, item.badge === '·' ? null : item.badge);
}

function navLabel(item: TopnavNavItem, icon: ShellIconNode): unknown {
  return vh('span', { className: 'label' }, icon(item.iconId, { size: 'sm' }), vh('span', { className: 'kw-nav-label' }, item.label), badgeNode(item));
}

function navStateClass(item: TopnavNavItem, active: boolean, extra = ''): string {
  const state = item.state ?? 'default';
  return `kw-btn is-ghost ${extra} kw-nav-row tn-nav-link${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}`;
}

function panelItems(items: readonly TopnavNavItem[], icon: ShellIconNode, depth = 0): unknown {
  return items.map((child) => {
    const children = child.children ?? [];
    const state = child.state ?? 'default';
    const active = child.active === true;
    const href = child.href ?? `#/${child.routeId}`;
    const attrs: Record<string, unknown> = { 'data-nav': child.id, 'data-route': child.routeId, ...(child.active === true ? { 'aria-current': 'page' } : {}) };
    if (children.length > 0) {
      const label = state !== 'default'
        ? vh('span', { className: `kw-menu-item is-${state} tn-subgroup-link`, 'aria-disabled': 'true' }, child.label)
        : vh('a', { className: `kw-menu-item tn-subgroup-link${active ? ' is-active' : ''}`, href, ...attrs }, child.label, badgeNode(child));
      return vh('div', { key: child.id, className: 'tn-subgroup', 'data-depth': depth, 'data-group': child.id },
        label, vh('div', { className: 'tn-subgroup-children' }, panelItems(children, icon, depth + 1)));
    }
    if (state !== 'default') return vh('span', { key: child.id, className: `kw-menu-item is-${state}`, role: 'menuitem', 'aria-disabled': 'true' }, child.label);
    return vh('a', { key: child.id, className: `kw-menu-item${active ? ' is-active' : ''}`, role: 'menuitem', href, ...attrs }, child.label, badgeNode(child));
  });
}

interface MenuState { open: string | null; toggle: (key: string) => void }

function desktopNavItem(item: TopnavNavItem, icon: ShellIconNode, menu: MenuState): unknown {
  const children = item.children ?? [];
  if (children.length > 0) {
    const active = item.active === true;
    const hasActive = item.activeTrail === true;
    const key = `group:${item.id}`;
    const expanded = menu.open === key;
    return vh('div', { className: 'tn-menu', 'data-group': item.id },
      vh('button', {
        type: 'button', className: `${navStateClass(item, active, 'is-sm is-group')}${hasActive ? ' has-active' : ''}`, 'data-group': item.id,
        'data-tn-menu-trigger': '', 'aria-haspopup': 'menu', 'aria-expanded': String(expanded), title: item.label,
        onClick: (event: Event) => { event.stopPropagation(); menu.toggle(key); },
      }, navLabel(item, icon), vh('span', { className: 'tn-chevron', 'aria-hidden': 'true' }, icon('chevron-down', { size: 'xs' }))),
      vh('div', { className: 'tn-menu-panel kw-panel', role: 'menu', hidden: !expanded }, panelItems(children, icon)));
  }
  const state = item.state ?? 'default';
  const active = item.active === true;
  const attrs: Record<string, unknown> = { className: navStateClass(item, active, 'is-sm'), 'data-nav': item.id, 'data-route': item.routeId, ...(active ? { 'aria-current': 'page' } : {}), title: item.label };
  if (state !== 'default') return vh('span', { ...attrs, 'aria-disabled': 'true' }, navLabel(item, icon));
  return vh('a', { ...attrs, href: item.href }, navLabel(item, icon));
}

function desktopNavSections(sections: readonly TopnavNavSection[], icon: ShellIconNode, menu: MenuState): unknown {
  return sections.map((section) => vh('div', {
    key: section.id, className: `tn-nav-section${section.system ? ' is-system' : ''}`, ...(section.id ? { 'data-section': section.id } : {}),
  }, section.items.map((item) => desktopNavItem(item, icon, menu))));
}

function desktopNav(sections: readonly TopnavNavSection[], icon: ShellIconNode, context: TopnavNavContext | undefined, menu: MenuState): unknown {
  if (!context) return desktopNavSections(sections, icon, menu);
  const primary = sections.filter((section) => !section.system);
  const secondary = sections.filter((section) => section.system);
  const body = primary.map((section) => vh('div', {
    key: section.id, className: 'tn-local-section', ...(section.id ? { 'data-section': section.id } : {}),
  }, section.label ? vh('div', { className: 'tn-subgroup-heading' }, section.label) : null, panelItems(section.items, icon)));
  const back = context.backHref
    ? vh('a', { className: 'kw-menu-item tn-local-back', role: 'menuitem', href: context.backHref }, icon('arrow-left', { size: 'xs' }), vh('span', null, context.backLabel ?? '返回'))
    : null;
  const active = primary.length > 0;
  const labelItem: TopnavNavItem = { id: 'local', routeId: '', label: context.title, iconId: context.iconId ?? 'box' };
  const classItem = primary[0]?.items[0] ?? labelItem;
  return [
    vh('div', { key: 'local', className: 'tn-nav-section tn-local-nav', 'data-section': 'local' },
      vh('div', { className: 'tn-menu', 'data-group': 'local-nav' },
        vh('button', {
          type: 'button', className: navStateClass(classItem, active, 'is-sm is-group'),
          'data-tn-menu-trigger': '', 'data-local-nav-trigger': '', 'aria-haspopup': 'menu',
          'aria-expanded': String(menu.open === 'local-nav'), title: context.title,
          onClick: (event: Event) => { event.stopPropagation(); menu.toggle('local-nav'); },
        }, navLabel(labelItem, icon), vh('span', { className: 'tn-chevron', 'aria-hidden': 'true' }, icon('chevron-down', { size: 'xs' }))),
        vh('div', { className: 'tn-menu-panel kw-panel tn-local-panel', role: 'menu', hidden: menu.open !== 'local-nav' }, back, body))),
    desktopNavSections(secondary, icon, menu),
  ];
}

function drawerNavItem(item: TopnavNavItem, icon: ShellIconNode, depth = 0): unknown {
  const children = item.children ?? [];
  if (children.length > 0) {
    return vh('div', { className: 'tn-drawer-group' },
      vh('div', { className: 'tn-drawer-group-label', 'data-depth': depth }, vh('span', { className: 'label' }, icon(item.iconId, { size: 'sm' }), vh('span', { className: 'kw-nav-label' }, item.label))),
      vh('div', { className: 'tn-drawer-children' }, children.map((child) => drawerNavItem(child, icon, depth + 1))));
  }
  const state = item.state ?? 'default';
  const active = item.active === true;
  const attrs: Record<string, unknown> = { 'data-nav': item.id, 'data-route': item.routeId, 'data-depth': depth, ...(active ? { 'aria-current': 'page' } : {}), title: item.label };
  const cls = `${navStateClass(item, active, 'is-md')}${depth > 0 ? ' is-nested' : ''}`;
  if (state !== 'default') return vh('span', { ...attrs, className: cls, 'aria-disabled': 'true' }, navLabel(item, icon));
  return vh('a', { ...attrs, className: cls, href: item.href }, navLabel(item, icon));
}

function renderDrawerNav(sections: readonly TopnavNavSection[], icon: ShellIconNode, context?: TopnavNavContext): unknown {
  const head = context
    ? vh('div', { className: 'tn-drawer-context' },
        context.backHref ? vh('a', { className: 'kw-btn is-ghost is-sm tn-drawer-back', href: context.backHref }, icon('arrow-left', { size: 'xs' }), vh('span', null, context.backLabel ?? '返回')) : null,
        vh('div', { className: 'tn-drawer-context-title' }, icon(context.iconId ?? 'box', { size: 'sm' }), vh('span', null, context.title)))
    : null;
  return [
    head,
    ...sections.map((section) => vh('section', {
      key: section.id, className: `tn-drawer-section${section.system ? ' is-system' : ''}`, ...(section.id ? { 'data-section': section.id } : {}), 'aria-label': section.label ?? DEFAULT_LABELS.primaryNav,
    }, section.label ? vh('div', { className: 'tn-drawer-section-label' }, section.label) : null, section.items.map((item) => drawerNavItem(item, icon)))),
  ];
}

function renderTopActions(items: readonly TopnavTopAction[], icon: ShellIconNode): unknown {
  return items.map((item) => {
    const inner = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, vh('span', { className: 'label kw-toolbar-label' }, item.label)];
    const attrs: Record<string, unknown> = {
      className: `kw-btn is-ghost is-sm tn-action${item.active ? ' is-active' : ''}`, 'data-top-action': item.id, 'data-action-id': item.id,
      ...(item.keep ? { 'data-keep': 'true' } : {}), title: item.label, 'aria-label': item.label,
      ...(item.pressed === undefined ? {} : { 'aria-pressed': String(item.pressed) }),
    };
    return item.href ? vh('a', { key: item.id, ...attrs, href: item.href }, inner) : vh('button', { key: item.id, ...attrs, type: 'button' }, inner);
  });
}

const BreadcrumbComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  return () => {
    const context = ctx.attrs['context'] as TopnavNavContext | undefined;
    const icon = ctx.attrs['icon'] as ShellIconNode;
    if (!context) return null;
    const crumbs = context.breadcrumb.map((crumb, index) => {
      const sep = index > 0 ? vh('span', { className: 'kw-crumb-sep', 'aria-hidden': 'true' }, '/') : null;
      const item = crumb.current
        ? vh('span', { className: 'kw-crumb is-current', 'aria-current': 'page' }, crumb.label)
        : crumb.href ? vh('a', { className: 'kw-crumb', href: crumb.href }, crumb.label) : vh('span', { className: 'kw-crumb' }, crumb.label);
      return [sep, item];
    }).flat();
    return vh('nav', { className: 'tn-breadcrumb', 'data-nav-breadcrumb': '', 'aria-label': '面包屑' },
      context.backHref ? vh('a', { className: 'kw-btn is-ghost is-sm kw-crumb-back', href: context.backHref }, icon('arrow-left', { size: 'xs' }), vh('span', null, context.backLabel ?? '返回')) : null, crumbs);
  };
} });

const TopnavShellComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  const initial = ctx.attrs as unknown as TopnavShellVueModel;
  const openMenu = ref<string | null>(initial.openMenu ?? null);
  const drawerOpen = ref(initial.drawerOpen === true);
  const panelWidth = ref(0);
  onMounted(() => {
    const onClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target !== null && target.closest('.tn-menu-panel') === null && target.closest('.tn-menu') === null) openMenu.value = null;
    };
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') { openMenu.value = null; drawerOpen.value = false; } };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    onBeforeUnmount(() => { document.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); });
  });

  return () => {
    const model = ctx.attrs as unknown as TopnavShellVueModel;
    const labels: TopnavShellLabels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
    const icon = model.icon;
    const sections = model.navSections ?? [];
    const menu: MenuState = { open: openMenu.value, toggle: (key: string) => { openMenu.value = openMenu.value === key ? null : key; } };
    const drawerLabel = drawerOpen.value ? labels.closeNav : labels.openNav;

    const projectArea = ((): unknown => {
      const switcher = model.projectSwitcher;
      if (!switcher) return vh('span', { className: 'tn-project-title', title: model.projectTitle, 'data-kw-slot': 'project-switcher brand' }, model.projectTitle);
      const inner = [
        vh('span', { className: 'kw-project-mark', 'aria-hidden': 'true' }, icon(switcher.iconId ?? 'layout-grid', { size: 'sm' })),
        vh('span', { className: 'kw-nav-label' }, switcher.label), icon('chevron-down', { size: 'xs', className: 'kw-project-chevron' }),
      ];
      if (switcher.href) return vh('a', { className: 'kw-btn is-ghost is-sm tn-project-switch', href: switcher.href, 'aria-label': `${labels.project}：${switcher.label}`, 'data-kw-slot': 'project-switcher brand' }, inner);
      const hasMenu = Boolean(switcher.items && switcher.items.length > 0);
      return vh('div', { className: 'tn-menu' },
        vh('button', { type: 'button', className: 'kw-btn is-ghost is-sm tn-project-switch', id: 'project-switcher-btn', 'aria-label': `${labels.project}：${switcher.label}`, 'data-kw-slot': 'project-switcher brand', ...(hasMenu ? { 'aria-haspopup': 'menu', 'aria-expanded': String(openMenu.value === 'project-menu'), onClick: (e: Event) => { e.stopPropagation(); menu.toggle('project-menu'); } } : {}) }, inner),
        hasMenu ? vh('div', { className: 'tn-menu-panel kw-panel tn-menu-end', id: 'project-menu', role: 'menu', hidden: openMenu.value !== 'project-menu' },
          (switcher.items ?? []).map((item) => item.href
            ? vh('a', { key: item.id, className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio', 'aria-checked': String(item.checked === true), href: item.href }, item.label)
            : vh('button', { key: item.id, type: 'button', className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio', 'aria-checked': String(item.checked === true), 'data-switcher-id': item.id, onClick: () => { openMenu.value = null; } }, item.label))) : null);
    })();

    const accountItems = model.accountMenuItems ?? [];
    const accountArea = vh('div', { className: 'tn-menu' },
      vh('button', { type: 'button', className: 'kw-btn is-ghost is-sm tn-account-trigger', id: 'account-trigger', 'aria-label': `${labels.account}：${model.accountName}`, title: model.accountSubtitle, 'data-kw-slot': 'user-menu', ...(accountItems.length > 0 ? { 'aria-haspopup': 'menu', 'aria-expanded': String(openMenu.value === 'account-menu'), onClick: (e: Event) => { e.preventDefault(); e.stopPropagation(); menu.toggle('account-menu'); } } : {}) },
        vh('span', { className: 'kw-account-avatar is-initial', 'aria-hidden': 'true' }, model.accountInitial), vh('span', { className: 'kw-nav-label' }, model.accountName), icon('chevron-down', { size: 'xs', className: 'tn-chevron' })),
      accountItems.length > 0 ? vh('div', { className: 'tn-menu-panel kw-panel tn-menu-end', id: 'account-menu', role: 'menu', hidden: openMenu.value !== 'account-menu' },
        accountItems.map((item) => item.href
          ? vh('a', { key: item.id, className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', href: item.href, onClick: () => { openMenu.value = null; } }, item.label)
          : vh('button', { key: item.id, type: 'button', className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', 'data-account-action': item.id, onClick: () => { openMenu.value = null; document.dispatchEvent(new CustomEvent('kw:account-action', { detail: { id: item.id } })); } }, item.label))) : null);

    return [
      vh('a', { key: 'skip', className: 'kw-sr-only', href: '#main-content' }, labels.skipToContent),
      vh('div', { key: 'shell', className: 'kw-shell tn-shell', id: 'shell', 'data-shell-layout': 'topnav', 'data-workspace': model.workspaceName, 'data-projects': String(model.projectCount) },
        vh('header', { className: 'tn-header kw-panel', 'data-region': 'header', role: 'banner' },
          vh('div', { className: 'tn-header-lead' },
            vh('button', { type: 'button', className: 'kw-btn is-ghost is-md is-icon-only tn-nav-toggle', id: 'nav-toggle', 'aria-label': drawerLabel, title: drawerLabel, 'aria-controls': 'nav-drawer', 'aria-expanded': String(drawerOpen.value), onClick: () => { drawerOpen.value = !drawerOpen.value; } }, icon('menu', { size: 'md' })),
            projectArea),
          vh('nav', { className: 'tn-nav', id: 'nav-main', 'aria-label': labels.primaryNav, 'data-slot': 'primary-nav', 'data-kw-slot': 'primary-nav' }, desktopNav(sections, icon, model.navContext, menu)),
          vh('div', { className: 'tn-header-actions' },
            vh('div', { className: 'tn-actions', role: 'group', 'aria-label': '全局动作', 'data-kw-slot': 'topbar' }, renderTopActions(model.topActions ?? [], icon)),
            accountArea)),
        vh('main', { className: 'tn-content kw-panel', id: 'main-content', 'data-region': 'content', tabIndex: -1, role: 'main' },
          model.contentTracks === undefined
            ? [vh(BreadcrumbComp, { context: model.navContext, icon }), vh('div', { id: 'page' }, model.page)]
            : vh('div', {
                className: 'kw-content-grid',
                'data-kw-layout': model.contentTracks.layoutId,
                style: { display: 'grid', gridTemplateColumns: model.contentTracks.columns, gap: 'var(--sh-gap)', minHeight: 0 },
              },
              model.contentTracks.cells.map((cell) => vh('div', {
                key: cell.region,
                className: 'kw-content-region',
                'data-layout-region': cell.region,
                style: { minWidth: 0, minHeight: 0, overflow: cell.scroll === 'scroll' ? 'auto' : 'hidden' },
              }, cell.content === 'page'
                ? [vh(BreadcrumbComp, { context: model.navContext, icon }), vh('div', { id: 'page' }, model.page)]
                : (cell.node === undefined
                  ? null
                  : vh('div', { className: 'kw-content-detail' }, cell.node)))))),
        vh('div', { className: 'tn-drawer', id: 'nav-drawer', 'data-region': 'drawer', 'data-open': String(drawerOpen.value), 'aria-hidden': String(!drawerOpen.value) },
          vh('div', { className: 'tn-drawer-backdrop', id: 'nav-drawer-backdrop', onClick: () => { drawerOpen.value = false; } }),
          vh('aside', { className: 'tn-drawer-panel kw-panel', id: 'nav-drawer-panel', 'aria-label': labels.primaryNav },
            vh('div', { className: 'tn-drawer-head' },
              vh('span', { className: 'tn-drawer-title' }, labels.primaryNav),
              vh('button', { type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only', id: 'nav-drawer-close', 'aria-label': labels.closeNav, title: labels.closeNav, onClick: () => { drawerOpen.value = false; } }, icon('x', { size: 'sm' }))),
            vh('div', { className: 'tn-drawer-scroll', onClick: (event: Event) => { const t = event.target instanceof Element ? event.target : null; if (t !== null && t.closest('a[href]') !== null) drawerOpen.value = false; } },
              vh('nav', { className: 'tn-drawer-nav', 'aria-label': labels.primaryNav }, renderDrawerNav(sections, icon, model.navContext))))),
        vh('div', { className: 'tn-right', id: 'overlay', 'data-region': 'overlay', hidden: model.overlayOpen !== true },
          vh('aside', { className: 'tn-right-panel', id: 'overlay-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'overlay-title', 'data-kw-slot': 'overlay detail-panel', ...(panelWidth.value > 0 ? { style: { width: `${panelWidth.value}px` } } : {}) },
            vh('div', { className: 'tn-right-handle', id: 'overlay-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': labels.resizePanel,
              onPointerDown: (event: PointerEvent) => {
                const panel = document.getElementById('overlay-panel');
                if (panel === null) return;
                const startX = event.clientX, startWidth = panel.getBoundingClientRect().width;
                const onMove = (move: PointerEvent): void => { panelWidth.value = Math.max(280, Math.min(window.innerWidth - 48, startWidth + (startX - move.clientX))); };
                const onUp = (): void => { document.removeEventListener('pointermove', onMove); document.removeEventListener('pointerup', onUp); };
                document.addEventListener('pointermove', onMove); document.addEventListener('pointerup', onUp);
              } }),
            vh('div', { className: 'tn-right-head' },
              vh('h2', { className: 'tn-right-title', id: 'overlay-title' }, model.overlayTitle ?? labels.overlay),
              vh('button', { className: 'kw-btn is-sm is-ghost is-icon-only', type: 'button', id: 'overlay-close', 'aria-label': labels.close, title: labels.close, onClick: () => document.dispatchEvent(new CustomEvent('kw:overlay-close', { detail: { reason: 'button' } })) }, icon('x', { size: 'sm' }))),
            vh('div', { className: 'tn-right-body', id: 'overlay-body' }, model.overlay ?? null)))),
    ];
  };
} });

const TopnavDesktopNavComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  return () => desktopNav(
    ctx.attrs['sections'] as readonly TopnavNavSection[],
    ctx.attrs['icon'] as ShellIconNode,
    (ctx.attrs['context'] as TopnavNavContext | undefined) ?? undefined,
    { open: null, toggle: () => {} },
  );
} });

const TopnavDrawerNavComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  return () => renderDrawerNav(
    ctx.attrs['sections'] as readonly TopnavNavSection[],
    ctx.attrs['icon'] as ShellIconNode,
    (ctx.attrs['context'] as TopnavNavContext | undefined) ?? undefined,
  );
} });

export function createTopnavShellVueBinding() {
  return {
    TopnavShell: TopnavShellComp,
    TopnavNav: TopnavDesktopNavComp,
    TopnavDrawerNav: TopnavDrawerNavComp,
    TopnavBreadcrumb: BreadcrumbComp,
  };
}

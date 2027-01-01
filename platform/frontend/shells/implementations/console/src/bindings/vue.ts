/**
 * console 布局的 Vue 3 原生薄绑定：使用 Vue `defineComponent` + `ref` 与 `h` 渲染，
 * DOM id / class / data-* / aria-* 契约与 `bindings/react.ts` 一致，消费同一份外观 CSS。
 */
import { defineComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { vh } from '../../../../../bindings/adapters/vue/index.ts';
import type {
  ConsoleAccountMenuItem, ConsoleNavButton, ConsoleNavContext, ConsoleNavSection, ConsoleShellLabels,
  ConsoleStatusView, ConsoleTabView, ConsoleToolbarItem, ConsoleTopAction, ConsoleViewToggleItem,
} from '../assembly.ts';
export type ShellIconNode = (iconId: string, options?: { size?: string; className?: string }) => unknown;

export interface ConsoleShellVueModel {
  appTitle: string;
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  railTitle: string;
  railSwitcher?: { label: string; iconId?: string; href?: string; items?: readonly { id: string; label: string; checked?: boolean; href?: string }[] };
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  accountMenuItems?: readonly ConsoleAccountMenuItem[];
  navItems?: readonly ConsoleNavButton[];
  navSections?: readonly ConsoleNavSection[];
  navContext?: ConsoleNavContext;
  footerNavItems?: readonly ConsoleNavButton[];
  topActions?: readonly ConsoleTopAction[];
  saveLabel?: string;
  toolbar?: readonly ConsoleToolbarItem[];
  viewToggle?: readonly ConsoleViewToggleItem[];
  page?: unknown;
  /** 内容区分区轨道；省略时按单栏既有结构渲染。 */
  contentTracks?: import('../assembly.ts').ConsoleContentTracks;
  tabs?: readonly ConsoleTabView[];
  statuses?: readonly ConsoleStatusView[];
  icon: ShellIconNode;
  labels?: Partial<ConsoleShellLabels>;
  collapsed?: boolean;
  drawerOpen?: boolean;
  narrow?: boolean;
  overlayOpen?: boolean;
  overlay?: unknown;
  overlayTitle?: string;
}

const DEFAULT_LABELS: ConsoleShellLabels = {
  workspace: '工作区', project: '项目', account: '本地用户', skipToContent: '跳到主内容', primaryNav: '主导航',
  tabs: '已打开的页面', globalStatus: '全局状态', close: '关闭', closeAllTabs: '关闭全部标签', hideRail: '隐藏侧栏',
  toggleRail: '收起侧栏', expandRail: '展开侧栏', openRail: '打开导航', closeRail: '关闭导航', overlay: '详情',
  moreActions: '更多页面动作', resizePanel: '调整面板宽度',
  search: '搜索', help: '帮助', settings: '设置',
};

const emitShellEvent = (name: string, detail?: Record<string, unknown>): void => {
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(name, { detail: detail ?? {} }));
};

function navStateClass(item: ConsoleNavButton, active: boolean): string {
  const state = item.state ?? 'default';
  return `kw-btn is-ghost is-md kw-nav-row${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}${item.subtitle ? ' has-subtitle' : ''}`;
}

function navLabel(item: ConsoleNavButton, icon: ShellIconNode): unknown {
  const badge = item.badge
    ? vh('span', { className: `kw-nav-badge${item.badge === '·' ? ' is-dot' : ''}`, 'aria-label': item.badge === '·' ? '有新内容' : item.badge }, item.badge === '·' ? null : item.badge)
    : null;
  if (item.subtitle) {
    return vh('span', { className: 'label' }, icon(item.iconId, { size: 'sm' }),
      vh('span', { className: 'kw-nav-copy' },
        vh('span', { className: 'kw-nav-title-line' }, vh('span', { className: 'kw-nav-label' }, item.label), badge),
        vh('span', { className: 'kw-nav-subtitle' }, item.subtitle)));
  }
  return vh('span', { className: 'label' }, icon(item.iconId, { size: 'sm' }), vh('span', { className: 'kw-nav-label' }, item.label), badge);
}

interface ToggleProps { expandedGroups?: Readonly<Record<string, boolean>>; onToggleGroup?: (id: string) => void }

function renderNavButton(props: { item: ConsoleNavButton; icon: ShellIconNode; depth?: number } & ToggleProps): unknown {
  const { item, icon, depth = item.depth ?? 0, expandedGroups = {}, onToggleGroup = () => {} } = props;
  const children = item.children ?? [];
  if (children.length > 0) {
    const active = item.active === true;
    const hasActive = item.activeTrail === true;
    const expanded = expandedGroups[item.id] === undefined ? item.expanded !== false : expandedGroups[item.id] === true;
    const groupBase: ConsoleNavButton = { id: item.id, routeId: item.routeId, label: item.label, iconId: item.iconId,
      ...(item.href === undefined ? {} : { href: item.href }), ...(item.state === undefined ? {} : { state: item.state }) };
    return vh('div', { className: 'kw-nav-group' },
      vh('button', {
        type: 'button', className: `${navStateClass(groupBase, active)} is-group${hasActive ? ' has-active' : ''}`,
        'data-group': item.id, 'data-depth': depth, 'aria-expanded': String(expanded), title: item.label,
        onClick: (event: Event) => { event.preventDefault(); onToggleGroup(item.id); },
      }, navLabel(groupBase, icon), icon('chevron-down', { size: 'xs', className: `kw-nav-chevron${expanded ? '' : ' is-closed'}` })),
      vh('div', { className: `kw-nav-children${expanded ? ' is-open' : ''}` },
        vh('div', { className: 'kw-nav-children-inner' },
          children.map((child) => renderNavButton({ item: child, icon, depth: depth + 1, expandedGroups, onToggleGroup })))));
  }
  const active = item.active === true;
  const state = item.state ?? 'default';
  const common: Record<string, unknown> = {
    className: navStateClass(item, active), 'data-nav': item.id, 'data-route': item.routeId, 'data-depth': depth,
    ...(active ? { 'aria-current': 'page' } : {}), title: item.subtitle ? `${item.label} — ${item.subtitle}` : item.label,
  };
  if (state !== 'default') return vh('span', { ...common, ...(state === 'planned' ? { 'aria-disabled': 'true' } : {}) }, navLabel(item, icon));
  return vh('a', { ...common, href: item.href ?? `#/${item.routeId}` }, navLabel(item, icon));
}

function crumbs(context: ConsoleNavContext): unknown[] {
  return context.breadcrumb.map((crumb, index) => {
    const sep = index > 0 ? vh('span', { className: 'kw-crumb-sep', 'aria-hidden': 'true' }, '/') : null;
    const item = crumb.current
      ? vh('span', { className: 'kw-crumb is-current', 'aria-current': 'page' }, crumb.label)
      : crumb.href ? vh('a', { className: 'kw-crumb', href: crumb.href }, crumb.label) : vh('span', { className: 'kw-crumb' }, crumb.label);
    return [sep, item];
  }).flat();
}

const NavContextComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  return () => {
    const context = ctx.attrs['context'] as ConsoleNavContext;
    const icon = ctx.attrs['icon'] as ShellIconNode;
    return vh('div', { className: 'kw-nav-context', 'data-nav-context': '' },
      context.backHref ? vh('a', { className: 'kw-btn is-ghost is-sm kw-nav-back', href: context.backHref },
        icon('arrow-left', { size: 'xs' }), vh('span', null, context.backLabel ?? '返回')) : null,
      vh('div', { className: 'kw-nav-context-title' }, icon(context.iconId ?? 'folder', { size: 'sm' }), vh('span', null, context.title)),
      vh('nav', { className: 'kw-nav-crumbs', 'aria-label': '面包屑' }, crumbs(context)));
  };
} });

const ContentBreadcrumbComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  return () => {
    const context = ctx.attrs['context'] as ConsoleNavContext | undefined;
    const icon = ctx.attrs['icon'] as ShellIconNode;
    if (!context) return null;
    return vh('nav', { className: 'kw-content-breadcrumb', 'data-nav-breadcrumb': '', 'aria-label': '面包屑' },
      context.backHref ? vh('a', { className: 'kw-btn is-ghost is-sm kw-crumb-back', href: context.backHref },
        icon('arrow-left', { size: 'xs' }), vh('span', null, context.backLabel ?? '返回')) : null,
      crumbs(context));
  };
} });

const NavSectionsComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  return () => {
    const sections = ctx.attrs['sections'] as readonly ConsoleNavSection[];
    const icon = ctx.attrs['icon'] as ShellIconNode;
    const toggle: ToggleProps = {
      ...(ctx.attrs['expandedGroups'] === undefined ? {} : { expandedGroups: ctx.attrs['expandedGroups'] as Record<string, boolean> }),
      ...(ctx.attrs['onToggleGroup'] === undefined ? {} : { onToggleGroup: ctx.attrs['onToggleGroup'] as (id: string) => void }),
    };
    return sections.map((section, index) => vh('div', {
      key: section.id ?? index, className: `kw-nav-section${section.system ? ' is-system' : ''}`, ...(section.id ? { 'data-section': section.id } : {}),
    },
      section.label ? vh('div', { className: 'kw-nav-section-label' }, section.label) : null,
      section.items.map((item) => renderNavButton({ item, icon, ...toggle }))));
  };
} });

function renderTopActions(props: { items: readonly ConsoleTopAction[]; icon: ShellIconNode; labels: ConsoleShellLabels; hiddenIds: readonly string[]; moreOpen: boolean; onToggleMore: () => void; onPickMore: (id: string) => void }): unknown {
  const { items, icon, labels, hiddenIds, moreOpen, onToggleMore, onPickMore } = props;
  if (items.length === 0) return null;
  const overflow = items.filter((item) => hiddenIds.includes(item.id));
  return [
    ...items.map((item) => {
      const inner = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, vh('span', { className: 'label kw-toolbar-label' }, item.label)];
      const attrs: Record<string, unknown> = {
        className: `kw-btn is-ghost is-sm${item.active ? ' is-active' : ''}`, 'data-top-action': item.id, 'data-action-id': item.id,
        ...(item.keep ? { 'data-keep': 'true' } : {}), title: item.label, 'aria-label': item.label,
        ...(item.pressed === undefined ? {} : { 'aria-pressed': String(item.pressed) }),
      };
      const node = item.href ? vh('a', { ...attrs, href: item.href }, inner) : vh('button', { ...attrs, type: 'button' }, inner);
      return vh('span', { key: item.id, className: 'kw-top-action-slot', ...(item.keep ? { 'data-keep': 'true' } : {}), ...(hiddenIds.includes(item.id) ? { hidden: true } : {}) }, node);
    }),
    vh('span', { key: '__top-more', className: 'kw-top-more', id: 'top-more', hidden: overflow.length === 0 },
      vh('button', { type: 'button', className: 'kw-btn is-ghost is-sm is-icon-only', id: 'top-more-btn', title: labels.moreActions, 'aria-label': labels.moreActions, 'aria-haspopup': 'menu', 'aria-expanded': String(moreOpen), onClick: (e: Event) => { e.preventDefault(); onToggleMore(); } }, icon('ellipsis', { size: 'sm' })),
      vh('div', { className: 'kw-top-more-menu kw-panel', id: 'top-more-menu', role: 'menu', hidden: !moreOpen },
        overflow.map((item) => vh('button', { key: item.id, type: 'button', className: 'kw-menu-item', role: 'menuitem', 'data-top-more-for': item.id, onClick: (e: Event) => { e.preventDefault(); onPickMore(item.id); } },
          item.iconId ? icon(item.iconId, { size: 'sm' }) : null, vh('span', { className: 'label' }, item.label))))),
  ];
}

function renderToolbar(items: readonly ConsoleToolbarItem[], icon: ShellIconNode): unknown {
  if (items.length === 0) return null;
  return vh('div', { className: 'kw-toolbar-float', 'data-shell-insert': 'canvas-toolbar', role: 'toolbar', 'aria-label': '页面工具' },
    items.map((item, index) => {
      const body = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, vh('span', { className: 'label kw-toolbar-label' }, item.label)];
      const attrs: Record<string, unknown> = { className: `kw-btn is-ghost is-sm${item.pressed ? ' is-active' : ''}`, ...(item.id ? { 'data-toolbar-action': item.id } : {}), ...(item.pressed === undefined ? {} : { 'aria-pressed': String(item.pressed) }), title: item.label, 'aria-label': item.label };
      return item.href ? vh('a', { key: item.id ?? index, ...attrs, href: item.href }, body) : vh('button', { key: item.id ?? index, ...attrs, type: 'button' }, body);
    }));
}

function renderViewToggle(items: readonly ConsoleViewToggleItem[]): unknown {
  if (items.length === 0) return null;
  return vh('div', { className: 'kw-view-toggle', role: 'group', 'aria-label': '视图切换' },
    items.map((item) => vh('button', { key: item.id, type: 'button', className: `kw-view-toggle-item${item.active ? ' is-active' : ''}`, 'aria-pressed': String(item.active === true), 'data-view-toggle': item.id }, item.label)));
}

function renderTabs(tabs: readonly ConsoleTabView[], icon: ShellIconNode): unknown {
  return tabs.map((tab) => vh('div', { key: tab.id, className: `kw-tab${tab.active ? ' is-active' : ''}`, 'data-tab': tab.id, title: tab.pinned ? `${tab.title}（固定，不可关闭）` : tab.title },
    vh('a', { className: 'kw-tab-main', href: tab.href, ...(tab.active ? { 'aria-current': 'page' } : {}) }, icon(tab.iconId ?? 'house', { size: 'sm' }), vh('span', { className: 'kw-tab-name' }, tab.title)),
    tab.pinned ? null : vh('button', { type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close', 'aria-label': `关闭 ${tab.title}`, title: `关闭 ${tab.title}`, onClick: (e: Event) => { e.preventDefault(); e.stopPropagation(); emitShellEvent('kw:tabs-close', { id: tab.id }); } }, icon('x', { size: 'xs' }))));
}

function renderStatuses(statuses: readonly ConsoleStatusView[], icon: ShellIconNode): unknown {
  return statuses.map((item, index) => [
    index > 0 ? vh('span', { key: `sep-${index}`, className: 'kw-status-sep', 'aria-hidden': 'true' }, '·') : null,
    vh('span', { key: `status-${index}`, className: 'kw-status-item', 'data-level': item.level, 'data-stale': String(item.stale === true), title: item.detail, 'aria-label': `${item.label}：${item.detail}` },
      icon(item.iconId, { size: 'sm' }), vh('span', { className: 'kw-status-label' }, item.label)),
  ]).flat();
}

const ConsoleShellComp = defineComponent({ inheritAttrs: false, setup(_, ctx) {
  const initial = ctx.attrs as unknown as ConsoleShellVueModel;
  const narrow = ref(initial.narrow === true);
  const collapsed = ref(initial.collapsed === true);
  const drawerOpen = ref(initial.drawerOpen === true);
  const previewOpen = ref(false);
  const accountOpen = ref(false);
  const switcherOpen = ref(false);
  const moreOpen = ref(false);
  const overflowIds = ref<string[]>([]);
  const expandedGroups = ref<Record<string, boolean>>({});
  const overlayWidth = ref(0);
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let drag: { x: number; width: number } | null = null;

  const closePreview = (): void => { if (previewTimer !== null) { clearTimeout(previewTimer); previewTimer = null; } previewOpen.value = false; };
  const openPreview = (): void => { if (narrow.value || !collapsed.value) return; if (previewTimer !== null) clearTimeout(previewTimer); previewOpen.value = true; };
  const schedulePreviewClose = (): void => {
    if (narrow.value || !collapsed.value) return;
    if (previewTimer !== null) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { previewTimer = null; previewOpen.value = false; }, 180);
  };

  onMounted(() => {
    const media = window.matchMedia('(max-width: 768px)');
    const sync = (): void => { narrow.value = media.matches; };
    sync();
    media.addEventListener('change', sync);
    onBeforeUnmount(() => media.removeEventListener('change', sync));
    const onDocClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target === null) return;
      if (target.closest('#top-more') === null) moreOpen.value = false;
      if (target.closest('#account-trigger') === null && target.closest('#account-menu') === null) accountOpen.value = false;
      if (target.closest('#rail-switcher-btn') === null && target.closest('#rail-switcher-menu') === null) switcherOpen.value = false;
      if (narrow.value && target.closest('a.kw-nav-row[data-route]') !== null) drawerOpen.value = false;
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (accountOpen.value) { accountOpen.value = false; return; }
      if (switcherOpen.value) { switcherOpen.value = false; return; }
      if (moreOpen.value) { moreOpen.value = false; return; }
      if (narrow.value && drawerOpen.value) { event.preventDefault(); drawerOpen.value = false; return; }
      if (previewOpen.value) { previewOpen.value = false; return; }
      if (!narrow.value && !collapsed.value) collapsed.value = true;
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    onBeforeUnmount(() => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
      if (previewTimer !== null) clearTimeout(previewTimer);
    });
  });
  watch([collapsed, narrow], ([c, n]) => { if (!c || n) previewOpen.value = false; });
  watch(narrow, (n) => { if (!n) drawerOpen.value = false; });
  watch(() => (ctx.attrs as unknown as ConsoleShellVueModel).overlayOpen === true, (open) => {
    if (typeof document !== 'undefined' && open) document.getElementById('overlay-close')?.focus();
  });

  return () => {
    const model = ctx.attrs as unknown as ConsoleShellVueModel;
    const labels: ConsoleShellLabels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
    const icon = model.icon;
    const navSections = model.navSections ?? [{ items: model.navItems ?? [] }];
    const footerNav = (model.footerNavItems ?? []).map((item) => renderNavButton({ item, icon }));
    const groupDefaults: Record<string, boolean> = {};
    const collect = (items: readonly ConsoleNavButton[]): void => {
      items.forEach((item) => { if ((item.children ?? []).length === 0) return; groupDefaults[item.id] = item.expanded !== false; collect(item.children ?? []); });
    };
    navSections.forEach((s) => collect(s.items));
    const mergedExpanded = { ...groupDefaults, ...expandedGroups.value };

    const toggleRail = (): void => { if (narrow.value) drawerOpen.value = !drawerOpen.value; else { closePreview(); collapsed.value = !collapsed.value; } };
    const closeRail = (): void => { if (narrow.value) { drawerOpen.value = false; return; } closePreview(); collapsed.value = true; };
    const railToggleIcon = narrow.value ? icon(drawerOpen.value ? 'panel-left' : 'menu') : icon(collapsed.value ? 'panel-left-open' : 'panel-left');
    const railToggleLabel = narrow.value ? (drawerOpen.value ? labels.closeRail : labels.openRail) : (collapsed.value ? labels.expandRail : labels.toggleRail);

    const switcher = model.railSwitcher;
    let brand: unknown;
    if (switcher) {
      const inner = [
        vh('span', { className: 'kw-project-mark', 'aria-hidden': 'true' }, icon(switcher.iconId ?? 'layout-grid', { size: 'sm' })),
        vh('span', { className: 'kw-nav-label' }, switcher.label), icon('chevron-down', { size: 'xs', className: 'kw-project-chevron' }),
      ];
      brand = switcher.href
        ? vh('a', { className: 'kw-btn is-ghost is-md kw-project-switch', href: switcher.href, 'aria-label': switcher.label, 'data-kw-slot': 'project-switcher brand' }, inner)
        : vh('button', { type: 'button', className: 'kw-btn is-ghost is-md kw-project-switch', 'aria-label': switcher.label, 'data-kw-slot': 'project-switcher brand', ...(switcher.items && switcher.items.length > 0 ? { 'aria-haspopup': 'menu', 'aria-expanded': String(switcherOpen.value), id: 'rail-switcher-btn', onClick: (e: Event) => { e.preventDefault(); e.stopPropagation(); switcherOpen.value = !switcherOpen.value; } } : {}) }, inner);
    } else brand = vh('span', { className: 'kw-rail-title', 'data-kw-slot': 'brand' }, model.railTitle);

    const switcherMenu = switcher?.items && switcher.items.length > 0
      ? vh('div', { className: 'kw-top-more-menu kw-panel kw-rail-switcher-menu', id: 'rail-switcher-menu', role: 'menu', hidden: !switcherOpen.value },
          switcher.items.map((item, i) => item.href
            ? vh('a', { key: item.id ?? i, className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio', 'aria-checked': String(item.checked === true), href: item.href, onClick: () => { switcherOpen.value = false; } }, item.label)
            : vh('button', { key: item.id ?? i, type: 'button', className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio', 'aria-checked': String(item.checked === true), 'data-switcher-id': item.id, onClick: () => { switcherOpen.value = false; emitShellEvent('kw:project-select', { id: item.id }); } }, item.label)))
      : null;

    const accountItems = model.accountMenuItems ?? [];
    const railNode = vh('aside', {
      className: `kw-rail kw-panel${narrow.value ? ' is-drawer' : ''}`, id: 'rail', 'data-region': 'side',
      'data-collapsed': String(narrow.value ? true : collapsed.value), 'data-open': String(narrow.value ? drawerOpen.value : collapsed.value && previewOpen.value),
      'data-workspace': model.workspaceName, 'data-projects': String(model.projectCount), 'aria-label': labels.primaryNav,
      onMouseEnter: openPreview, onMouseLeave: schedulePreviewClose,
    },
      vh('div', { className: 'kw-rail-head kw-row' }, brand, switcherMenu,
        vh('button', { type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-rail-close', id: 'rail-close', 'aria-label': labels.hideRail, title: labels.hideRail, onClick: (e: Event) => { e.preventDefault(); closeRail(); } }, icon('x', { size: 'sm' }))),
      vh('div', { className: 'kw-rail-scroll' },
        vh('nav', { className: 'kw-nav', id: 'nav-main', 'aria-label': labels.primaryNav, 'data-kw-slot': 'primary-nav' },
          model.navContext ? vh(NavContextComp, { context: model.navContext, icon }) : null,
          vh(NavSectionsComp, { sections: navSections, icon, expandedGroups: mergedExpanded, onToggleGroup: (id: string) => { expandedGroups.value = { ...expandedGroups.value, [id]: !(expandedGroups.value[id] ?? groupDefaults[id] === true) }; } }))),
      vh('div', { className: 'kw-rail-foot kw-account-bar', id: 'nav-footer' }, footerNav,
        vh('button', { type: 'button', className: 'kw-btn is-ghost is-md kw-account-trigger', id: 'account-trigger', 'aria-label': `${labels.account}：${model.accountName}`, title: model.accountSubtitle, 'data-kw-slot': 'user-menu', ...(accountItems.length > 0 ? { 'aria-haspopup': 'menu', 'aria-expanded': String(accountOpen.value), onClick: (e: Event) => { e.preventDefault(); e.stopPropagation(); accountOpen.value = !accountOpen.value; } } : {}) },
          vh('span', { className: 'kw-account-avatar is-initial', 'aria-hidden': 'true' }, model.accountInitial), vh('span', { className: 'kw-nav-label' }, model.accountName), icon('chevron-down', { size: 'xs', className: 'kw-account-chevron' })),
        accountItems.length > 0 ? vh('div', { className: 'kw-top-more-menu kw-panel kw-account-menu', id: 'account-menu', role: 'menu', hidden: !accountOpen.value },
          accountItems.map((item, i) => item.href
            ? vh('a', { key: item.id ?? i, className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', href: item.href, onClick: () => { accountOpen.value = false; } }, item.label)
            : vh('button', { key: item.id ?? i, type: 'button', className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', 'data-account-action': item.id, onClick: () => { accountOpen.value = false; emitShellEvent('kw:account-action', { id: item.id }); } }, item.label))) : null));

    const moreOpenIds = overflowIds.value;
    const topActions = renderTopActions({
      items: model.topActions ?? [], icon, labels, hiddenIds: moreOpenIds, moreOpen: moreOpen.value,
      onToggleMore: () => { moreOpen.value = !moreOpen.value; },
      onPickMore: (id: string) => { moreOpen.value = false; document.querySelector(`#top-actions [data-top-action="${id}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })); },
    });

    return [
      vh('a', { key: 'skip', className: 'kw-sr-only', href: '#main-content' }, labels.skipToContent),
      vh('div', { key: 'shell', className: 'kw-shell', id: 'shell' },
        vh('div', { className: 'kw-body' },
          vh('div', { className: 'kw-rail-space', id: 'rail-space', 'aria-hidden': 'true', style: { width: narrow.value || collapsed.value ? '0px' : 'var(--kw-c-rail-width)' } }),
          narrow.value ? null : railNode,
          vh('div', { className: 'kw-drawer', id: 'nav-drawer', 'data-region': 'drawer', 'data-open': String(narrow.value && drawerOpen.value), 'aria-hidden': String(!(narrow.value && drawerOpen.value)) },
            vh('div', { className: 'kw-drawer-backdrop', role: 'presentation', id: 'nav-drawer-backdrop', onClick: () => { drawerOpen.value = false; } }),
            vh('div', { className: 'kw-drawer-panel kw-panel', id: 'nav-drawer-panel' }, narrow.value ? railNode : null)),
          vh('div', { className: 'kw-main-col' },
            vh('div', { className: 'kw-topbar-band kw-panel', 'data-region': 'header' },
              vh('div', { className: 'kw-row kw-topbar', role: 'banner' },
                vh('div', { className: 'kw-topbar-lead', id: 'topbar-lead' },
                  vh('div', { className: 'kw-topbar-window-controls', 'aria-hidden': 'true' }),
                  vh('button', { type: 'button', className: 'kw-btn is-md is-ghost is-icon-only kw-topbar-toggle', id: 'rail-toggle', 'aria-label': railToggleLabel, title: railToggleLabel, 'aria-expanded': String(narrow.value ? drawerOpen.value : !collapsed.value), 'aria-controls': 'rail', onClick: (e: Event) => { e.preventDefault(); toggleRail(); } }, railToggleIcon)),
                vh('div', { className: 'kw-top-center', id: 'top-actions', 'data-kw-slot': 'topbar' }, topActions),
                vh('div', { className: 'kw-topbar-actions' }, model.saveLabel ? vh('span', { className: 'kw-save-chip' }, model.saveLabel) : null))),
            vh('div', { className: 'kw-tabs kw-panel', 'data-region': 'tabstrip' },
              vh('div', { className: 'kw-tabbar kw-row' },
                vh('nav', { className: 'kw-tabstrip', id: 'tabs', 'aria-label': labels.tabs, 'data-kw-slot': 'tabs' }, renderTabs(model.tabs ?? [], icon)),
                vh('button', { type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close-all', id: 'tab-close-all', title: labels.closeAllTabs, 'aria-label': labels.closeAllTabs, hidden: (model.tabs ?? []).length <= 1, onClick: (e: Event) => { e.preventDefault(); emitShellEvent('kw:tabs-close-all'); } }, icon('trash-2', { size: 'sm' })))),
            vh('main', { className: 'kw-center kw-panel', id: 'main-content', 'data-region': 'content', tabIndex: -1, role: 'main' },
              model.contentTracks === undefined
                ? [model.navContext ? vh(ContentBreadcrumbComp, { context: model.navContext, icon }) : null, renderToolbar(model.toolbar ?? [], icon), renderViewToggle(model.viewToggle ?? []), vh('div', { id: 'page' }, model.page)]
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
                    ? [model.navContext ? vh(ContentBreadcrumbComp, { context: model.navContext, icon }) : null, renderToolbar(model.toolbar ?? [], icon), renderViewToggle(model.viewToggle ?? []), vh('div', { id: 'page' }, model.page)]
                    : (cell.node === undefined
                      ? null
                      : vh('div', { className: 'kw-content-detail' }, cell.node)))))),
            vh('div', { className: 'kw-bottom-wrap kw-panel', id: 'bottom-wrap', 'data-region': 'bottom' },
              vh('div', { className: 'kw-row' }, vh('span', { className: 'kw-status', id: 'bottom', role: 'contentinfo', 'aria-label': labels.globalStatus, 'data-kw-slot': 'footer' }, renderStatuses(model.statuses ?? [], icon))))),
          vh('div', { className: 'kw-right', id: 'overlay', 'data-region': 'overlay', hidden: model.overlayOpen !== true },
            vh('aside', { className: 'kw-right-panel', id: 'overlay-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'overlay-title', 'data-kw-slot': 'overlay detail-panel', ...(overlayWidth.value > 0 ? { style: { width: `${overlayWidth.value}px` } } : {}) },
              vh('div', { className: 'kw-right-handle', id: 'overlay-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': labels.resizePanel,
                onPointerDown: (event: PointerEvent) => {
                  const panel = document.getElementById('overlay-panel');
                  if (panel === null) return;
                  drag = { x: event.clientX, width: panel.getBoundingClientRect().width };
                  const move = (moveEvent: PointerEvent): void => {
                    if (drag === null) return;
                    overlayWidth.value = Math.max(280, Math.min(720, Math.max(280, window.innerWidth * 0.7), drag.width + (drag.x - moveEvent.clientX)));
                  };
                  const up = (): void => { drag = null; document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
                  document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
                  event.preventDefault();
                } }),
              vh('div', { className: 'kw-right-head' },
                vh('h2', { className: 'kw-right-title', id: 'overlay-title' }, model.overlayTitle ?? labels.overlay),
                vh('button', { className: 'kw-btn is-sm is-ghost is-icon-only', type: 'button', id: 'overlay-close', 'aria-label': labels.close, title: labels.close, onClick: (e: Event) => { e.preventDefault(); emitShellEvent('kw:overlay-close', { reason: 'button' }); } }, icon('x', { size: 'sm' }))),
              vh('div', { className: 'kw-right-body', id: 'overlay-body' }, model.overlay ?? null))))),
    ];
  };
} });

export function createConsoleShellVueBinding() {
  return {
    ConsoleShell: ConsoleShellComp,
    ConsoleNavContext: NavContextComp,
    ConsoleContentBreadcrumb: ContentBreadcrumbComp,
    ConsoleNavSections: NavSectionsComp,
  };
}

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
}

export type ConsoleReactNode = unknown;
export type ConsoleReactIconRenderer = (iconId: string, options?: { size?: ConsoleIconSize; className?: string }) => ConsoleReactNode;

export interface ConsoleShellReactModel extends Omit<ConsoleShellModel, 'pageHtml' | 'spriteHtml' | 'overlayHtml' | 'stylesheets' | 'appCss' | 'boot' | 'clientScript'> {
  /** 页面内容（框架节点）。 */
  page?: ConsoleReactNode;
  /** 迁移期宿主：直接作为 #page 的内部 HTML（不额外包一层节点）。 */
  pageMarkup?: string;
  /** 内联图标 sprite（框架节点，可选）。 */
  sprite?: ConsoleReactNode;
  /** 右浮层内容（框架节点，可选）。 */
  overlay?: ConsoleReactNode;
  /** 迁移期宿主：直接作为 #overlay-body 的内部 HTML。 */
  overlayMarkup?: string;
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
  overlay: '详情',
  moreActions: '更多页面动作',
  resizePanel: '调整面板宽度',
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

  function NavButton({ item, icon, depth = item.depth ?? 0 }: { item: ConsoleNavButton; icon: ConsoleReactIconRenderer; depth?: number }): ConsoleReactNode {
    const children = item.children ?? [];
    if (children.length > 0) {
      const active = item.active === true;
      const expanded = item.expanded !== false;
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
          className: `${navStateClass(groupBase, active)} is-group`,
          'data-group': item.id,
          'data-depth': depth,
          'aria-expanded': String(expanded),
          title: item.label,
        }, navLabel(groupBase, icon), icon('chevron-down', { size: 'xs', className: `kw-nav-chevron${expanded ? '' : ' is-closed'}` })),
        h('div', { className: `kw-nav-children${expanded ? ' is-open' : ''}` },
          h('div', { className: 'kw-nav-children-inner' },
            children.map((child, index) => h(React.Fragment ?? 'div', { key: child.id ?? index }, NavButton({ item: child, icon, depth: depth + 1 }))))));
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

  function NavSections({ sections, icon }: { sections: readonly ConsoleNavSection[]; icon: ConsoleReactIconRenderer }): ConsoleReactNode {
    return sections.map((section, index) => h('div', {
      key: section.id ?? index,
      className: `kw-nav-section${section.system ? ' is-system' : ''}`,
      ...(section.id ? { 'data-section': section.id } : {}),
    },
      section.label ? h('div', { className: 'kw-nav-section-label' }, section.label) : null,
      section.items.map((item, itemIndex) => h(React.Fragment ?? 'div', { key: item.id ?? itemIndex }, NavButton({ item, icon })))));
  }

  function TopActions({ items, icon, labels = DEFAULT_LABELS }: { items: readonly ConsoleTopAction[]; icon: ConsoleReactIconRenderer; labels?: ConsoleShellLabels }): ConsoleReactNode {
    if (items.length === 0) return null;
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
        return h('span', { key: item.id, className: 'kw-top-action-slot', ...(item.keep ? { 'data-keep': 'true' } : {}) }, node);
      }),
      h('span', { key: '__top-more', className: 'kw-top-more', id: 'top-more', hidden: true },
        h('button', {
          type: 'button', className: 'kw-btn is-ghost is-sm is-icon-only', id: 'top-more-btn',
          title: labels.moreActions, 'aria-label': labels.moreActions, 'aria-haspopup': 'menu', 'aria-expanded': 'false',
        }, icon('ellipsis', { size: 'sm' })),
        h('div', { className: 'kw-top-more-menu kw-panel', id: 'top-more-menu', role: 'menu', hidden: true })),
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
      h('a', { className: 'kw-tab-main', href: `#/${tab.viewId}`, ...(tab.active ? { 'aria-current': 'page' } : {}) },
        icon(tab.iconId ?? 'house', { size: 'sm' }), h('span', { className: 'kw-tab-name' }, tab.title)),
      tab.pinned ? null : h('button', {
        type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close',
        'aria-label': `关闭 ${tab.title}`, title: `关闭 ${tab.title}`,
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

  function RailHead({ model, icon, labels }: { model: ConsoleShellReactModel; icon: ConsoleReactIconRenderer; labels: ConsoleShellLabels }): ConsoleReactNode {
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
        ? h('a', { className: 'kw-btn is-ghost is-md kw-project-switch', href: switcher.href, 'aria-label': switcher.label }, inner)
        : h('button', {
            type: 'button', className: 'kw-btn is-ghost is-md kw-project-switch', 'aria-label': switcher.label,
            ...(switcher.items && switcher.items.length > 0 ? { 'aria-haspopup': 'menu', 'aria-expanded': 'false', id: 'rail-switcher-btn' } : {}),
          }, inner);
    } else {
      brand = h('span', { className: 'kw-rail-title' }, model.railTitle);
    }
    const switcherMenu = switcher?.items && switcher.items.length > 0
      ? h('div', { className: 'kw-top-more-menu kw-panel kw-rail-switcher-menu', id: 'rail-switcher-menu', role: 'menu', hidden: true },
          switcher.items.map((item, index) => item.href
            ? h('a', {
                key: item.id ?? index, className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio',
                'aria-checked': String(item.checked === true), href: item.href,
              }, item.label)
            : h('button', {
                key: item.id ?? index, type: 'button', className: `kw-menu-item${item.checked ? ' is-active' : ''}`, role: 'menuitemradio',
                'aria-checked': String(item.checked === true), 'data-switcher-id': item.id,
              }, item.label)))
      : null;
    return h('div', { className: 'kw-rail-head kw-row' },
      brand, switcherMenu,
      h('button', {
        type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-rail-close', id: 'rail-close',
        'aria-label': labels.hideRail, title: labels.hideRail,
      }, icon('x', { size: 'sm' })));
  }

  function AccountBar({ model, footerNav, icon, labels }: { model: ConsoleShellReactModel; footerNav: ConsoleReactNode; icon: ConsoleReactIconRenderer; labels: ConsoleShellLabels }): ConsoleReactNode {
    const items = model.accountMenuItems ?? [];
    const trigger = h('button', {
      type: 'button', className: 'kw-btn is-ghost is-md kw-account-trigger', id: 'account-trigger',
      'aria-label': `${labels.account}：${model.accountName}`, title: model.accountSubtitle,
      ...(items.length > 0 ? { 'aria-haspopup': 'menu', 'aria-expanded': 'false' } : {}),
    },
      h('span', { className: 'kw-account-avatar is-initial', 'aria-hidden': 'true' }, model.accountInitial),
      h('span', { className: 'kw-nav-label' }, model.accountName),
      icon('chevron-down', { size: 'xs', className: 'kw-account-chevron' }));
    const menu = items.length > 0
      ? h('div', { className: 'kw-top-more-menu kw-panel kw-account-menu', id: 'account-menu', role: 'menu', hidden: true },
          items.map((item, index) => item.href
            ? h('a', { key: item.id ?? index, className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem', href: item.href }, item.label)
            : h('button', {
                key: item.id ?? index, type: 'button', className: `kw-menu-item${item.danger ? ' is-danger' : ''}`, role: 'menuitem',
                'data-account-action': item.id,
              }, item.label)))
      : null;
    return h('div', { className: 'kw-rail-foot kw-account-bar', id: 'nav-footer' }, footerNav, trigger, menu);
  }

  function ConsoleShell(model: ConsoleShellReactModel): ConsoleReactNode {
    const labels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
    const navSections = model.navSections ?? [{ items: model.navItems ?? [] }];
    const footerNav = (model.footerNavItems ?? []).map((item, index) => h(React.Fragment ?? 'div', { key: item.id ?? index }, NavButton({ item, icon: model.icon })));
    const tabs = Tabs({ tabs: model.tabs, icon: model.icon });
    const statuses = Statuses({ statuses: model.statuses, icon: model.icon });
    const topActions = TopActions({ items: model.topActions ?? [], icon: model.icon, labels });
    const toolbar = Toolbar({ items: model.toolbar ?? [], icon: model.icon });
    const viewToggle = ViewToggle({ items: model.viewToggle ?? [] });
    const saveChip = model.saveLabel ? h('span', { className: 'kw-save-chip' }, model.saveLabel) : null;
    return [
      model.sprite ?? null,
      h('a', { key: 'skip', className: 'kw-sr-only', href: '#main-content' }, labels.skipToContent),
      h('div', { key: 'shell', className: 'kw-shell', id: 'shell' },
        h('div', { className: 'kw-body' },
          h('div', { className: 'kw-rail-space', id: 'rail-space', 'aria-hidden': 'true', style: { width: 'var(--kw-c-rail-width)' } }),
          h('aside', {
            className: 'kw-rail kw-panel', id: 'rail', 'data-region': 'side', 'data-collapsed': 'false',
            'data-workspace': model.workspaceName, 'data-projects': String(model.projectCount), 'aria-label': labels.primaryNav,
          },
            h(RailHead, { model, icon: model.icon, labels }),
            h('div', { className: 'kw-rail-scroll' },
              h('nav', { className: 'kw-nav', id: 'nav-main', 'aria-label': labels.primaryNav },
                model.navContext ? h(NavContextBlock, { context: model.navContext, icon: model.icon }) : null,
                h(NavSections, { sections: navSections, icon: model.icon }))),
            h(AccountBar, { model, footerNav, icon: model.icon, labels })),
          h('div', { className: 'kw-drawer', id: 'nav-drawer', 'data-region': 'drawer', 'data-open': 'false', 'aria-hidden': 'true' },
            h('div', { className: 'kw-drawer-backdrop', role: 'presentation', id: 'nav-drawer-backdrop' }),
            h('div', { className: 'kw-drawer-panel kw-panel', id: 'nav-drawer-panel' })),
          h('div', { className: 'kw-main-col' },
            h('div', { className: 'kw-topbar-band kw-panel', 'data-region': 'header' },
              h('div', { className: 'kw-row kw-topbar', role: 'banner' },
                h('div', { className: 'kw-topbar-lead', id: 'topbar-lead' },
                  h('div', { className: 'kw-topbar-window-controls', 'aria-hidden': 'true' }),
                  h('button', {
                    type: 'button', className: 'kw-btn is-md is-ghost is-icon-only kw-topbar-toggle', id: 'rail-toggle',
                    'aria-label': labels.toggleRail, title: labels.toggleRail, 'aria-expanded': 'true', 'aria-controls': 'rail',
                  }, model.icon('panel-left'))),
                h('div', { className: 'kw-top-center', id: 'top-actions' }, topActions),
                h('div', { className: 'kw-topbar-actions' }, saveChip))),
            h('div', { className: 'kw-tabs kw-panel', 'data-region': 'tabstrip' },
              h('div', { className: 'kw-tabbar kw-row' },
                h('nav', { className: 'kw-tabstrip', id: 'tabs', 'aria-label': labels.tabs }, tabs),
                h('button', {
                  type: 'button', className: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close-all', id: 'tab-close-all',
                  title: labels.closeAllTabs, 'aria-label': labels.closeAllTabs, hidden: model.tabs.length <= 1,
                }, model.icon('trash-2', { size: 'sm' })))),
            h('main', { className: 'kw-center kw-panel', id: 'main-content', 'data-region': 'content', tabIndex: -1, role: 'main' },
              model.navContext ? h(ContentBreadcrumb, { context: model.navContext, icon: model.icon }) : null,
              toolbar,
              viewToggle,
              h('div', { id: 'page', ...(model.pageMarkup === undefined ? {} : { dangerouslySetInnerHTML: { __html: model.pageMarkup } }) }, model.pageMarkup === undefined ? model.page : null)),
            h('div', { className: 'kw-bottom-wrap kw-panel', id: 'bottom-wrap', 'data-region': 'bottom' },
              h('div', { className: 'kw-row' },
                h('span', { className: 'kw-status', id: 'bottom', role: 'contentinfo', 'aria-label': labels.globalStatus }, statuses)))),
          h('div', { className: 'kw-right', id: 'overlay', 'data-region': 'overlay', hidden: true },
            h('aside', { className: 'kw-right-panel', id: 'overlay-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'overlay-title' },
              h('div', { className: 'kw-right-handle', id: 'overlay-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': labels.resizePanel }),
              h('div', { className: 'kw-right-head' },
                h('h2', { className: 'kw-right-title', id: 'overlay-title' }, model.overlayTitle ?? labels.overlay),
                h('button', { className: 'kw-btn is-sm is-ghost is-icon-only', type: 'button', id: 'overlay-close', 'aria-label': labels.close, title: labels.close }, model.icon('x', { size: 'sm' }))),
              h('div', { className: 'kw-right-body', id: 'overlay-body', ...(model.overlayMarkup === undefined ? {} : { dangerouslySetInnerHTML: { __html: model.overlayMarkup } }) }, model.overlayMarkup === undefined ? (model.overlay ?? null) : null))))),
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
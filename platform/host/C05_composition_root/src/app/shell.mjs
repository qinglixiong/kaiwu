// C05 应用宿主 · 应用外壳（原无头项目五区 console 壳的等价转译：左栏导航 + 顶栏 + 标签行 + 内容 + 右栏浮层 + 底栏 + 手机抽屉）
// 只认识「挂载后的项目清单」这种形态，不认识任何具体项目名。
import { h, renderComponent } from '#a01';
import { ShellContractError } from './shell-errors.mjs';
import { SECTIONS } from './discover.mjs';
import { CONSOLE_SHELL_CONSTANTS } from '../../../../design-system/A10_design_system/shells/console/src/client-adapter.mjs';
import { buildSettingsMenuBlock, buildSettingsDialog } from './settings-center.mjs';

const text = (value) => (value === undefined || value === null || value === false ? '' : String(value));

export const SECTION_LABEL = Object.freeze({ business: '业务', manage: '后台管理' });

const ICON_ALIAS = Object.freeze({
  dashboard: 'grid',
  'layout-grid': 'grid',
  'folder-open': 'folder-open',
  house: 'home',
  'file-text': 'file',
  'settings-2': 'settings',
});
export function pageIconHref(name, fallback = 'home') {
  const id = ICON_ALIAS[name] || name || fallback;
  return `#icon-${id}`;
}
export const icon = (name, extraClass = '') => {
  const id = ICON_ALIAS[name] || name || 'file';
  return h('svg', { class: `hs-shell-icon ${extraClass}`.trim(), viewBox: '0 0 24 24', 'data-size': 'sm', 'aria-hidden': 'true' }, h('use', { href: `#icon-${id}` }));
};
const iconSize = (name, size = 'sm', extraClass = '') => {
  const id = ICON_ALIAS[name] || name || 'file';
  return h('svg', { class: `hs-shell-icon${extraClass ? ' ' + extraClass : ''}`, viewBox: '0 0 24 24', 'data-size': size, 'aria-hidden': 'true' }, h('use', { href: `#icon-${id}` }));
};

const projectHref = (p) => (p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : (p.defaultRoute || `/${p.id}`)));

function validatePageSlots(pageModel) {
  if (!pageModel || typeof pageModel !== 'object' || !pageModel.content) throw new ShellContractError('renderConsoleShell 需要页面模型（pageModel.content）');
  const slots = pageModel.slots || {};
  const shellOwnedSlots = ['main', 'project-switcher', 'primary-nav', 'tabs', 'user-menu'];
  for (const sid of shellOwnedSlots) {
    if (slots[sid] !== undefined) throw new ShellContractError(`槽位 ${sid} 由 console 壳自有，页面不得注入`);
  }
  for (const sid of Object.keys(slots)) {
    if (!['topbar', 'page-header', 'detail-panel', 'footer', 'overlay'].includes(sid)) {
      throw new ShellContractError(`console 适配器不支持页面注入槽位：${sid}`);
    }
  }
  return slots;
}

export function renderConsolePageFragment({ pageModel, flashBox }) {
  const slots = validatePageSlots(pageModel);
  const externalSlots = Object.keys(slots).filter((sid) => sid !== 'page-header' && sid !== 'overlay');
  return {
    main: [flashBox, buildPageContent(pageModel, slots)],
    overlay: null,
    fallback: externalSlots.length > 0,
  };
}

function buildPageContent(pageModel, slots) {
  const pageNodes = Array.isArray(pageModel.content) ? pageModel.content : [pageModel.content];
  const headerChildren = [
    h('div', { class: 'hs-page-titles' }, [
      h('h1', { class: 'hs-heading-1' }, text(pageModel.title)),
      pageModel.description ? h('p', { class: 'hs-page-desc' }, text(pageModel.description)) : null,
    ]),
    (pageModel.actions || []).length || slots['page-header'] ? h('div', { class: 'hs-page-actions' }, [...(pageModel.actions || []), ...(slots['page-header'] || [])]) : null,
  ];
  const pageSection = h('section', { class: 'hs-page' }, [
    h('header', { class: 'hs-page-head' }, headerChildren),
    h('div', { class: 'hs-page-body' }, pageNodes),
  ]);
  const pageScroll = h('div', { class: 'hs-dash-page-scroll' }, h('div', { class: 'hs-dash-page-scroll-body' }, pageSection));
  return h('div', { class: 'hs-dash-fragment' }, [pageScroll, ...(slots.overlay || [])]);
}

function buildProjectSwitch(mounted, currentProject, defaultShell, fallbackTitle) {
  const projectMenuItems = mounted.map((p) => {
    const active = currentProject && p.id === currentProject.id;
    const href = projectHref(p);
    return h('a', {
      class: `menu__item hs-menu-item app-project-chip${active ? ' is-active' : ''}`,
      href,
      role: 'menuitem',
      tabindex: '-1',
      'aria-current': active ? 'page' : undefined,
      'data-project': p.id,
      'data-runtime': p.runtime ?? 'host',
      'data-shell': p.shell || defaultShell,
    }, [
      icon(p.icon ?? 'folder', 'hs-menu-item-icon'),
      h('span', { class: 'hs-menu-item-label' }, text(p.title)),
      active ? iconSize('check', 'xs', 'hs-menu-item-check') : (p.runtime === 'standalone' ? iconSize('external-link', 'xs', 'hs-menu-item-check') : null),
    ]);
  });
  const projectTrigger = h('button', {
    type: 'button',
    class: 'hs-btn is-ghost is-md hs-project-switch',
    'aria-label': '切换项目',
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': 'shell-project-menu',
    'data-popover-trigger': 'shell-project-menu',
  }, [
    h('span', { class: 'hs-project-mark', 'aria-hidden': 'true' }, iconSize('dashboard', 'sm')),
    h('span', { class: 'hs-nav-label' }, text(currentProject ? currentProject.title : fallbackTitle ?? '开物')),
    iconSize('chevron-down', 'xs', 'hs-project-chevron'),
  ]);
  const projectMenu = h('div', {
    class: 'menu hs-menu-content',
    id: 'shell-project-menu',
    role: 'menu',
    'aria-label': '切换项目',
    'data-placement': 'bottom-start',
    hidden: true,
  }, projectMenuItems);
  return h('div', { class: 'hs-row hs-rail-head' }, [projectTrigger, projectMenu]);
}

function buildNavRow({ href, title, active, depth, iconName, helpAnchor, children }) {
  const attrs = {
    class: `hs-btn is-ghost is-md hs-nav-row${active ? ' is-active' : ''}`,
    'data-depth': String(depth),
    href,
    title: text(title),
    'aria-current': active ? 'page' : undefined,
  };
  if (helpAnchor) attrs['data-help-anchor'] = helpAnchor;
  const body = [
    icon(iconName, 'hs-nav-icon'),
    h('span', { class: 'hs-nav-copy' }, h('span', { class: 'hs-nav-title-line' }, h('span', { class: 'hs-nav-label' }, text(title)))),
  ];
  return h('a', attrs, children || body);
}

function renderNavPage(p, depth, { activeRoute, query, moduleIcon }) {
  const active = activeRoute === p.route || (p.route !== '/' && activeRoute.startsWith(`${p.route}/`));
  if (p.children && p.children.length) {
    return h('div', { class: 'hs-nav-group is-sub' }, [
      h('button', { type: 'button', class: `hs-btn is-ghost is-md hs-nav-row is-group${active ? ' is-active' : ''}`, 'data-depth': String(depth), 'aria-expanded': 'true', title: text(p.title), 'data-nav-group': '1', 'data-nav-group-key': `page:${p.route}` }, [
        icon(p.icon ?? moduleIcon ?? 'file', 'hs-nav-icon'),
        h('span', { class: 'hs-nav-copy' }, h('span', { class: 'hs-nav-title-line' }, h('span', { class: 'hs-nav-label' }, text(p.title)))),
        iconSize('chevron-down', 'xs', 'hs-nav-chevron'),
      ]),
      h('div', { class: 'hs-nav-children is-open' }, h('div', { class: 'hs-nav-children-inner' }, p.children.map((c, ci) => {
        const href = `${p.route}?atom=${encodeURIComponent(c.id)}`;
        const childActive = active && (query.atom ? query.atom === c.id : ci === 0);
        return h('a', { class: `hs-btn is-ghost is-md hs-nav-row${childActive ? ' is-active' : ''}`, 'data-depth': String(depth + 1), href, title: text(c.title), 'data-help-anchor': c.id, 'aria-current': childActive ? 'page' : undefined }, [
          h('span', { class: 'hs-nav-copy' }, h('span', { class: 'hs-nav-title-line' }, h('span', { class: 'hs-nav-label' }, text(c.title)))),
        ]);
      }))),
    ]);
  }
  return buildNavRow({ href: p.route, title: p.title, active, depth, iconName: p.icon ?? moduleIcon ?? 'file' });
}

function buildNavModule(m, { activeRoute, query }) {
  const pages = m.pages.filter((p) => !p.hidden);
  if (pages.length === 1 && !pages[0].children?.length && pages[0].title === m.title) {
    return [buildNavRow({ href: pages[0].route, title: pages[0].title, active: activeRoute === pages[0].route, depth: 0, iconName: pages[0].icon ?? m.icon ?? 'file' })];
  }
  const groupActive = pages.some((p) => p.route === activeRoute);
  const open = groupActive || !m.collapsed;
  return [h('div', { class: 'hs-nav-group' }, [
    h('button', { type: 'button', class: `hs-btn is-ghost is-md hs-nav-row is-group${groupActive ? ' is-active' : ''}`, 'data-depth': '0', 'aria-expanded': open ? 'true' : 'false', title: text(m.title), 'data-nav-group': '1', 'data-nav-group-key': `mod:${m.id}` }, [
      icon(m.icon ?? 'folder', 'hs-nav-icon'),
      h('span', { class: 'hs-nav-copy' }, h('span', { class: 'hs-nav-title-line' }, h('span', { class: 'hs-nav-label' }, text(m.title)))),
      iconSize('chevron-down', 'xs', `hs-nav-chevron${open ? '' : ' is-closed'}`),
    ]),
    h('div', { class: `hs-nav-children${open ? ' is-open' : ''}` }, h('div', { class: 'hs-nav-children-inner' }, pages.map((p) => renderNavPage(p, 1, { activeRoute, query, moduleIcon: m.icon })))),
  ])];
}

function buildNavSections(currentProject, activeRoute, query) {
  if (!currentProject) return null;
  return SECTIONS.filter((s) => currentProject.sections.includes(s) && currentProject.modules.some((m) => m.section === s)).map((s) => {
    const mods = currentProject.modules.filter((m) => m.section === s && m.pages.some((p) => !p.hidden));
    if (!mods.length) return null;
    return h('section', { class: 'hs-nav-section', 'data-section': s }, [
      h('p', { class: 'hs-nav-section-label' }, text(SECTION_LABEL[s] ?? s)),
      ...mods.flatMap((m) => buildNavModule(m, { activeRoute, query })),
    ]);
  });
}

function buildAccountBar(session, settings) {
  const userLabel = session ? (session.user.name || session.user.username || '账号') : '登录';
  const settingsEntry = buildSettingsMenuBlock(settings);
  const accountMenuItems = session
    ? [
        ...(settingsEntry ? [settingsEntry] : []),
        h('form', { method: 'post', action: '/logout', class: 'hs-menu-form' }, [
          h('input', { type: 'hidden', name: '_csrf', value: session.csrf }),
          h('button', { type: 'submit', class: 'menu__item hs-menu-item', role: 'menuitem', tabindex: '-1' }, [iconSize('external-link', 'xs'), h('span', { class: 'hs-menu-item-label' }, '退出登录')]),
        ]),
      ]
    : [
        h('a', { class: 'menu__item hs-menu-item', href: '/login', role: 'menuitem', tabindex: '-1' }, [iconSize('user', 'xs'), h('span', { class: 'hs-menu-item-label' }, '登录')]),
      ];
  return h('div', { class: 'hs-rail-foot hs-account-bar' }, [
    h('button', {
      type: 'button',
      class: 'hs-btn is-ghost is-md hs-account-trigger',
      'aria-label': session ? `账号：${userLabel}` : '登录驾驶舱',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'aria-controls': 'shell-account-menu',
      'data-popover-trigger': 'shell-account-menu',
    }, [
      h('span', { class: 'hs-account-avatar', 'aria-hidden': 'true' }, session ? text(userLabel.slice(0, 1)) : iconSize('user', 'sm')),
      h('span', { class: 'hs-nav-label' }, text(userLabel)),
      iconSize('chevron-down', 'xs', 'hs-project-chevron'),
    ]),
    h('div', {
      class: 'menu hs-menu-content',
      id: 'shell-account-menu',
      role: 'menu',
      'aria-label': '账号',
      'data-placement': 'top-start',
      hidden: true,
    }, accountMenuItems),
  ]);
}

function buildTabNav({ currentProject, currentPage, currentHref, title, currentIcon }) {
  const currentTitle = title ?? (currentPage ? currentPage.title : '控制台');
  const allPages = currentProject ? currentProject.modules.flatMap((m) => m.pages.filter((p) => !p.hidden)) : [];
  const pinnedPage = allPages.find((p) => p.route === '/' || /\/projects$/.test(p.route)) || currentPage;
  const pinnedHref = pinnedPage ? pinnedPage.route : currentHref;
  const pinnedTitle = pinnedPage ? `${pinnedPage.title}（固定，不可关闭）` : '首页（固定，不可关闭）';
  return h('div', { class: 'hs-row hs-tabbar' }, [
    h('nav', {
      class: 'hs-tabstrip',
      'aria-label': '已打开的页面',
      'data-tab-store': currentProject?.id ?? 'default',
      'data-tab-pinned-href': pinnedHref,
      'data-tab-pinned-title': pinnedTitle,
      'data-tab-pinned-icon': `#icon-${ICON_ALIAS[pinnedPage?.icon] || pinnedPage?.icon || 'home'}`,
    }, [
      h('div', { class: 'hs-tab is-active', title: currentTitle }, [
        h('a', { class: 'hs-tab-main', href: currentHref, 'aria-current': 'page' }, [
          iconSize(currentIcon, 'sm'),
          h('span', { class: 'hs-tab-name' }, text(currentTitle)),
        ]),
      ]),
    ]),
    h('button', { type: 'button', class: 'hs-btn is-ghost is-sm is-icon-only hs-tab-close-all', title: '关闭全部标签', 'aria-label': '关闭全部标签', 'data-tab-close-all': '1' }, iconSize('close', 'sm')),
  ]);
}

function buildFlashBox(flash) {
  if (!flash || !(flash.message || flash.error)) return null;
  return renderComponent('alert', {
    props: {
      tone: flash.error ? 'danger' : 'success',
      title: flash.error ? '操作未完成' : '操作成功',
      children: flash.error || flash.message,
      className: 'app-flash',
    },
  });
}

function buildShellRoot({ shellKind, projectId, profileName, version, rail, tabNav, content, topbarNodes, detailNodes, footerNodes, flashBox, settingsDialog }) {
  return h('div', {
    class: 'app-shell hs-shell',
    'data-profile': profileName ?? 'dev',
    'data-shell': shellKind,
    'data-project': projectId ?? undefined,
    style: `${CONSOLE_SHELL_CONSTANTS.cssVars.railWidth}: var(${CONSOLE_SHELL_CONSTANTS.cssVars.railBootstrapWidth}, ${CONSOLE_SHELL_CONSTANTS.railWidthExpanded}); --hs-c-shell-content-bottom: 34px;`,
  }, [
    h('a', { class: 'hs-skip', href: '#hs-main' }, '跳到主内容'),
    h('div', { class: 'hs-body' }, [
      h('div', { class: 'hs-rail-space', 'aria-hidden': 'true' }),
      rail,
      h('div', { class: 'hs-main-col' }, [
        buildTopbar(topbarNodes),
        h('div', { class: 'hs-tabs hs-panel' }, tabNav),
        buildMainCenter(flashBox, content),
        buildBottomWrap(footerNodes, version),
      ]),
      buildDetailPanel(detailNodes),
    ]),
    h('div', {
      class: 'hs-drawer',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '导航抽屉',
      'data-open': 'false',
      hidden: true,
    }, [
      h('div', { class: 'hs-drawer-backdrop', 'data-shell-action': 'drawer-close', 'aria-hidden': 'true' }),
      h('div', { class: 'hs-drawer-panel hs-panel' }),
    ]),
    settingsDialog,
  ]);
}

function buildTopbar(topbarNodes) {
  return h('div', { class: 'hs-topbar-band hs-panel' }, [
    h('div', { class: 'hs-row hs-topbar' }, [
      h('div', { class: 'hs-topbar-lead' }, [
        h('div', { class: 'hs-topbar-window-controls', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button',
          class: 'hs-btn is-ghost is-md is-icon-only hs-topbar-toggle',
          title: '收起侧栏',
          'aria-label': '收起侧栏',
          'aria-expanded': 'true',
          'aria-controls': 'hs-rail',
          'data-shell-action': 'rail-toggle',
        }, iconSize('panel-left', 'md')),
      ]),
      h('div', { class: 'hs-top-center', 'data-shell-insert': 'top-actions' }, [
        h('span', { 'data-action-id': 'theme' }, h('button', {
          type: 'button',
          title: '深浅色',
          'aria-label': '深浅色',
          class: 'hs-btn is-ghost is-sm',
          'data-shell-action': 'theme-toggle',
        }, [iconSize('sun', 'sm'), h('span', { class: 'label' }, '深浅色')])),
      ]),
      h('div', { class: 'hs-topbar-actions', 'data-shell-insert': 'topbar-actions' }, topbarNodes),
    ]),
  ]);
}

function buildMainCenter(flashBox, content) {
  return h('main', { class: 'hs-center hs-panel', id: 'hs-main', tabindex: '-1', 'data-slot': 'main' }, [
    h('div', { class: 'hs-toolbar-float', 'data-shell-insert': 'canvas-toolbar', hidden: true }),
    h('div', { class: 'hs-view-toggle', 'data-shell-insert': 'view-toggle', hidden: true }),
    h('div', { class: 'hs-canvas' }, [flashBox, content]),
  ]);
}

function buildBottomWrap(footerNodes, version) {
  return h('div', { class: 'hs-bottom-wrap hs-panel' }, [
    h('div', { class: 'hs-row hs-status', 'aria-label': '底栏' }, [
      h('span', { class: 'hs-status-item is-default' }, ['存储', h('b', { class: 'hs-status-value' }, '本地')]),
      h('span', { class: 'hs-status-item is-default' }, [h('span', { class: 'hs-status-sep', 'aria-hidden': 'true' }, '·'), '版本', h('b', { class: 'hs-status-value' }, text(version))]),
      ...footerNodes,
    ]),
  ]);
}

function buildDetailPanel(detailNodes) {
  return h('div', {
    class: 'hs-right', 'data-shell-insert': 'right-overlay',
    'data-open': detailNodes.length ? 'true' : 'false',
    ...(detailNodes.length ? {} : { hidden: true }),
  }, detailNodes);
}

export function renderConsoleShell({ mounted, currentProject, currentPage, title, session, settings = null, profileName, flash, pageModel, layout, query = {}, defaultShell = 'console', defaultTheme = 'standard', version = '0.1.0' }) {
  const shellKind = layout?.shellKind || currentProject?.shell || defaultShell;
  const theme = layout?.theme || currentProject?.theme || defaultTheme;
  const activeRoute = currentPage ? currentPage.route : '';
  const currentHref = projectHref(currentProject || {});
  const slots = validatePageSlots(pageModel);
  const content = buildPageContent(pageModel, slots);
  const detailNodes = slots['detail-panel'] || [];
  const topbarNodes = slots.topbar || [];
  const footerNodes = slots.footer || [];
  const rail = h('aside', { id: 'hs-rail', class: 'hs-rail hs-panel', 'data-collapsed': 'false' }, [
    buildProjectSwitch(mounted, currentProject, defaultShell, title),
    h('div', { class: 'hs-rail-scroll' }, [
      h('nav', { class: 'hs-nav', 'aria-label': '主导航' }, buildNavSections(currentProject, activeRoute, query)),
    ]),
    buildAccountBar(session, settings),
  ]);
  const currentIcon = currentPage?.icon ?? 'home';
  const tabNav = buildTabNav({ currentProject, currentPage, currentHref, title, currentIcon });
  const flashBox = buildFlashBox(flash);
  const settingsDialog = buildSettingsDialog(settings);
  return buildShellRoot({ shellKind, projectId: currentProject?.id, theme, profileName, version, rail, tabNav, content, topbarNodes, detailNodes, footerNodes, flashBox, settingsDialog });
}

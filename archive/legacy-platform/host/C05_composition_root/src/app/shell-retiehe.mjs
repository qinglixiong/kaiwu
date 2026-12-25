// C05 壳适配器 · retiehe（shellKind=retiehe）：按 A10 槽位契约把页面模型渲染为 rt-* 布局。
// 槽位能力唯一源＝A10 shells/retiehe/capabilities.json；外观唯一源＝shells/retiehe/look.css（本文件只产结构 VNode）。
// 不支持/降级槽位一律按能力声明显式处理：provided 渲染、degraded 嵌入目标槽、unsupported 直接抛壳契约错误，不静默丢内容。
import { h } from '#a01';
import { ShellContractError } from './shell-errors.mjs';
import { SECTIONS } from './discover.mjs';
import { buildSettingsMenuBlock, buildSettingsDialog } from './settings-center.mjs';

const text = (v) => (v === undefined || v === null || v === false ? '' : String(v));
const SHELL_OWNED = Object.freeze(['project-switcher', 'brand', 'primary-nav', 'tabs', 'user-menu', 'main']);
const INLINE_DEGRADED = Object.freeze({ 'page-header': 'main' });
const INJECTABLE_PROVIDED = Object.freeze(['topbar', 'overlay']);
const SECTION_LABEL = Object.freeze({ business: '业务', manage: '后台管理' });

const projectHref = (p) => (p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : (p.defaultRoute || `/${p.id}`)));
const ICON_ALIAS = Object.freeze({ dashboard: 'grid', 'layout-grid': 'grid', 'file-text': 'file', 'settings-2': 'settings', house: 'home' });
const iconName = (name) => ICON_ALIAS[name] || name || 'file';
const icon = (name) => h('svg', { class: 'rt-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: `#icon-${iconName(name)}` }));

function assertPageSlots(pageModel, caps) {
  const slots = pageModel.slots || {};
  for (const sid of Object.keys(slots)) {
    if (SHELL_OWNED.includes(sid)) throw new ShellContractError(`槽位 ${sid} 由 retiehe 壳自有，页面不得注入`);
    const cap = caps[sid];
    if (!cap) throw new ShellContractError(`retiehe 适配器不认识槽位：${sid}`);
    if (cap.state === 'unsupported') throw new ShellContractError(`壳 retiehe 不支持槽位 ${sid}（未声明降级）`);
    if (cap.state === 'degraded' && cap.degradation?.target !== INLINE_DEGRADED[sid]) throw new ShellContractError(`retiehe 适配器未实现槽位 ${sid} 的降级目标 ${cap.degradation?.target}`);
    if (cap.state === 'provided' && !INJECTABLE_PROVIDED.includes(sid)) throw new ShellContractError(`retiehe 适配器尚未实现页面注入槽位：${sid}`);
  }
  for (const sid of pageModel.requiredSlots || []) {
    const cap = caps[sid];
    if (!cap || cap.state === 'unsupported') throw new ShellContractError(`壳 retiehe 不支持页面所需槽位 ${sid}（未声明降级）`);
  }
}

function buildFnItem(module, browsedId, currentPath) {
  const active = module.id === browsedId;
  const href = `${currentPath}?rt-fn=${encodeURIComponent(module.id)}&rt-seg=l2`;
  return h('a', {
    class: `rt-fn-item${active ? ' is-active' : ''}`,
    href,
    'data-rt-fn': module.id,
  }, [icon(module.icon || 'folder-open'), h('span', { class: 'rt-fn-label' }, text(module.title))]);
}

function buildModPane(browsed, activeRoute) {
  const pages = (browsed?.pages || []).filter((p) => !p.hidden);
  if (!pages.length) return h('div', { class: 'rt-nav-mod', 'data-rt-pane': 'mod' });
  const items = pages.map((p) => {
    const active = activeRoute === p.route || (p.route !== '/' && activeRoute.startsWith(`${p.route}/`));
    return h('li', {}, h('a', {
      class: `rt-mod-item${active ? ' is-active' : ''}`,
      href: p.route,
      'aria-current': active ? 'page' : undefined,
    }, [icon(p.icon || browsed.icon || 'file'), h('span', { class: 'rt-mod-label' }, text(p.title))]));
  });
  return h('div', { class: 'rt-nav-mod', 'data-rt-pane': 'mod' }, h('ul', { class: 'rt-mod-list' }, items));
}

function buildNav(currentProject, browsedId, activeRoute, currentPath) {
  const modules = (currentProject?.modules || []).filter((m) => (m.pages || []).some((p) => !p.hidden));
  if (!modules.length) {
    return h('nav', { class: 'rt-nav', 'aria-label': '主导航', 'data-slot': 'primary-nav' }, [
      h('div', { class: 'rt-nav-fn', 'data-rt-pane': 'fn' }),
      buildModPane(null, activeRoute),
    ]);
  }
  const sections = SECTIONS.filter((s) => modules.some((m) => m.section === s));
  const fnSections = sections.map((section) => {
    const mods = modules.filter((m) => m.section === section);
    return h('section', { class: 'rt-nav-section', 'data-section': section }, [
      h('p', { class: 'rt-nav-group-label' }, text(SECTION_LABEL[section] ?? section)),
      ...mods.map((m) => buildFnItem(m, browsedId, currentPath)),
    ]);
  });
  const browsed = modules.find((m) => m.id === browsedId) || null;
  return h('nav', { class: 'rt-nav', 'aria-label': '主导航', 'data-slot': 'primary-nav' }, [
    h('div', { class: 'rt-nav-fn', 'data-rt-pane': 'fn' }, fnSections),
    buildModPane(browsed, activeRoute),
  ]);
}

function buildProjectSwitch(mounted, currentProject, defaultShell) {
  const items = (mounted || []).map((p) => {
    const active = currentProject && p.id === currentProject.id;
    return h('a', {
      class: `menu__item rt-project-item${active ? ' is-active' : ''}`,
      href: projectHref(p),
      role: 'menuitem',
      tabindex: '-1',
      'data-project': p.id,
      'data-shell': p.shell || defaultShell,
      'aria-current': active ? 'page' : undefined,
    }, text(p.title));
  });
  return h('div', { class: 'rt-project-switch', 'data-slot': 'project-switcher' }, [
    h('button', {
      type: 'button',
      class: 'rt-project-switch-trigger',
      'aria-label': '切换项目',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'aria-controls': 'rt-project-menu',
      'data-popover-trigger': 'rt-project-menu',
    }, text(currentProject?.title || '切换项目')),
    h('div', {
      class: 'menu rt-project-menu',
      id: 'rt-project-menu',
      role: 'menu',
      'aria-label': '切换项目',
      'data-placement': 'bottom-start',
      hidden: true,
    }, items),
  ]);
}

function accountNode(session, settings) {
  if (!session) return h('a', { class: 'menu__item rt-user-action', href: '/login', role: 'menuitem', tabindex: '-1' }, '去登录');
  const entry = buildSettingsMenuBlock(settings);
  const logout = h('form', { method: 'post', action: '/logout', class: 'rt-user-form' }, [
    h('input', { type: 'hidden', name: '_csrf', value: session.csrf }),
    h('button', { type: 'submit', class: 'menu__item rt-user-action', role: 'menuitem', tabindex: '-1' }, '退出登录'),
  ]);
  return entry ? [entry, logout] : logout;
}

function buildUserMenu(session, settings) {
  const userLabel = session ? (session.user.name || session.user.username || '账号') : '未登录';
  return h('div', { class: 'rt-user', 'data-slot': 'user-menu' }, [
    h('button', {
      type: 'button',
      class: 'rt-user-trigger',
      'aria-label': `账号：${userLabel}`,
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'aria-controls': 'rt-user-menu',
      'data-popover-trigger': 'rt-user-menu',
    }, text(userLabel)),
    h('div', {
      class: 'menu rt-user-menu',
      id: 'rt-user-menu',
      role: 'menu',
      'aria-label': '账号',
      'data-placement': 'bottom-end',
      hidden: true,
    }, accountNode(session, settings)),
  ]);
}

/* 窄屏底部 Tab：按原版 buildBottomTabs 复刻——图标 + 文字、四等分、功能/模块归位到当前打开功能、我的直接打开设置中心（未登录去登录）。 */
function buildTabbar(session, openedId, seg) {
  const fn = encodeURIComponent(openedId || '');
  const tabSeg = { fn: 'l1', mod: 'l2', view: 'l3' };
  const tab = (id, label, iconName, href) => h('a', {
    class: `rt-tab${tabSeg[id] === seg ? ' is-active' : ''}`,
    'data-rt-tab': id,
    href,
    'aria-current': tabSeg[id] === seg ? 'page' : undefined,
  }, [icon(iconName), h('span', { class: 'rt-tab-label' }, label)]);
  const me = session
    ? h('button', { type: 'button', class: 'rt-tab', 'data-rt-tab': 'me', 'data-settings-action': 'open', 'aria-haspopup': 'dialog', 'aria-controls': 'settings-dialog' }, [icon('user'), h('span', { class: 'rt-tab-label' }, '我的')])
    : h('a', { class: 'rt-tab', 'data-rt-tab': 'me', href: '/login' }, [icon('user'), h('span', { class: 'rt-tab-label' }, '我的')]);
  return h('nav', { class: 'rt-tabbar', 'aria-label': '移动端导航' }, [
    tab('fn', '功能', 'layers', `?rt-seg=l1&rt-fn=${fn}`),
    tab('mod', '模块', 'list', `?rt-seg=l2&rt-fn=${fn}`),
    tab('view', '界面', 'panel-right', '?rt-seg=l3'),
    me,
  ]);
}

function buildMainNodes({ pageModel, slots, flash, title }) {
  const pageNodes = Array.isArray(pageModel.content) ? pageModel.content : [pageModel.content];
  const flashBox = flash && (flash.message || flash.error)
    ? h('div', { class: `rt-alert${flash.error ? ' is-danger' : ''}`, role: 'status' }, text(flash.error || flash.message))
    : null;
  const headerActions = [...(pageModel.actions || []), ...(slots['page-header'] || [])];
  const header = h('header', { class: 'rt-page-head', 'data-slot': 'page-header' }, [
    h('div', { class: 'rt-page-titles' }, [
      h('h1', { class: 'rt-page-title' }, text(pageModel.title || title || '')),
      pageModel.description ? h('p', { class: 'rt-page-desc' }, text(pageModel.description)) : null,
    ]),
    headerActions.length ? h('div', { class: 'rt-page-actions' }, headerActions) : null,
  ]);
  return [flashBox, header, h('div', { class: 'rt-page-body' }, pageNodes)];
}

export function renderRetiehePageFragment({ pageModel, layout, flash, title, currentProject, currentPage, query = {} }) {
  const slots = pageModel.slots || {};
  assertPageSlots(pageModel, layout?.capabilities?.slots || {});
  const activeRoute = currentPage ? currentPage.route : '';
  const modules = currentProject?.modules || [];
  const openedId = (modules.find((m) => (m.pages || []).some((p) => p.route === activeRoute))?.id) || modules[0]?.id;
  const browsedId = query['rt-fn'] && modules.some((m) => m.id === query['rt-fn']) ? query['rt-fn'] : openedId;
  return {
    main: buildMainNodes({ pageModel, slots, flash, title }),
    overlay: slots.overlay || [],
    fallback: Boolean((slots.topbar || []).length),
    navigation: { moduleId: browsedId || null },
  };
}

export function renderRetieheShell({ mounted = [], currentProject, currentPage, title, session, settings = null, profileName, flash, pageModel, layout, query = {}, defaultShell = 'console', defaultTheme = 'standard', version = '0.1.0' }) {
  if (!pageModel || typeof pageModel !== 'object' || !pageModel.content) throw new ShellContractError('renderRetieheShell 需要页面模型（pageModel.content）');
  const shellKind = layout?.shellKind || currentProject?.shell || 'retiehe';
  const slots = pageModel.slots || {};
  assertPageSlots(pageModel, layout?.capabilities?.slots || {});
  const activeRoute = currentPage ? currentPage.route : '';
  const currentHref = currentProject ? projectHref(currentProject) : '#';
  const currentPath = currentPage?.route ?? currentHref;
  const modules = currentProject?.modules || [];
  const openedId = (modules.find((m) => (m.pages || []).some((p) => p.route === activeRoute))?.id) || modules[0]?.id;
  const browsedId = query['rt-fn'] && modules.some((m) => m.id === query['rt-fn'])
    ? query['rt-fn']
    : openedId;
  // 窄屏底部 Tab 分段：l1 功能列 / l2 模块列 / l3 主内容（宽屏三栏同时可见，data-seg 不影响布局）
  const seg = query['rt-seg'] === 'l2' ? 'l2' : (query['rt-seg'] === 'l3' ? 'l3' : 'l1');
  const brandName = currentProject ? '开物' : (title || '开物');
  const topbar = h('header', { class: 'rt-topbar', 'data-slot': 'topbar' }, [
    h('a', { class: 'rt-brand', 'data-slot': 'brand', href: currentHref }, [icon('home'), h('span', { class: 'rt-brand-name' }, text(brandName))]),
    buildProjectSwitch(mounted, currentProject, defaultShell),
    ...(slots.topbar || []),
    buildUserMenu(session, settings),
    h('button', { type: 'button', class: 'rt-icon-btn', 'data-shell-action': 'theme-toggle', 'aria-label': '深浅色' }, [icon('sun')]),
  ]);
  const main = h('main', { class: 'rt-main', id: 'rt-main', tabindex: '-1', 'data-slot': 'main' }, buildMainNodes({ pageModel, slots, flash, title }));
  const overlay = h('div', { class: 'rt-overlay', 'data-slot': 'overlay' }, slots.overlay || []);
  return h('div', {
    class: 'rt-shell',
    'data-shell': shellKind,
    'data-project': currentProject?.id ?? undefined,
    'data-seg': seg,
    'data-profile': profileName ?? 'dev',
    'data-contract-version': layout?.contractVersion || undefined,
    'data-ui-version': version,
  }, [
    h('a', { class: 'rt-skip', href: '#rt-main' }, '跳到主内容'),
    topbar,
    h('div', { class: 'rt-body' }, [buildNav(currentProject, browsedId, activeRoute, currentPath), main, overlay]),
    buildTabbar(session, openedId, seg),
    buildSettingsDialog(settings),
  ]);
}

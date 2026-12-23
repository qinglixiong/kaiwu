// C05 壳适配器 · cool-admin（shellKind=cooladmin）：按 A10 槽位契约把页面模型渲染为 ca-* 布局。
// 槽位能力唯一源＝A10 shells/cooladmin/capabilities.json；外观唯一源＝shells/cooladmin/look.css（本文件只产结构 VNode）。
// 不支持/降级槽位一律按能力声明显式处理：provided 渲染、degraded 嵌入目标槽、unsupported 直接抛壳契约错误，不静默丢内容。
import { h, Button } from '#a01';
import { ShellContractError } from './shell-errors.mjs';
import { buildSettingsMenuBlock, buildSettingsDialog } from './settings-center.mjs';

const text = (v) => (v === undefined || v === null || v === false ? '' : String(v));
const SHELL_OWNED = Object.freeze(['project-switcher', 'brand', 'primary-nav', 'tabs', 'user-menu', 'main']);
const INLINE_DEGRADED = Object.freeze({ 'page-header': 'main' });
const INJECTABLE_PROVIDED = Object.freeze(['topbar', 'overlay']);

const projectHref = (p) => (p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : (p.defaultRoute || `/${p.id}`)));
const iconName = (alias) => ({ 'layout-grid': 'grid', 'file-text': 'file', 'settings-2': 'settings', 'folder-open': 'folder-open' }[alias] || alias || 'file');
const icon = (name, size = 'sm') => h('svg', { class: 'ca-icon', viewBox: '0 0 24 24', 'data-size': size, 'aria-hidden': 'true' }, h('use', { href: `#icon-${iconName(name)}` }));

function assertPageSlots(slots, caps) {
  for (const sid of Object.keys(slots)) {
    if (SHELL_OWNED.includes(sid)) throw new ShellContractError(`槽位 ${sid} 由 cooladmin 壳自有，页面不得注入`);
    const cap = caps[sid];
    if (!cap) throw new ShellContractError(`cooladmin 适配器不认识槽位：${sid}`);
    if (cap.state === 'unsupported') throw new ShellContractError(`壳 cooladmin 不支持槽位 ${sid}（未声明降级）`);
    if (cap.state === 'degraded' && cap.degradation?.target !== INLINE_DEGRADED[sid]) throw new ShellContractError(`cooladmin 适配器未实现槽位 ${sid} 的降级目标 ${cap.degradation?.target}`);
    if (cap.state === 'provided' && !INJECTABLE_PROVIDED.includes(sid)) throw new ShellContractError(`cooladmin 适配器尚未实现页面注入槽位：${sid}`);
  }
}

function buildNav(currentProject, activeRoute) {
  const out = [];
  for (const m of currentProject?.modules || []) {
    const pages = (m.pages || []).filter((p) => !p.hidden);
    if (!pages.length) continue;
    out.push(h('li', { class: 'ca-slider__item ca-slider__item--group' }, [icon(m.icon || 'folder'), h('span', { class: 'ca-slider__label' }, text(m.title))]));
    for (const p of pages) {
      const active = activeRoute === p.route || (p.route !== '/' && activeRoute.startsWith(`${p.route}/`));
      out.push(h('li', {}, h('a', {
        class: `ca-slider__item ca-slider__item--sub${active ? ' is-active' : ''}`,
        href: p.route,
        'aria-current': active ? 'page' : undefined,
        title: text(p.title),
      }, [icon(p.icon || m.icon || 'file'), h('span', { class: 'ca-slider__label' }, text(p.title))])));
    }
  }
  return out;
}

function buildProjectMenu(mounted, currentProject, defaultShell) {
  const items = (mounted || []).map((p) => {
    const active = currentProject && p.id === currentProject.id;
    return h('a', {
      class: `menu__item ca-project-switch__item${active ? ' is-active' : ''}`,
      href: projectHref(p),
      role: 'menuitem',
      tabindex: '-1',
      'aria-current': active ? 'page' : undefined,
      'data-project': p.id,
      'data-runtime': p.runtime ?? 'host',
      'data-shell': p.shell || defaultShell,
    }, text(p.title));
  });
  return h('div', { class: 'ca-project-switch', 'data-slot': 'project-switcher' }, [
    h('button', {
      type: 'button',
      class: 'ca-project-switch__trigger',
      'aria-label': '切换项目',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'aria-controls': 'ca-project-menu',
      'data-popover-trigger': 'ca-project-menu',
    }, [icon('grid'), h('span', null, '切换项目')]),
    h('div', {
      class: 'menu ca-project-switch__menu',
      id: 'ca-project-menu',
      role: 'menu',
      'aria-label': '切换项目',
      'data-placement': 'bottom-end',
      hidden: true,
    }, items),
  ]);
}

function buildMainNodes({ pageModel, slots, flash, title }) {
  const pageNodes = Array.isArray(pageModel.content) ? pageModel.content : [pageModel.content];
  const flashBox = flash && (flash.message || flash.error)
    ? h('div', { class: `ca-alert${flash.error ? ' is-danger' : ''}`, role: 'status' }, text(flash.error || flash.message))
    : null;
  const headerActions = [...(pageModel.actions || []), ...(slots['page-header'] || [])];
  const header = h('header', { class: 'ca-page-head', 'data-slot': 'page-header' }, [
    h('div', { class: 'ca-page-titles' }, [
      h('h1', { class: 'ca-page-title' }, text(pageModel.title || title || '')),
      pageModel.description ? h('p', { class: 'ca-page-desc' }, text(pageModel.description)) : null,
    ]),
    headerActions.length ? h('div', { class: 'ca-page-actions' }, headerActions) : null,
  ]);
  return [flashBox, header, h('div', { class: 'ca-page-body' }, pageNodes)];
}

function buildUserMenu(session, settings) {
  const userLabel = session ? (session.user.name || session.user.username || '账号') : '未登录';
  const entry = session ? buildSettingsMenuBlock(settings) : null;
  const logout = session
    ? h('form', { method: 'post', action: '/logout', class: 'ca-topbar__user-form' }, [
        h('input', { type: 'hidden', name: '_csrf', value: session.csrf }),
        Button({ variant: 'text', tone: 'brand', size: 'sm', type: 'submit' }, '退出登录'),
      ])
    : h('a', { class: 'ca-topbar__user-link', href: '/login' }, '去登录');
  const menuItems = entry ? [entry, logout] : logout;
  return h('div', { class: 'ca-topbar__user', 'data-slot': 'user-menu' }, [
    h('button', {
      type: 'button',
      class: 'ca-topbar__user-trigger',
      'aria-label': `账号：${userLabel}`,
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      'aria-controls': 'ca-user-menu',
      'data-popover-trigger': 'ca-user-menu',
    }, [
      h('span', null, text(userLabel)),
      h('span', { class: 'ca-topbar__avatar', 'aria-hidden': 'true' }, icon('user')),
    ]),
    h('div', {
      class: 'menu ca-topbar__user-menu',
      id: 'ca-user-menu',
      role: 'menu',
      'aria-label': '账号',
      'data-placement': 'bottom-end',
      hidden: true,
    }, menuItems),
  ]);
}

function buildTopbar({ mounted, currentProject, slots, session, settings, title, defaultShell }) {
  return h('header', { class: 'ca-topbar', 'data-slot': 'topbar' }, [
    Button({ variant: 'text', tone: 'brand', size: 'sm', icon: 'panel-left', 'aria-label': '折叠侧栏', title: '折叠侧栏', 'data-shell-action': 'rail-toggle' }),
    h('div', { class: 'ca-topbar__crumb' }, text(title)),
    h('div', { class: 'ca-topbar__flex' }),
    ...(slots.topbar || []),
    h('div', { class: 'ca-topbar__tools' }, [
      buildProjectMenu(mounted, currentProject, defaultShell),
      Button({ variant: 'text', tone: 'brand', size: 'sm', icon: 'sun', 'aria-label': '深浅色', title: '深浅色', 'data-shell-action': 'theme-toggle' }),
    ]),
    buildUserMenu(session, settings),
  ]);
}

function buildProcessBar(currentTitle, currentHref) {
  const op = (iconNameValue, label, dataOp) => Button({ variant: 'text', tone: 'brand', size: 'sm', icon: iconNameValue, 'aria-label': label, title: label, 'data-op': dataOp });
  return h('div', { class: 'ca-process', 'data-slot': 'tabs' }, [
    h('div', { class: 'ca-process__op' }, [op('chevron-left', '返回', 'back'), op('refresh', '刷新', 'refresh'), op('home', '首页', 'home')]),
    h('div', { class: 'ca-process__container' }, h('div', { class: 'ca-process__scroller', role: 'tablist', 'aria-label': '已打开的页面' }, [
      h('a', { class: 'ca-process__item is-active', href: currentHref, role: 'tab', 'aria-selected': 'true', 'aria-current': 'page' }, [h('span', null, text(currentTitle))]),
    ])),
    h('div', { class: 'ca-process__op' }, [op('maximize', '全屏', 'full')]),
  ]);
}

export function renderCooladminPageFragment({ pageModel, layout, flash, title }) {
  const slots = pageModel.slots || {};
  assertPageSlots(slots, layout?.capabilities?.slots || {});
  return {
    main: buildMainNodes({ pageModel, slots, flash, title }),
    overlay: slots.overlay || [],
    fallback: Boolean((slots.topbar || []).length),
  };
}

export function renderCooladminShell({ mounted = [], currentProject, currentPage, title, session, settings = null, profileName, flash, pageModel, layout, query = {}, defaultShell = 'console', defaultTheme = 'standard', version = '0.1.0' }) {
  if (!pageModel || typeof pageModel !== 'object' || !pageModel.content) throw new ShellContractError('renderCooladminShell 需要页面模型（pageModel.content）');
  const shellKind = layout?.shellKind || currentProject?.shell || defaultShell;
  const theme = layout?.theme || currentProject?.theme || defaultTheme;
  const slots = pageModel.slots || {};
  assertPageSlots(slots, layout?.capabilities?.slots || {});
  const activeRoute = currentPage ? currentPage.route : '';
  const currentHref = projectHref(currentProject || {});
  const currentTitle = title ?? pageModel.title ?? currentPage?.title ?? '首页';
  const mainNodes = buildMainNodes({ pageModel, slots, flash, title });

  return h('div', {
    class: 'ca-layout',
    'data-fold': 'false',
    'data-full': 'false',
    'data-profile': profileName ?? 'dev',
    'data-shell': shellKind,
    'data-project': currentProject?.id ?? undefined,
    'data-contract-version': layout?.contractVersion || undefined,
    'data-ui-version': version,
  }, [
    h('a', { class: 'ca-skip', href: '#ca-main' }, '跳到主内容'),
    h('div', { class: 'ca-layout__left' }, h('aside', { class: 'ca-slider' }, [
      h('div', { class: 'ca-slider__logo', 'data-slot': 'brand' }, [h('img', { src: '/logo.png', alt: '' }), h('span', null, 'COOL-ADMIN')]),
      h('div', { class: 'ca-slider__search' }, h('input', { placeholder: '搜索关键字', id: 'menuSearch', 'aria-label': '搜索菜单' })),
      h('nav', { class: 'ca-slider__container', 'aria-label': '主导航', 'data-slot': 'primary-nav' }, h('ul', { class: 'ca-slider__menu' }, buildNav(currentProject, activeRoute))),
    ])),
    h('div', { class: 'ca-layout__right' }, [
      buildTopbar({ mounted, currentProject, slots, session, settings, title: currentTitle, defaultShell }),
      buildProcessBar(currentTitle, currentHref),
      h('main', { class: 'ca-views', id: 'ca-main', tabindex: '-1', 'data-slot': 'main' }, mainNodes),
    ]),
    h('div', { class: 'ca-overlay', 'data-slot': 'overlay' }, slots.overlay || []),
    Button({ variant: 'text', tone: 'brand', size: 'sm', icon: 'arrow-up', 'aria-label': '回到顶部', title: '回到顶部', 'data-op': 'top' }),
    buildSettingsDialog(settings),
  ]);
}

// C05 应用宿主 · 应用外壳（五区壳的 SSR 表达：左栏导航 + 顶栏 + 内容 + 账号栏）
// 只认识「挂载后的项目清单」这种形态，不认识任何具体项目名。
import { h, renderComponent } from '#a01';

const text = (value) => (value === undefined || value === null || value === false ? '' : String(value));
import { SECTIONS } from './discover.mjs';

export const SECTION_LABEL = Object.freeze({ business: '前台业务', manage: '后台管理' });

export function icon(name, extraClass = '') {
  return h('svg', { class: `app-icon ${extraClass}`.trim(), viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: `#icon-${name}` }));
}

function pageLink(p, activeRoute) {
  const active = activeRoute === p.route || activeRoute.startsWith(`${p.route}/`);
  return h('a', { class: `app-nav-page${active ? ' is-active' : ''}`, href: p.route, 'aria-current': active ? 'page' : undefined }, [
    icon(p.icon ?? 'file', 'app-icon-sm'),
    h('span', {}, text(p.title)),
  ]);
}

export function renderShell({ mounted, currentProject, currentPage, title, session, profileName, flash, content, defaultShell = 'console', defaultAppearance = 'standard' }) {
  const multi = mounted.length > 1;
  const shellKind = currentProject?.shell || defaultShell;
  const appearance = currentProject?.appearance || defaultAppearance;
  const switcher = multi
    ? h('div', { class: 'app-project-switch', role: 'navigation', 'aria-label': '项目切换' }, mounted.map((p) => {
        const active = currentProject && p.id === currentProject.id;
        const href = p.runtime === 'standalone' && p.entry ? p.entry : (p.defaultPage ? p.defaultPage.route : (p.defaultRoute || `/${p.id}`));
        return h('a', {
          class: `app-project-chip${active ? ' is-active' : ''}`,
          href,
          'aria-current': active ? 'true' : undefined,
          'data-project': p.id,
          'data-runtime': p.runtime ?? 'host',
          'data-shell': p.shell || defaultShell,
          'data-appearance': p.appearance || defaultAppearance,
        }, [icon(p.icon ?? 'folder', 'app-icon-sm'), h('span', {}, text(p.title)), p.runtime === 'standalone' ? h('span', { class: 'app-chip-ext', title: '独立界面（自带登录）' }, '↗') : null]);
      }))
    : null;

  const sections = currentProject
    ? SECTIONS.filter((s) => currentProject.sections.includes(s) && currentProject.modules.some((m) => m.section === s)).map((s) => {
        const mods = currentProject.modules.filter((m) => m.section === s && m.pages.some((p) => !p.hidden));
        if (!mods.length) return null;
        return h('div', { class: 'app-nav-section', 'data-section': s }, [
          currentProject.sections.length > 1 || (currentProject.modules.some((m) => m.section !== s))
            ? h('div', { class: 'app-nav-section-title' }, text(SECTION_LABEL[s]))
            : null,
          ...mods.map((m) => {
            const pages = m.pages.filter((p) => !p.hidden);
            return h('div', { class: 'app-nav-module', 'data-module': m.id }, [
              h('div', { class: 'app-nav-module-title' }, [icon(m.icon ?? 'folder', 'app-icon-sm'), h('span', {}, text(m.title))]),
              h('div', { class: 'app-nav-pages' }, pages.map((p) => pageLink(p, currentPage ? currentPage.route : ''))),
            ]);
          }),
        ]);
      })
    : null;

  const breadcrumb = currentProject
    ? [
        h('span', { class: 'app-crumb' }, text(currentProject.title)),
        currentPage ? h('span', { class: 'app-crumb-sep' }, '›') : null,
        currentPage ? h('span', { class: 'app-crumb' }, text(SECTION_LABEL[currentPage.section] ?? currentPage.section)) : null,
        currentPage ? h('span', { class: 'app-crumb-sep' }, '›') : null,
        currentPage ? h('span', { class: 'app-crumb' }, text(currentPage.moduleId)) : null,
        currentPage ? h('span', { class: 'app-crumb-sep' }, '›') : null,
        currentPage ? h('span', { class: 'app-crumb is-current' }, text(currentPage.title)) : null,
      ]
    : [h('span', { class: 'app-crumb is-current' }, text(title ?? '控制台'))];

  const userBox = session
    ? h('div', { class: 'app-user' }, [
        h('span', { class: 'app-user-name' }, text(session.user.name || session.user.username)),
        renderComponent('badge', { props: { tone: 'neutral', size: 'sm', children: session.role.name || session.role.id } }),
        h('form', { method: 'post', action: '/logout', class: 'app-logout-form' }, [
          h('input', { type: 'hidden', name: '_csrf', value: session.csrf }),
          h('button', { type: 'submit', class: 'hs-btn is-ghost is-sm' }, '退出'),
        ]),
      ])
    : null;

  const flashBox = flash && (flash.message || flash.error)
    ? renderComponent('alert', {
        props: {
          tone: flash.error ? 'danger' : 'success',
          title: flash.error ? '操作未完成' : '操作成功',
          children: flash.error || flash.message,
          className: 'app-flash',
        },
      })
    : null;

  return h('div', { class: 'app-shell', 'data-profile': profileName ?? 'dev', 'data-shell': shellKind, 'data-appearance': appearance }, [
    h('aside', { class: 'app-rail' }, [
      h('div', { class: 'app-brand' }, [
        icon('dashboard', 'app-brand-icon'),
        h('div', { class: 'app-brand-text' }, [
          h('div', { class: 'app-brand-title' }, text(currentProject ? currentProject.title : title ?? '开物')),
          h('div', { class: 'app-brand-sub' }, text(multi ? `${mounted.length} 个项目` : currentProject ? currentProject.description || currentProject.id : '')),
        ]),
      ]),
      switcher,
      sections,
      h('div', { class: 'app-rail-foot' }, [
        h('div', { class: 'app-rail-foot-line' }, [icon('database', 'app-icon-sm'), h('span', {}, '本地文件持久化')]),
        h('div', { class: 'app-rail-foot-line app-muted' }, h('span', {}, text(`装配剖面：${profileName ?? 'dev'}`))),
      ]),
    ]),
    h('div', { class: 'app-main' }, [
      h('header', { class: 'app-topbar' }, [
        h('div', { class: 'app-crumbs', 'aria-label': '位置' }, breadcrumb),
        userBox,
      ]),
      h('main', { class: 'app-content', id: 'main' }, [flashBox, content]),
    ]),
  ]);
}
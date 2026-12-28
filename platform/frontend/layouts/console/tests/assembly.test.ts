import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderConsoleNav, renderConsoleShell, renderConsoleStatuses, renderConsoleTabs, renderConsoleToolbar, renderConsoleTopActions, renderConsoleViewToggle } from '../src/assembly.ts';
import { consoleShellRuntimeScript } from '../src/runtime.ts';

const icon = (name: string, options?: { size?: string; className?: string }): string => `<svg class="kw-icon${options?.className ? ' ' + options.className : ''}" data-size="${options?.size ?? 'md'}"><use href="#icon-${name}"></use></svg>`;

describe('console HTML 装配器（SSR/原生 HTML 宿主）', () => {
  it('导航、标签和底栏都通过图标注入生成标准结构', () => {
    const nav = renderConsoleNav([
      { id: 'nav.home', routeId: 'workbench.home', label: '工作台', iconId: 'home', active: true },
      { id: 'nav.studio', routeId: 'studio.start', label: '创建应用', iconId: 'plus' },
    ], icon);
    assert.match(nav, /kw-btn is-ghost is-md kw-nav-row is-active/);
    assert.match(nav, /aria-current="page"/);
    assert.match(nav, /<use href="#icon-home"><\/use>/);
    const tabs = renderConsoleTabs([{ id: 'local::studio.start', viewId: 'studio.start', title: '创建应用', iconId: 'plus', active: true }], icon);
    assert.match(tabs, /kw-tab-main/);
    assert.match(tabs, /<use href="#icon-plus"><\/use>/);
    assert.match(tabs, /kw-tab-close/);
    const statuses = renderConsoleStatuses([{ level: 'normal', stale: false, iconId: 'sync-done', label: '已同步', detail: '已同步' }], icon);
    assert.match(statuses, /data-level="normal"/);
    assert.match(statuses, /<use href="#icon-sync-done"><\/use>/);
  });

  it('renderConsoleShell 输出单文档五区壳、转义文本并保留页面 HTML', () => {
    const html = renderConsoleShell({
      appTitle: '开物 <Kaiwu>',
      documentTitle: 'Kaiwu',
      workspaceName: 'WS "A"',
      projectCount: 2,
      railTitle: '开物 · 本地',
      accountName: '本地用户',
      accountSubtitle: 'Local',
      accountInitial: '本',
      navItems: [{ id: 'nav.home', routeId: 'workbench.home', label: '工作台', iconId: 'home', active: true }],
      footerNavItems: [],
      pageTitle: '工作台',
      pageHtml: '<div id="page-body">真实页面</div>',
      tabs: [{ id: 'local::workbench.home', viewId: 'workbench.home', title: '工作台', iconId: 'home', active: true }],
      statuses: [{ level: 'normal', stale: false, iconId: 'sync-done', label: '已同步', detail: '已同步' }],
      stylesheets: ['/assets/tokens.css', '/assets/shell.css'],
      spriteHtml: '<svg data-kaiwu-sprite><symbol id="icon-home"></symbol></svg>',
      appCss: '#page{padding:0}',
      boot: { route: 'workbench.home', html: '</script><script>alert(1)</script>' },
      clientScript: 'console.log(1)',
    }, icon);
    assert.equal((html.match(/class="kw-shell"/g) ?? []).length, 1);
    for (const marker of ['class="kw-row kw-topbar"', 'class="kw-rail kw-panel"', 'class="kw-tabs kw-panel"', 'class="kw-center kw-panel"', 'class="kw-bottom-wrap kw-panel"', 'id="overlay" data-region="overlay" hidden', 'id="topbar-lead"', 'kw-tab-close-all', 'kw-account-bar', 'data-kaiwu-sprite', '/assets/shell.css']) {
      assert.ok(html.includes(marker), '缺少标准 Shell 结构：' + marker);
    }
    assert.ok(html.includes('class="kw-shell" id="shell"'), '应用名应落在标准壳结构内');
    assert.ok(html.includes('<meta name="application-name" content="开物 &lt;Kaiwu&gt;">'), '应用名应转义输出');
    assert.ok(html.includes('data-workspace="WS &quot;A&quot;"'), '工作区属性应转义');
    assert.ok(html.includes('<div id="page-body">真实页面</div>'), '页面 HTML 应原样嵌入内容区');
    assert.equal(html.includes('</script><script>alert(1)</script>'), false, 'boot 数据应避免脚本注入');
    assert.ok(html.includes('<title>Kaiwu · 工作台</title>'));
    assert.ok((html.match(/<svg class="kw-icon(?:"| )/g) ?? []).length >= 8, '所有图标都应来自注入的图标渲染器');
    assert.ok(html.indexOf('class="kw-topbar-band kw-panel"') > html.indexOf('class="kw-main-col"'), '顶栏必须住在内容列内（左栏通高）');
    for (const region of ['side', 'header', 'tabstrip', 'content', 'bottom', 'overlay', 'drawer']) {
      assert.equal((html.match(new RegExp(`data-region="${region}"`, 'g')) ?? []).length, 1, `区域容器应带声明同名标识：${region}`);
    }
    assert.ok(html.indexOf('class="kw-rail kw-panel"') < html.indexOf('class="kw-main-col"'), '左栏必须在内容列之前');
    assert.ok(html.indexOf('class="kw-bottom-wrap kw-panel"') > html.indexOf('class="kw-main-col"'), '底栏必须住在内容列内');
  });

  it('缺省标签与主题可覆盖：浅色主题写入 data-theme，页面标签可定制', () => {
    const html = renderConsoleShell({
      appTitle: 'Kaiwu', workspaceName: 'WS', projectCount: 0, railTitle: 'R', accountName: 'U', accountSubtitle: 'S', accountInitial: 'U',
      navItems: [], pageTitle: '空', pageHtml: '',
      tabs: [], statuses: [], stylesheets: [], spriteHtml: '', boot: {}, clientScript: '',
      theme: 'cockpit-dark', labels: { primaryNav: '空间导航', overlay: '信息', closeAllTabs: '全部关闭' },
    }, icon);
    assert.ok(html.includes('data-theme="cockpit-dark"'));
    assert.ok(html.includes('aria-label="空间导航"'));
    assert.ok(html.includes('aria-label="全部关闭"'));
    assert.ok(html.includes('<h2 class="kw-right-title" id="overlay-title">信息</h2>'));
  });

  it('导航分区/分组/子菜单/状态渲染标准类名与交互属性', () => {
    const html = renderConsoleShell({
      appTitle: 'Kaiwu', workspaceName: 'WS', projectCount: 1, railTitle: 'R',
      accountName: 'U', accountSubtitle: 'S', accountInitial: 'U',
      navSections: [{
        id: 'main', label: '业务', items: [
          { id: 'nav.home', routeId: 'workbench.home', label: '工作台', iconId: 'home', active: true, badge: '3' },
          { id: 'nav.group', routeId: '', label: '资产', iconId: 'layers', expanded: false, children: [
            { id: 'nav.child', routeId: 'assets.catalog', label: '资产中心', iconId: 'package', subtitle: '本地资产' },
            { id: 'nav.disabled', routeId: 'assets.locked', label: '待开放', iconId: 'lock', state: 'disabled' },
          ] },
        ],
      }],
      footerNavItems: [], pageTitle: '工作台', pageHtml: '', tabs: [], statuses: [], stylesheets: [], spriteHtml: '', boot: {}, clientScript: '',
    }, icon);
    for (const marker of [
      'class="kw-nav-section-label"', 'data-section="main"', 'class="kw-nav-group"',
      'data-group="nav.group"', 'aria-expanded="false"', 'kw-nav-children"', 'kw-nav-chevron',
      'data-depth="1"', 'kw-nav-subtitle', 'kw-nav-badge', 'is-disabled', 'disabled',
      'kw-account-trigger', 'kw-account-chevron',
    ]) {
      assert.ok(html.includes(marker), '缺少导航状态结构：' + marker);
    }
  });

  it('顶栏动作/悬浮工具条/视图切换/抽屉/右浮层槽位与壳运行时均有标准输出', () => {
    const top = renderConsoleTopActions([
      { id: 'refresh', label: '刷新', iconId: 'refresh-cw' },
      { id: 'export', label: '导出', iconId: 'download' },
      { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
    ], icon);
    assert.match(top, /kw-top-action-slot/);
    assert.match(top, /data-top-action="theme"[^>]*data-keep="true"/);
    assert.match(top, /id="top-more"/);
    const toolbar = renderConsoleToolbar([{ id: 'filter', label: '筛选', iconId: 'filter', pressed: true }], icon);
    assert.match(toolbar, /class="kw-toolbar-float"/);
    assert.match(toolbar, /aria-pressed="true"/);
    const toggle = renderConsoleViewToggle([{ id: 'list', label: '列表', active: true }, { id: 'grid', label: '卡片' }]);
    assert.match(toggle, /kw-view-toggle-item is-active/);
    assert.match(toggle, /aria-pressed="true"/);
    const html = renderConsoleShell({
      appTitle: 'Kaiwu', workspaceName: 'WS', projectCount: 1, railTitle: 'R',
      accountName: 'U', accountSubtitle: 'S', accountInitial: 'U',
      accountMenuItems: [{ id: 'logout', label: '退出登录', danger: true }],
      railSwitcher: { label: '项目', iconId: 'layout-grid', items: [{ id: 'a', label: 'A', checked: true, href: '#' }, { id: 'b', label: 'B', href: '#' }] },
      topActions: [{ id: 'refresh', label: '刷新', iconId: 'refresh-cw' }, { id: 'theme', label: '深色', iconId: 'moon', keep: true }],
      saveLabel: '已保存',
      toolbar: [{ id: 'filter', label: '筛选', iconId: 'filter' }],
      viewToggle: [{ id: 'list', label: '列表', active: true }],
      navItems: [], pageTitle: 'P', pageHtml: '', tabs: [], statuses: [], stylesheets: [], spriteHtml: '', boot: {}, clientScript: '',
    }, icon);
    for (const marker of ['id="nav-drawer"', 'id="nav-drawer-panel"', 'id="overlay-handle"', 'id="account-menu"', 'id="rail-switcher-menu"', 'class="kw-save-chip"', 'kw-toolbar-float', 'kw-view-toggle']) {
      assert.ok(html.includes(marker), '缺少壳槽位：' + marker);
    }
    assert.ok(html.includes('kw:tabs-close') && html.includes('kw:overlay-close'), '装配器应自动内联壳交互运行时');
    assert.equal(consoleShellRuntimeScript(), consoleShellRuntimeScript(), '运行时脚本应确定性输出');
  });

  it('导航叶项按驾驶舱语义输出：可跳转用 anchor，阻断态用 span', () => {
    const nav = renderConsoleNav([
      { id: 'page', routeId: 'workbench.home', label: '工作台', iconId: 'home', active: true },
      { id: 'planned', routeId: 'future', label: '规划中', iconId: 'lock', state: 'planned' },
      { id: 'disabled', routeId: 'off', label: '已禁用', iconId: 'lock', state: 'disabled' },
    ], icon);
    assert.match(nav, /<a class="kw-btn is-ghost is-md kw-nav-row is-active"[^>]*href="#\/workbench.home"/);
    assert.match(nav, /<span class="kw-btn is-ghost is-md kw-nav-row is-planned"[^>]*aria-disabled="true"/);
    assert.match(nav, /<span class="kw-btn is-ghost is-md kw-nav-row is-disabled"/);
    assert.equal((nav.match(/<button/g) ?? []).length, 0);
  });
});

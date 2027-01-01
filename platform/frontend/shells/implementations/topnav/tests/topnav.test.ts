import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_FEATURES,
  BASELINE_SLOTS,
  SHELL_SLOT_IDS,
  placementFor,
  resolveShellSlot,
  validateShellLayout,
  type ShellLayoutDeclaration,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TopnavShellModel } from '../src/assembly.ts';
import { createTopnavShellBinding } from '../src/bindings/react.ts';

const binding = createTopnavShellBinding(React);
const reactIcon = (id: string, options?: { size?: string; className?: string }): unknown => React.createElement('svg', { className: `kw-icon ${options?.className ?? ''}`, 'data-icon': id, 'aria-hidden': 'true' });
const renderShell = (overrides: Partial<TopnavShellModel> = {}): string => renderToStaticMarkup(
  React.createElement(binding.TopnavShell as never, {
    ...model(overrides),
    page: React.createElement('div', { id: 'demo-page' }, '概览页'),
    overlay: React.createElement('p', null, '详情内容'),
    icon: reactIcon,
  }));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');
const FRONTEND = path.resolve(ASSET, '../../..');
const STORIES = path.join(ASSET, 'views/topnav-shell.json');

const icon = (id: string, options?: { size?: string; className?: string }): string => `<svg class="kw-icon ${options?.className ?? ''}" data-icon="${id}" aria-hidden="true"></svg>`;

function model(overrides: Partial<TopnavShellModel> = {}): TopnavShellModel {
  return {
    appTitle: '开物 Kaiwu',
    workspaceName: '演示工作区',
    projectCount: 2,
    projectTitle: '开物 · 演示',
    projectSwitcher: { label: '开物 · 演示', items: [{ id: 'demo', label: '演示工作区', checked: true, href: '/workspace/overview/' }] },
    accountName: '演示用户',
    accountSubtitle: 'Local',
    accountInitial: '演',
    accountMenuItems: [{ id: 'workspace', label: '工作空间', href: '/workspace/overview/' }],
    navSections: [{
      id: 'workspace', label: '工作',
      items: [
        { id: 'overview', routeId: 'workbench.home', href: '/workbench/home/', label: '概览', iconId: 'home', active: true },
        { id: 'group', routeId: 'assets.catalog', href: '/assets/catalog/', label: '资产', iconId: 'layers', expanded: true, children: [{ id: 'layouts', routeId: 'assets.catalog?kind=layouts', href: '/assets/catalog/?kind=layouts', label: '布局', iconId: 'layout-grid', active: true }] },
      ],
    }],
    topActions: [{ id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false }],
    pageTitle: '概览',
    pageHtml: '<div id="demo-page">概览页</div>',
    stylesheets: ['/assets/tokens.css', '/assets/topnav-shell.css'],
    spriteHtml: '<svg data-kaiwu-sprite style="display:none"></svg>',
    boot: { route: 'workbench.home' },
    clientScript: '',
    overlayTitle: '详情',
    overlayHtml: '<p>详情内容</p>',
    ...overrides,
  };
}

describe('topnav 布局资产', () => {
  it('声明为 kaiwu.shell-slots/4，固定 16 槽位绑定正确且底线槽位/能力齐全', () => {
    const raw = (JSON.parse(fs.readFileSync(path.join(ASSET, '../../forms/topnav/form.json'), 'utf8')) as { declaration: unknown }).declaration;
    const validation = validateShellLayout(raw);
    assert.deepEqual(validation.errors, []);
    assert.equal(validation.ok, true);
    const layout = raw as ShellLayoutDeclaration;
    assert.equal(layout.schema, 'kaiwu.shell-slots/4');
    assert.equal(layout.layout, 'topnav');
    assert.equal(layout.version, '0.1.0');
    assert.equal(layout.adapter, 'native');
    // 只声明栅格容器；overlay / drawer 是承载位，由 surfaces 表达。
    assert.deepEqual(layout.regions.map((region) => region.id), ['header', 'content']);
    assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'header', order: 30, anchor: 'primary-nav' });
    assert.deepEqual(placementFor(layout, 'primary-nav', 'mobile'), { region: 'header', order: 30 });
    assert.deepEqual(placementFor(layout, 'topbar', 'desktop'), { region: 'header', presentation: 'action-band', order: 50, anchor: 'topbar' });
    assert.deepEqual(placementFor(layout, 'detail-panel', 'desktop'), { region: 'overlay', presentation: 'detail-inspector', order: 140, anchor: 'detail-panel' });
    assert.equal(resolveShellSlot(layout, 'brand').resolvedSlot, 'project-switcher');
    assert.deepEqual(Object.keys(layout.slots).sort(), [...SHELL_SLOT_IDS].sort());
    for (const slot of BASELINE_SLOTS) assert.notEqual(resolveShellSlot(layout, slot).state, 'unsupported', `底线槽位 ${slot} 必须可用`);
    for (const feature of BASELINE_FEATURES) assert.notEqual(layout.features[feature]?.state, 'unsupported', `底线能力 ${feature} 必须可用`);
  });

  it('标准装配器输出通栏顶栏与内容区，主导航在顶栏、窄屏抽屉与右浮层结构齐全且无侧栏', () => {
    const html = renderShell();
    for (const marker of [
      'data-shell-layout="topnav"',
      'data-region="header"',
      'data-region="content"',
      'data-region="drawer"',
      'data-region="overlay"',
      'id="nav-main"',
      'id="nav-drawer"',
      'id="overlay"',
      'id="project-switcher-btn"',
      'id="account-trigger"',
      'data-tn-menu-trigger',
      // 首屏菜单一律收起，打开态由组件状态驱动。
      'aria-expanded="false"',
    ]) assert.ok(html.includes(marker), '顶栏装配缺少结构：' + marker);
    assert.ok(!html.includes('kw-rail'), '顶栏布局不应渲染侧栏');
    assert.ok(!html.includes('kw-tabbar'), '顶栏布局不应渲染标签带');
    assert.ok(!html.includes('kw-status'), '顶栏布局不应渲染底栏');
    // 导航地址只由装配层声明（目录路径），绑定不再自己拼 hash。
    assert.ok(html.includes('href="/workbench/home/"') && !html.includes('href="#/'));
  });

  it('顶栏动作、分组状态与空导航/空账号菜单可稳定渲染', () => {
    const actions = renderToStaticMarkup(binding.TopnavTopActions({
      items: [
        { id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false },
        { id: 'help', label: '帮助', href: '#/help.overview' },
      ],
      icon: reactIcon,
    }) as never);
    assert.ok(actions.includes('data-top-action="theme"') && actions.includes('aria-pressed="false"'));
    assert.ok(actions.includes('href="#/help.overview"'));
    const emptyMenus = model({
      navSections: [{ id: 'work', items: [{ id: 'planned', routeId: 'x', label: '数据分析', iconId: 'chart-column', state: 'planned', badge: '规划中' }, { id: 'off', routeId: 'y', label: '已归档', iconId: 'file-text', state: 'disabled' }] }],
    });
    delete emptyMenus.projectSwitcher;
    delete emptyMenus.accountMenuItems;
    const html = renderToStaticMarkup(React.createElement(binding.TopnavShell as never, {
      ...emptyMenus,
      page: React.createElement('div', { id: 'demo-page' }, '概览页'),
      overlay: React.createElement('p', null, '详情内容'),
      icon: reactIcon,
    }));
    assert.ok(html.includes('tn-project-title') && html.includes('is-planned') && html.includes('is-disabled') && html.includes('aria-disabled="true"'));
    assert.ok(!html.includes('id="project-menu"'));
    assert.ok(!html.includes('id="account-menu"'));
    assert.ok(html.includes('nav-drawer'));
    // 抽屉与菜单的显隐由组件状态驱动，不再产出字符串运行时脚本。
    assert.ok(html.includes('data-open="false"'));
  });

  it('资产预览视图声明覆盖槽位、三端与主题，不保留静态示例页', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ASSET, 'manifest.json'), 'utf8')) as { version: string; preview?: { views?: string } };
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/, '资产版本必须是 SemVer');
    assert.equal(manifest.preview?.views, 'views/topnav-shell.json');
    const catalog = JSON.parse(fs.readFileSync(STORIES, 'utf8')) as {
      schema: string; asset: string; version: string; kind: string; category: string;
      ends: Record<string, { width: number; height: number }>;
      views: Array<{ id: string; title: string; ends?: string[]; defaultEnd?: string; themes?: string[]; defaultTheme?: string; props?: { slots?: unknown } }>;
    };
    assert.equal(catalog.schema, 'kaiwu.asset-preview/1');
    assert.equal(catalog.asset, 'topnav');
    assert.equal(catalog.kind, 'layout');
    assert.equal(catalog.category, 'app-shell');
    assert.deepEqual(Object.keys(catalog.ends), ['desktop', 'tablet', 'mobile']);
    assert.ok(catalog.ends.desktop!.width >= 1200 && catalog.ends.mobile!.width <= 480);
    assert.equal(new Set(catalog.views.map((view) => view.id)).size, catalog.views.length);
    assert.ok(catalog.views.some((view) => view.id === 'overview'));
    assert.ok(catalog.views.some((view) => view.id === 'navigation-menu'));
    assert.ok(catalog.views.some((view) => view.id === 'mobile-drawer'));
    for (const view of catalog.views) {
      assert.ok(view.props?.slots && Array.isArray(view.props.slots), `视图 ${view.id} 必须声明 props.slots`);
      assert.equal(new Set(view.props.slots as unknown[]).size, (view.props.slots as unknown[]).length);
      for (const slot of view.props.slots as unknown[]) assert.ok(typeof slot === 'string' && (SHELL_SLOT_IDS as readonly string[]).includes(slot), `视图 ${view.id} 引用了未知槽位 ${String(slot)}`);
      assert.ok((view.props.slots as string[]).includes('primary-nav'));
      assert.deepEqual(view.themes, ['light', 'dark']);
      assert.equal(view.defaultTheme, 'light');
      for (const end of view.ends ?? Object.keys(catalog.ends)) assert.ok(end in catalog.ends, `视图 ${view.id} 引用了未声明端 ${end}`);
    }
    for (const rel of ['appearance/shell.css', 'views/topnav-shell.json']) assert.ok(fs.existsSync(path.join(ASSET, rel)));
    assert.ok(fs.existsSync(path.join(ASSET, '../../forms/topnav/form.json')), '声明在 forms 里，实现包里不再存第二份');
    assert.equal(fs.existsSync(path.join(ASSET, 'examples')), false, '不应维护静态示例 HTML');
    assert.equal(fs.existsSync(path.join(ASSET, 'preview/index.html')), false, '不应维护静态预览 HTML');
  });
});

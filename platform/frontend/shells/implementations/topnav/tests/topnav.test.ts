import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
});

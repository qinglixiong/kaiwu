/**
 * 标签模型：匹配、开启、关闭、侧栏解析、改名。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeAllTabs, closeTab, matchTab, openTab, renameTab, resolveRail, syncResolvedTab, tabBelongsTo, tabsForProject } from './tabs.mjs';
const globalRail = [
    { id: 'work', title: '工作台', nodes: [{ id: 'home', title: '总览', path: '/', children: [] }] },
];
const projectRail = [
    {
        id: 'current',
        title: '当前项目',
        nodes: [
            { id: 'overview', title: '概览', path: '/projects/a', children: [] },
            { id: 'tasks', title: '任务', path: '/projects/a/tasks', children: [] },
        ],
    },
];
const tabs = [
    { id: 'entry:cockpit', title: '总览', path: '/', pinned: true, projectId: 'cockpit' },
    { id: '/projects/a', title: '项目 A', path: '/projects/a', projectId: 'cockpit', rail: projectRail },
];
test('精确匹配优先，首页只认精确路径', () => {
    assert.equal(matchTab(tabs, '/')?.id, 'entry:cockpit');
    assert.equal(matchTab(tabs, '/decisions'), undefined);
});
test('对象标签按前缀匹配，最长前缀优先', () => {
    assert.equal(matchTab(tabs, '/projects/a')?.id, '/projects/a');
    assert.equal(matchTab(tabs, '/projects/a/tasks')?.id, '/projects/a');
    assert.equal(matchTab(tabs, '/projects/ab')?.id, undefined);
});
test('打开已存在标签：更新标题与侧栏，保留 pinned', () => {
    const next = openTab(tabs, {
        id: '/projects/a',
        title: '项目 A（新名）',
        path: '/projects/a',
        rail: globalRail,
        pinned: true,
    });
    assert.equal(next.length, 2);
    assert.equal(next[1].title, '项目 A（新名）');
    assert.equal(next[1].rail, globalRail);
    assert.equal(next[1].pinned, true);
});
test('打开新标签：追加且不动旧标签', () => {
    const next = openTab(tabs, { id: '/projects/b', title: '项目 B', path: '/projects/b' });
    assert.equal(next.length, 3);
    assert.equal(next[2].id, '/projects/b');
    assert.equal(tabs.length, 2);
});
test('关闭活动标签：回到相邻标签', () => {
    const result = closeTab(tabs, '/projects/a', '/projects/a/tasks');
    assert.equal(result.tabs.length, 1);
    assert.equal(result.nextPath, '/');
});
test('关闭非活动标签：落点为空', () => {
    const result = closeTab(tabs, '/projects/a', '/');
    assert.equal(result.nextPath, null);
    assert.equal(result.tabs.length, 1);
});
test('固定标签不可关闭', () => {
    const result = closeTab(tabs, 'entry:cockpit', '/');
    assert.equal(result.tabs.length, 2);
    assert.equal(result.nextPath, null);
});
test('关闭全部：只留当前项目入口标签，落点回默认入口', () => {
    const result = closeAllTabs(tabs, 'cockpit');
    assert.equal(result.tabs.length, 1);
    assert.equal(result.tabs[0].id, 'entry:cockpit');
    assert.equal(result.nextPath, '/');
});
test('侧栏解析：标签自带优先，否则回全局', () => {
    assert.equal(resolveRail(tabs, '/projects/a/tasks', globalRail), projectRail);
    assert.equal(resolveRail(tabs, '/decisions', globalRail), globalRail);
});
test('改名只改匹配标签，重复改名不产生新数组', () => {
    const renamed = renameTab(tabs, '/projects/a/tasks', '项目 A 真名');
    assert.equal(renamed[1].title, '项目 A 真名');
    assert.equal(renameTab(renamed, '/projects/a', '项目 A 真名'), renamed);
});
// ===== 标签归属项目：切项目时标签不串味 =====
const owned = [
    { id: 'entry:cockpit', title: '总览', path: '/', pinned: true, projectId: 'cockpit' },
    { id: 'decisions', title: '决策', path: '/decisions', projectId: 'cockpit' },
    { id: 'client-home', title: '样例首页', path: '/sample/home', projectId: 'sample-app' },
];
test('标签归属：入口标签归自己的项目，项目标签只归自己', () => {
    assert.equal(tabBelongsTo(owned[0], 'cockpit'), true);
    assert.equal(tabBelongsTo(owned[0], 'sample-app'), false);
    assert.equal(tabBelongsTo(owned[1], 'cockpit'), true);
    assert.equal(tabBelongsTo(owned[1], 'sample-app'), false, '驾驶舱的标签不归样例应用');
});
test('切项目后标签集：留首页 + 目标项目标签，清掉别项目的', () => {
    const forClient = tabsForProject(owned, 'sample-app');
    assert.deepEqual(forClient.map((tab) => tab.id), ['client-home']);
    const forCockpit = tabsForProject(owned, 'cockpit');
    assert.deepEqual(forCockpit.map((tab) => tab.id), ['entry:cockpit', 'decisions']);
    assert.deepEqual(tabsForProject(tabs, 'sample-app').map((tab) => tab.id), []);
});
// ===== 切换型 / 独立型标签 =====
test('切换型：同组共用一个标签，路径与标题跟随当前子项，不新增标签', () => {
    const base = [
        { id: 'entry:cockpit', title: '总览', path: '/', pinned: true, projectId: 'cockpit' },
        { id: '/design-assets/content', title: '数据与内容', path: '/design-assets/content', mode: 'switch', projectId: 'cockpit' },
    ];
    const next = syncResolvedTab(base, '/design-assets/content/table', {
        id: '/design-assets/content',
        title: '表格',
        path: '/design-assets/content/table',
        icon: 'data',
        mode: 'switch',
    }, 'cockpit');
    assert.equal(next.length, 2);
    assert.equal(next[1].title, '表格');
    assert.equal(next[1].path, '/design-assets/content/table');
    assert.equal(next[1].mode, 'switch');
    assert.equal(next[1].projectId, 'cockpit');
});
test('切换型：按稳定 id 匹配，即使旧路径不在新路径前缀下也能复用', () => {
    const base = [
        { id: 'settings', title: '通用', path: '/settings/general', mode: 'switch', projectId: 'cockpit' },
    ];
    const next = syncResolvedTab(base, '/settings/security', {
        id: 'settings',
        title: '安全',
        path: '/settings/security',
        mode: 'switch',
    }, 'cockpit');
    assert.equal(next.length, 1);
    assert.equal(next[0].id, 'settings');
    assert.equal(next[0].title, '安全');
    assert.equal(next[0].path, '/settings/security');
});
test('独立型：保留已加载的动态标题，不被路径解析还原', () => {
    const base = [
        { id: '/projects/a/config', title: '项目甲 · 配置', path: '/projects/a/config', mode: 'document', projectId: 'cockpit' },
    ];
    const next = syncResolvedTab(base, '/projects/a/config', {
        id: '/projects/a/config',
        title: '项目配置',
        path: '/projects/a/config',
        mode: 'document',
    }, 'cockpit');
    assert.equal(next.length, 1);
    assert.equal(next[0].title, '项目甲 · 配置');
});
test('独立型：不同对象各开一个标签', () => {
    const base = [
        { id: '/projects/a/config', title: '项目甲 · 配置', path: '/projects/a/config', mode: 'document', projectId: 'cockpit' },
    ];
    const next = syncResolvedTab(base, '/projects/b/config', {
        id: '/projects/b/config',
        title: '项目乙 · 配置',
        path: '/projects/b/config',
        mode: 'document',
    }, 'cockpit');
    assert.equal(next.length, 2);
    assert.equal(next[1].id, '/projects/b/config');
});
test('总览文档标签不吞掉子分组的切换型标签：身份不同就新开一个组标签', () => {
    const base = [
        { id: 'entry:cockpit', title: '总览', path: '/', pinned: true, projectId: 'cockpit' },
        { id: '/design-assets', title: '组件中心', path: '/design-assets', mode: 'document', projectId: 'cockpit' },
    ];
    const next = syncResolvedTab(base, '/design-assets/content/table', {
        id: '/design-assets/content',
        title: '表格',
        path: '/design-assets/content/table',
        mode: 'switch',
    }, 'cockpit');
    assert.deepEqual(next.map((tab) => tab.id), ['entry:cockpit', '/design-assets', '/design-assets/content']);
    assert.equal(next[2].title, '表格');
    // 再切同组另一个组件：复用这个组标签，不再新增
    const again = syncResolvedTab(next, '/design-assets/content/codeview', {
        id: '/design-assets/content',
        title: '代码视图',
        path: '/design-assets/content/codeview',
        mode: 'switch',
    }, 'cockpit');
    assert.equal(again.length, 3);
    assert.equal(again[2].title, '代码视图');
});

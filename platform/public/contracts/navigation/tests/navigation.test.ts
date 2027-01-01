import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NAVIGATION_LAYOUT_SCHEMA_ID,
  NAVIGATION_SCHEMA_ID,
  canAccessRoute,
  canSwitchContext,
  createNavigationRegistry,
  defaultRouteId,
  navigationTargetSpec,
  preflightNavigation,
  resolveNavigation,
  sameNavigationTarget,
  validateNavigationLayoutCapabilities,
  type ModuleRegistration,
  type NavigationFilterContext,
  type NavigationLayoutCapabilities,
} from '../src/index.ts';

function fixtureModules(): ModuleRegistration[] {
  return [
    {
      id: 'workbench',
      titleKey: '模块.工作台',
      routes: [{ id: 'workbench.home', path: '/', titleKey: '页.工作台', iconId: 'home', tab: 'single' }],
      navigation: [
        {
          id: 'workspace',
          labelKey: '工作',
          role: 'primary',
          order: 10,
          items: [
            { id: 'nav.home', kind: 'page', labelKey: '工作台', iconId: 'home', order: 10, target: { routeId: 'workbench.home' } },
          ],
        },
      ],
    },
    {
      id: 'projects',
      titleKey: '模块.项目',
      routes: [
        { id: 'projects.list', path: '/projects', titleKey: '页.项目', iconId: 'folder', tab: 'multi', requiredPermission: 'project.read' },
      ],
      navigation: [
        {
          id: 'workspace',
          labelKey: '工作',
          role: 'primary',
          order: 10,
          items: [
            { id: 'nav.projects', kind: 'page', labelKey: '我的项目', iconId: 'folder', order: 20, target: { routeId: 'projects.list' }, requiredPermission: 'project.read', badge: '2' },
          ],
        },
      ],
    },
    {
      id: 'assets',
      titleKey: '模块.资产',
      routes: [{ id: 'assets.catalog', path: '/assets', titleKey: '页.资产', iconId: 'box', tab: 'single', localNav: true }],
      navigation: [
        {
          id: 'workspace',
          labelKey: '工作',
          role: 'primary',
          order: 10,
          items: [
            {
              id: 'nav.assets',
              kind: 'page',
              labelKey: '资产中心',
              iconId: 'box',
              order: 30,
              target: { routeId: 'assets.catalog' },
              children: [
                {
                  id: 'assets.cat.app-shell',
                  kind: 'group',
                  labelKey: '应用外壳',
                  order: 10,
                  children: [
                    {
                      id: 'assets.asset.console',
                      kind: 'page',
                      labelKey: 'Console',
                      order: 10,
                      target: { routeId: 'assets.catalog', params: { asset: 'console' } },
                      children: [
                        { id: 'assets.view.console.overview', kind: 'page', labelKey: '总览', order: 10, target: { routeId: 'assets.catalog', params: { asset: 'console', view: 'overview' } } },
                        { id: 'assets.view.console.mobile', kind: 'page', labelKey: '手机抽屉', order: 20, target: { routeId: 'assets.catalog', params: { asset: 'console', view: 'mobile-drawer' } } },
                      ],
                    },
                  ],
                },
                { id: 'assets.cat.planned', kind: 'group', labelKey: '页面模板', order: 20, state: 'planned' },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'settings',
      titleKey: '模块.设置',
      routes: [{ id: 'settings.general', path: '/settings', titleKey: '页.设置', iconId: 'settings', tab: 'single' }],
      navigation: [
        {
          id: 'utility',
          role: 'utility',
          order: 90,
          items: [
            { id: 'nav.settings', kind: 'page', labelKey: '设置', iconId: 'settings', order: 10, target: { routeId: 'settings.general' } },
          ],
        },
      ],
    },
  ];
}

const localCtx: NavigationFilterContext = { permissions: ['project.read'], capabilities: [], mode: 'local' };

describe('kaiwu.navigation/1 注册与校验', () => {
  it('跨模块合并同 id 分区并按 order 排序；纯分组/分支页/待建空分组共存', () => {
    const reg = createNavigationRegistry(fixtureModules(), { knownSlots: ['primary-nav', 'main'] });
    assert.deepEqual(reg.diagnostics, []);
    const workspace = reg.sections.find((section) => section.id === 'workspace')!;
    assert.deepEqual(workspace.items.map((item) => item.id), ['nav.home', 'nav.projects', 'nav.assets']);
    const assets = workspace.items.find((item) => item.id === 'nav.assets')!;
    assert.deepEqual(assets.children?.map((child) => child.id), ['assets.cat.app-shell', 'assets.cat.planned']);
    const consoleNode = assets.children![0]!.children![0]!;
    assert.equal(consoleNode.kind, 'page');
    assert.equal(consoleNode.children?.length, 2);
    assert.equal(reg.sections.map((section) => section.role).join(','), 'primary,utility');
  });

  it('重复/非法声明进入诊断并隔离', () => {
    const reg = createNavigationRegistry([
      {
        id: 'dup',
        titleKey: '重复',
        routes: [{ id: 'a.route', path: '/a', titleKey: 'A' }],
        navigation: [{ id: 's', role: 'primary', order: 1, items: [] }],
      },
      {
        id: 'dup',
        titleKey: '重复',
        routes: [{ id: 'b.route', path: '/b', titleKey: 'B' }],
      },
      {
        id: 'bad',
        titleKey: '错误',
        slots: ['sidebar'],
        routes: [{ id: 'a.route', path: '/a2', titleKey: 'A2' }, { id: 'c.route', path: '/c', titleKey: 'C' }],
        navigation: [
          { id: 's', role: 'utility', order: 2, items: [] },
          {
            id: 's2',
            role: 'primary',
            order: 3,
            items: [
              { id: 'bad.nav.target', kind: 'group', labelKey: '分组带目标', order: 1, target: { routeId: 'a.route' } },
              { id: 'bad.nav.empty', kind: 'group', labelKey: '空分组', order: 2 },
              { id: 'bad.nav.unknown', kind: 'page', labelKey: '未知路由', order: 3, target: { routeId: 'missing.route' } },
              { id: 'ok.nav', kind: 'page', labelKey: '正常', order: 4, target: { routeId: 'c.route' } },
            ],
          },
        ],
      },
      {
        id: 'bad-order',
        titleKey: '顺序错误',
        routes: [{ id: 'd.route', path: '/d', titleKey: 'D' }],
        navigation: [{ id: 's3', role: 'primary', order: Number.NaN, items: [] }],
      },
    ], { knownSlots: ['primary-nav', 'main'] });
    const codes = reg.diagnostics.map((item) => item.code);
    for (const code of ['duplicate-module', 'duplicate-route', 'invalid-slot', 'invalid-section', 'invalid-node', 'unknown-route']) {
      assert.equal(codes.includes(code as never), true, `缺少诊断 ${code}`);
    }
    const allNodeIds = reg.sections.flatMap((section) => section.items.map((item) => item.id));
    assert.deepEqual(allNodeIds.includes('ok.nav') ? ['ok.nav'] : [], ['ok.nav']);
    assert.equal(allNodeIds.includes('bad.nav.unknown'), false);
    assert.equal(allNodeIds.includes('bad.nav.target'), false);
  });
});

describe('kaiwu.navigation/1 解析', () => {
  it('全局根：激活项、激活路径与权限/模式过滤一致', () => {
    const reg = createNavigationRegistry(fixtureModules());
    const view = resolveNavigation(reg, { routeId: 'projects.list' }, localCtx);
    assert.equal(NAVIGATION_SCHEMA_ID, view.schema);
    assert.equal(view.root.mode, 'global');
    assert.equal(view.activeNodeId, 'nav.projects');
    assert.deepEqual(view.activeTrail, ['nav.projects']);
    const workspace = view.sections.find((section) => section.id === 'workspace')!;
    assert.equal(workspace.items.some((item) => item.id === 'nav.home'), true);
    assert.equal(workspace.items.some((item) => item.id === 'nav.projects'), true);
    assert.equal(workspace.items.some((item) => item.id === 'nav.assets'), true);
    assert.equal(view.sections.some((section) => section.role === 'utility'), true);

    const denied = resolveNavigation(reg, { routeId: 'projects.list' }, { permissions: [], mode: 'local' });
    assert.equal(denied.activeNodeId, null);
    assert.equal(denied.sections.some((section) => section.items.some((item) => item.id === 'nav.projects')), false);
    assert.equal(canAccessRoute(reg, 'projects.list', { permissions: ['project.read'], mode: 'local' }), true);
    assert.equal(canAccessRoute(reg, 'projects.list', { permissions: ['project.read'], mode: 'hosted' }), true);
  });

  it('局部导航：同一棵树换根，保留辅助分区，参数最深匹配，面包屑可返回', () => {
    const reg = createNavigationRegistry(fixtureModules());
    const view = resolveNavigation(reg, { routeId: 'assets.catalog', params: { asset: 'console', view: 'overview', theme: 'dark' } }, localCtx);
    assert.equal(view.root.mode, 'local');
    assert.equal(view.root.nodeId, 'nav.assets');
    assert.equal(view.root.labelKey, '资产中心');
    assert.deepEqual(view.root.backTarget, { routeId: 'workbench.home' });
    assert.equal(view.activeNodeId, 'assets.view.console.overview');
    assert.deepEqual(view.activeTrail, ['nav.assets', 'assets.cat.app-shell', 'assets.asset.console', 'assets.view.console.overview']);
    assert.deepEqual(view.breadcrumb.map((item) => item.labelKey), ['资产中心', '应用外壳', 'Console', '总览']);
    assert.equal(view.breadcrumb[view.breadcrumb.length - 1]!.current, true);
    const primary = view.sections.find((section) => section.role === 'primary')!;
    assert.equal(primary.id, 'nav.assets.local');
    assert.deepEqual(primary.items.map((item) => item.id), ['assets.cat.app-shell', 'assets.cat.planned']);
    assert.equal(primary.items[0]!.expanded, true);
    const activeItem = primary.items[0]!.children![0]!.children![0]!;
    assert.equal(activeItem.active, true);
    assert.equal(view.sections.some((section) => section.id === 'utility'), true);
  });

  it('局部导航根：缺少参数时根节点自身激活且子树全部呈现', () => {
    const reg = createNavigationRegistry(fixtureModules());
    const view = resolveNavigation(reg, { routeId: 'assets.catalog' }, localCtx);
    assert.equal(view.root.mode, 'local');
    assert.equal(view.activeNodeId, 'nav.assets');
    assert.deepEqual(view.breadcrumb.map((item) => item.id), ['nav.assets']);
    const primary = view.sections.find((section) => section.role === 'primary')!;
    assert.equal(primary.items[0]!.children![0]!.children!.length, 2);
  });

  it('默认路由、目标片段与上下文切换判断', () => {
    const reg = createNavigationRegistry(fixtureModules());
    assert.equal(defaultRouteId(reg, localCtx), 'workbench.home');
    assert.equal(defaultRouteId(reg, { permissions: ['project.read'], mode: 'local' }), 'workbench.home');
    assert.equal(navigationTargetSpec({ routeId: 'assets.catalog', params: { view: 'overview', asset: 'console' } }), 'assets.catalog?asset=console&view=overview');
    assert.equal(sameNavigationTarget({ routeId: 'a', params: { x: '1' } }, { routeId: 'a', params: { x: '1' } }), true);
    assert.equal(sameNavigationTarget({ routeId: 'a', params: { x: '1' } }, { routeId: 'a' }), false);
    assert.deepEqual(canSwitchContext({ dirty: true, runningTaskCount: 1 }), { allowed: false, requiresConfirm: true, reason: 'dirty-and-running' });
    assert.deepEqual(canSwitchContext({ dirty: false, runningTaskCount: 0 }), { allowed: true, requiresConfirm: false, reason: 'clean' });
  });
});

describe('kaiwu.navigation/1 布局能力预检', () => {
  function caps(maxDepth: number | null, localNav: NavigationLayoutCapabilities['primaryNav']['localNav']['state'], localMaxDepth: number | null = null): NavigationLayoutCapabilities {
    return {
      schema: NAVIGATION_LAYOUT_SCHEMA_ID,
      layout: 'fixture',
      primaryNav: {
        presentation: 'menubar',
        maxDepth,
        localNav: { state: localNav, ...(localNav === 'unsupported' ? {} : { presentation: 'menubar-panel' }), maxDepth: localMaxDepth },
      },
    };
  }

  it('布局能力声明校验拒绝缺字段与非法深度', () => {
    assert.equal(validateNavigationLayoutCapabilities(caps(2, 'provided')).ok, true);
    assert.equal(validateNavigationLayoutCapabilities({ ...caps(2, 'provided'), layout: 'Bad Layout' }).ok, false);
    assert.equal(validateNavigationLayoutCapabilities({ ...caps(0, 'provided') }).ok, false);
    assert.equal(validateNavigationLayoutCapabilities({ schema: NAVIGATION_LAYOUT_SCHEMA_ID, layout: 'x', primaryNav: { presentation: 'x', maxDepth: null, localNav: { state: 'provided' } } }).ok, false);
  });

  it('主导航深度超限与局部导航不支持明确阻断；降级只给警告', () => {
    const reg = createNavigationRegistry(fixtureModules());
    const localView = resolveNavigation(reg, { routeId: 'assets.catalog', params: { asset: 'console', view: 'overview' } }, localCtx);
    assert.equal(preflightNavigation(caps(2, 'provided', 2), localView).ok, false);
    assert.equal(preflightNavigation(caps(2, 'provided', 2), localView).diagnostics[0]!.code, 'navigation-depth-exceeded');
    assert.equal(preflightNavigation(caps(2, 'provided', null), localView).ok, true);
    assert.equal(preflightNavigation(caps(2, 'unsupported'), localView).diagnostics[0]!.code, 'local-nav-unsupported');
    assert.equal(preflightNavigation(caps(2, 'degraded'), localView).ok, true);
    assert.equal(preflightNavigation(caps(2, 'degraded'), localView).warnings.length, 1);

    const branch = createNavigationRegistry([
      {
        id: 'm',
        titleKey: '模块',
        routes: [{ id: 'm.root', path: '/', titleKey: '根' }],
        navigation: [{
          id: 'primary',
          role: 'primary',
          order: 1,
          items: [{
            id: 'n.root',
            kind: 'group',
            labelKey: '一级',
            order: 1,
            children: [{
              id: 'n.child',
              kind: 'group',
              labelKey: '二级',
              order: 1,
              children: [{ id: 'n.leaf', kind: 'page', labelKey: '三级', order: 1, target: { routeId: 'm.root' } }],
            }],
          }],
        }],
      },
    ]);
    const globalView = resolveNavigation(branch, { routeId: 'm.root' }, localCtx);
    assert.equal(preflightNavigation(caps(2, 'provided'), globalView).diagnostics[0]!.code, 'navigation-depth-exceeded');
  });
});
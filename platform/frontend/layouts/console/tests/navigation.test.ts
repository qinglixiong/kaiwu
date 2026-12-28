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
import { createNavRegistry, visibleNavItems, canAccessRoute, canSwitchContext } from '../src/navigation.ts';
import type { ModuleRegistration } from '../src/navigation.ts';

const modules: ModuleRegistration[] = [
  {
    id: 'workbench',
    titleKey: 'nav.workbench',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'workbench.home', path: '/', titleKey: 'page.home', tab: 'single' }],
    navItems: [{ id: 'nav.workbench', moduleId: 'workbench', routeId: 'workbench.home', labelKey: 'nav.workbench', iconId: 'home', placement: 'rail', order: 10 }],
  },
  {
    id: 'projects',
    titleKey: 'nav.projects',
    routes: [{ id: 'projects.list', path: '/projects', titleKey: 'page.projects', requiredPermission: 'project.read' }],
    navItems: [{ id: 'nav.projects', moduleId: 'projects', routeId: 'projects.list', labelKey: 'nav.projects', iconId: 'folder', placement: 'rail', order: 20, requiredPermission: 'project.read' }],
  },
  {
    id: 'settings',
    titleKey: 'nav.settings',
    routes: [{ id: 'settings.general', path: '/settings', titleKey: 'page.settings' }],
    navItems: [{ id: 'nav.settings', moduleId: 'settings', routeId: 'settings.general', labelKey: 'nav.settings', iconId: 'gear', placement: 'rail-footer', order: 90 }],
  },
];

describe('SHELL-03 模块注册与导航/上下文契约', () => {
  it('模块槽位词典由组合根注入校验，Console 资产不内置物理槽位白名单', () => {
    const reg = createNavRegistry(modules, { knownSlots: ['primary-nav', 'main'] });
    assert.equal(reg.diagnostics.length, 0);
    const unrestricted = createNavRegistry(modules);
    assert.equal(unrestricted.diagnostics.length, 0);
  });

  it('导航按注册表顺序输出，rail 与 rail-footer 分离', () => {
    const reg = createNavRegistry(modules);
    assert.equal(reg.diagnostics.length, 0);
    const rail = visibleNavItems(reg, { permissions: ['project.read'], mode: 'local' });
    assert.deepEqual(rail.map((i) => i.id), ['nav.workbench', 'nav.projects']);
    const footer = visibleNavItems(reg, { permissions: ['project.read'], mode: 'local' }, 'rail-footer');
    assert.deepEqual(footer.map((i) => i.id), ['nav.settings']);
  });

  it('无权限时隐藏导航并拒绝路由访问，但稳定 ID 与其他项语义不变', () => {
    const reg = createNavRegistry(modules);
    const ctx = { permissions: [] as string[], mode: 'hosted' as const };
    assert.deepEqual(visibleNavItems(reg, ctx).map((i) => i.id), ['nav.workbench']);
    assert.equal(canAccessRoute(reg, 'projects.list', ctx), false);
    assert.equal(canAccessRoute(reg, 'workbench.home', ctx), true);
    assert.equal(canAccessRoute(reg, 'not-exist', ctx), false);
  });

  it('运行模式与能力要求参与过滤', () => {
    const reg = createNavRegistry([
      ...modules,
      {
        id: 'runtime',
        titleKey: 'nav.runtime',
        routes: [{ id: 'runtime.nodes', path: '/runtime', titleKey: 'page.runtime', requiredCapability: 'remote-node', modes: ['hybrid'] }],
        navItems: [{ id: 'nav.runtime', moduleId: 'runtime', routeId: 'runtime.nodes', labelKey: 'nav.runtime', iconId: 'plug', placement: 'rail', order: 30, requiredCapability: 'remote-node', modes: ['hybrid'] }],
      },
    ]);
    assert.equal(visibleNavItems(reg, { permissions: [], capabilities: ['remote-node'], mode: 'local' }).some((i) => i.id === 'nav.runtime'), false);
    assert.equal(visibleNavItems(reg, { permissions: [], capabilities: [], mode: 'hybrid' }).some((i) => i.id === 'nav.runtime'), false);
    assert.equal(visibleNavItems(reg, { permissions: [], capabilities: ['remote-node'], mode: 'hybrid' }).some((i) => i.id === 'nav.runtime'), true);
  });

  it('重复模块/路由/导航、未知路由、非法槽位与非法 order 被隔离并诊断，不使 Shell 崩溃', () => {
    const reg = createNavRegistry([
      ...modules,
      { id: 'workbench', titleKey: 'dup', routes: [], navItems: [] },
      { id: 'bad', titleKey: 'bad', slots: ['sidebar', 'main'], routes: [{ id: 'workbench.home', path: '/x', titleKey: 'x' }], navItems: [
        { id: 'nav.workbench', moduleId: 'bad', routeId: 'workbench.home', labelKey: 'x', iconId: 'x', placement: 'rail', order: 1 },
        { id: 'nav.bad', moduleId: 'bad', routeId: 'missing.route', labelKey: 'x', iconId: 'x', placement: 'rail', order: 1 },
      ] },
      { id: 'bad-order', titleKey: 'bad-order', routes: [{ id: 'bad.order.route', path: '/o', titleKey: 'o' }], navItems: [{ id: 'nav.bad-order', moduleId: 'bad-order', routeId: 'bad.order.route', labelKey: 'x', iconId: 'x', placement: 'rail', order: Number.NaN }] },
    ], { knownSlots: ['primary-nav', 'main'] });
    const codes = reg.diagnostics.map((d) => d.code).sort();
    assert.deepEqual(codes, ['duplicate-module', 'duplicate-nav', 'duplicate-route', 'invalid-order', 'invalid-slot', 'unknown-route'].sort());
    assert.equal(reg.modules.some((m) => m.id === 'bad'), true);
    assert.equal(reg.navItems.some((n) => n.id === 'nav.bad' || n.id === 'nav.bad-order'), false);
    assert.equal(reg.navItems.filter((n) => n.id === 'nav.workbench').length, 1);
  });

  it('上下文切换守卫：未保存编辑或运行中任务需要确认', () => {
    assert.deepEqual(canSwitchContext({ dirty: false, runningTaskCount: 0 }), { allowed: true, requiresConfirm: false, reason: 'clean' });
    assert.deepEqual(canSwitchContext({ dirty: true, runningTaskCount: 0 }), { allowed: false, requiresConfirm: true, reason: 'dirty' });
    assert.deepEqual(canSwitchContext({ dirty: false, runningTaskCount: 2 }), { allowed: false, requiresConfirm: true, reason: 'running' });
    assert.deepEqual(canSwitchContext({ dirty: true, runningTaskCount: 1 }), { allowed: false, requiresConfirm: true, reason: 'dirty-and-running' });
  });
});

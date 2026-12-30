import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_SLOTS,
  placementFor,
  resolveShellSlot,
  slotsInRegion,
} from '../../public/contracts/shell-slots/src/index.ts';
import {
  assertShellReady,
  buildShellProfile,
  loadShellLayout,
  preflightTargetLayout,
  regionSlots,
  requireShellLayout,
  slotBoundToRegion,
} from '../../app/shell.ts';
import { appRegistry, appShellProfile } from '../../app/registry.ts';
import { KAIWU_MODULES } from '../../app/platform-modules.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const FRONTEND = path.join(REPO_ROOT, 'platform/frontend');

test('Console 资产声明为 kaiwu.shell-slots/1 并通过契约校验，语义槽位绑定到真实物理区域', () => {
  const loaded = loadShellLayout('console', FRONTEND);
  assert.deepEqual(loaded.errors, []);
  const layout = loaded.layout!;
  assert.equal(layout.schema, 'kaiwu.shell-slots/1');
  assert.equal(layout.layout, 'console');
  assert.equal(layout.version, '0.8.0');
  assert.deepEqual(layout.regions.map((region) => region.id), ['side', 'header', 'tabstrip', 'content', 'bottom', 'overlay', 'drawer']);
  assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'side', presentation: 'side-panel', order: 20 });
  assert.deepEqual(placementFor(layout, 'primary-nav', 'mobile'), { region: 'drawer', presentation: 'drawer-list', order: 10 });
  assert.deepEqual(placementFor(layout, 'topbar', 'desktop'), { region: 'header', presentation: 'action-band', order: 10 });
  assert.equal(resolveShellSlot(layout, 'brand').resolvedSlot, 'project-switcher');
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'side', 'desktop'), true);
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'drawer', 'mobile'), true);
  assert.deepEqual(regionSlots(layout, 'content').map((entry) => entry.slot), ['page-header', 'main']);
  assert.deepEqual(slotsInRegion(layout, 'side').map((entry) => entry.slot), ['project-switcher', 'primary-nav', 'user-menu']);
  assert.throws(() => requireShellLayout('no-such-layout', FRONTEND), /槽位声明不可用/);
});

test('模块注册使用固定语义槽位，组合根注入词典且零诊断', () => {
  const registry = appRegistry();
  assert.deepEqual(registry.diagnostics, []);
  const known = new Set<string>(BASELINE_SLOTS);
  assert.ok(known.has('primary-nav') && known.has('main'));
  for (const mod of KAIWU_MODULES) {
    assert.ok(Array.isArray(mod.registration.slots) && mod.registration.slots.length > 0, `模块 ${mod.registration.id} 必须声明语义槽位`);
    for (const slot of mod.registration.slots ?? []) {
      assert.ok(!['rail', 'content', 'overlay', 'topbar', 'tabstrip'].includes(slot), `模块 ${mod.registration.id} 不应再声明物理槽位 ${slot}`);
      assert.ok((['primary-nav', 'main', 'detail-panel'] as readonly string[]).includes(slot), `模块 ${mod.registration.id} 出现未纳入本轮的槽位 ${slot}`);
    }
  }
});

test('平台 Profile 对当前 Console 布局预检通过，并保留真实降级警告', () => {
  const profile = appShellProfile();
  assert.equal(profile.layout, 'console');
  assert.ok(profile.pages.length >= 6, '包含应用全局外壳与每个模块路由的页面需求');
  const { layout, result } = preflightTargetLayout(profile, FRONTEND, 'console');
  assert.ok(layout);
  assert.equal(result.ok, true);
  assert.equal(result.diagnostics.length, 0);
  assert.ok(result.warnings.some((warning) => warning.code === 'degraded-slot' && warning.item === 'brand'));
  assert.equal(assertShellReady(profile, FRONTEND).layout, 'console');
});

test('topnav 布局资产已注册为 kaiwu.shell-slots/1，同一份平台 Profile 对 Console 与顶栏布局均预检通过', () => {
  const loaded = loadShellLayout('topnav', FRONTEND);
  assert.deepEqual(loaded.errors, []);
  const layout = loaded.layout!;
  assert.equal(layout.schema, 'kaiwu.shell-slots/1');
  assert.equal(layout.layout, 'topnav');
  assert.equal(layout.version, '0.1.0');
  assert.deepEqual(layout.regions.map((region) => region.id), ['header', 'content', 'overlay', 'drawer']);
  assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'header', presentation: 'menubar', order: 20 });
  assert.deepEqual(placementFor(layout, 'primary-nav', 'mobile'), { region: 'drawer', presentation: 'drawer-list', order: 10 });
  assert.equal(resolveShellSlot(layout, 'brand').resolvedSlot, 'project-switcher');
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'header', 'desktop'), true);
  assert.deepEqual(regionSlots(layout, 'header', 'desktop').map((entry) => entry.slot), ['project-switcher', 'primary-nav', 'topbar', 'user-menu']);
  assert.deepEqual(regionSlots(layout, 'content').map((entry) => entry.slot), ['page-header', 'main']);
  assert.deepEqual(regionSlots(layout, 'overlay').map((entry) => entry.slot), ['overlay', 'detail-panel']);

  for (const layoutId of ['console', 'topnav']) {
    const profile = appShellProfile(layoutId);
    assert.equal(profile.layout, layoutId);
    const { result } = preflightTargetLayout(profile, FRONTEND, layoutId);
    assert.equal(result.ok, true, `${layoutId} 应通过平台 Profile 预检`);
    assert.equal(result.diagnostics.length, 0);
    assert.ok(result.warnings.some((warning) => warning.code === 'degraded-slot' && warning.item === 'brand'));
    assert.equal(assertShellReady(profile, FRONTEND, layoutId).layout, layoutId);
  }
});

test('真实 topnav 布局缺少页面必需槽位时明确阻断，不静默降级', () => {
  const tabsProfile = buildShellProfile([{
    registration: {
      id: 'demo',
      titleKey: 'nav.demo',
      slots: ['primary-nav', 'main', 'tabs'],
      routes: [{ id: 'demo.home', path: '/', titleKey: 'page.demo' }],
      navigation: [],
    },
  }], 'topnav', 'demo-project');
  const topnavResult = preflightTargetLayout(tabsProfile, FRONTEND, 'topnav').result;
  assert.equal(topnavResult.ok, false);
  assert.deepEqual(topnavResult.diagnostics.map((item) => item.item), ['tabs']);
  const consoleResult = preflightTargetLayout(tabsProfile, FRONTEND, 'console').result;
  assert.equal(consoleResult.ok, true);
});


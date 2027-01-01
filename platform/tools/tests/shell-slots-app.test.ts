import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_SLOTS,
  SHELL_SLOTS_SCHEMA_ID,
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

test('Console 资产声明为 kaiwu.shell-slots/4 并通过契约校验，语义槽位绑定到真实物理区域', () => {
  const loaded = loadShellLayout('console', FRONTEND);
  assert.deepEqual(loaded.errors, []);
  const layout = loaded.layout!;
  assert.equal(layout.schema, SHELL_SLOTS_SCHEMA_ID);
  assert.equal(layout.layout, 'console');
  // 只声明真正的栅格容器：overlay / drawer 是承载位，不是区，改由 surfaces 表达。
  assert.deepEqual(layout.regions.map((region) => region.id), ['side', 'header', 'tabstrip', 'content', 'bottom']);
  assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'side', order: 30, anchor: 'primary-nav' });
  assert.deepEqual(placementFor(layout, 'primary-nav', 'mobile'), { region: 'side', order: 30 });
  assert.deepEqual(placementFor(layout, 'topbar', 'desktop'), { region: 'header', order: 50, anchor: 'topbar' });
  assert.equal(resolveShellSlot(layout, 'brand').resolvedSlot, 'project-switcher');
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'side', 'desktop'), true);
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'side', 'mobile'), true);
  assert.deepEqual(regionSlots(layout, 'content').map((entry) => entry.slot).sort(), ['main', 'overlay', 'page-header']);
  assert.deepEqual(slotsInRegion(layout, 'side').map((entry) => entry.slot), ['project-switcher', 'primary-nav', 'secondary-nav', 'user-menu']);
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

test('topnav 布局资产已注册为 kaiwu.shell-slots/4，同一份平台 Profile 对 Console 与顶栏布局均预检通过', () => {
  const loaded = loadShellLayout('topnav', FRONTEND);
  assert.deepEqual(loaded.errors, []);
  const layout = loaded.layout!;
  assert.equal(layout.schema, SHELL_SLOTS_SCHEMA_ID);
  assert.equal(layout.layout, 'topnav');
  assert.deepEqual(layout.regions.map((region) => region.id), ['header', 'content']);
  assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'header', order: 30, anchor: 'primary-nav' });
  assert.deepEqual(placementFor(layout, 'primary-nav', 'mobile'), { region: 'header', order: 30 });
  assert.equal(resolveShellSlot(layout, 'brand').resolvedSlot, 'project-switcher');
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'header', 'desktop'), true);
  assert.deepEqual(regionSlots(layout, 'header', 'desktop').map((entry) => entry.slot).sort(), ['project-switcher', 'primary-nav', 'topbar', 'search', 'help', 'settings', 'user-menu'].sort());
  assert.deepEqual(regionSlots(layout, 'content').map((entry) => entry.slot).sort(), ['main', 'overlay', 'page-header']);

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

test('真实 topnav 布局满足应用全局外壳的全部底线槽位，页签条缺位由布局声明本身表达', () => {
  const profile = buildShellProfile([{
    registration: {
      id: 'demo',
      titleKey: 'nav.demo',
      slots: ['primary-nav', 'main', 'tabs'],
      routes: [{ id: 'demo.home', path: '/', titleKey: 'page.demo' }],
      navigation: [],
    },
  }], 'topnav', 'demo-project');

  const result = preflightTargetLayout(profile, FRONTEND, 'topnav').result;
  assert.equal(result.ok, true, '顶栏能满足应用全局外壳的底线槽位');
  assert.deepEqual(result.diagnostics, [], '不该有硬错误');
  // 缺位与降级都必须可见：tabs 在顶栏没有承载位、brand 落到项目切换槽位，两件事都要写进警告。
  assert.deepEqual(result.warnings.map((item) => item.item).sort(), ['brand', 'tabs']);

  const layout = loadShellLayout('topnav', FRONTEND).layout!;
  assert.equal(resolveShellSlot(layout, 'tabs').resolvedSlot, null, 'topnav 不提供页签条：这是布局声明事实，不是缺漏');

  const consoleResult = preflightTargetLayout(profile, FRONTEND, 'console').result;
  assert.equal(consoleResult.ok, true);
});


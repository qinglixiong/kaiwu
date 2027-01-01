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

test('region-5 资产通过契约校验，语义槽位绑定到真实物理区域', () => {
  const loaded = loadShellLayout('region-5', FRONTEND);
  assert.deepEqual(loaded.errors, []);
  const layout = loaded.layout!;
  assert.equal(layout.schema, SHELL_SLOTS_SCHEMA_ID);
  assert.equal(layout.layout, 'region-5');
  // 族里的 regions 是候选位池，不是这套布局画出来的容器；某档实际画哪些容器看那档的栅格。
  assert.deepEqual(layout.regions.map((region) => region.id), ['header', 'tabstrip', 'rail', 'side', 'panel', 'content', 'dock', 'footer', 'bottom']);
  assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'side', anchor: 'primary-nav', order: 30 });
  // 窄端只落区、不落锚点：锚点是这一档排出来的位置，换档就变。
  assert.deepEqual(placementFor(layout, 'primary-nav', 'mobile'), { region: 'side', order: 30 });
  assert.equal(resolveShellSlot(layout, 'brand').resolvedSlot, 'project-switcher');
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'side', 'desktop'), true);
  assert.equal(slotBoundToRegion(layout, 'primary-nav', 'side', 'mobile'), true);
  assert.deepEqual(regionSlots(layout, 'content').map((entry) => entry.slot).sort(), ['main', 'overlay', 'page-header']);
  // 侧栏装标识、一级树、账号：二级导航并进主导航的树里，不再单列一份。
  assert.deepEqual(slotsInRegion(layout, 'side').map((entry) => entry.slot), ['project-switcher', 'primary-nav', 'user-menu']);
  assert.equal(resolveShellSlot(layout, 'secondary-nav').resolvedSlot, 'primary-nav');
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

test('平台默认外壳是驾驶舱，Profile 预检通过并保留真实降级警告', () => {
  const profile = appShellProfile();
  assert.equal(profile.layout, 'region-5', '默认外壳必须指向真实存在的族，不能是已退役的旧实现');

  assert.ok(profile.pages.length >= 6, '包含应用全局外壳与每个模块路由的页面需求');
  const { layout, result } = preflightTargetLayout(profile, FRONTEND, 'region-5');
  assert.ok(layout);
  assert.equal(result.ok, true);
  assert.equal(result.diagnostics.length, 0);
  assert.ok(result.warnings.some((warning) => warning.code === 'degraded-slot' && warning.item === 'brand'));
  assert.equal(assertShellReady(profile, FRONTEND).layout, 'region-5');
});

test('同一份平台 Profile 对四区族与驾驶舱都预检通过，缺位写进警告而不是硬错', () => {
  for (const layoutId of ['region-2', 'region-5', 'region-6']) {
    const profile = appShellProfile(layoutId);
    assert.equal(profile.layout, layoutId);
    const { layout, result } = preflightTargetLayout(profile, FRONTEND, layoutId);
    assert.ok(layout, `${layoutId} 应能装载`);
    assert.equal(result.ok, true, `${layoutId} 应通过平台 Profile 预检`);
    assert.equal(result.diagnostics.length, 0, `${layoutId} 不该有硬错误`);
    assert.equal(assertShellReady(profile, FRONTEND, layoutId).layout, layoutId);
  }
  // 没有顶栏的族：顶栏需求由警告表达，不是预检失败。
  const two = preflightTargetLayout(appShellProfile('region-2'), FRONTEND, 'region-2').result;
  assert.deepEqual(two.warnings.map((item) => item.item).sort(), ['brand', 'detail-panel', 'topbar']);
});

test('单区族也满足底线槽位：导航落进主内容区，页签与底栏缺位由声明本身表达', () => {
  const profile = buildShellProfile([{
    registration: {
      id: 'demo',
      titleKey: 'nav.demo',
      slots: ['primary-nav', 'main', 'tabs'],
      routes: [{ id: 'demo.home', path: '/', titleKey: 'page.demo' }],
      navigation: [],
    },
  }], 'region-1', 'demo-project');

  const result = preflightTargetLayout(profile, FRONTEND, 'region-1').result;
  assert.equal(result.ok, true, '单区能满足应用全局外壳的底线槽位');
  assert.deepEqual(result.diagnostics, [], '不该有硬错误');
  // 缺位与降级都必须可见：导航并进主内容区、顶栏没有承载位，两件事都要写进警告。
  assert.deepEqual(result.warnings.map((item) => item.item).sort(), ['brand', 'tabs', 'topbar']);

  const layout = loadShellLayout('region-1', FRONTEND).layout!;
  // 单区没有页签条：页签并进主内容区的页头，这是声明事实而不是缺漏。
  assert.equal(resolveShellSlot(layout, 'tabs').resolvedSlot, 'main');
  assert.deepEqual(placementFor(layout, 'primary-nav', 'desktop'), { region: 'content', anchor: 'primary-nav', order: 30 });
});

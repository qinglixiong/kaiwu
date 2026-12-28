import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_SLOTS,
  placementFor,
  preflightShellSwitch,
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
import { appRegistry, appShellProfile, KAIWU_MODULES } from '../../app/registry.ts';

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

test('自定义顶栏布局可被同一份 Profile 预检，缺槽位时明确阻断', () => {
  const profile = buildShellProfile([{
    registration: {
      id: 'demo',
      titleKey: 'nav.demo',
      slots: ['primary-nav', 'main', 'tabs'],
      routes: [{ id: 'demo.home', path: '/', titleKey: 'page.demo' }],
      navItems: [],
    },
  }], 'console', 'demo-project');
  const consoleResult = preflightTargetLayout(profile, FRONTEND, 'console').result;
  assert.equal(consoleResult.ok, true);

  const missing = loadShellLayout('console', FRONTEND).layout!;
  const topnav = {
    ...missing,
    layout: 'topnav',
    regions: [
      { id: 'header', label: '顶栏带', role: 'header' as const },
      { id: 'content', label: '内容区', role: 'content' as const },
      { id: 'overlay', label: '浮层区', role: 'overlay' as const },
    ],
    slots: {
      ...missing.slots,
      'project-switcher': { state: 'provided' as const, binding: { default: { region: 'header', presentation: 'project-menu', order: 10 } } },
      'user-menu': { state: 'provided' as const, binding: { default: { region: 'header', presentation: 'account-menu', order: 90 } } },
      'primary-nav': { state: 'provided' as const, binding: { default: { region: 'header', presentation: 'menubar', order: 20 } } },
      topbar: { state: 'provided' as const, binding: { default: { region: 'header', presentation: 'action-band', order: 30 } } },
      tabs: { state: 'unsupported' as const },
      'page-header': { state: 'provided' as const, binding: { default: { region: 'content', presentation: 'page-head', order: 10 } } },
      main: { state: 'provided' as const, binding: { default: { region: 'content', presentation: 'page-body', order: 20 } } },
      'detail-panel': { state: 'unsupported' as const },
      footer: { state: 'unsupported' as const },
      overlay: { state: 'provided' as const, binding: { default: { region: 'overlay', presentation: 'layer-stack', order: 10 } } },
    },
  };
  const topnavResult = preflightShellSwitch(topnav, profile);
  assert.equal(topnavResult.ok, false);
  assert.deepEqual(topnavResult.diagnostics.map((item) => item.item), ['tabs']);
});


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

import {
  PARTITION_LAYOUTS,
  bindingsFor,
  declarationFor,
  featuresFor,
  partitionLayoutById,
  resolvePartitionGrid,
} from '../src/index.ts';
import { SHELL_SLOT_IDS, validateShellLayout } from '../../../../../public/contracts/shell-slots/src/index.ts';

/** 任何一个应用都必须有的 5 个槽位：主内容、品牌、账户、主导航、浮层容器。 */
const REQUIRED_SLOTS = ['main', 'brand', 'user-menu', 'primary-nav', 'overlay'] as const;

describe('13 种外壳级布局', () => {
  it('数量与 id 唯一', () => {
    assert.equal(PARTITION_LAYOUTS.length, 13);
    const ids = PARTITION_LAYOUTS.map((layout) => layout.id);
    assert.equal(new Set(ids).size, 13);
    assert.equal(partitionLayoutById('header-sidebar-content')?.id, 'header-sidebar-content');
    assert.equal(partitionLayoutById('不存在的布局'), undefined);
  });

  it('每份声明都通过外壳契约校验', () => {
    for (const layout of PARTITION_LAYOUTS) {
      const result = validateShellLayout(declarationFor(layout, '0.1.0'));
      assert.equal(result.ok, true, `${layout.id}: ${result.errors.join('；')}`);
    }
  });

  it('12 个槽位全覆盖，且 5 个必需槽位都有落点', () => {
    for (const layout of PARTITION_LAYOUTS) {
      const slots = bindingsFor(layout);
      for (const slot of SHELL_SLOT_IDS) {
        assert.ok(slots[slot], `${layout.id} 缺槽位 ${slot}`);
      }
      for (const slot of REQUIRED_SLOTS) {
        const entry = slots[slot];
        const carries = entry.state === 'provided' ? entry.binding?.default : entry.degradation?.target;
        assert.ok(carries, `${layout.id} 的必需槽位 ${slot} 既没有落点也没有降级去向`);
      }
    }
  });

  it('主导航按区域形状换形态：侧区树、底带图标、顶带按钮', () => {
    const navOf = (id: string) => bindingsFor(partitionLayoutById(id)!)['primary-nav'].binding?.default;
    assert.equal(navOf('sidebar-content')?.presentation, 'side-nav-tree');
    assert.equal(navOf('header-content-bottomnav')?.presentation, 'bottom-nav-icons');
    assert.equal(navOf('header-content')?.presentation, 'header-nav-button');
    assert.equal(navOf('full-canvas')?.presentation, 'nav-button');
  });

  it('页签与底栏在缺区时降级，详情栏一律不进外壳', () => {
    const slots = bindingsFor(partitionLayoutById('header-content')!);
    assert.equal(slots.tabs.state, 'degraded');
    assert.equal(slots.tabs.degradation?.target, 'main');
    assert.equal(slots.footer.state, 'unsupported');
    assert.equal(slots['detail-panel'].state, 'unsupported');
  });

  it('能力声明跟着区域走：有侧区才可收放、有底带才有状态栏', () => {
    assert.equal(featuresFor(partitionLayoutById('sidebar-content')!)['rail-collapse'].state, 'provided');
    assert.equal(featuresFor(partitionLayoutById('full-canvas')!)['rail-collapse'].state, 'unsupported');
    assert.equal(featuresFor(partitionLayoutById('header-sidebar-content-footer')!)['bottom-status'].state, 'provided');
    assert.equal(featuresFor(partitionLayoutById('header-content')!)['bottom-status'].state, 'unsupported');
  });
});

describe('几何与断点', () => {
  it('每题 grid 每行的 token 数等于列数', () => {
    for (const layout of PARTITION_LAYOUTS) {
      for (const grid of [layout.grid, layout.mobile, layout.tablet]) {
        if (!grid) continue;
        for (const row of grid.areas) {
          assert.equal(row.trim().split(/\s+/).length, grid.columns.length, `${layout.id} 的网格行 "${row}" 与列数不符`);
        }
      }
    }
  });

  it('窄屏收成一列，且被抽屉化的区不再占格子', () => {
    for (const layout of PARTITION_LAYOUTS) {
      const mobile = resolvePartitionGrid(layout, 'mobile');
      assert.equal(mobile.columns.length, 1, `${layout.id} 窄屏应为单列`);
      const tokens = mobile.areas.flatMap((row) => row.split(/\s+/));
      for (const drawer of layout.drawerRegions ?? []) {
        if (layout.mobile) continue;
        assert.ok(!tokens.includes(drawer), `${layout.id} 的 ${drawer} 应已转抽屉，不该还占格子`);
      }
    }
  });

  it('桌面几何能落成 CSS 三件套', () => {
    const grid = resolvePartitionGrid(partitionLayoutById('header-tabs-sidebar-content-footer')!, 'desktop');
    assert.match(grid.style, /grid-template-areas:"side header"/);
    assert.match(grid.style, /grid-template-columns:232px 1fr/);
    assert.match(grid.style, /grid-template-rows:48px 36px 1fr 28px/);
    assert.deepEqual(grid.visibleRegions, ['side', 'header', 'tabs', 'content', 'footer']);
  });
});

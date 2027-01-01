import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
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
  bindingsFor,
  createPartitionModel,
  declarationFor,
  featuresFor,
  partitionLayoutOf,
  regionTrackBudget,
  resolvePartitionGrid,
  resolvePartitionRegions,
  type PartitionLayout,
} from '../src/index.ts';
import { SHELL_SLOT_IDS, validateShellLayout } from '../../../../../public/contracts/shell-slots/src/index.ts';

/** 任何一个应用都必须有的 5 个槽位：主内容、品牌、账户、主导航、浮层容器。 */
const REQUIRED_SLOTS = ['main', 'brand', 'user-menu', 'primary-nav', 'overlay'] as const;

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

/** 形态声明文件的唯一事实源：直接读 `shells/forms/<id>/form.json`，不在测试里另抄一份几何。 */
function formsOfImplementation(): PartitionLayout[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(FORMS_DIR, entry.name, 'form.json'))
    .filter((file) => existsSync(file))
    .sort()
    .map((file) => partitionLayoutOf(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>));
}

const LAYOUTS = formsOfImplementation();
const byId = (id: string): PartitionLayout => {
  const layout = LAYOUTS.find((item) => item.id === id);
  assert.ok(layout, `forms/ 里没有分区实现 ${id}`);
  return layout;
};

describe('分区外壳承担的形态', () => {
  it('13 套形态各一份声明，id 唯一且与目录名一致', () => {
    assert.equal(LAYOUTS.length, 13);
    const ids = LAYOUTS.map((layout) => layout.id);
    assert.equal(new Set(ids).size, 13);
    for (const id of ids) assert.ok(existsSync(path.join(FORMS_DIR, id, 'form.json')), `缺少形态声明文件 ${id}/form.json`);
  });

  it('区域密度只声明空间宽窄：缺省 regular，图标条声明 icon', () => {
    for (const layout of LAYOUTS) {
      for (const region of layout.regions) {
        assert.ok(['regular', 'compact', 'icon'].includes(region.density), `${layout.id}/${region.id} 密度值越界`);
      }
    }
    // 64px 图标条装不下完整控件，必须声明 icon 档，否则槽位会被裁成半截字。
    const rail = byId('rail-content').regions.find((region) => region.id === 'rail');
    assert.equal(rail?.density, 'icon');
    assert.equal(byId('sidebar-content').regions.find((region) => region.id === 'side')?.density, 'regular');
  });

  it('密度写成契约外的值直接抛错，不静默退化', () => {
    const record = JSON.parse(readFileSync(path.join(FORMS_DIR, 'rail-content', 'form.json'), 'utf8')) as Record<string, unknown>;
    const declaration = record.declaration as Record<string, unknown>;
    const regions = declaration.regions as Array<Record<string, unknown>>;
    const first = regions[0];
    assert.ok(first !== undefined);
    first.density = 'tiny';
    assert.throws(() => partitionLayoutOf(record), /density/);
  });

  it('每份声明都通过外壳契约校验', () => {
    for (const layout of LAYOUTS) {
      const result = validateShellLayout(declarationFor(layout, '0.1.0'));
      assert.equal(result.ok, true, `${layout.id}: ${result.errors.join('；')}`);
    }
  });

  it('16 个槽位全覆盖，且 5 个必需槽位都有落点', () => {
    for (const layout of LAYOUTS) {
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
    const navOf = (id: string) => bindingsFor(byId(id))['primary-nav'].binding?.default;
    assert.equal(navOf('sidebar-content')?.presentation, 'side-nav-tree');
    assert.equal(navOf('header-content-bottomnav')?.presentation, 'bottom-nav-icons');
    assert.equal(navOf('header-content')?.presentation, 'header-nav-menu');
    assert.equal(navOf('full-canvas')?.presentation, 'content-nav-button');
  });

  it('页签与底栏在缺区时降级，详情栏一律不进外壳', () => {
    const slots = bindingsFor(byId('header-content'));
    assert.equal(slots.tabs.state, 'degraded');
    assert.equal(slots.tabs.degradation?.target, 'main');
    assert.equal(slots.footer.state, 'unsupported');
    assert.equal(slots['detail-panel'].state, 'unsupported');
  });

  it('能力声明跟着区域走：有侧区才可收放、有底带才有状态栏', () => {
    assert.equal(featuresFor(byId('sidebar-content'))['rail-collapse'].state, 'provided');
    assert.equal(featuresFor(byId('full-canvas'))['rail-collapse'].state, 'unsupported');
    assert.equal(featuresFor(byId('header-sidebar-content-footer'))['bottom-status'].state, 'provided');
    assert.equal(featuresFor(byId('header-content'))['bottom-status'].state, 'unsupported');
  });
});

describe('几何与断点', () => {
  it('每档 grid 每行的 token 数等于列数', () => {
    for (const layout of LAYOUTS) {
      for (const grid of [layout.grid, layout.mobile, layout.tablet]) {
        if (!grid) continue;
        for (const row of grid.areas) {
          assert.equal(row.trim().split(/\s+/).length, grid.columns.length, `${layout.id} 的网格行 "${row}" 与列数不符`);
        }
      }
    }
  });

  it('窄屏收成一列，且被抽屉化的区不再占格子', () => {
    for (const layout of LAYOUTS) {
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
    const layout = byId('header3-sidebar-content-footer');
    const grid = resolvePartitionGrid(layout, 'desktop');
    assert.match(grid.style, /grid-template-areas:"menu menu"/);
    assert.match(grid.style, /grid-template-columns:232px minmax\(320px, 1fr\)/);
    assert.match(grid.style, /grid-template-rows:32px 44px 36px 1fr 28px/);
    assert.deepEqual([...grid.visibleRegions].sort(), [...layout.regions.map((region) => region.id)].sort());
  });

  it('轨道是结构化策略，不是手写像素串：固定与弹性各归各位', () => {
    const layout = byId('header-sidebar-content-footer');
    assert.deepEqual(
      layout.grid.columns.map((track) => track.kind),
      ['fixed', 'flex'],
    );
    assert.deepEqual(
      layout.grid.rows.map((track) => track.kind),
      ['fixed', 'flex', 'fixed'],
    );
    const content = layout.grid.columns[1]!;
    assert.equal(content.kind, 'flex');
    assert.equal(content.kind === 'flex' ? content.min : undefined, 320);
  });

  it('像素几何与 CSS 出自同一份求解：侧区通高、主内容区吃满剩余', () => {
    const layout = byId('header-sidebar-content-footer');
    const regions = resolvePartitionRegions(layout, 'desktop', { width: 1440, height: 900 });
    const side = regions.find((region) => region.id === 'side')!;
    const content = regions.find((region) => region.id === 'content')!;
    assert.deepEqual(
      { x: side.x, y: side.y, width: side.width, height: side.height, rowSpan: side.rowSpan },
      { x: 0, y: 0, width: 232, height: 900, rowSpan: 3 },
    );
    assert.equal(content.x, 232);
    assert.equal(content.width, 1440 - 232);
    assert.equal(content.height, 900 - 48 - 28);
    // CSS 里的 232px 与像素解里的 232 必须是同一个数
    assert.ok(resolvePartitionGrid(layout, 'desktop').style.includes(`232px`));
  });

  it('窗口收窄时内容区不被压到中档宽度以下，溢出由固定侧栏先撑住', () => {
    const layout = byId('header-sidebar-content-footer');
    const narrow = resolvePartitionRegions(layout, 'desktop', { width: 500, height: 700 });
    const content = narrow.find((region) => region.id === 'content')!;
    const side = narrow.find((region) => region.id === 'side')!;
    assert.equal(side.width, 232);
    assert.ok(content.width >= 320, `内容区被压到 ${content.width}，低于中档 ${320}`);
  });
});

describe('槽位形态按轨道预算定档', () => {
  const navOf = (layout: PartitionLayout, breakpoint: Parameters<typeof createPartitionModel>[1] = 'desktop'): string => {
    const model = createPartitionModel(layout, breakpoint);
    const cell = [...model.cells, ...model.drawers].find((item) => item.regionId === 'side');
    return cell?.slots.find((slot) => slot.id === 'primary-nav')?.presentation ?? 'missing';
  };

  it('轨道写多宽就按多宽定形态：232 是实宽，200 会收成紧凑树', () => {
    const layout = byId('sidebar-content');
    assert.equal(regionTrackBudget(layout.grid, 'side', 'desktop').width, 232);
    assert.equal(navOf(layout), 'side-nav-tree');

    const narrower: PartitionLayout = {
      ...layout,
      grid: { ...layout.grid, columns: [{ kind: 'fixed', px: 200 }, { kind: 'flex', weight: 1, min: 320 }] },
    };
    assert.equal(regionTrackBudget(narrower.grid, 'side', 'desktop').width, 200);
    assert.equal(navOf(narrower), 'side-nav-tree-compact', '200px 侧栏放不下完整树，自动收成紧凑树');
  });

  it('新增的窄侧栏不用在收拢链里单开一条，也能落到图标条', () => {
    const layout = byId('sidebar-content');
    const railish: PartitionLayout = {
      ...layout,
      grid: { ...layout.grid, columns: [{ kind: 'fixed', px: 144 }, { kind: 'flex', weight: 1, min: 320 }] },
    };
    assert.equal(navOf(railish), 'side-rail');
  });

  it('高不够同样参与定档：矮横带拿不到通高树', () => {
    const layout = byId('header-content');
    const header = resolvePartitionRegions(layout, 'desktop', { width: 1440, height: 900 }).find((region) => region.id === 'header')!;
    assert.equal(header.height, 48);
    const model = createPartitionModel(layout, 'desktop');
    const cell = model.cells.find((item) => item.regionId === 'header')!;
    assert.equal(cell.slots.find((slot) => slot.id === 'primary-nav')?.presentation, 'header-nav-menu');
  });
});

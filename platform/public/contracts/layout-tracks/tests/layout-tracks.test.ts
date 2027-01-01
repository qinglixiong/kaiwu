import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYOUT_BREAKPOINT_MIN_WIDTH,
  LAYOUT_BREAKPOINTS,
  LAYOUT_GAP_PX,
  LAYOUT_TRACK_KINDS,
  LAYOUT_WIDTH_STEP_PX,
  LAYOUT_WIDTH_STEPS,
  layoutBreakpointOf,
  layoutTrackCss,
  layoutTrackIsFlexible,
  layoutTracksCss,
  layoutWidthStepPx,
  resolveLayoutRegions,
  resolveLayoutTracks,
  validateLayoutTracks,
} from '../src/index.ts';
import type { LayoutTrack } from '../src/index.ts';

test('轨道策略是封闭五档，且与 CSS 标准轨宽函数一一对应', () => {
  assert.deepEqual([...LAYOUT_TRACK_KINDS], ['fixed', 'flex', 'auto', 'bounded', 'capped']);
  assert.equal(layoutTrackCss({ kind: 'fixed', px: 232 }), '232px');
  assert.equal(layoutTrackCss({ kind: 'flex', weight: 1 }), '1fr');
  assert.equal(layoutTrackCss({ kind: 'flex', weight: 1, min: 480 }), 'minmax(480px, 1fr)');
  assert.equal(layoutTrackCss({ kind: 'auto' }), 'auto');
  assert.equal(layoutTrackCss({ kind: 'auto', min: 320 }), 'minmax(320px, auto)');
  assert.equal(layoutTrackCss({ kind: 'bounded', min: 200, max: 280 }), 'minmax(200px, 280px)');
  assert.equal(layoutTrackCss({ kind: 'capped', max: 320 }), 'fit-content(320px)');
  assert.equal(
    layoutTracksCss([{ kind: 'fixed', px: 232 }, { kind: 'flex', weight: 1, min: 480 }]),
    '232px minmax(480px, 1fr)',
  );
});

test('只有 flex 是弹性轨，其余按声明吃固定或内容尺寸', () => {
  assert.equal(layoutTrackIsFlexible({ kind: 'flex', weight: 2 }), true);
  for (const track of [
    { kind: 'fixed', px: 1 },
    { kind: 'auto' },
    { kind: 'bounded', min: 1, max: 2 },
    { kind: 'capped', max: 2 },
  ] as readonly LayoutTrack[]) {
    assert.equal(layoutTrackIsFlexible(track), false);
  }
});

test('宽档与断点是同一套词汇，阈值只有一份', () => {
  assert.deepEqual([...LAYOUT_WIDTH_STEPS], ['narrow', 'medium', 'wide', 'fluid']);
  assert.equal(LAYOUT_WIDTH_STEP_PX.narrow, 240);
  assert.equal(LAYOUT_WIDTH_STEP_PX.medium, 320);
  assert.equal(LAYOUT_WIDTH_STEP_PX.wide, 480);
  assert.equal(LAYOUT_WIDTH_STEP_PX.fluid, 0);
  assert.equal(layoutWidthStepPx('wide'), 480);
  assert.deepEqual([...LAYOUT_BREAKPOINTS], ['desktop', 'tablet', 'mobile']);
  assert.equal(LAYOUT_BREAKPOINT_MIN_WIDTH.mobile, 0);
  assert.equal(LAYOUT_GAP_PX, 0);
});

test('断点边界：1120 起桌面、768 起平板、再窄是手机', () => {
  assert.equal(layoutBreakpointOf(1440), 'desktop');
  assert.equal(layoutBreakpointOf(1120), 'desktop');
  assert.equal(layoutBreakpointOf(1119.9), 'tablet');
  assert.equal(layoutBreakpointOf(768), 'tablet');
  assert.equal(layoutBreakpointOf(767), 'mobile');
  assert.equal(layoutBreakpointOf(375), 'mobile');
});

test('固定轨 + 弹性轨：剩余空间按权重分给弹性轨', () => {
  const tracks: readonly LayoutTrack[] = [{ kind: 'fixed', px: 232 }, { kind: 'flex', weight: 1 }];
  assert.deepEqual([...resolveLayoutTracks(tracks, 1180)], [232, 948]);
  // 双弹性轨按权重 1:2 分剩余 600
  assert.deepEqual(
    [...resolveLayoutTracks([{ kind: 'fixed', px: 200 }, { kind: 'flex', weight: 1 }, { kind: 'flex', weight: 2 }], 800)],
    [200, 200, 400],
  );
});

test('弹性轨带下限：空间够时按比例长，空间不够时停在下限并把其余轨压到可控', () => {
  const tracks: readonly LayoutTrack[] = [{ kind: 'fixed', px: 232 }, { kind: 'flex', weight: 1, min: 480 }];
  // 1180 - 232 = 948，全给内容区
  assert.deepEqual([...resolveLayoutTracks(tracks, 1180)], [232, 948]);
  // 640 下只剩 408，低于下限 480：可缩轨已到地板，固定侧栏不动，溢出交给外层承担
  const tight = resolveLayoutTracks(tracks, 640);
  assert.equal(tight[0], 232);
  assert.equal(tight[1], 480);
  // 小于侧栏 + 下限时，固定轨仍是硬值，弹性轨吃到 0 以下被夹到 0
  const tiny = resolveLayoutTracks(tracks, 300);
  assert.equal(tiny[0], 232);
  assert.ok(tiny[1]! >= 0);
});

test('有界轨被夹在上下限之间，内容自适应轨按内容给', () => {
  assert.deepEqual([...resolveLayoutTracks([{ kind: 'bounded', min: 200, max: 280 }], 1000)], [200]);
  assert.deepEqual([...resolveLayoutTracks([{ kind: 'bounded', min: 200, max: 280 }], 240)], [200]);
  assert.deepEqual([...resolveLayoutTracks([{ kind: 'capped', max: 320 }], 1000, [180])], [180]);
  assert.deepEqual([...resolveLayoutTracks([{ kind: 'capped', max: 320 }], 1000, [900])], [320]);
  assert.deepEqual([...resolveLayoutTracks([{ kind: 'auto' }], 1000, [64])], [64]);
  assert.deepEqual([...resolveLayoutTracks([{ kind: 'auto', min: 120 }], 1000, [64])], [120]);
});

test('空间不足只收缩可缩轨，固定轨永远是硬值', () => {
  const tracks: readonly LayoutTrack[] = [
    { kind: 'fixed', px: 232 },
    { kind: 'bounded', min: 120, max: 240 },
    { kind: 'flex', weight: 1 },
  ];
  const sizes = resolveLayoutTracks(tracks, 232 + 120 + 40);
  assert.equal(sizes[0], 232);
  assert.ok(sizes[1]! >= 120);
  assert.ok(sizes[2]! >= 0);
  assert.ok(sizes.reduce((sum, value) => sum + value, 0) <= 232 + 120 + 40 + 0.1);
});

test('区域几何：通高侧区跨行，主内容区落在自己那一格', () => {
  const areas = ['side header', 'side tabs', 'side content', 'side footer'];
  const columns: readonly LayoutTrack[] = [{ kind: 'fixed', px: 232 }, { kind: 'flex', weight: 1 }];
  const rows: readonly LayoutTrack[] = [
    { kind: 'fixed', px: 48 },
    { kind: 'fixed', px: 36 },
    { kind: 'flex', weight: 1 },
    { kind: 'fixed', px: 28 },
  ];
  const regions = resolveLayoutRegions(areas, columns, rows, { width: 1440, height: 900 });
  const side = regions.find((region) => region.id === 'side')!;
  const content = regions.find((region) => region.id === 'content')!;
  const footer = regions.find((region) => region.id === 'footer')!;
  assert.deepEqual(
    { x: side.x, y: side.y, width: side.width, height: side.height, columnSpan: side.columnSpan, rowSpan: side.rowSpan },
    { x: 0, y: 0, width: 232, height: 900, columnSpan: 1, rowSpan: 4 },
  );
  assert.equal(content.x, 232);
  assert.equal(content.y, 48 + 36);
  assert.equal(content.width, 1440 - 232);
  assert.equal(content.height, 900 - 48 - 36 - 28);
  assert.equal(footer.y, 900 - 28);
  assert.equal(footer.height, 28);
});

test('区域几何：间距参与偏移与跨格尺寸，点号占位不产生区域', () => {
  const regions = resolveLayoutRegions(
    ['a . b'],
    [{ kind: 'fixed', px: 100 }, { kind: 'fixed', px: 50 }, { kind: 'flex', weight: 1 }],
    [{ kind: 'fixed', px: 20 }],
    { width: 200, height: 20, gap: 10 },
  );
  assert.deepEqual(regions.map((region) => region.id).sort(), ['a', 'b']);
  const b = regions.find((region) => region.id === 'b')!;
  assert.equal(b.x, 100 + 10 + 50 + 10);
  // 200 - 2×10 间隙 = 180 净宽，减掉 100 + 50 固定轨后剩 30 给弹性轨
  assert.equal(b.width, 30);
});

test('声明自检：坏值当场报错，指出是哪一条哪一项', () => {
  assert.deepEqual(validateLayoutTracks([{ kind: 'fixed', px: 232 }]), { ok: true, errors: [] });
  const bad = validateLayoutTracks(
    [{ kind: 'fixed', px: -1 }, { kind: 'flex', weight: 0 }, { kind: 'bounded', min: 300, max: 200 }, { kind: 'wat' }],
    'grid.columns',
  );
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((error) => error.includes('grid.columns[0].px')));
  assert.ok(bad.errors.some((error) => error.includes('grid.columns[1].weight')));
  assert.ok(bad.errors.some((error) => error.includes('grid.columns[2].max 不得小于 min')));
  assert.ok(bad.errors.some((error) => error.includes('grid.columns[3].kind')));
  assert.deepEqual(validateLayoutTracks([]), { ok: false, errors: ['tracks 必须是非空数组'] });
  assert.deepEqual(validateLayoutTracks('nope'), { ok: false, errors: ['tracks 必须是非空数组'] });
});

test('求解是确定性的：同输入同输出，且总和不超过可用长度（除固定轨硬值）', () => {
  const tracks: readonly LayoutTrack[] = [
    { kind: 'fixed', px: 64 },
    { kind: 'bounded', min: 200, max: 260 },
    { kind: 'flex', weight: 1, min: 480 },
  ];
  const once = resolveLayoutTracks(tracks, 1180);
  const twice = resolveLayoutTracks(tracks, 1180);
  assert.deepEqual([...once], [...twice]);
  assert.ok(once.reduce((sum, value) => sum + value, 0) <= 1180 + 0.1);
});

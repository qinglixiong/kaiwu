/**
 * 外壳几何：证明几何全锁——结果只由用户偏好决定，与真实视口宽度无关。
 * 用户裁决（2026-12-19）：侧栏形态、栅格列数、弹窗宽度都不随视口变化；窄屏横向滚动。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LAYOUT_CONST, GEOMETRY_BASE_WIDTH, solveLayout, shouldAutoCollapse } from './layout.mjs';
test('几何与视口宽度无关：任意视口下同一偏好得到完全相同的结果', () => {
    const widths = [320, 390, 767, 768, 900, 1024, 1440, 2560];
    const results = widths.map((viewportWidth) => solveLayout({ viewportWidth, railPreference: 148, rightOpen: true, rightPreference: 320 }));
    for (const result of results)
        assert.deepEqual(result, results[0]);
});
test('不传视口宽度也得到同一结果（几何不再接收视口）', () => {
    const withViewport = solveLayout({ viewportWidth: 390, railPreference: 148, rightOpen: true });
    const without = solveLayout({ railPreference: 148, rightOpen: true });
    assert.deepEqual(withViewport, without);
});
test('左栏永远是列：展开取偏好，收起取 collapsed，任何宽度都不是抽屉', () => {
    const expanded = solveLayout({ viewportWidth: 390, railPreference: 148 });
    assert.equal(expanded.mode, 'desktop');
    assert.deepEqual(expanded.rail, { mode: 'expanded', width: DEFAULT_LAYOUT_CONST.railDefault });
    assert.equal(expanded.drawerOpen, false);
    const collapsed = solveLayout({ viewportWidth: 1440, railPreference: 0 });
    assert.deepEqual(collapsed.rail, { mode: 'collapsed', width: DEFAULT_LAYOUT_CONST.railCollapsed });
    assert.equal(collapsed.drawerOpen, false);
});
test('导航宽度被夹在 railMin–railMax', () => {
    assert.equal(solveLayout({ viewportWidth: 1400, railPreference: 80 }).rail.width, DEFAULT_LAYOUT_CONST.railMin);
    assert.equal(solveLayout({ viewportWidth: 1400, railPreference: 999 }).rail.width, DEFAULT_LAYOUT_CONST.railMax);
});
test('中栏宽按固定基准求解：任何视口都同一值', () => {
    const r = solveLayout({ viewportWidth: 320, railPreference: 148 });
    assert.equal(r.centerWidth, GEOMETRY_BASE_WIDTH - DEFAULT_LAYOUT_CONST.railDefault);
    assert.equal(r.centerTooNarrow, false);
});
// ---- 右栏浮层（console 契约：240/280/0.3/0.7/24） ----
const CONSOLE_CONST = {
    ...DEFAULT_LAYOUT_CONST,
    drawer: 768,
    right: { trackMin: 240, overlayMin: 280, defaultRatio: 0.3, maxRatio: 0.7, edgeGap: 24 },
};
test('右栏：不注入 right 常量时永远 closed', () => {
    const r = solveLayout({ viewportWidth: 1440, railPreference: 148, rightOpen: true });
    assert.deepEqual(r.right, { mode: 'closed', width: 0 });
});
test('右栏：打开是 overlay，不压窄中栏', () => {
    const closed = solveLayout({ viewportWidth: 1440, railPreference: 148 }, CONSOLE_CONST);
    const open = solveLayout({ viewportWidth: 1440, railPreference: 148, rightOpen: true }, CONSOLE_CONST);
    assert.equal(open.right.mode, 'overlay');
    assert.equal(open.centerWidth, closed.centerWidth);
});
test('右栏：宽度固定（基准宽的 30%），视口变化不影响', () => {
    const a = solveLayout({ viewportWidth: 1440, railPreference: 148, rightOpen: true }, CONSOLE_CONST);
    const b = solveLayout({ viewportWidth: 400, railPreference: 148, rightOpen: true }, CONSOLE_CONST);
    assert.equal(a.right.width, Math.round(GEOMETRY_BASE_WIDTH * 0.3));
    assert.equal(b.right.width, a.right.width);
});
test('右栏：偏好被夹在 trackMin..基准宽×maxRatio，浮层下限 overlayMin', () => {
    const small = solveLayout({ viewportWidth: 1440, railPreference: 148, rightOpen: true, rightPreference: 100 }, CONSOLE_CONST);
    assert.equal(small.right.width, 280);
    const big = solveLayout({ viewportWidth: 1440, railPreference: 148, rightOpen: true, rightPreference: 9999 }, CONSOLE_CONST);
    assert.equal(big.right.width, Math.round(GEOMETRY_BASE_WIDTH * 0.7));
});
test('自动收起已退役：几何全锁后恒 false', () => {
    assert.equal(shouldAutoCollapse(320), false);
    assert.equal(shouldAutoCollapse(1440), false);
});

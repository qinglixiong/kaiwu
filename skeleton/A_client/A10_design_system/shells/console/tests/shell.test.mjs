/** 壳体基线套单测：区域词表/断点换结构/左栏收放钳制/右栏浮层几何/几何与令牌源一致。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createShellState, isDrawer, railWidth, gridTemplate, rightOverlayBox, REGIONS, GEOMETRY } from '../src/index.mjs';

test('区域词表＝原五区壳 rail/topbar/tabstrip/content/bottom', () => {
  assert.deepEqual([...REGIONS], ['rail', 'topbar', 'tabstrip', 'content', 'bottom']);
});

test('断点 768 是唯一视口换结构的点', () => {
  assert.equal(isDrawer(768), true);
  assert.equal(isDrawer(769), false);
});

test('左栏收起=0 且不出图标条；展开钳制 min..max', () => {
  assert.equal(railWidth(true), 0);
  assert.equal(railWidth(false, 80), GEOMETRY.rail.minWidth);
  assert.equal(railWidth(false, 999), GEOMETRY.rail.maxWidth);
  assert.equal(railWidth(false), 232);
});

test('grid 摆放：顶栏/标签/底栏通栏；收起或抽屉左栏列宽 0', () => {
  const docked = gridTemplate({});
  assert.match(docked.areas, /"topbar topbar"/);
  assert.match(docked.columns, /^232px 1fr$/);
  assert.equal(gridTemplate({ collapsed: true }).columns, '0 1fr');
  assert.equal(gridTemplate({ drawer: true }).columns, '0 1fr');
});

test('右栏浮层：edgeGap 留白＋比例钳制；抽屉态铺满留白', () => {
  const box = rightOverlayBox({ viewportWidth: 1000, viewportHeight: 800 });
  assert.equal(box.right, 24);
  assert.equal(box.width, 300);
  const wide = rightOverlayBox({ viewportWidth: 1000, viewportHeight: 800, ratio: 0.9 });
  assert.equal(wide.width, 700);
  const small = rightOverlayBox({ viewportWidth: 600, viewportHeight: 800, ratio: 0.1 });
  assert.equal(small.width, GEOMETRY.right.overlayMin);
  const drawer = rightOverlayBox({ viewportWidth: 600, viewportHeight: 800, drawer: true });
  assert.equal(drawer.left, 24);
  assert.equal(drawer.width, null);
});

test('派生态一次求值：docked/drawer＋右栏开关', () => {
  const s = createShellState({ viewportWidth: 1280, rightOpen: true });
  assert.equal(s.mode, 'docked');
  assert.ok(s.rightBox);
  const d = createShellState({ viewportWidth: 700, railCollapsed: true });
  assert.equal(d.mode, 'drawer');
  assert.equal(d.railWidth, 0);
  assert.equal(d.rightBox, null);
});

test('几何 mjs 镜像与令牌源 sh 组一致（单一事实源守门）', () => {
  const sem = JSON.parse(readFileSync(fileURLToPath(new URL('../../../tokens/semantic.json', import.meta.url)), 'utf8'));
  const px = (n) => `${n}px`;
  assert.equal(sem.sh['row-h'].$value, px(GEOMETRY.rowHeight));
  assert.equal(sem.sh['rail-w'].$value, px(GEOMETRY.rail.defaultWidth));
  assert.equal(sem.sh['rail-min'].$value, px(GEOMETRY.rail.minWidth));
  assert.equal(sem.sh['rail-max'].$value, px(GEOMETRY.rail.maxWidth));
  assert.equal(sem.sh['center-min'].$value, px(GEOMETRY.centerMin));
  assert.equal(sem.sh['right-overlay-min'].$value, px(GEOMETRY.right.overlayMin));
  assert.equal(sem.sh['edge-gap'].$value, px(GEOMETRY.right.edgeGap));
  assert.equal(sem.sh['content-inset'].$value, px(GEOMETRY.contentInset));
  assert.equal(sem.sh.breakpoint.$value, px(GEOMETRY.drawerBreakpoint));
});
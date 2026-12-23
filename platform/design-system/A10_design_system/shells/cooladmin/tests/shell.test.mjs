/** cool-admin 外观套壳体单测：区域词表/断点换结构/侧栏折叠全屏宽/几何与令牌源 ca 组一致。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createShellState, isDrawer, sliderWidth, rightWidth, REGIONS, GEOMETRY } from '../src/index.mjs';

test('区域词表＝cool-admin 四区 slider/topbar/process/views', () => {
  assert.deepEqual([...REGIONS], ['slider', 'topbar', 'process', 'views']);
});

test('断点 768 是唯一视口换结构的点', () => {
  assert.equal(isDrawer(768), true);
  assert.equal(isDrawer(769), false);
});

test('侧栏宽：全屏=0、折叠=67、展开=255', () => {
  assert.equal(sliderWidth({ full: true }), 0);
  assert.equal(sliderWidth({ folded: true }), 67);
  assert.equal(sliderWidth({}), 255);
});

test('右列宽＝视口宽－侧栏宽', () => {
  assert.equal(rightWidth(1440, {}), 1185);
  assert.equal(rightWidth(1440, { folded: true }), 1373);
  assert.equal(rightWidth(1440, { full: true }), 1440);
});

test('派生态一次求值：docked/drawer＋折叠/全屏', () => {
  const s = createShellState({ viewportWidth: 1440 });
  assert.equal(s.mode, 'docked');
  assert.equal(s.sliderWidth, 255);
  const d = createShellState({ viewportWidth: 700, folded: true });
  assert.equal(d.mode, 'drawer');
  assert.equal(d.sliderWidth, 67);
});

test('几何 mjs 镜像与令牌源 ca 组一致（单一事实源守门）', () => {
  const sem = JSON.parse(readFileSync(fileURLToPath(new URL('../../../tokens/semantic.json', import.meta.url)), 'utf8'));
  const px = (n) => `${n}px`;
  assert.equal(sem.ca['slider-w'].$value, px(GEOMETRY.sliderWidth));
  assert.equal(sem.ca['slider-fold-w'].$value, px(GEOMETRY.sliderFoldWidth));
  assert.equal(sem.ca['topbar-h'].$value, px(GEOMETRY.topbarHeight));
  assert.equal(sem.ca['logo-h'].$value, px(GEOMETRY.logoHeight));
  assert.equal(sem.ca['search-h'].$value, px(GEOMETRY.searchHeight));
  assert.equal(sem.ca['menu-h'].$value, px(GEOMETRY.menuHeight));
  assert.equal(sem.ca['tab-h'].$value, px(GEOMETRY.tabHeight));
  assert.equal(sem.ca['tab-item-h'].$value, px(GEOMETRY.tabItemHeight));
  assert.equal(sem.ca['view-margin'].$value, px(GEOMETRY.viewMargin));
  assert.equal(sem.ca['view-radius'].$value, px(GEOMETRY.viewRadius));
  assert.equal(sem.ca.breakpoint.$value, px(GEOMETRY.breakpoint));
  assert.equal(sem.ca['slider-bg'].$value, GEOMETRY.sliderBg);
  assert.equal(sem.ca['slider-fg'].$value, GEOMETRY.sliderFg);
});

/* ── SA-1 动效契约与壳样式纯度 ── */
const readText = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const stripVarRefs = (v) => v.replace(/var\([^)]*\)/g, 'var()');
const MOTION_DECL = /(?:transition|animation)\s*:[^;{}]*/g;

test('cooladmin capabilities：motion-reduce=provided', () => {
  const cap = JSON.parse(readText('../capabilities.json'));
  assert.equal(cap.features['motion-reduce'].state, 'provided');
});

test('cooladmin look.css 动效无裸时长/裸缓动，含 prefers-reduced-motion', () => {
  const css = readText('../look.css');
  assert.ok(css.includes('prefers-reduced-motion'), '缺 reduce 规则');
  for (const decl of stripCssComments(css).match(MOTION_DECL) || []) {
    const trimmed = decl.trim();
    if (/^(transition|animation)\s*:\s*none(\s*!important)?($|,)/.test(trimmed)) continue;
    const stripped = stripVarRefs(trimmed);
    assert.ok(/var\(/.test(trimmed), `动效声明未走令牌：${trimmed}`);
    assert.ok(!/\d+(?:\.\d+)?(?:ms|s)\b/.test(stripped.replace(/0ms|0s/g, '')), `动效声明含裸时长：${trimmed}`);
    assert.ok(!/ease-in-out|ease-in|ease-out|cubic-bezier/.test(stripped), `动效声明含裸缓动：${trimmed}`);
  }
});

test('cooladmin look.css 样式纯度：无写死色值/实名字体/裸圆角/主题名分支', () => {
  const body = stripCssComments(readText('../look.css'));
  const issues = [];
  for (const [i, line] of body.split('\n').entries()) {
    if (/#[0-9a-fA-F]{3,8}\b/.test(line)) issues.push(`L${i + 1} hex 色值`);
    if (/rgba?\(/.test(line)) issues.push(`L${i + 1} rgb 色值`);
    if (/hsl\(/.test(line)) issues.push(`L${i + 1} hsl 色值`);
    const ff = line.match(/font-family\s*:\s*([^;]+)/);
    if (ff && !/inherit|var\(/.test(ff[1])) issues.push(`L${i + 1} 实名字体`);
    const rm = line.match(/border-radius\s*:\s*([^;]+)/);
    if (rm && !/var\(|^\s*0\s*$|50%/.test(rm[1])) issues.push(`L${i + 1} 裸圆角 ${rm[1].trim()}`);
    if (/\[data-brand\s*=|\[data-theme\s*=/.test(line)) issues.push(`L${i + 1} 主题名分支`);
  }
  assert.equal(issues.join('\n'), '', issues.join('\n'));
});
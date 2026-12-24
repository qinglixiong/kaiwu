/** cool-admin 外观套壳体单测：区域词表/断点换结构/侧栏折叠全屏宽/壳自身几何三方一致。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createShellState, isDrawer, sliderWidth, rightWidth, REGIONS, GEOMETRY, GEOMETRY_VARS, geometryValue } from '../src/index.mjs';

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

/* ── 几何三方对账：src/geometry.mjs ↔ appearance.json.geometry ↔ look.css --ca-* ── */
const readText = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const stripVarRefs = (v) => v.replace(/var\([^)]*\)/g, 'var()');
const MOTION_DECL = /(?:transition|animation)\s*:[^;{}]*/g;

test('几何单一事实源＝壳自身：geometry.mjs 与 appearance.json 同形一致', () => {
  const appearance = JSON.parse(readText('../appearance.json'));
  assert.equal(appearance.geometrySource.kind, 'shell');
  assert.equal(appearance.geometrySource.file, 'src/geometry.mjs');
  assert.deepEqual(appearance.geometry, GEOMETRY);
});

test('look.css 顶部 --ca-* 私有变量与 geometry.mjs 取值逐一一致；无退役颜色/圆角令牌', () => {
  const css = stripCssComments(readText('../look.css'));
  const declared = Object.fromEntries(
    [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  );
  for (const [varName, path] of Object.entries(GEOMETRY_VARS)) {
    assert.equal(declared[varName], `${geometryValue(path)}px`, `look.css 缺/不一致 ${varName}`);
  }
  const retired = ['--ca-canvas', '--ca-fg', '--ca-fg-2', '--ca-panel', '--ca-line', '--ca-slider-bg', '--ca-slider-fg', '--ca-slider-hover', '--ca-slider-active', '--ca-view-radius'];
  for (const name of retired) assert.ok(!css.includes(name), `look.css 仍引用退役令牌 ${name}`);
});

test('.ca-icon 使用线框描边，避免雪碧符号默认黑色填充成块', () => {
  const css = stripCssComments(readText('../look.css'));
  const rule = css.match(/\.ca-icon\s*\{([^}]*)\}/);
  assert.ok(rule, 'look.css 缺 .ca-icon 规则');
  for (const decl of ['fill: none', 'stroke: currentColor', 'stroke-width: 1.75', 'display: block']) {
    assert.ok(rule[1].includes(decl), `.ca-icon 缺线框声明：${decl}`);
  }
});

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

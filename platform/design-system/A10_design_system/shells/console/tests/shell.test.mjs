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

/* ── SA-1 最小动效契约：令牌源 / 规范追溯 / 能力声明 / 壳样式纯度 ── */
import { existsSync } from 'node:fs';

const readText = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const stripVarRefs = (v) => v.replace(/var\([^)]*\)/g, 'var()');
const MOTION_DECL = /(?:transition|animation)\s*:[^;{}]*/g;

function assertMotionDeclsPure(css, label) {
  const decls = stripCssComments(css).match(MOTION_DECL) || [];
  for (const decl of decls) {
    const trimmed = decl.trim();
    if (/^(transition|animation)\s*:\s*none(\s*!important)?($|,)/.test(trimmed)) continue;
    const stripped = stripVarRefs(trimmed);
    assert.ok(/var\(/.test(trimmed), `${label} 动效声明未走令牌：${trimmed}`);
    assert.ok(!/\d+(?:\.\d+)?(?:ms|s)\b/.test(stripped.replace(/0ms|0s/g, '')), `${label} 动效声明含裸时长：${trimmed}`);
    assert.ok(!/ease-in-out|ease-in|ease-out|cubic-bezier/.test(stripped), `${label} 动效声明含裸缓动：${trimmed}`);
  }
}

function assertShellPure(css, label) {
  const body = stripCssComments(css);
  const issues = [];
  for (const [i, line] of body.split('\n').entries()) {
    if (/#[0-9a-fA-F]{3,8}\b/.test(line)) issues.push(`${label}:L${i + 1} hex 色值`);
    if (/rgba?\(/.test(line)) issues.push(`${label}:L${i + 1} rgb 色值`);
    if (/hsl\(/.test(line)) issues.push(`${label}:L${i + 1} hsl 色值`);
    const ff = line.match(/font-family\s*:\s*([^;]+)/);
    if (ff && !/inherit|var\(/.test(ff[1])) issues.push(`${label}:L${i + 1} 实名字体`);
    const rm = line.match(/border-radius\s*:\s*([^;]+)/);
    if (rm && !/var\(|^\s*0\s*$|50%/.test(rm[1])) issues.push(`${label}:L${i + 1} 裸圆角 ${rm[1].trim()}`);
    if (/\[data-brand\s*=|\[data-theme\s*=/.test(line)) issues.push(`${label}:L${i + 1} 主题名分支`);
  }
  assert.equal(issues.join('\n'), '', issues.join('\n'));
}

test('动效令牌源：semantic.json 三档时长＋三条曲线，tokens.css 同名令牌且 reduce 下三档归零', () => {
  const sem = JSON.parse(readText('../../../tokens/semantic.json'));
  for (const d of ['fast', 'base', 'slow']) assert.ok(sem.motion.duration[d], `motion.duration.${d}`);
  for (const e of ['standard', 'enter', 'exit']) assert.ok(sem.motion.ease[e], `motion.ease.${e}`);
  const tokens = readText('../../../tokens/generated/tokens.css');
  for (const n of ['--motion-duration-fast', '--motion-duration-base', '--motion-duration-slow', '--motion-ease-standard', '--motion-ease-enter', '--motion-ease-exit']) {
    assert.ok(tokens.includes(n), `tokens.css 缺 ${n}`);
  }
  const reduceBlock = tokens.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
  for (const n of ['--motion-duration-fast', '--motion-duration-base', '--motion-duration-slow']) {
    assert.match(reduceBlock, new RegExp(`${n}\\s*:\\s*0ms`), `reduce 块 ${n} 未归零`);
  }
});

test('动效规范追溯：动效.md 存在，rules.json 登记 M-01..M-05 至少 3 条', () => {
  assert.ok(existsSync(fileURLToPath(new URL('../../../guidelines/动效.md', import.meta.url))), '动效.md 缺失');
  const rules = JSON.parse(readText('../../../guidelines/rules.json'));
  const mRules = rules.rules.filter((r) => /^M-\d{2}$/.test(r.id || ''));
  assert.ok(mRules.length >= 3, `M- 规则仅 ${mRules.length} 条`);
});

test('两壳 capabilities：motion-reduce 均为 provided', () => {
  for (const rel of ['../capabilities.json', '../../cooladmin/capabilities.json']) {
    const cap = JSON.parse(readText(rel));
    assert.equal(cap.features['motion-reduce'].state, 'provided', `${rel} motion-reduce`);
  }
});

test('两壳 look.css 动效无裸时长/裸缓动，且接入 prefers-reduced-motion', () => {
  for (const rel of ['../look.css', '../../cooladmin/look.css']) {
    const css = readText(rel);
    assert.ok(css.includes('prefers-reduced-motion'), `${rel} 缺 reduce 规则`);
    assertMotionDeclsPure(css, rel);
  }
});

test('两壳 look.css 样式纯度：无写死色值/实名字体/裸圆角/主题名分支', () => {
  assertShellPure(readText('../look.css'), 'console/look.css');
  assertShellPure(readText('../../cooladmin/look.css'), 'cooladmin/look.css');
});

test('验收台壳 shell.css：动效无裸时长、含 reduce 规则、样式纯度（另一并行工人在改，当前可能暂红）', () => {
  const shellCss = readText('../../../../../delivery/I01_build/generators/derived-project/shell/shell.css');
  assert.ok(shellCss.includes('prefers-reduced-motion'), 'derived shell.css 缺 reduce 规则');
  assertMotionDeclsPure(shellCss, 'derived/shell.css');
  assertShellPure(shellCss, 'derived/shell.css');
});
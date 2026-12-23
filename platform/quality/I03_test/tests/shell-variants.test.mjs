// 壳变体门禁测试：验收台默认壳令牌对齐 + 可选第二套壳「驾驶舱五区」（壳变体，非主题/非 appearance）。
// 运行：node --test platform/quality/I03_test/tests/shell-variants.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GEOMETRY as CONSOLE_GEOMETRY } from '../../../design-system/A10_design_system/shells/console/src/geometry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const shellDir = path.join(platformRoot, 'delivery/I01_build/generators/derived-project/shell');
const read = (p) => fs.readFileSync(p, 'utf8');

const shellCss = read(path.join(shellDir, 'shell.css'));
const viewCss = read(path.join(shellDir, 'view.css'));
const shellJs = read(path.join(shellDir, 'shell.js'));
const template = read(path.join(shellDir, 'index.template.html'));

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/* A10 生成令牌定义表（tokens.css + themes.css），壳本地 --cr-* 变量在 shell.css 内自行定义 */
const tokensCss = read(path.join(platformRoot, 'design-system/A10_design_system/tokens/generated/tokens.css'));
const themesCss = read(path.join(platformRoot, 'design-system/A10_design_system/tokens/generated/themes.css'));
const defined = new Set();
for (const m of (tokensCss + '\n' + themesCss).matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(m[1]);
for (const m of shellCss.matchAll(/(--cr-[a-z-]*)\s*:/g)) defined.add(m[1]);

const cssFiles = [
  ['shell.css', shellCss],
  ['view.css', viewCss],
];

test('A1 壳样式无 var(--token, 兜底值) 写法', () => {
  for (const [name, css] of cssFiles) {
    const fb = css.match(/var\(\s*--[a-z0-9-]+\s*,/g) || [];
    assert.equal(fb.length, 0, `${name} 仍有 ${fb.length} 处令牌兜底`);
  }
});

test('A2 壳样式每个 var(--token) 都在 A10 令牌表或壳本地槽位变量中有定义', () => {
  for (const [name, css] of cssFiles) {
    const used = new Set();
    for (const m of css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)) used.add(m[1]);
    const missing = [...used].filter((n) => !defined.has(n));
    assert.deepEqual(missing, [], `${name} 引用了未定义令牌：${missing.join(', ')}`);
  }
});

test('A3 壳样式无裸时长 transition/animation（时长只走 --motion-duration-*）', () => {
  for (const [name, css] of cssFiles) {
    const bare = stripComments(css).match(/(?:transition|animation)[^;}]*\b\d+(?:\.\d+)?(?:ms|s)\b/g) || [];
    assert.deepEqual(bare, [], `${name} 存在裸时长：${bare.join(' | ')}`);
  }
});

test('A4 壳样式与脚本都接 prefers-reduced-motion', () => {
  assert.match(shellCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(shellJs, /matchMedia\(['"]\(prefers-reduced-motion:\s*reduce\)['"]\)/);
  assert.match(shellJs, /dataset\.motion/);
});

test('B1 五区壳变体样式段存在，几何取自壳自持 --cr-console-* 变量（对齐 console 壳 GEOMETRY）', () => {
  assert.match(shellCss, /\[data-shell="console"\]/);
  const localVars = ['--cr-console-row-h', '--cr-console-gap', '--cr-console-rail-w', '--cr-console-inset'];
  for (const tok of localVars) assert.ok(shellCss.includes(tok), `五区段缺少 ${tok}`);
  const declared = Object.fromEntries(
    [...stripComments(shellCss).matchAll(/(--cr-console-[a-z-]+)\s*:\s*([^;]+);/g)].map(([, n, v]) => [n, v.trim()]),
  );
  assert.equal(declared['--cr-console-row-h'], `${CONSOLE_GEOMETRY.rowHeight}px`);
  assert.equal(declared['--cr-console-gap'], `${CONSOLE_GEOMETRY.gap}px`);
  assert.equal(declared['--cr-console-rail-w'], `${CONSOLE_GEOMETRY.rail.defaultWidth}px`);
  assert.equal(declared['--cr-console-inset'], `${CONSOLE_GEOMETRY.contentInset}px`);
});

test('B2 壳样式去注释后无裸色值（hex/rgb/rgba/hsl）', () => {
  for (const [name, css] of cssFiles) {
    const body = stripComments(css);
    const hex = body.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    const rgb = body.match(/rgba?\([^)]*\)/g) || [];
    const hsl = body.match(/hsla?\([^)]*\)/g) || [];
    assert.deepEqual([...hex, ...rgb, ...hsl], [], `${name} 存在裸色值`);
  }
});

test('B3 壳样式无实名字体栈（font-family 只允许 var() 或 inherit）', () => {
  for (const [name, css] of cssFiles) {
    for (const m of stripComments(css).matchAll(/font-family:\s*([^;}]+)/g)) {
      const value = m[1].trim();
      assert.ok(value.includes('var(') || value === 'inherit', `${name} 出现实名字体栈：${value}`);
    }
  }
});

test('B4 壳样式无裸 border-radius 数值（只允许 var() / 0 / 50%）', () => {
  for (const [name, css] of cssFiles) {
    for (const m of stripComments(css).matchAll(/border-radius:\s*([^;}]+)/g)) {
      const cleaned = m[1].replace(/var\(--[a-z0-9-]+\)/g, '').replace(/50%/g, '').replace(/\b0\b/g, '').replace(/[0-9.]+px/g, '').replace(/[\s,/()]/g, '');
      assert.equal(cleaned, '', `${name} 存在裸圆角数值：${m[1].trim()}`);
    }
  }
});

test('B5 五区是壳轴变体，不含 [data-brand]/[data-theme] 主题名分支', () => {
  for (const [name, css] of cssFiles) {
    assert.doesNotMatch(css, /\[data-brand=/, `${name} 出现 data-brand 主题分支`);
    assert.doesNotMatch(css, /\[data-theme=/, `${name} 出现 data-theme 主题分支`);
  }
});

test('B6 模板含五区节点与壳切换控件，默认壳下 tabstrip/bottom 隐藏', () => {
  assert.match(template, /class="tabstrip"/);
  assert.match(template, /class="bottom"/);
  assert.match(template, /id="tab-current"/);
  assert.match(template, /id="bottom-stamp"/);
  assert.match(template, /id="bottom-current"/);
  assert.match(template, /data-shell-option="console-review"/);
  assert.match(template, /data-shell-option="console"/);
  assert.match(template, /console-shell/);
  assert.match(shellCss, /\.tabstrip,\s*\.bottom\{display:none\}/);
});

test('C1 产物 index.html 含 console-shell 存储键与 data-shell 逻辑', () => {
  const product = read(path.join(repoRoot, 'projects/console/out/index.html'));
  assert.match(product, /console-shell/);
  assert.match(product, /data-shell/);
});

test('C2 默认壳关键槽位值未被改动', () => {
  assert.match(shellCss, /--cr-row-min-h:\s*var\(--size-row-compact\)/);
  assert.match(shellCss, /\.shell\{[^}]*grid-template-rows:var\(--cr-topbar-height\)/);
  assert.match(shellCss, /\.body\{[^}]*grid-template-columns:var\(--cr-sidebar-width\)/);
});

import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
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
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGIONS, OVERLAY_SLOTS, GEOMETRY } from '../src/geometry.ts';
import { isOverlaySlot, createShellState, isDrawer } from '../src/shell.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');
const FRONTEND = path.resolve(ASSET, '../..');
const read = (rel: string) => fs.readFileSync(path.resolve(ASSET, rel), 'utf8');
const appearance = JSON.parse(read('appearance/appearance.json'));
const shellCss = read('appearance/shell.css');
const geometryCss = fs.readFileSync(path.resolve(FRONTEND, 'tokens/cockpit-tokens/appearance/shell-geometry.generated.css'), 'utf8');

/** GEOMETRY 路径 → cockpit-tokens 几何变量名（由 shell/console/contract.json 生成的镜像）。 */
const GENERATED_CSS_MIRROR: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['--kw-c-shell-row-height', ['rowHeight']],
  ['--kw-c-shell-gutter', ['gutter']],
  ['--kw-c-shell-gap', ['gap']],
  ['--kw-c-rail-width', ['rail', 'defaultWidth']],
  ['--kw-c-rail-collapsed-width', ['rail', 'collapsedWidth']],
  ['--kw-c-rail-min', ['rail', 'minWidth']],
  ['--kw-c-rail-max', ['rail', 'maxWidth']],
  ['--kw-c-shell-right-overlay-min', ['right', 'overlayMin']],
  ['--kw-c-shell-right-edge-gap', ['right', 'edgeGap']],
  ['--kw-c-shell-content-inset', ['contentInset']],
];

function valueAt(valuePath: readonly string[]): unknown {
  return valuePath.reduce<unknown>((acc, key) => (acc != null && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : acc), GEOMETRY);
}

describe('SHELL-01/02 五区公开契约与几何唯一源', () => {
  it('五区 ID 与顺序冻结，Overlay 槽位不属于五区', () => {
    assert.deepEqual([...REGIONS], ['rail', 'topbar', 'tabstrip', 'content', 'bottom']);
    assert.deepEqual([...OVERLAY_SLOTS], ['right-overlay']);
    assert.equal((REGIONS as readonly string[]).includes('right-overlay'), false);
    assert.equal(isOverlaySlot('right-overlay'), true);
    assert.equal(isOverlaySlot('rail'), false);
  });

  it('appearance anatomy = 五区 + 覆盖槽位，且显式声明 overlaySlots', () => {
    assert.deepEqual(appearance.anatomy, [...REGIONS, ...OVERLAY_SLOTS]);
    assert.deepEqual(appearance.overlaySlots, [...OVERLAY_SLOTS]);
  });

  it('geometrySource 指向真实存在的 TypeScript 源文件（不再引用 .mjs）', () => {
    assert.equal(appearance.geometrySource.file, 'src/geometry.ts');
    assert.equal(existsSync(path.resolve(ASSET, appearance.geometrySource.file)), true);
    assert.doesNotMatch(read('src/geometry.ts'), /geometry\.mjs/);
    assert.doesNotMatch(shellCss, /geometry\.mjs/);
    assert.doesNotMatch(read('appearance/appearance.json'), /geometry\.mjs/);
  });

  it('GEOMETRY 与 appearance.json.geometry 同形一致', () => {
    assert.deepEqual(appearance.geometry, JSON.parse(JSON.stringify(GEOMETRY)));
  });

  it('cockpit-tokens 生成的几何变量与 GEOMETRY 一致', () => {
    for (const [cssVar, valuePath] of GENERATED_CSS_MIRROR) {
      const expected = valueAt(valuePath);
      assert.equal(typeof expected, 'number', `${cssVar} 路径应指向数值`);
      assert.match(geometryCss, new RegExp(`${cssVar}:\\s*${expected}px;`), `${cssVar} 与 GEOMETRY.${valuePath.join('.')} 不一致`);
    }
  });

  it('drawerBreakpoint 冻结为 768，与抽屉换结构判定一致', () => {
    assert.equal(GEOMETRY.drawerBreakpoint, 768);
    assert.equal(isDrawer(768), true);
    assert.equal(isDrawer(769), false);
  });

  it('视口矩阵：桌面停靠 / 窄屏抽屉结构切换', () => {
    for (const width of [1920, 1440, 1280, 1024, 769]) {
      const s = createShellState({ viewportWidth: width, viewportHeight: 900 });
      assert.equal(s.mode, 'docked', `${width} 应为 docked`);
      assert.equal(s.grid.columns, '232px 1fr');
    }
    for (const width of [768, 390, 360]) {
      const s = createShellState({ viewportWidth: width, viewportHeight: 844 });
      assert.equal(s.mode, 'drawer', `${width} 应为 drawer`);
      assert.equal(s.grid.columns, '0 1fr');
      assert.equal(isDrawer(width), true);
    }
  });

  it('右侧覆盖层始终是可选项：关闭时为 null，打开时受视口比例约束', () => {
    assert.equal(createShellState({ rightOpen: false }).rightBox, null);
    const box = createShellState({ viewportWidth: 1440, viewportHeight: 900, rightOpen: true, rightRatio: 0.3 }).rightBox;
    assert.ok(box);
    assert.equal(box.width, 432);
    assert.equal(box.right, 24);
    assert.equal(createShellState({ viewportWidth: 390, viewportHeight: 844, rightOpen: true }).rightBox?.width, null);
  });
});

describe('SHELL-09 状态参考页 preview/index.html 与驾驶舱资产栈一致', () => {
  const preview = path.resolve(ASSET, 'preview/index.html');
  const html = fs.readFileSync(preview, 'utf8');

  it('引用的样式文件全部存在，且不再引用已退役的 design-tokens / look.css', () => {
    const hrefs = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].flatMap((m) => (m[1] ? [m[1]] : []));
    assert.ok(hrefs.length >= 10, `预览页应加载 10 份驾驶舱样式，实际 ${hrefs.length}`);
    assert.ok(hrefs.some((h) => h.endsWith('appearance/shell.css')), '必须加载 console/appearance/shell.css');
    assert.ok(!html.includes('design-tokens') && !html.includes('look.css'), '不得残留已退役的 design-tokens / look.css 引用');
    for (const href of hrefs) {
      const resolved = path.resolve(path.dirname(preview), href);
      assert.ok(fs.existsSync(resolved), `预览页引用了不存在的样式：${href}`);
    }
  });

  it('页面只消费 cockpit 主题与 --kw-* 令牌，不写死颜色', () => {
    assert.match(html, /data-theme="cockpit"/);
    const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
    assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(styleBlock), '预览页自带样式不得写死颜色');
    assert.ok(!/--(color|space|text|radius|sh)-/.test(styleBlock), '预览页自带样式不得消费旧令牌前缀');
    assert.ok(html.includes('--kw-s-') && html.includes('--kw-c-rail-width'));
  });

  it('使用冻结的五区结构类（kw-shell / kw-rail / kw-center / kw-right / kw-bottom-wrap）', () => {
    for (const cls of ['class="kw-shell"', 'class="kw-rail kw-panel"', 'class="kw-center kw-panel"', 'class="kw-bottom-wrap kw-panel"', 'class="kw-right"', 'class="kw-rail-space"']) {
      assert.ok(html.includes(cls), `预览页缺少结构类：${cls}`);
    }
  });
});
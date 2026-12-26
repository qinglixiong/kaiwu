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
import { REGIONS, OVERLAY_SLOTS, GEOMETRY, GEOMETRY_VARS, geometryValue } from '../src/geometry.ts';
import { isOverlaySlot, createShellState, isDrawer } from '../src/shell.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET = path.resolve(HERE, '..');
const read = (rel: string) => fs.readFileSync(path.resolve(ASSET, rel), 'utf8');
const appearance = JSON.parse(read('appearance/appearance.json'));
const lookCss = read('appearance/look.css');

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
    assert.doesNotMatch(lookCss, /geometry\.mjs/);
    assert.doesNotMatch(read('appearance/appearance.json'), /geometry\.mjs/);
  });

  it('GEOMETRY 与 appearance.json.geometry 同形一致', () => {
    assert.deepEqual(appearance.geometry, JSON.parse(JSON.stringify(GEOMETRY)));
  });

  it('look.css 的 --sh-* 镜像值与 GEOMETRY 三方一致', () => {
    const rootBlock = lookCss.match(/:root\{([\s\S]*?)\n\}/)?.[1];
    assert.ok(rootBlock, '缺少 :root 壳几何变量块');
    const cssVars = new Map<string, string>();
    for (const m of rootBlock.matchAll(/(--sh-[a-z-]+)\s*:\s*([^;]+);/g)) cssVars.set(m[1]!, m[2]!.trim());
    for (const [cssVar, valuePath] of Object.entries(GEOMETRY_VARS)) {
      const expected = geometryValue(valuePath);
      assert.equal(typeof expected, 'number', `${cssVar} 路径应指向数值`);
      assert.equal(cssVars.get(cssVar), `${expected}px`, `${cssVar} 与 GEOMETRY.${valuePath.join('.')} 不一致`);
    }
    for (const key of cssVars.keys()) {
      assert.ok(key in GEOMETRY_VARS, `look.css 存在未登记的壳几何变量 ${key}`);
    }
  });

  it('768 断点在 CSS 媒体查询、--sh-breakpoint 与 GEOMETRY 中一致', () => {
    const bp = GEOMETRY.drawerBreakpoint;
    assert.match(lookCss, new RegExp(`@media \\(max-width:${bp}px\\)`));
    assert.match(lookCss, new RegExp(`--sh-breakpoint:${bp}px;`));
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

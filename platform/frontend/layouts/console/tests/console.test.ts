import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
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
import { createShellState, isDrawer, railWidth, gridTemplate, rightOverlayBox } from '../src/shell.ts';
import { GEOMETRY } from '../src/geometry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const appearance = JSON.parse(fs.readFileSync(path.resolve(HERE, '../appearance/appearance.json'), 'utf8'));

describe('console 布局契约测试', () => {
  it('外观契约几何与内核 GEOMETRY 单一事实一致', () => {
    assert.deepEqual(appearance.geometry, JSON.parse(JSON.stringify(GEOMETRY)));
  });
  it('docked/drawer 断点与左栏收放', () => {
    assert.equal(isDrawer(768), true);
    assert.equal(isDrawer(769), false);
    assert.equal(railWidth(true), 0);
    assert.equal(railWidth(false, 40), 120);
    assert.equal(railWidth(false, 400), 320);
    assert.equal(createShellState({ viewportWidth: 600 }).mode, 'drawer');
    assert.equal(createShellState({ viewportWidth: 1280 }).mode, 'docked');
    assert.equal(gridTemplate({ collapsed: true }).columns, '0 1fr');
  });
  it('断点 768 下内容区取消 centerMin 最小宽度，避免窄屏整页横向溢出', () => {
    const css = fs.readFileSync(path.resolve(HERE, '../appearance/look.css'), 'utf8');
    const mediaBody = css.match(/@media \(max-width:768px\)\{([\s\S]*?)\n\}/)?.[1];
    assert.ok(mediaBody, '缺少 768 断点媒体查询');
    assert.match(mediaBody, /\.content\{min-width:0\}/);
  });
  it('右栏浮层比例钳制与抽屉铺满', () => {
    const docked = rightOverlayBox({ viewportWidth: 1280, viewportHeight: 800, ratio: 0.3 });
    assert.equal(docked.width, 384);
    assert.equal(docked.right, 24);
    assert.equal(rightOverlayBox({ viewportWidth: 1280, viewportHeight: 800, ratio: 0.99 }).width, 896);
    assert.equal(rightOverlayBox({ viewportWidth: 600, viewportHeight: 800, drawer: true }).width, null);
    assert.equal(createShellState({ rightOpen: false }).rightBox, null);
  });
});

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
  it('底栏状态条垂直居中：状态内容在行内 flex 居中，不与行顶对齐', () => {
    const css = fs.readFileSync(path.resolve(HERE, '../appearance/shell.css'), 'utf8');
    assert.match(css, /\.kw-status\s*\{[^}]*display:\s*flex[^}]*align-items:\s*center/, '状态条应作为 flex 容器垂直居中');
    assert.match(css, /\.kw-status\s*\{[^}]*flex:\s*1 1 auto/, '状态条应占满行内剩余宽度');
    assert.match(css, /\.kw-status-item\s*\{[^}]*align-items:\s*center/, '状态项内图标与文字应居中对齐');
  });
  it('内容列与滚动区不设最小宽度，避免窄屏整页横向溢出', () => {
    const css = fs.readFileSync(path.resolve(HERE, '../appearance/shell.css'), 'utf8');
    // 驾驶舱实现用 JS 断点换结构（createShellState 已测），CSS 侧靠 min-width:0 允许内容列收缩。
    assert.match(css, /\.kw-main-col\s*\{[^}]*min-width:\s*0/, '内容列应允许收缩');
    assert.match(css, /\.kw-center\s*\{[^}]*overflow:\s*auto/, '内容区应自行滚动而不撑宽整页');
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

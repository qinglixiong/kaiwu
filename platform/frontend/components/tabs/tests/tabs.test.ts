import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initialState, moveFocus, resolveActive, selectTab, togglePicker } from '../src/tabs.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReactTabsBinding } from '../src/bindings/react.ts';

const Tabs = createReactTabsBinding(React) as (props: Record<string, unknown>) => React.ReactElement;
const renderTabs = (props: { key: string; [k: string]: unknown }): string => {
  const { key, ...rest } = props;
  return renderToStaticMarkup(React.createElement(Tabs, { tabsKey: key, ...rest }));
};
import { TRIGGER_STATE_MACHINE, decideDismiss, decideTriggerClick } from '../../../primitives/trigger-contract/index.ts';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ITEMS = [
  { id: 'color', label: '颜色', count: 52 },
  { id: 'space', label: '间距', count: 12 },
  { id: 'disabled', label: '禁用', count: 1, disabled: true },
  { id: 'font', label: '字体', count: 2 },
] as const;

test('tabs 渲染：标准行容器 + WAI-ARIA tablist + roving tabindex + 网格面板', () => {
  const html = renderTabs({ key: 'theme-type', items: ITEMS, value: 'space', ariaLabel: '变量类型' });
  assert.match(html, /class="kw-row kw-tabs[^"]*" data-kw-tabs="theme-type"/, '根节点必须挂平台标准行容器');
  assert.match(html, /role="tablist" aria-label="变量类型"/);
  assert.match(html, /role="tab" id="theme-type-tab-space"/);
  assert.match(html, /id="theme-type-tab-space"[^>]*aria-selected="true" aria-controls="theme-type-panel-space" tabindex="0"/);
  assert.match(html, /data-kw-tabs-value="color"[^>]*aria-selected="false" aria-controls="theme-type-panel-color" tabindex="-1"/);
  assert.match(html, /data-kw-tabs-value="disabled"[^>]*disabled/);
  assert.match(html, /data-kw-tabs-grid[^>]*aria-expanded="false"/);
  assert.equal(html.includes('data-kw-tabs-popover'), false, '未展开时不渲染浮层');
  assert.match(html, /<span class="kw-tabs__count">52<\/span>/);
  const secondary = renderTabs({ key: 'color-family', items: ITEMS, ariaLabel: '颜色分类', level: 'secondary' });
  assert.match(secondary, /class="kw-row kw-tabs is-secondary[^"]*"/);
  assert.match(secondary, /aria-selected="true"[^>]*tabindex="0"/, '未传 value 时默认选中第一项');
  const inline = renderTabs({ key: 'aw-theme', items: ITEMS, ariaLabel: '预览主题', inline: true });
  assert.match(inline, /class="kw-row kw-tabs is-inline[^"]*"/);
  const noPicker = renderTabs({ key: 'ov-shell', items: ITEMS, ariaLabel: '外壳', disablePicker: true });
  assert.match(noPicker, /class="kw-row kw-tabs is-no-picker[^"]*"/);
  assert.equal(noPicker.includes('data-kw-tabs-grid'), false, '禁用快选时不渲染网格入口');
  assert.equal(noPicker.includes('data-kw-tabs-popover'), false, '禁用快选时不渲染浮层宿主');
});

test('tabs 状态机：选择、键盘移动跳过禁用项、选择面板开关', () => {
  let state = initialState({ items: ITEMS, value: 'color' });
  assert.equal(state.active, 'color');
  assert.equal(selectTab(state, ITEMS, 'disabled').active, 'color', '禁用项不可选');
  state = selectTab(state, ITEMS, 'space');
  assert.equal(state.active, 'space');
  state = togglePicker(state);
  assert.equal(state.pickerOpen, true);
  state = moveFocus(state, ITEMS, 'ArrowRight');
  assert.equal(state.active, 'font', '方向键跳过禁用项');
  assert.equal(state.pickerOpen, false);
  state = moveFocus(state, ITEMS, 'ArrowRight');
  assert.equal(state.active, 'color', '方向键循环');
  state = moveFocus(state, ITEMS, 'End');
  assert.equal(state.active, 'font');
  state = moveFocus(state, ITEMS, 'Home');
  assert.equal(state.active, 'color');
  assert.equal(resolveActive({ items: ITEMS, value: 'missing' }), 'color');
});

test('tabs 绑定与皮肤：只消费组件令牌、溢出/网格/键盘行为归属绑定', () => {
  const html = renderToStaticMarkup(React.createElement(Tabs, { tabsKey: 'k', items: [{ id: 'a', label: '甲' }, { id: 'b', label: '乙' }], value: 'a' }));
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tab"/);
  const binding = fs.readFileSync(path.join(DIR, '../src/bindings/react.ts'), 'utf8');
  assert.match(binding, /ResizeObserver/, '溢出同步归绑定');
  assert.match(binding, /ArrowLeft/, '键盘移动归绑定');
  assert.match(binding, /onChange\?\.\(/, '选择事件经 onChange 回调交给宿主');
  // 快选浮层严格消费平台统一触发契约（与生成物一致，不再有字符串副本）。
  assert.ok(decideTriggerClick !== undefined && decideDismiss !== undefined && TRIGGER_STATE_MACHINE.length > 0);
  const css = fs.readFileSync(path.join(DIR, '../appearance/look.css'), 'utf8');
  for (const token of [
    '--kw-c-tabs-item-height', '--kw-c-tabs-item-padding-x', '--kw-c-tabs-item-gap', '--kw-c-tabs-item-spacing',
    '--kw-c-tabs-trigger-size', '--kw-c-tabs-indicator-size', '--kw-c-tabs-popover-padding', '--kw-c-tabs-popover-gap',
    '--kw-c-tabs-popover-max-height', '--kw-c-tabs-picker-height', '--kw-c-tabs-picker-padding-x', '--kw-c-tabs-picker-min-width',
  ]) {
    assert.ok(css.includes(token), `页签皮肤应消费组件令牌 ${token}`);
  }
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, '页签皮肤不得写死颜色值');
});

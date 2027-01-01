import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Select } from '../src/component.ts';
import { toReactSelectNode } from '../index.ts';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactSelectNode(React, node) as React.ReactElement);
import type { SelectOption } from '../src/component.ts';
import { createSelectBehavior as createBehavior } from '../src/behavior.ts';

const OPTIONS = [
  { value: 'a', label: '甲' },
  { value: 'b', label: '乙', disabled: true },
  { value: 'c', label: '丙' },
];

describe('select 能力资产 · 结构/值/校验/键盘/无障碍/事件委托', () => {
  it('WAI-ARIA APG 结构与无障碍属性', () => {
    const html = renderToHtml(Select({ id: 'pick', label: '选择', options: OPTIONS, value: 'c', open: true, name: 'pick' }), { eventHandlers: 'omit' });
    assert.match(html, /role="combobox"/);
    assert.match(html, /aria-haspopup="listbox"/);
    assert.match(html, /aria-expanded="true"/);
    assert.match(html, /aria-controls="pick-listbox"/);
    assert.match(html, /role="listbox"/);
    assert.match(html, /aria-selected="true"/);
    assert.match(html, /aria-disabled="true"/);
    assert.match(html, /data-select-value="true"/);
    assert.doesNotMatch(html, /\bon[a-z]+=/i);
    assert.doesNotMatch(renderToHtml(Select({ options: OPTIONS, onChange: () => {} })), /\bonchange=/i);
  });

  it('值校验：空选项与非法选项拒绝', () => {
    assert.throws(() => Select({ options: [] }), /非空数组/);
    assert.throws(() => Select({ options: [{ value: 'x' }] as unknown as SelectOption[] }), /\{ value, label/);
  });

  it('键盘与状态：ArrowDown 跳过禁用项、Enter 选择、Escape 关闭', () => {
    const changes: Array<string | number> = [];
    const b = createBehavior({ name: 'pick', options: OPTIONS, onChange: (v) => changes.push(v) });
    b.dispatch({ type: 'keydown', key: 'ArrowDown' });
    assert.equal(b.getState().open, true);
    b.dispatch({ type: 'keydown', key: 'ArrowDown' });
    assert.equal(b.getState().activeIndex, 2, '跳过 disabled 选项');
    b.dispatch({ type: 'keydown', key: 'Enter' });
    assert.deepEqual(changes, ['c']);
    assert.equal(b.getState().open, false);
    b.dispatch({ type: 'keydown', key: 'ArrowDown' });
    b.dispatch({ type: 'keydown', key: 'Escape' });
    assert.equal(b.getState().open, false);
    assert.equal(b.dispatch({ type: 'select', index: 1 }), true, '禁用选项不触发选择');
    assert.equal(changes.length, 1);
    const html = renderToHtml(Select(b.toProps()), { eventHandlers: 'omit' });
    assert.match(html, /data-select-value="c"/);
    assert.match(html, /data-open="false"/);
  });

  it('可搜索大列表：展开时渲染搜索输入与独立浮层，收起时隐藏列表但保留 aria-controls 目标', () => {
    const open = renderToHtml(Select({ id: 'pick', options: OPTIONS, open: true, searchable: true, searchPlaceholder: '搜索外壳' }));
    assert.match(open, /class="select__popover"/);
    assert.match(open, /class="select__search"/);
    assert.match(open, /placeholder="搜索外壳"/);
    assert.match(open, /class="select__menu select__menu--inline"/);
    assert.doesNotMatch(open, /\bon[a-z]+=/i);
    const closed = renderToHtml(Select({ id: 'pick', options: OPTIONS, searchable: true }));
    assert.match(closed, /<div class="select__popover" hidden=""><ul class="select__menu select__menu--inline" id="pick-listbox" role="listbox" hidden="">/);
    assert.doesNotMatch(closed, /class="select__search"/);
    assert.match(closed, /aria-controls="pick-listbox"/);
    assert.match(closed, /甲/);
  });
});

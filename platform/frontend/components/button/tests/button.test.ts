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
import { Button } from '../src/button.ts';
import type { VNode } from '#kaiwu/view-runtime';
import { createButtonController } from '../src/controller.ts';
import { buttonActions, buttonReducer, selectButtonBusy } from '../src/state.ts';

describe('button 契约测试', () => {
  it('默认声明输出 button VNode 与标准属性', () => {
    const v = Button({}, '保存');
    assert.equal(v.tag, 'button');
    assert.equal(v.props.class, 'button');
    assert.equal(v.props['data-variant'], 'solid');
    assert.equal(v.props['data-tone'], 'brand');
    assert.equal(v.props['data-size'], 'md');
    assert.equal(v.props['data-state'], 'default');
    assert.equal((v.children?.at(-1) as VNode).children?.[0], '保存');
  });
  it('href 模式渲染链接语义且禁用时移除 href', () => {
    assert.equal(Button({ href: '/docs/' }, '文档').tag, 'a');
    const disabled = Button({ href: '/docs/', disabled: true }, '文档');
    assert.equal(disabled.props.href, undefined);
    assert.equal(disabled.props['aria-disabled'], 'true');
  });
  it('拒绝未登记属性与非法枚举', () => {
    assert.throws(() => Button({ evil: 1 }, '保存'), /未登记属性/);
    assert.throws(() => Button({ tone: 'purple' }, '保存'), /不在标准取值内/);
    assert.throws(() => Button({ icon: '' }, '保存'), /非空图标名/);
  });
  it('图标走图标资产的规格层：<svg> 带 .kw-icon，不自写尺寸', () => {
    const v = Button({ icon: 'plus' }, '新建');
    const iconWrap = v.children?.[0] as VNode;
    assert.equal(iconWrap.props.class, 'button__icon');
    const svg = iconWrap.children?.[0] as VNode;
    // 不带 .kw-icon 的 svg 拿不到 fill:none / stroke:currentColor，线稿路径会被
    // 浏览器按黑填充画出来——看上去就是一个空方块，图标等于没渲染。
    assert.equal(svg.props.class, 'kw-icon');
    assert.equal(svg.props.width, undefined);
    assert.equal(svg.props.height, undefined);
  });
  it('无头控制器：Enter 激活、Space 按下抬起激活、加载中阻止', () => {
    const calls: Array<string | undefined> = [];
    const ctrl = createButtonController({ onClick: (e: { source?: string }) => calls.push(e.source) });
    assert.equal(ctrl.dispatch({ type: 'keydown', key: 'Enter' }), true);
    assert.equal(ctrl.dispatch({ type: 'keydown', key: ' ' }), true);
    assert.equal(ctrl.getState().pressed, true);
    assert.equal(ctrl.dispatch({ type: 'keyup', key: ' ' }), true);
    assert.equal(ctrl.getState().pressed, false);
    assert.deepEqual(calls, ['keyboard', 'keyboard']);
    ctrl.setProps({ loading: true });
    ctrl.dispatch({ type: 'activate' });
    assert.equal(calls.length, 2);
    assert.equal(selectButtonBusy(ctrl.getState(), { loading: true }), true);
    ctrl.destroy();
  });
  it('纯状态模型：press/release/loading 不可变', () => {
    const a = buttonReducer(undefined, buttonActions.press());
    assert.equal(a.pressed, true);
    assert.equal(buttonReducer(a, buttonActions.release()).pressed, false);
    assert.equal(buttonReducer(a, buttonActions.loading(true)).loading, true);
    assert.equal(buttonReducer(a, { type: 'unknown' }), a);
  });
});

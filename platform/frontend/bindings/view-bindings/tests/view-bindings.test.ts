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
import { h, fragment, portal, iconVNode } from '#kaiwu/view-runtime';
import { reactEventName, toReact, toVue } from '../src/translate.ts';
import { createReactBindings, createVueBindings, defineStandardElement } from '../src/bind.ts';
import type { ReactApi, VueApi } from '../src/translate.ts';

type Rendered = { tag: unknown; props: Record<string, unknown>; kids: unknown[] };

describe('view-bindings 契约测试', () => {
  it('VNode 协议与事件名翻译', () => {
    assert.equal(reactEventName('onClick'), 'onClick');
    assert.equal(reactEventName('onPointerenter'), 'onPointerEnter');
    assert.equal(iconVNode('check').tag, 'svg');
    assert.equal(fragment([h('span', {}, 'a')]).tag, '#fragment');
    assert.equal(portal([h('span', {}, 'a')]).tag, '#portal');
  });
  it('toReact 翻译 class/事件/fragment/portal', () => {
    const React: ReactApi = {
      Fragment: 'FRAG',
      createElement: (tag, props, ...kids) => ({ tag, props, kids }),
      cloneElement: (el, p) => ({ ...el, ...p }),
      isValidElement: (el) => Boolean(el && typeof el === 'object' && 'tag' in el),
    };
    const out = toReact(React, h('button', { class: 'button', onClick: () => {}, 'aria-label': '保存' }, '保存')) as Rendered;
    assert.equal(out.tag, 'button');
    assert.equal(out.props.className, 'button');
    assert.equal(typeof out.props.onClick, 'function');
    assert.equal(out.props['aria-label'], '保存');
    assert.equal((toReact(React, fragment(['a'])) as Rendered).tag, 'FRAG');
  });
  it('toVue 翻译 Teleport 与 h', () => {
    const Vue: VueApi = { h: (tag, props, kids) => ({ tag, props, kids }), Teleport: 'TELEPORT' };
    const out = toVue(Vue, portal([h('span', {}, 'x')])) as Rendered;
    assert.equal(out.tag, 'TELEPORT');
    assert.equal(out.props.to, 'body');
  });
  it('宿主绑定工厂接受注入宿主且不引入第三方包', () => {
    const React: ReactApi = {
      useRef: () => ({ current: null }), useEffect: () => {}, useSyncExternalStore: (_s, get) => get(),
      createElement: (tag, props, ...kids) => ({ tag, props, kids }),
    };
    const bindings = createReactBindings(React, (name) => ({ getState: () => ({ name }), subscribe: () => () => {}, dispatch: () => false, setProps: () => {}, destroy: () => {} }), ['button']);
    assert.equal(typeof bindings.StdButton, 'function');
    const StdButton = bindings.StdButton as (props: Record<string, unknown>) => { props: Record<string, unknown> };
    const el = StdButton({ children: '保存' });
    assert.equal(el.props['data-component'], 'button');
    const Vue: VueApi = { defineComponent: (o) => o, shallowRef: (v) => ({ value: v }), h: (tag) => tag };
    assert.ok(createVueBindings(Vue, () => ({ getState: () => ({}), subscribe: () => () => {}, dispatch: () => false, setProps: () => {}, destroy: () => {} }), ['toast']).StdToast);
    const defined: unknown[] = [];
    assert.equal(defineStandardElement('button', () => ({ destroy() {}, update() {} }), { customElements: { define: (t, c) => defined.push([t, c]) }, HTMLElement: class {} }), 'kw-button');
    assert.equal(defined.length, 1);
  });
});

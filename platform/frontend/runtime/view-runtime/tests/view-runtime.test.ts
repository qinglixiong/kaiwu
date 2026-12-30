import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as runtime from '../index.ts';

describe('view-runtime 契约：只描述 VNode 结构，不输出 HTML 字符串', () => {
  it('h / fragment / portal 保留协议标记并过滤空子节点', () => {
    assert.equal(runtime.VNODE_PROTOCOL, '01-vnode-v1');
    assert.deepEqual(runtime.h('div', { class: 'a' }, ['x', null, false, 'y']), { tag: 'div', props: { class: 'a' }, children: ['x', 'y'] });
    assert.equal(runtime.fragment([]).tag, '#fragment');
    assert.equal(runtime.portal([]).tag, '#portal');
    assert.equal(runtime.cls('a', false, 'b'), 'a b');
  });

  it('属性守卫拒绝未登记属性、越界枚举与错误类型', () => {
    runtime.assertProps('demo', { size: 'md' }, ['size']);
    assert.throws(() => runtime.assertProps('demo', { secret: 1 }, ['size']), /未登记属性/);
    assert.equal(runtime.pickEnum('demo', 'size', 'lg', ['sm', 'md', 'lg'] as const, 'md'), 'lg');
    assert.throws(() => runtime.pickEnum('demo', 'size', 'xl', ['sm', 'md', 'lg'] as const, 'md'), RangeError);
    assert.throws(() => runtime.pickBool('demo', 'disabled', 'yes'), /必须是布尔值/);
    assert.throws(() => runtime.pickFn('demo', 'onClick', 1), /必须是函数/);
    assert.deepEqual(runtime.pickDataAriaProps({ id: 'x', 'data-k': 'v', 'aria-label': '名称' }), { 'data-k': 'v', 'aria-label': '名称' });
  });

  it('不再导出旧 HTML 字符串渲染入口（HTML 由框架绑定负责）', () => {
    for (const name of ['renderToHtml', 'SERIALIZE_PROTOCOL', 'escapeHtml', 'assertSafeUrl']) {
      assert.equal(name in runtime, false, `不应导出字符串渲染 API：${name}`);
    }
  });
});

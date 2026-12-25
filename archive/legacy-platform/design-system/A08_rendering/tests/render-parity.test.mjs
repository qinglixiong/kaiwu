import test from 'node:test';
import assert from 'node:assert/strict';
import * as A08 from '#a08';
import { createFakeDocument } from './fake-dom.mjs';

// PT-11 / A08：同一组件在 CSR（原生 DOM 挂载）与 SSR（字符串渲染）两条路径输出一致。
// 两条路径消费同一份 A01 VNode（renderStandardVNode）；本测试把 VNode 与挂载后的
// 假 DOM 各自归一化为 canonical 树做深比对，忽略事件处理器（SSR 期本就不绑定）。

const HANDLER_RE = /^on[A-Z]/;

function canonicalFromVNode(vnode) {
  if (vnode === null || vnode === undefined || vnode === false) return null;
  if (Array.isArray(vnode)) return vnode.map(canonicalFromVNode).filter(Boolean);
  if (typeof vnode === 'string' || typeof vnode === 'number') return { type: 'text', text: String(vnode) };
  if (typeof vnode !== 'object' || !vnode.tag) return null;
  if (vnode.tag === '#fragment' || vnode.tag === '#portal') {
    return (vnode.children ?? []).map(canonicalFromVNode).filter(Boolean);
  }
  if (vnode.tag === '#raw') return { type: 'text', text: String(vnode.props?.html ?? '') };
  const props = vnode.props ?? {};
  const attrs = Object.fromEntries(
    Object.entries(props)
      .filter(([k]) => k !== 'children' && k !== 'key' && k !== 'ref' && k !== 'style' && !HANDLER_RE.test(k))
      .filter(([, v]) => v !== undefined && v !== null && v !== false)
      .map(([k, v]) => [k, v === true ? '' : String(v)]),
  );
  return { tag: vnode.tag, attrs, children: (vnode.children ?? []).map(canonicalFromVNode).filter(Boolean) };
}

function canonicalFromDom(node) {
  if (!node) return null;
  if (node.nodeType === 3) return { type: 'text', text: node._text ?? '' };
  const attrs = Object.fromEntries(
    Object.entries(node.attributes ?? {}).filter(([k]) => k !== 'style').map(([k, v]) => [k, String(v)]),
  );
  return {
    tag: String(node.tagName).toLowerCase(),
    attrs,
    children: node.children.map(canonicalFromDom).filter(Boolean),
  };
}

const CASES = {
  button: [{}, '保存'],
  input: [{ placeholder: '请输入' }],
  select: [{ options: [{ value: 'a', label: '选项A' }], value: 'a' }],
  field: [{ label: '名称' }],
  tabs: [{ tabs: [{ id: 'a', label: 'A', panel: '面板A' }, { id: 'b', label: 'B', panel: '面板B' }] }],
  tag: [{ tone: 'brand' }, '标签'],
  checkbox: [{ id: 'cb-parity', label: '启用' }],
  textarea: [{ id: 'ta-parity', label: '备注', placeholder: '请输入备注' }],
  'counter-badge': [{ value: 3 }],
  popover: [{ id: 'pop-parity', label: '筛选条件', open: true }, '内容'],
  menu: [{ id: 'menu-parity', label: '操作', open: true, items: [{ id: 'a', label: '选项A' }, { separator: true }, { id: 'b', label: '删除', tone: 'danger' }] }],
};

for (const [name, [props, content]] of Object.entries(CASES)) {
  test(`CSR/SSR 输出一致：${name}`, () => {
    const vnode = A08.renderStandardVNode(name, { props, content });
    const expected = canonicalFromVNode(vnode);

    const doc = createFakeDocument();
    const container = doc.createElement('div');
    A08.renderStandardToDom(container, vnode, doc);
    const mounted = canonicalFromDom(container);
    const mountedTree = Array.isArray(mounted) ? mounted : mounted.children;
    const actual = Array.isArray(expected) ? mountedTree : mountedTree[0];

    assert.deepEqual(actual, expected, `${name} DOM 挂载与字符串渲染结构不一致`);

    const html = A08.renderStandardToString(name, { props, content });
    assert.ok(html.startsWith('<'), `${name} 字符串渲染应直出 HTML`);
  });
}

test('同一 VNode：字符串渲染与 DOM 挂载的根标签/类名/文本一致', () => {
  const vnode = A08.renderStandardVNode('button', { props: {}, content: '一致' });
  const doc = createFakeDocument();
  const container = doc.createElement('div');
  A08.renderStandardToDom(container, vnode, doc);
  const domEl = container.querySelector('button');
  const html = A08.renderStandardToString('button', { props: {}, content: '一致' });
  assert.equal(domEl.tagName.toLowerCase(), 'button');
  assert.ok(domEl.getAttribute('class').includes('button'));
  assert.ok(html.includes('class="button'));
  assert.ok(html.includes('一致'));
});

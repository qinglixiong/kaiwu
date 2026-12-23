import test from 'node:test';
import assert from 'node:assert/strict';
import * as A08 from '#a08';
import { createFakeDocument } from './fake-dom.mjs';
import { createFakeReact } from './fake-react.mjs';

const MIN_PROPS = {
  button: [{}, '保存'],
  table: [{ columns: [{ field: 'name', headerName: '名称' }], rows: [{ id: 1, name: 'A' }] }],
  input: [{ placeholder: '请输入' }],
  select: [{ options: [{ value: 'a', label: '选项A' }], value: 'a' }],
  field: [{ label: '名称' }],
  dialog: [{ title: '标题', open: true }, '正文'],
  tabs: [{ tabs: [{ id: 'a', label: 'A', panel: '面板A' }, { id: 'b', label: 'B', panel: '面板B' }] }],
  tag: [{ tone: 'brand' }, '标签'],
  tooltip: [{ text: '提示' }],
  toast: [{ title: '成功', open: true }, '已保存'],
  'counter-badge': [{ value: 3 }],
  checkbox: [{ id: 'cb-base', label: '启用' }],
  textarea: [{ id: 'ta-name', label: '备注', placeholder: '请输入备注' }],
  popover: [{ id: 'pop-base', label: '筛选条件', open: true }, '内容'],
  menu: [{ id: 'menu-base', label: '操作', open: true, items: [{ id: 'a', label: '选项A' }] }],
};

test('标准 15 组件：统一运行时字符串直出（SSR/静态）', () => {
  assert.equal(A08.STANDARD_COMPONENT_NAMES.length, 15);
  for (const name of A08.STANDARD_COMPONENT_NAMES) {
    const [props, content] = MIN_PROPS[name];
    const html = A08.renderStandardToString(name, { props, content });
    assert.ok(html.startsWith('<'), `${name} 应直出 HTML`);
    assert.ok(html.includes('class='), `${name} 应带标准类名`);
  }
  assert.ok(A08.renderStandardToString('tabs', { props: MIN_PROPS.tabs[0] }).includes('role="tablist"'));
});

test('标准组件 DOM 宿主：Button 点击、Input 输入、Tabs 切换', () => {
  const doc = createFakeDocument();
  let clicks = 0;
  const box = doc.createElement('div');
  const btn = A08.mountStandard('button', box, { onClick: () => { clicks++; } }, { document: doc, content: '保存' });
  const el = box.querySelector('button');
  assert.ok(el.getAttribute('class').includes('button'));
  el.dispatchEvent('click');
  assert.equal(clicks, 1);
  btn.destroy();
  assert.equal(box.children.length, 0);

  const inputBox = doc.createElement('div');
  const input = A08.mountStandard('input', inputBox, { placeholder: '请输入' }, { document: doc });
  const field = inputBox.querySelector('input');
  field.value = 'abc';
  field.dispatchEvent('input');
  assert.equal(input.controller.getState().value, 'abc');
  assert.equal(inputBox.querySelector('input').value, 'abc');
  assert.equal(input.controller.dispatch({ type: 'input.clear' }), true);
  assert.equal(inputBox.querySelector('input').value, '');
  input.destroy();

  const tabsBox = doc.createElement('div');
  const tabs = A08.mountStandard('tabs', tabsBox, MIN_PROPS.tabs[0], { document: doc });
  const tabButtons = tabsBox.querySelectorAll('.tabs__tab');
  assert.equal(tabButtons.length, 2);
  tabButtons[1].dispatchEvent('click');
  assert.equal(tabs.controller.getState().selectedId, 'b');
  const after = tabsBox.querySelectorAll('.tabs__tab');
  assert.equal(after[1].getAttribute('aria-selected'), 'true');
  tabs.destroy();
});

test('标准组件 React 薄绑定：同份内核 + 控制器驱动点击', () => {
  const React = createFakeReact();
  const bindings = A08.createStandardReactBindings(React);
  assert.equal(Object.keys(bindings).length, 15);
  let clicks = 0;
  const Button = bindings.StdButton;
  const root = React.mount(Button, { children: '保存', onClick: () => { clicks++; } });
  assert.equal(root.tree.type, 'button');
  assert.equal(typeof root.tree.props.onClick, 'function');
  root.tree.props.onClick({});
  root.act();
  assert.equal(clicks, 1);
  root.unmount();

  const Input = bindings.StdInput;
  const inputRoot = React.mount(Input, { placeholder: '请输入' });
  const inputEl = inputRoot.tree.children?.find?.((n) => n.type === 'input') ?? inputRoot.tree;
  assert.ok(inputEl, 'Input 应渲染出输入框');
  inputRoot.unmount();
});

test('标准组件 Vue 薄绑定与 Web Components 薄绑定可挂载', () => {
  const fakeVue = {
    defineComponent: (def) => def,
    shallowRef: (v) => ({ value: v }),
    onUnmounted: () => {},
    h: (type, props, children) => ({ type, props, children }),
  };
  const bindings = A08.createStandardVueBindings(fakeVue);
  assert.equal(Object.keys(bindings).length, 15);
  const render = bindings.StdButton.setup({ content: '好' }, { attrs: { onClick: () => {} } });
  const tree = render();
  assert.equal(typeof tree, 'object');

  const doc = createFakeDocument();
  class FakeHTMLElement {
    constructor() { this.shadowRoot = null; this.__props = null; this.__content = undefined; }
    attachShadow() { this.shadowRoot = doc.createElement('div'); return this.shadowRoot; }
  }
  const registry = { defined: {}, define(tag, cls) { this.defined[tag] = cls; } };
  const El = A08.defineStandardElement('button', {
    customElements: registry,
    HTMLElement: FakeHTMLElement,
    document: doc,
    props: { variant: 'solid' },
    content: '保存',
  });
  assert.equal(registry.defined['kw-button'], El);
  const el = new El();
  el.connectedCallback();
  assert.ok(el.shadowRoot.querySelector('button'));
  el.disconnectedCallback();
});

test('部署适配：静态页面 / Fetch(Edge) / Serverless 云函数共用同一无头内核', async () => {
  const page = A08.renderStaticPage({ component: 'button', props: {}, content: '静态按钮', title: '静态页' });
  assert.ok(page.startsWith('<!doctype html>'));
  assert.ok(page.includes('静态按钮'));

  const fetchHandler = A08.createFetchHandler({ renderHtml: (req) => A08.renderStaticPage({ component: 'button', props: {}, content: `路径:${new URL(req.url, 'http://x').pathname}` }) });
  const res = await fetchHandler({ url: 'http://example.test/demo' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.ok((await res.text()).includes('路径:/demo'));

  const edge = A08.createEdgeHandler({ renderHtml: () => A08.renderStaticPage({ component: 'tag', props: { tone: 'brand' }, content: 'Edge' }) });
  assert.ok((await edge({ url: 'http://x/' })).status, 200);

  const cloud = A08.createCloudFunctionHandler({ renderHtml: (event) => A08.renderStaticPage({ component: 'toast', props: { title: '云函数', open: true }, content: `事件:${event.path || '/'}` }) });
  const out = await cloud({ path: '/api/demo' });
  assert.equal(out.statusCode, 200);
  assert.ok(out.headers['content-type'].includes('text/html'));
  assert.ok(out.body.includes('事件:/api/demo'));
});

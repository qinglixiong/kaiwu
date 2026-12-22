import test from 'node:test';
import assert from 'node:assert/strict';
import * as A08 from '#a08';
import { createFakeDocument } from './fake-dom.mjs';
import { createFakeReact } from './fake-react.mjs';

const findEl = (n, pred) => {
  if (!n) return null;
  if (Array.isArray(n)) { for (const c of n) { const r = findEl(c, pred); if (r) return r; } return null; }
  if (pred(n)) return n;
  for (const c of n.children ?? []) { const r = findEl(c, pred); if (r) return r; }
  return null;
};

test('原生 DOM 宿主：button 点击/禁用/类名更新', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  let clicks = 0;
  const h = A08.mount('button', box, { variant: 'primary', children: '保存', onClick: () => { clicks++; } }, { document: doc });
  const btn = box.querySelector('button');
  assert.ok(btn.getAttribute('class').includes('hs-btn'));
  assert.ok(btn.getAttribute('class').includes('is-primary'));
  btn.dispatchEvent('click');
  assert.equal(clicks, 1);
  h.update({ variant: 'danger', disabled: true });
  const btn2 = box.querySelector('button');
  assert.ok(btn2.getAttribute('class').includes('is-danger'));
  assert.equal(btn2.disabled, true);
  h.destroy();
  assert.equal(box.children.length, 0);
});

test('原生 DOM 宿主：input 输入→重绘保留值、清除、密码显隐', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const h = A08.mount('input', box, { type: 'password', defaultValue: 'ab', clearable: true, revealable: true }, { document: doc });
  let input = box.querySelector('input');
  assert.equal(input.value, 'ab');
  assert.equal(input.getAttribute('type'), 'password');
  input.focus();
  input.value = 'abc';
  input.selectionStart = 2;
  input.dispatchEvent('input');
  input = box.querySelector('input');
  assert.equal(input.value, 'abc');
  assert.equal(doc.activeElement, input, '重绘后焦点应恢复');
  assert.equal(input.selectionStart, 2, '重绘后光标应恢复');
  box.querySelector('.hs-input-reveal').dispatchEvent('click');
  input = box.querySelector('input');
  assert.equal(input.getAttribute('type'), 'text');
  box.querySelector('.hs-input-clear').dispatchEvent('click');
  assert.equal(box.querySelector('input').value, '');
  h.destroy();
});

test('原生 DOM 宿主：checkbox 点击切换、受控不回写', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const log = [];
  const h = A08.mount('checkbox', box, { label: '同意', onCheckedChange: (v) => log.push(v) }, { document: doc });
  assert.equal(box.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'false');
  box.querySelector('.hs-checkbox-control').dispatchEvent('click');
  assert.equal(box.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'true');
  assert.deepEqual(log, [true]);
  h.destroy();

  const box2 = doc.createElement('div');
  const log2 = [];
  const c = A08.mount('checkbox', box2, { checked: false, onCheckedChange: (v) => log2.push(v) }, { document: doc });
  box2.querySelector('.hs-checkbox-control').dispatchEvent('click');
  assert.equal(box2.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'false', '受控模式不改内部状态');
  assert.deepEqual(log2, [true]);
  c.update({ checked: true });
  assert.equal(box2.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'true');
  c.destroy();
});

test('原生 DOM 宿主：dialog portal 挂 body、打开聚焦、Esc 仅最上层关闭、销毁清理', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const reasons = [];
  const h = A08.mount('dialog', box, { defaultOpen: true, title: '确认', onClose: ({ reason }) => reasons.push(reason) }, { document: doc });
  const portal = doc.body.querySelector('[data-hs-portal="dialog"]');
  assert.ok(portal, 'portal 应挂到 body');
  const content = portal.querySelector('.hs-dialog-content');
  assert.equal(content.getAttribute('role'), 'dialog');
  assert.equal(doc.activeElement, content, '打开对话框后焦点进入内容容器');

  // 再叠一个 dialog：只有最上层响应 Esc
  const box2 = doc.createElement('div');
  let topClosed = false;
  const h2 = A08.mount('dialog', box2, { defaultOpen: true, title: '第二层', onOpenChange: (o) => { if (!o) topClosed = true; } }, { document: doc });
  doc.dispatchEvent('keydown', { key: 'Escape' });
  assert.equal(topClosed, true, '最上层应响应 Esc');
  assert.deepEqual(reasons, [], '下层不应收到 Esc');
  // 最上层仍是受控/非受控：非受控 h2 已关闭，关闭后只剩一个打开层
  h2.destroy();

  doc.dispatchEvent('keydown', { key: 'Escape' });
  assert.deepEqual(reasons, ['escape']);
  assert.equal(doc.body.querySelector('[data-hs-portal="dialog"]'), null, '关闭后 portal 移除');
  h.destroy();
});

test('原生 DOM 宿主：select 点击打开、点选选项、关闭', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const picked = [];
  const h = A08.mount('select', box, { items: [{ label: '甲', value: 'a' }, { label: '乙', value: 'b' }], placeholder: '请选择', onValueChange: (v) => picked.push(v) }, { document: doc });
  box.querySelector('.hs-select-trigger').dispatchEvent('click');
  const portal = doc.body.querySelector('[data-hs-portal="select"]');
  assert.ok(portal, '下拉打开后应出现 portal');
  const opts = portal.querySelectorAll('.hs-select-item');
  assert.equal(opts.length, 2);
  opts[1].dispatchEvent('click');
  assert.deepEqual(picked, ['b']);
  assert.equal(box.querySelector('.hs-select-value').textContent, '乙');
  assert.equal(doc.body.querySelector('[data-hs-portal="select"]'), null);
  h.destroy();
});

test('React 薄绑定：toReact 属性/事件映射、hooks 订阅状态、表单受控、portal', () => {
  const React = createFakeReact();
  const portalCalls = [];
  const bind = A08.createReactBindings(React, { createPortal: (el, container) => { portalCalls.push(container); return { portal: true, el }; } });

  const log = [];
  const Checkbox = bind('checkbox');
  const root = React.mount(Checkbox, { label: '同意', onCheckedChange: (v) => log.push(v) });
  const control = root.tree.children[0];
  assert.equal(control.type, 'span');
  assert.ok(control.props.className.includes('hs-checkbox-control'));
  assert.equal(control.props['aria-checked'], 'false');
  assert.equal(typeof control.props.onClick, 'function');
  assert.equal(typeof control.props.onKeyDown, 'function', 'onKeydown → onKeyDown');
  control.props.onClick();
  root.act();
  const control2 = root.tree.children[0];
  assert.equal(control2.props['aria-checked'], 'true');
  assert.deepEqual(log, [true]);
  root.unmount();

  const Dialog = bind('dialog');
  const dlgRoot = React.mount(Dialog, { defaultOpen: true, title: '标题' });
  assert.equal(dlgRoot.tree.portal, true, 'dialog 应走 createPortal');
  assert.equal(portalCalls.length > 0, true);
  const content = findEl(dlgRoot.tree.el, (n) => n.props?.role === 'dialog');
  assert.ok(content, 'portal 子树里应有 role=dialog');
  dlgRoot.unmount();

  const Input = bind('input');
  const inRoot = React.mount(Input, { defaultValue: 'x', clearable: true });
  const inputEl = findEl(inRoot.tree, (n) => n.type === 'input');
  assert.equal(inputEl.type, 'input');
  assert.equal(inputEl.props.value, 'x');
  assert.equal(typeof inputEl.props.onChange, 'function', 'React 受控 input 自动补 onChange 防警告');
  inputEl.props.onInput({ target: { value: 'xy' } });
  inRoot.act();
  assert.equal(findEl(inRoot.tree, (n) => n.type === 'input').props.value, 'xy');
  inRoot.unmount();

  const Button = bind('button');
  // 非交互被动组件同样走通 hooks 绑定
  const bRoot = React.mount(Button, { variant: 'primary', children: '好' });
  assert.equal(bRoot.tree.type, 'button');
  assert.ok(bRoot.tree.props.className.includes('is-primary'));
  bRoot.unmount();
});

test('Vue 3 薄绑定：setup 返回渲染函数、订阅更新、事件键透传、Teleport', () => {
  const cleanups = [];
  const fakeVue = {
    Teleport: 'Teleport',
    h: (tag, props, children) => ({ tag, props: props ?? {}, children: children ?? [] }),
    defineComponent: (def) => def,
    shallowRef: (v) => ({ value: v }),
    watchEffect: (fn) => fn(),
    onUnmounted: (fn) => cleanups.push(fn),
  };
  const bind = A08.createVueBindings(fakeVue);
  const log = [];
  const Checkbox = bind('checkbox');
  assert.equal(Checkbox.name, 'HeadlessCheckbox');
  assert.equal(Checkbox.inheritAttrs, false);
  const render = Checkbox.setup({}, { attrs: { label: '同意', onCheckedChange: (v) => log.push(v) } });
  let tree = render();
  const control = tree.children[0];
  assert.ok(control.props.class.includes('hs-checkbox-control'));
  assert.equal(control.props['aria-checked'], 'false');
  control.props.onClick();
  tree = render();
  assert.equal(tree.children[0].props['aria-checked'], 'true');
  assert.deepEqual(log, [true]);
  cleanups.forEach((fn) => fn());

  const Dialog = bind('dialog');
  const dRender = Dialog.setup({}, { attrs: { defaultOpen: true, title: '层' } });
  const dTree = dRender();
  assert.equal(dTree.tag, 'Teleport');
  assert.ok(findEl(dTree, (n) => n.props?.role === 'dialog'), 'Teleport 子树里应有 role=dialog');
  cleanups.forEach((fn) => fn());
});

test('React Native 薄绑定：标签映射、样式桥、onPress/onChangeText', () => {
  const React = createFakeReact();
  const RN = { React, createElement: React.createElement, View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput' };
  const vnode = A08.renderHeadless('button', { props: { variant: 'primary', children: '提交', onClick: () => {} }, state: {}, dispatch: () => {} });
  const tree = A08.toReactNative(RN, vnode, { styleOf: (cls) => ({ // 极简样式桥示例
    __classes: cls,
  }) });
  assert.equal(tree.type, 'Pressable');
  assert.equal(typeof tree.props.onPress, 'function');
  assert.equal(tree.props.class, undefined, 'RN 不透传 class');
  assert.equal(tree.props.style[1].__classes, 'hs-btn is-md is-primary');

  const inputVNode = A08.renderHeadless('input', { props: { defaultValue: '', placeholder: '输' }, state: { value: '', revealed: false }, dispatch: () => {} });
  const inputTree = A08.toReactNative(RN, inputVNode, {});
  const textInput = inputTree.children.find((c) => c && c.type === 'TextInput');
  assert.ok(textInput, 'input 应映射为 TextInput');
  assert.equal(typeof textInput.props.onChangeText, 'function');

  // RN hooks 绑定（走同一控制器与渲染模型）
  const bindRN = A08.createReactNativeBindings({ ...RN, React });
  let pressed = 0;
  const Button = bindRN('button');
  const root = React.mount(Button, { children: '点', onClick: () => { pressed++; } });
  assert.equal(root.tree.type, 'Pressable');
  root.tree.props.onPress();
  assert.equal(pressed, 1);
  root.unmount();
});

test('Web Components 宿主：自定义元素注册、属性→props、行为闭环、断开清理', () => {
  const doc = createFakeDocument();
  const Base = class extends doc._FakeNode { constructor() { super('div'); } };
  const registry = {
    map: {},
    define(tag, cls) { this.map[tag] = cls; },
    get(tag) { return this.map[tag]; },
  };
  const tags = A08.defineHeadlessElements({ registry, HTMLElementBase: Base, document: doc });
  assert.equal(Object.keys(tags).length, 27);
  assert.equal(tags.checkbox, 'hs-checkbox');
  const El = registry.get('hs-checkbox');
  const el = new El();
  const log = [];
  el.addEventListener('checked-change', () => {});
  el.setAttribute('label', '记住我');
  el.connectedCallback();
  assert.equal(el.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'false');
  el.querySelector('.hs-checkbox-control').dispatchEvent('click');
  assert.equal(el.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'true', '无 checked 属性时为非受控，点击自更新');
  el.setAttribute('checked', 'false');
  el.attributeChangedCallback('checked', null, 'false'); // 假 DOM 不自动触发自定义元素回调，手工模拟浏览器行为
  assert.equal(el.querySelector('.hs-checkbox-control').getAttribute('aria-checked'), 'false', '外部 setAttribute(checked) 为受控更新');
  el.setAttribute('label', '已记住');
  el.attributeChangedCallback('label', '记住我', '已记住');
  assert.equal(el.querySelector('.hs-checkbox-label').textContent, '已记住');
  el.disconnectedCallback();
  assert.equal(el.children.length, 0);
  assert.equal(el.controller, null);
  void log;
});

test('原生 DOM 宿主：增量 keyed diff 保留节点身份、滚动位置，并按 key 重排', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const columns = [{ key: 'name', title: '名称' }];
  const h = A08.mount('table', box, { columns, rows: [{ id: 1, name: '甲' }, { id: 2, name: '乙' }], rowKey: 'id' }, { document: doc });
  const scroll = box.querySelector('.hs-table-scroll');
  const row1 = box.querySelectorAll('.hs-table-row')[0];
  const row2 = box.querySelectorAll('.hs-table-row')[1];
  scroll.scrollTop = 120;
  h.update({ rows: [{ id: 1, name: '甲改' }, { id: 2, name: '乙' }] });
  assert.equal(box.querySelector('.hs-table-scroll'), scroll, '滚动容器节点应复用');
  assert.equal(scroll.scrollTop, 120, '增量更新不丢滚动位置');
  assert.equal(box.querySelectorAll('.hs-table-row')[0], row1, '同 key 行节点身份保留');
  assert.ok(row1.textContent.includes('甲改'));
  h.update({ rows: [{ id: 2, name: '乙' }, { id: 1, name: '甲改' }] });
  const rows = box.querySelectorAll('.hs-table-row');
  assert.equal(rows[0].getAttribute('data-row-key'), '2');
  assert.equal(rows[0], row2, '重排后原节点移动而非重建');
  assert.equal(rows[1], row1);
  h.destroy();
});

test('原生 DOM 宿主：虚拟滚动随 scroll 事件切换窗口', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `行${i + 1}` }));
  const h = A08.mount('table', box, { columns: [{ key: 'name', title: '名称' }], rows, rowKey: 'id', virtual: true, rowHeight: 40, viewportHeight: 200, overscan: 1 }, { document: doc });
  const table = box.querySelector('.hs-table');
  assert.equal(table.getAttribute('data-virtual-range'), '0-7');
  const scroll = box.querySelector('.hs-table-scroll');
  scroll.scrollTop = 400;
  scroll.dispatchEvent('scroll');
  assert.equal(box.querySelector('.hs-table'), table, '滚动时表格根节点复用');
  assert.equal(scroll.scrollTop, 400, '滚动位置保持');
  assert.equal(table.getAttribute('data-virtual-range'), '9-17');
  assert.equal(box.querySelectorAll('.hs-table-row').length, 8);
  h.destroy();
});

test('原生 DOM 宿主：列宽拖拽走 document pointermove/pointerup 并写回宽度', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const widths = [];
  const h = A08.mount('table', box, {
    columns: [{ key: 'name', title: '名称', width: 100 }, { key: 'age', title: '年龄' }],
    rows: [{ id: 1, name: '甲', age: 3 }], rowKey: 'id', resizable: true,
    onColumnWidthsChange: (w) => widths.push(w),
  }, { document: doc });
  const grip = box.querySelector('.hs-table-col-resize');
  assert.ok(grip);
  grip.dispatchEvent('pointerdown', { clientX: 100 });
  doc.dispatchEvent('pointermove', { clientX: 160 });
  assert.equal(widths.at(-1).name, 160);
  assert.ok(box.querySelector('th').style.cssText.includes('width:160px'));
  doc.dispatchEvent('pointerup', { clientX: 160 });
  assert.equal(h.getController().getState().resizing, null);
  // 键盘调宽（可访问性）
  const grip2 = box.querySelector('.hs-table-col-resize');
  grip2.dispatchEvent('keydown', { key: 'ArrowRight' });
  assert.equal(widths.at(-1).name, 176);
  h.destroy();
});

test('原生 DOM 宿主：单元格提示 focus/blur 显示隐藏 .hs-table-tip', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const h = A08.mount('table', box, {
    columns: [{ key: 'name', title: '名称', tooltip: true }],
    rows: [{ id: 1, name: '一个很长的单元格名称' }], rowKey: 'id',
  }, { document: doc });
  const inner = box.querySelector('.hs-table-cell-inner');
  assert.equal(inner.getAttribute('data-tooltip'), '一个很长的单元格名称');
  inner.dispatchEvent('focus');
  const tip = doc.body.querySelector('.hs-table-tip');
  assert.ok(tip, '聚焦后应出现提示浮层');
  assert.equal(tip.textContent, '一个很长的单元格名称');
  assert.equal(tip.getAttribute('role'), 'tooltip');
  inner.dispatchEvent('blur');
  assert.equal(doc.body.querySelector('.hs-table-tip'), null, '失焦后移除提示');
  h.destroy();
});

test('原生 DOM 宿主：弹窗 Tab 焦点圈养（首尾循环 + Shift+Tab 反向）', () => {
  const doc = createFakeDocument();
  const box = doc.createElement('div');
  const h = A08.mount('dialog', box, {
    defaultOpen: true, title: '确认',
    footer: { tag: 'button', props: { type: 'button', class: 'ok-btn', onClick: () => {} }, children: ['确定'] },
  }, { document: doc });
  const panel = doc.body.querySelector('.hs-dialog-content');
  const okBtn = panel.querySelector('.ok-btn');
  const closeBtn = panel.querySelector('.hs-dialog-close');
  assert.ok(okBtn && closeBtn);
  assert.equal(doc.activeElement, panel, '打开后焦点在内容容器');
  let prevented = false;
  doc.dispatchEvent('keydown', { key: 'Tab', preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true, '容器内无焦点位置时 Tab 应被拦截并落到首个可聚焦元素');
  assert.equal(doc.activeElement, okBtn);
  closeBtn.focus();
  prevented = false;
  doc.dispatchEvent('keydown', { key: 'Tab', preventDefault: () => { prevented = true; } });
  assert.equal(doc.activeElement, okBtn, '末尾 Tab 回到首个');
  assert.equal(prevented, true);
  okBtn.focus();
  doc.dispatchEvent('keydown', { key: 'Tab', shiftKey: true, preventDefault: () => {} });
  assert.equal(doc.activeElement, closeBtn, '首个 Shift+Tab 回到末尾');
  h.destroy();
});

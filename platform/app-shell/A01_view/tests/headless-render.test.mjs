import test from 'node:test';
import assert from 'node:assert/strict';
import { renderComponent, COMPONENT_NAMES, HEADLESS_COMPONENTS, VNODE_PROTOCOL, h, cls } from '#a01';
import { headless } from '#a02';

const walk = (v, out = []) => {
  if (!v || typeof v !== 'object') return out;
  out.push(v);
  for (const c of v.children ?? []) walk(c, out);
  return out;
};
const find = (v, pred) => walk(v).find(pred);
const byClass = (v, name) => find(v, (n) => String(n.props?.class ?? '').split(/\s+/).includes(name));

test('契约清单与实现：27 个组件、控制器工厂、渲染函数一一对应', () => {
  assert.equal(VNODE_PROTOCOL, '01-vnode-v1');
  assert.equal(COMPONENT_NAMES.length, 27);
  assert.deepEqual([...COMPONENT_NAMES].sort(), Object.keys(HEADLESS_COMPONENTS).sort());
  for (const name of COMPONENT_NAMES) {
    const c = HEADLESS_COMPONENTS[name];
    assert.ok(c.zh && c.root && c.appearance?.classes?.startsWith('hs-'), `${name} 缺契约字段`);
    if (c.controller) assert.equal(typeof headless[c.controller], 'function', `${name} 控制器工厂缺失：${c.controller}`);
    if (c.kind === 'interactive') assert.ok(c.events.length > 0, `${name} 应声明事件`);
  }
  const withCtrl = Object.values(HEADLESS_COMPONENTS).filter((c) => c.controller).length;
  assert.equal(withCtrl, 15);
});

test('渲染模型确定性：同输入两次渲染完全相等；每个组件可渲染出合法 VNode', () => {
  const sample = {
    table: { columns: [{ key: 'name', title: '名称', sortable: true }], rows: [{ id: 1, name: '甲' }], rowKey: 'id', selectable: true },
    tabs: { items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], panels: { a: '内容A', b: '内容B' }, defaultValue: 'a' },
    pagination: { count: 95, defaultPage: 1 },
    tree: { nodes: [{ id: 'r', name: '根', children: [{ id: 'c', name: '子' }] }], defaultExpanded: ['r'] },
    select: { items: [{ label: '甲', value: 'a' }] }, menu: { items: [{ id: 'x', label: 'X' }] },
    toast: { toasts: [{ id: 't1', title: '提示' }] }, dialog: { defaultOpen: true, title: '标题' }, sheet: { defaultOpen: true, title: '抽屉' }, codeview: { code: 'a=1' },
  };
  for (const name of COMPONENT_NAMES) {
    const props = sample[name] ?? {};
    const ctx = { props, state: { value: 'a', open: true, page: 1, expanded: ['r'], focused: 0, selected: [], sort: [], selectedKeys: [], collapsedGroups: [], toasts: props.toasts ?? [], copied: false, checked: false, revealed: false } };
    const a = renderComponent(name, ctx);
    const b = renderComponent(name, ctx);
    const ser = (x) => JSON.stringify(x, (k, v) => (typeof v === 'function' ? '[fn]' : v));
    assert.equal(ser(a), ser(b), `${name} 渲染不确定`);
    assert.ok(a && typeof a.tag === 'string', `${name} 未返回 VNode`);
  }
  assert.throws(() => renderComponent('nope', {}), /未登记/);
});

test('ARIA 与状态骨架：alert/progress/dialog/select/menu/tabs/table/tree/pagination', () => {
  assert.equal(renderComponent('alert', { props: { tone: 'danger', title: '错' } }).props.role, 'alert');
  assert.equal(renderComponent('alert', { props: { tone: 'info', title: '讯' } }).props.role, 'status');
  const prog = renderComponent('progress', { props: { value: 40 }, state: {} });
  assert.equal(prog.props.role, 'progressbar');
  assert.equal(String(prog.props['aria-valuenow']), '40');
  assert.equal(byClass(prog, 'hs-progress-range').props.style.width, '40%');

  const dlg = renderComponent('dialog', { props: { title: '确认', defaultOpen: true }, state: { open: true }, dispatch: () => {} });
  assert.equal(dlg.tag, '#portal');
  const content = byClass(dlg, 'hs-dialog-content');
  assert.equal(content.props.role, 'dialog');
  assert.equal(content.props['aria-modal'], 'true');
  assert.equal(renderComponent('dialog', { props: {}, state: { open: false }, dispatch: () => {} }), null);

  const sel = renderComponent('select', { props: { items: [{ label: '甲', value: 'a' }, { label: '乙', value: 'b' }], defaultValue: 'a' }, state: { value: 'a', open: true, highlighted: 1 }, dispatch: () => {} });
  assert.equal(byClass(sel, 'hs-select-trigger').props.role, 'combobox');
  assert.equal(byClass(sel, 'hs-select-trigger').props['aria-expanded'], 'true');
  assert.equal(find(sel, (n) => n.props?.role === 'listbox') !== undefined, true);
  assert.equal(find(sel, (n) => n.props?.role === 'option' && n.props?.['aria-selected'] === 'true')?.props?.['data-value'], 'a');

  const menu = renderComponent('menu', { props: { items: [{ id: 'a', label: '复制' }, { id: 'b', label: '删除', danger: true }] }, state: { open: true, highlighted: 1 }, dispatch: () => {} });
  const trg = byClass(menu, 'hs-menu-trigger');
  assert.equal(trg.props['aria-expanded'], 'true');
  const items = walk(menu).filter((n) => n.props?.role === 'menuitem');
  assert.equal(items.length, 2);
  assert.equal(items[1].props['data-highlighted'], '');

  const tabs = renderComponent('tabs', { props: { items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }], panels: { a: '内容A' } }, state: { value: 'a', focused: 'a' }, dispatch: () => {} });
  assert.equal(byClass(tabs, 'hs-tabs-list').props.role, 'tablist');
  const tabEls = walk(tabs).filter((n) => n.props?.role === 'tab');
  assert.equal(tabEls[0].props['aria-selected'], 'true');
  assert.equal(tabEls[1].props.disabled, true);
  assert.equal(find(tabs, (n) => n.props?.role === 'tabpanel')?.props?.['aria-labelledby'] !== undefined, true);

  const table = renderComponent('table', {
    props: { columns: [{ key: 'name', title: '名称', sortable: true }, { key: 'age', title: '年龄' }], rows: [{ id: 1, name: '甲', age: 3 }, { id: 2, name: '乙', age: 4 }], rowKey: 'id', selectable: true, defaultSort: [{ key: 'name', dir: 'asc' }] },
    state: { sort: [{ key: 'name', dir: 'asc' }], selectedKeys: ['1'], collapsedGroups: [], focused: 0, selected: [], page: 1 },
    dispatch: () => {},
  });
  const th = find(table, (n) => n.props?.['data-col-key'] === 'name');
  assert.equal(th.props['aria-sort'], 'ascending');
  const boxes = walk(table).filter((n) => n.tag === 'input' && n.props?.type === 'checkbox');
  assert.equal(boxes.length, 3, '表格应含全选 + 每行选择控件');
  assert.equal(boxes[0].props['aria-label'].includes('全选'), true);
  assert.equal(byClass(table, 'hs-table-row') !== undefined, true);

  const tree = renderComponent('tree', { props: { nodes: [{ id: 'r', name: '根', children: [{ id: 'c', name: '子' }] }], defaultExpanded: ['r'] }, state: { expanded: ['r'], selected: ['c'], focused: 1 }, dispatch: () => {} });
  const treeItems = walk(tree).filter((n) => n.props?.role === 'treeitem');
  assert.equal(treeItems.length, 2);
  assert.equal(treeItems[0].props['aria-expanded'], 'true');
  assert.equal(treeItems[1].props['aria-selected'], 'true');
  assert.equal(String(treeItems[1].props['aria-level']), '2');

  const pag = renderComponent('pagination', { props: { count: 95, defaultPage: 5 }, state: { page: 5 }, dispatch: () => {} });
  assert.equal(pag.props['aria-label'], '分页');
  const cur = find(pag, (n) => n.props?.['aria-current'] === 'page');
  assert.equal(cur.props['data-page'], '5');
});

test('交互渲染：input 清除/显隐、checkbox/switch 状态、button loading 禁用', () => {
  const evs = [];
  const dispatch = (e) => evs.push(e);
  const input = renderComponent('input', { props: { type: 'password', defaultValue: 'secret', clearable: true, revealable: true }, state: { value: 'secret', revealed: false }, dispatch });
  assert.equal(byClass(input, 'hs-input-el').props.type, 'password');
  byClass(input, 'hs-input-clear').props.onClick();
  byClass(input, 'hs-input-reveal').props.onClick();
  assert.deepEqual(evs.map((e) => e.type), ['input.clear', 'reveal.change']);
  const revealed = renderComponent('input', { props: { type: 'password', revealable: true }, state: { value: 'x', revealed: true }, dispatch });
  assert.equal(byClass(revealed, 'hs-input-el').props.type, 'text');
  assert.equal(byClass(input, 'hs-input-clear') !== undefined, true);
  assert.equal(byClass(input, 'hs-input-reveal').props['aria-pressed'], 'false');

  const cb = renderComponent('checkbox', { props: {}, state: { checked: false }, dispatch });
  assert.equal(byClass(cb, 'hs-checkbox-control').props['aria-checked'], 'false');
  byClass(cb, 'hs-checkbox-control').props.onClick();
  assert.equal(evs.at(-1).type, 'toggle');
  const sw = renderComponent('switch', { props: {}, state: { checked: true }, dispatch });
  assert.equal(byClass(sw, 'hs-switch-control').props['aria-checked'], 'true');

  const btn = renderComponent('button', { props: { loading: true, iconOnly: true, children: '提交' }, state: {}, dispatch });
  assert.equal(btn.props.disabled, true);
  assert.equal(btn.props.class.includes('is-icon-only'), true);
});

test('h/cls 工具与 VNode 形态', () => {
  assert.equal(cls('a', '', null, 'b'), 'a b');
  const v = h('div', { class: 'x' }, ['a', null, false, 1]);
  assert.deepEqual(v, { tag: 'div', props: { class: 'x' }, children: ['a', 1] });
});

test('table：虚拟滚动窗口、冻结列与单元格提示标记', () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `行${i + 1}`, age: i }));
  const cols = [{ key: 'name', title: '名称', width: 120 }, { key: 'age', title: '年龄', width: 100, tooltip: true }];
  const virtualTable = renderComponent('table', {
    props: { columns: cols, rows, rowKey: 'id', virtual: true, rowHeight: 40, viewportHeight: 200, overscan: 2 },
    state: { scrollTop: 400, sort: [], selectedKeys: [], collapsedGroups: [], columnWidths: {} },
    dispatch: () => {},
  });
  assert.equal(virtualTable.props['data-virtual'], 'true');
  assert.equal(virtualTable.props['data-virtual-range'], '8-18');
  const trs = walk(virtualTable).filter((n) => n.tag === 'tr' && (n.props?.class || '').includes('hs-table-row'));
  assert.equal(trs.length, 10);
  assert.equal(trs[0].props['data-row-index'], 8);
  assert.equal(trs.at(-1).props['data-row-index'], 17);
  const topPad = walk(virtualTable).find((n) => n.props?.['data-spacer'] === 'top');
  assert.ok(topPad && topPad.props.style.height === '320px', '顶部 spacer 高度 = 起始行 × 行高');

  const pinned = renderComponent('table', {
    props: { columns: cols, rows, rowKey: 'id', frozenColumns: 2 },
    state: { sort: [], selectedKeys: [], collapsedGroups: [], columnWidths: {} },
    dispatch: () => {},
  });
  assert.ok((pinned.props.class || '').includes('has-pin-start'));
  const ths = walk(pinned).filter((n) => n.tag === 'th');
  assert.ok(ths[0].props.class.includes('is-pinned-start'));
  assert.equal(ths[0].props.style.left, '0px');
  assert.ok(ths[1].props.class.includes('is-pinned-start'));
  assert.equal(ths[1].props.style.left, '120px', '第二冻结列左偏移 = 第一列宽');
  const tipCell = walk(pinned).find((n) => n.tag === 'div' && n.props?.['data-col-key'] === 'age') ?? walk(pinned).find((n) => n.props?.['data-col-key'] === 'age');
  assert.ok(tipCell);
  const inner = walk(pinned).find((n) => n.props?.['data-tooltip'] !== undefined);
  assert.ok(inner, '提示列应输出 data-tooltip');
  assert.equal(inner.props.tabindex, '0', '提示单元格可 Tab 聚焦');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { headless } from '#a02';

test('input：非受控输入/清除/显隐；受控只回调不改源', () => {
  const changes = [];
  const c = headless.createInputController({ defaultValue: 'ab', onChange: (v) => changes.push(v) });
  assert.equal(c.getState().value, 'ab');
  c.dispatch({ type: 'input.change', value: 'abc' });
  assert.equal(c.getState().value, 'abc');
  assert.deepEqual(changes, ['abc']);
  c.dispatch({ type: 'input.clear' });
  assert.equal(c.getState().value, '');
  c.dispatch({ type: 'reveal.change' });
  assert.equal(c.getState().revealed, true);
  const controlled = headless.createInputController({ value: '固定', onChange: (v) => changes.push('C:' + v) });
  controlled.dispatch({ type: 'input.change', value: 'x' });
  assert.equal(controlled.getState().value, '固定');
  assert.equal(changes.at(-1), 'C:x');
  controlled.setProps({ value: '新值' });
  assert.equal(controlled.getState().value, '新值');
});

test('checkbox/switch：toggle 受控/非受控', () => {
  const cb = headless.createCheckboxController({});
  let fired = [];
  const c = headless.createCheckboxController({ onCheckedChange: (v) => fired.push(v) });
  assert.equal(c.getState().checked, false);
  c.dispatch({ type: 'toggle' });
  assert.equal(c.getState().checked, true);
  assert.deepEqual(fired, [true]);
  cb.destroy();
  const ctrl = headless.createSwitchController({ checked: false, onCheckedChange: (v) => fired.push('sw:' + v) });
  ctrl.dispatch({ type: 'toggle' });
  assert.equal(ctrl.getState().checked, false);
  assert.equal(fired.at(-1), 'sw:true');
  ctrl.setProps({ checked: true });
  assert.equal(ctrl.getState().checked, true);
});

test('select：键盘漫游跳过禁用、选中回调、Esc/Tab 关闭、typeahead', () => {
  const picked = [];
  const c = headless.createSelectController({
    items: [{ label: '北京', value: 'bj' }, { label: '上海', value: 'sh', disabled: true }, { label: '深圳', value: 'sz' }],
    onValueChange: (v) => picked.push(v),
  });
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(c.getState().open, true);
  assert.equal(c.getState().highlighted, 0);
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(c.getState().highlighted, 2);
  c.dispatch({ type: 'keydown', key: 'Enter' });
  assert.equal(c.getState().value, 'sz');
  assert.equal(c.getState().open, false);
  assert.deepEqual(picked, ['sz']);
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  c.dispatch({ type: 'keydown', key: 'Escape' });
  assert.equal(c.getState().open, false);
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  c.dispatch({ type: 'keydown', key: '北' });
  assert.equal(c.getState().highlighted, 0);
});

test('dialog/sheet：open/close 原因、dismissible=false 拒绝 Esc、toggle', () => {
  const reasons = [];
  const c = headless.createDialogController({ onClose: ({ reason }) => reasons.push(reason) });
  c.dispatch({ type: 'open' });
  assert.equal(c.getState().open, true);
  c.dispatch({ type: 'keydown', key: 'Escape' });
  assert.equal(c.getState().open, false);
  assert.deepEqual(reasons, ['escape']);
  c.dispatch({ type: 'toggle' });
  assert.equal(c.getState().open, true);
  c.dispatch({ type: 'toggle' });
  assert.equal(c.getState().open, false);
  const locked = headless.createSheetController({ defaultOpen: true, dismissible: false });
  locked.dispatch({ type: 'keydown', key: 'Escape' });
  assert.equal(locked.getState().open, true);
  locked.dispatch({ type: 'close', reason: 'button' });
  assert.equal(locked.getState().open, false);
});

test('menu：高亮漫游/选中/esc/typeahead', () => {
  const sel = [];
  const c = headless.createMenuController({ items: [{ id: 'a', label: '复制' }, { id: 'b', label: '粘贴', disabled: true }, { id: 'c', label: '删除', danger: true }], onSelect: (id) => sel.push(id) });
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(c.getState().open, true);
  assert.equal(c.getState().highlighted, 0);
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(c.getState().highlighted, 2);
  c.dispatch({ type: 'keydown', key: 'Enter' });
  assert.equal(c.getState().open, false);
  assert.deepEqual(sel, ['c']);
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  c.dispatch({ type: 'keydown', key: 'Escape' });
  assert.equal(c.getState().open, false);
  c.dispatch({ type: 'toggle' });
  assert.equal(c.getState().open, true);
});

test('popover/tooltip/toast：开关、来源、限量', () => {
  const p = headless.createPopoverController({});
  p.dispatch({ type: 'toggle' });
  assert.equal(p.getState().open, true);
  p.dispatch({ type: 'close', reason: 'outside' });
  assert.equal(p.getState().open, false);
  const tp = headless.createTooltipController({});
  tp.dispatch({ type: 'pointer.enter' });
  assert.equal(tp.getState().open, true);
  tp.dispatch({ type: 'dismiss' });
  assert.equal(tp.getState().open, false);
  tp.dispatch({ type: 'focus' });
  assert.equal(tp.getState().open, true);
  const dismissed = [];
  const t = headless.createToastController({ max: 2, onDismiss: (id) => dismissed.push(id) });
  t.dispatch({ type: 'show', id: '1', title: '一' });
  t.dispatch({ type: 'show', id: '2', title: '二' });
  t.dispatch({ type: 'show', id: '3', title: '三' });
  assert.equal(t.getState().toasts.length, 2);
  assert.deepEqual(dismissed.map((t) => t.id), ['1']);
  t.dispatch({ type: 'dismiss', id: '2' });
  assert.deepEqual(t.getState().toasts.map((x) => x.id), ['3']);
});

test('tabs：自动激活、跳过禁用、循环、纵向、manual 模式', () => {
  const vals = [];
  const c = headless.createTabsController({ items: [{ value: 'a' }, { value: 'b', disabled: true }, { value: 'c' }], onValueChange: (v) => vals.push(v) });
  assert.equal(c.getState().value, 'a');
  c.dispatch({ type: 'keydown', key: 'ArrowRight' });
  assert.equal(c.getState().value, 'c');
  c.dispatch({ type: 'keydown', key: 'ArrowRight' });
  assert.equal(c.getState().value, 'a');
  c.dispatch({ type: 'keydown', key: 'End' });
  assert.equal(c.getState().value, 'c');
  assert.deepEqual(vals, ['c', 'a', 'c']);
  const m = headless.createTabsController({ items: [{ value: 'x' }, { value: 'y' }], activation: 'manual', orientation: 'vertical' });
  m.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(m.getState().focused, 'y');
  assert.equal(m.getState().value, 'x');
  m.dispatch({ type: 'keydown', key: 'Enter' });
  assert.equal(m.getState().value, 'y');
});

test('pagination：省略号页码模型与上下页/键盘/边界', () => {
  const { total, pages } = headless.paginationItems({ count: 95, pageSize: 10, page: 5, siblingCount: 1 });
  assert.equal(total, 10);
  assert.deepEqual(pages, [
    { type: 'page', value: 1 }, { type: 'ellipsis', index: 1 }, { type: 'page', value: 4 }, { type: 'page', value: 4 + 1 }, { type: 'page', value: 6 }, { type: 'ellipsis', index: 5 }, { type: 'page', value: 10 },
  ].filter((x, i, a) => !(x.type === 'page' && a.some((y, j) => y.type === 'page' && y.value === x.value && j < i))));
  const hits = [];
  const c = headless.createPaginationController({ count: 25, pageSize: 10, onPageChange: (p) => hits.push(p) });
  c.dispatch({ type: 'next' });
  c.dispatch({ type: 'keydown', key: 'End' });
  c.dispatch({ type: 'next' });
  assert.equal(c.getState().page, 3);
  assert.deepEqual(hits, [2, 3]);
});

test('tree：展开/选择/多选/键盘漫游', () => {
  const nodes = [{ id: 'r', name: '根', children: [{ id: 'c1', name: '子一' }, { id: 'c2', name: '子二' }] }];
  const sel = [];
  const exp = [];
  const c = headless.createTreeController({ nodes, defaultExpanded: ['r'], onSelectedChange: (s) => sel.push(s), onExpandedChange: (e) => exp.push(e) });
  c.dispatch({ type: 'select', id: 'c1' });
  assert.deepEqual(c.getState().selected, ['c1']);
  c.dispatch({ type: 'keydown', key: 'ArrowDown' });
  assert.equal(c.getState().focused, 2); // 可见节点索引（0=根，1=子一，2=子二）
  c.dispatch({ type: 'toggle', id: 'r' });
  assert.deepEqual(c.getState().expanded, []);
  assert.deepEqual(exp.at(-1), []);
  assert.deepEqual(sel, [['c1']]);
  const multi = headless.createTreeController({ nodes, selectionMode: 'multiple', defaultExpanded: ['r'] });
  multi.dispatch({ type: 'select', id: 'r' });
  multi.dispatch({ type: 'select', id: 'c1', keep: true });
  assert.deepEqual(multi.getState().selected, ['r', 'c1']);
});

test('table：排序三态/Shift 多键、行选择区间/全选、分组折叠', () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const sorts = [];
  const c = headless.createTableController({ rows, rowKey: 'id', columns: [{ key: 'name', sortable: true }], onSortChange: (s) => sorts.push(s) });
  c.dispatch({ type: 'sort.cycle', key: 'name' });
  assert.deepEqual(c.getState().sort, [{ key: 'name', dir: 'asc' }]);
  c.dispatch({ type: 'sort.cycle', key: 'name' });
  assert.equal(c.getState().sort[0].dir, 'desc');
  c.dispatch({ type: 'sort.cycle', key: 'name' });
  assert.deepEqual(c.getState().sort, []);
  c.dispatch({ type: 'sort.cycle', key: 'name' });
  c.dispatch({ type: 'sort.cycle', key: 'age', shiftKey: true });
  assert.equal(c.getState().sort.length, 2);
  assert.deepEqual(sorts.at(-2), [{ key: 'name', dir: 'asc' }]);
  const sel = [];
  const t = headless.createTableController({ rows, rowKey: 'id', onSelectionChange: (k) => sel.push(k) });
  t.dispatch({ type: 'select.toggle', key: 1, allKeys: [1, 2, 3, 4] });
  t.dispatch({ type: 'select.toggle', key: 3, shiftKey: true, allKeys: [1, 2, 3, 4] });
  assert.deepEqual(t.getState().selectedKeys, ['1', '2', '3']);
  t.dispatch({ type: 'select.all', checked: true, allKeys: [1, 2, 3, 4] });
  assert.deepEqual(t.getState().selectedKeys, ['1', '2', '3', '4']);
  t.dispatch({ type: 'group.toggle', key: 'g1' });
  assert.deepEqual(t.getState().collapsedGroups, ['g1']);
  assert.deepEqual(sel.at(-1), ['1', '2', '3', '4']);
});

test('codeview：复制状态与回调', () => {
  let copied = '';
  const c = headless.createCodeviewController({ code: 'x=1', onCopy: (code) => { copied = code; } });
  c.dispatch({ type: 'copy.request' });
  assert.equal(c.getState().copied, true);
  assert.equal(copied, 'x=1');
  c.dispatch({ type: 'copy.reset' });
  assert.equal(c.getState().copied, false);
});

test('table：滚动位置、列宽拖拽/键盘调宽与受控列宽', () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, name: `行${i + 1}` }));
  const scrolled = [];
  const c = headless.createTableController({ rows, rowKey: 'id', onScroll: (top) => scrolled.push(top) });
  assert.equal(c.dispatch({ type: 'scroll', top: 480 }), true);
  assert.equal(c.getState().scrollTop, 480);
  assert.deepEqual(scrolled, [480]);
  c.dispatch({ type: 'scroll', top: 480 });
  assert.deepEqual(scrolled, [480], '同位置滚动不重复回调');

  const widths = [];
  const r = headless.createTableController({ columns: [{ key: 'name', width: 120 }], resizable: true, minColumnWidth: 64, onColumnWidthsChange: (w) => widths.push(w) });
  r.dispatch({ type: 'col.resize.start', key: 'name', clientX: 100, width: 120 });
  r.dispatch({ type: 'col.resize.move', clientX: 150 });
  assert.equal(r.getState().columnWidths.name, 170);
  r.dispatch({ type: 'col.resize.move', clientX: 180 });
  assert.equal(r.getState().columnWidths.name, 200);
  r.dispatch({ type: 'col.resize.end' });
  assert.equal(r.getState().resizing, null);
  r.dispatch({ type: 'col.resize.by', key: 'name', delta: -500 });
  assert.equal(r.getState().columnWidths.name, 64, '列宽不得小于 minColumnWidth');
  assert.equal(widths.at(-1).name, 64);

  const controlledCalls = [];
  const cc = headless.createTableController({ columnWidths: { name: 100 }, onColumnWidthsChange: (w) => controlledCalls.push(w) });
  cc.dispatch({ type: 'col.resize.by', key: 'name', delta: 20 });
  assert.equal(cc.getState().columnWidths.name, 100, '受控模式不改内部宽度');
  assert.deepEqual(controlledCalls, [{ name: 120 }]);
});

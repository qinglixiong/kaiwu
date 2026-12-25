// I03 组件一致性验收：Table 垂直样板（S42）
// 覆盖：清单/契约/API/纯内核/双跑等价/控制器/无障碍/视觉回归/模块边界。
// 所有 supported 能力与预览 id 必须在下方显式列出，接受 R-CN-26 门禁核查。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..');
const manifestFile = path.join(skeleton, 'design-system/A10_design_system/components/table/default/manifest.json');

const PREVIEW_IDS = [
  'base', 'variant-default', 'variant-bordered', 'variant-striped',
  'density-compact', 'density-standard', 'density-comfortable',
  'state-default', 'state-hover', 'state-focus-visible', 'state-selected', 'state-loading', 'state-empty', 'state-error', 'state-disabled',
  'data-client', 'data-server',
  'column-definition', 'column-visibility', 'column-order', 'column-resizing', 'column-pinning',
  'sort-single', 'sort-multi', 'filter-column', 'filter-global',
  'pagination-client', 'pagination-server',
  'selection-single', 'selection-multiple', 'selection-range', 'selection-all',
  'layout-sticky-header', 'slots-custom-cells',
  'a11y-table-semantics', 'a11y-sort-state', 'a11y-selection-state', 'a11y-focus-visible', 'a11y-contrast',
  'keyboard-sort', 'keyboard-select', 'keyboard-resize',
];

const SUPPORTED_CAPABILITIES = [
  'base', 'variant.default', 'variant.bordered', 'variant.striped',
  'density.compact', 'density.standard', 'density.comfortable',
  'state.default', 'state.hover', 'state.focus-visible', 'state.selected', 'state.loading', 'state.empty', 'state.error', 'state.disabled',
  'data.client', 'data.server',
  'column.definition', 'column.visibility', 'column.order', 'column.resizing', 'column.pinning',
  'sort.single', 'sort.multi', 'filter.column', 'filter.global',
  'pagination.client', 'pagination.server',
  'selection.single', 'selection.multiple', 'selection.range', 'selection.all',
  'layout.sticky-header', 'slots.custom-cells',
  'a11y.table-semantics', 'a11y.sort-state', 'a11y.selection-state', 'a11y.focus-visible', 'a11y.contrast',
  'keyboard.sort', 'keyboard.select', 'keyboard.resize',
];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const read = (file) => fs.readFileSync(file, 'utf8');
const manifest = readJson(manifestFile);
const golden = readJson(path.join(here, '../fixtures/table/golden-master.json'));
const columns = golden.columns;
const rows = golden.rows;

const load = async () => {
  const a01 = await import('#a01');
  const a02 = await import('#a02');
  const a03 = await import('#a03');
  const a05 = await import('#a05');
  const a08 = await import('#a08');
  const a10 = await import('#a10');
  const d07 = await import('#d07');
  return { a01, a02, a03, a05, a08, a10, d07 };
};

test('清单 schema/维度/能力矩阵与预览覆盖（42 项 supported + 66 项总矩阵）', async () => {
  assert.equal(manifest.schema, 'a10/component-manifest@1');
  assert.equal(manifest.component, 'table');
  assert.equal(manifest.recipe, 'default');
  assert.deepEqual(manifest.variants, ['default', 'bordered', 'striped']);
  assert.deepEqual(manifest.states, ['default', 'hover', 'focus-visible', 'selected', 'loading', 'empty', 'error', 'disabled']);
  assert.deepEqual(manifest.sizes, []);
  assert.deepEqual(manifest.tones, []);
  assert.equal(manifest.slots.length, 8);
  assert.equal(manifest.a11y.apg, 'table');
  const previewIds = new Set(manifest.previews.map((p) => p.id));
  for (const id of PREVIEW_IDS) assert.ok(previewIds.has(id), `缺预览 ${id}`);
  assert.equal(previewIds.size, PREVIEW_IDS.length);
  for (const key of SUPPORTED_CAPABILITIES) assert.equal(manifest.capabilityMatrix[key], 'supported', `${key} 应 supported`);
  assert.equal(Object.values(manifest.capabilityMatrix).filter((v) => v === 'supported').length, 42);
  assert.equal(manifest.capabilityMatrix['a11y.grid-navigation'], 'planned');
  assert.equal(manifest.capabilityMatrix['row.grouping'], 'planned');
  assert.equal(manifest.capabilityMatrix['ai.toolkit'], 'unsupported');
  assert.equal(manifest.provenance.origin, 'internalized');
  assert.equal(manifest.provenance.license, 'internal');
  assert.match(manifest.provenance.source, /未读取\/复制任何外部源码/);
});

test('每个清单预览均经 A01 Table 真实渲染产出结构（无缺组件/无渲染失败）', async () => {
  const { a01, a08 } = await load();
  for (const preview of manifest.previews) {
    const html = a08.renderVNodeToString(a01.Table(preview.props || {}));
    assert.ok(html.includes('class="table-shell"'), `${preview.id} 未输出 table-shell`);
    assert.ok(html.includes('<table class="table"'), `${preview.id} 未输出原生 table`);
    assert.ok(!html.includes('wb-missing'), `${preview.id} 渲染失败`);
  }
});

test('Golden Master 与双跑：A05 新内核 vs D07 旧排序内核 + 冻结期望', async () => {
  const { a05, d07 } = await load();
  const s = golden.scenarios['sort.multi'];
  const candidate = a05.sortRows(rows, s.sorting, columns).map((r) => r.id);
  const legacy = d07.sortRows(rows, s.sorting.map((r) => ({ key: r.field, dir: r.dir }))).map((r) => r.id);
  assert.deepEqual(candidate, s.expectedIds);
  assert.deepEqual(legacy, candidate, '双跑：新旧排序内核在重叠语义上必须零差异');

  const nullCase = golden.scenarios['sort.null-last'];
  const nullCols = [{ field: 'id' }, { field: 'amount', cellType: 'number' }];
  const nullCandidate = a05.sortRows(nullCase.rows, nullCase.sorting, nullCols).map((r) => r.id);
  const nullLegacy = d07.sortRows(nullCase.rows, [{ key: 'amount', dir: 'desc' }]).map((r) => r.id);
  assert.deepEqual(nullCandidate, nullCase.expectedIds);
  assert.deepEqual(nullLegacy, nullCandidate);

  const f = golden.scenarios['filter.column'];
  assert.deepEqual(a05.applyTableQuery({ rows, columns, columnFilters: f.columnFilters }).pageRows.map((r) => r.id), f.expectedIds);
  const g = golden.scenarios['filter.global'];
  assert.deepEqual(a05.applyTableQuery({ rows, columns, globalFilter: g.globalFilter }).pageRows.map((r) => r.id), g.expectedIds);
  const p = golden.scenarios['pagination.client'];
  assert.deepEqual(a05.applyTableQuery({ rows, columns, pagination: p.pagination }).pageRows.map((r) => r.id), p.expectedIds);
});

test('A05 纯计算内核：筛选运算符、分页夹取、列状态夹取、选择语义、服务端透传', async () => {
  const { a05 } = await load();
  assert.equal(a05.matchFilterCondition('华东建材', { operator: 'contains', value: '华东' }), true);
  assert.equal(a05.matchFilterCondition(10, { operator: 'gt', value: 5 }), true);
  assert.equal(a05.matchFilterCondition(10, { operator: 'between', value: [10, 20] }), true);
  assert.equal(a05.matchFilterCondition('', { operator: 'isEmpty' }), true);
  assert.equal(a05.matchFilterCondition('x', { operator: 'isNotEmpty' }), true);
  assert.equal(a05.matchFilterCondition('已付款', { operator: 'equals', value: ['已付款', '待付款'] }), true);
  assert.throws(() => a05.normalizeColumns([{ field: 'a', bogus: 1 }]), /未登记属性/);
  assert.deepEqual(a05.normalizePagination({ pageIndex: 99, pageSize: 2 }, 4), { pageIndex: 1, pageSize: 2, pageCount: 2, total: 4 });
  const sizing = a05.resizeColumn({}, { field: 'a', minWidth: 80, maxWidth: 200 }, 5);
  assert.equal(sizing.a, 80);
  assert.deepEqual(a05.pinColumn({ start: ['a'], end: ['b'] }, 'a', 'end'), { start: [], end: ['b', 'a'] });
  assert.deepEqual(a05.moveColumn([], ['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);

  const sel = a05.toggleRowSelection({ mode: 'multiple', selectedKeys: ['ORD-001'], anchorKey: 'ORD-001' }, 'ORD-003', {
    mode: 'multiple', checked: true, shiftKey: true, allKeys: ['ORD-001', 'ORD-002', 'ORD-003'],
  });
  assert.deepEqual(sel.selectedKeys, ['ORD-001', 'ORD-002', 'ORD-003']);
  const single = a05.toggleRowSelection({ mode: 'single', selectedKeys: ['A'] }, 'B', { mode: 'single', checked: true });
  assert.deepEqual(single.selectedKeys, ['B']);
  const all = a05.toggleAllPageSelection({ mode: 'multiple', selectedKeys: ['X'] }, ['A', 'B'], true);
  assert.deepEqual(all.selectedKeys, ['X', 'A', 'B']);
  const cross = a05.toggleAllPageSelection(all, ['A'], false);
  assert.deepEqual(cross.selectedKeys, ['X', 'B'], '跨页已选 key 不因当前页取消而丢失');

  const state = a05.normalizeTableState({ sorting: [{ field: 'amount', dir: 'desc' }], pagination: { pageIndex: 1, pageSize: 2 } }, columns);
  const snapshot = a05.tableStateSnapshot(state, columns);
  assert.deepEqual(a05.normalizeTableState(snapshot, columns).sorting, [{ field: 'amount', dir: 'desc' }]);

  const server = a05.applyTableQuery({
    rows: rows.slice(0, 2), columns, dataMode: 'server', rowCount: 42,
    sorting: [{ field: 'amount', dir: 'asc' }], columnFilters: { status: { operator: 'equals', value: '已付款' } },
    globalFilter: '不匹配', pagination: { pageIndex: 2, pageSize: 10 },
  });
  assert.equal(server.totalRows, 42);
  assert.equal(server.pagination.pageIndex, 2);
  assert.deepEqual(server.pageRows.map((r) => r.id), ['ORD-001', 'ORD-002'], '服务端模式不重复执行本地筛选/排序/分页');
});

test('A01 Table 声明式 API：未知属性/非法枚举/语义阻断与结构契约', async () => {
  const { a01, a08 } = await load();
  assert.throws(() => a01.Table({ columns, rows, nonsense: true }), /未登记属性/);
  assert.throws(() => a01.Table({ columns, rows, variant: 'ghost' }), /不在标准取值内/);
  assert.throws(() => a01.Table({ columns, rows, density: 'xl' }), /不在标准取值内/);
  assert.throws(() => a01.Table({ columns, rows, dataMode: 'infinite' }), /不在标准取值内/);
  assert.throws(() => a01.Table({ columns, rows, semantics: 'grid' }), /未登记属性/, '首期不开放 grid 语义，契约层直接阻断');

  const html = a08.renderVNodeToString(a01.Table({ columns, rows, caption: '订单列表', sorting: [{ field: 'amount', dir: 'desc' }] }));
  assert.match(html, /<table class="table"/);
  assert.match(html, /<caption class="table__caption">订单列表<\/caption>/);
  assert.match(html, /scope="col"/);
  assert.match(html, /aria-sort="descending"/);
  assert.equal((html.match(/aria-sort=/g) || []).length, 1, 'aria-sort 仅标注当前排序列');
  assert.match(html, /class="table__resizer" role="separator" aria-orientation="vertical"/);
  assert.match(html, /role="region"/);
  assert.match(html, /tabindex="0"/);
  assert.ok(!html.includes('role="grid"'), '不输出假 grid 角色');

  const selectable = a08.renderVNodeToString(a01.Table({
    columns, rows, rowKey: 'id', caption: '选择', selectable: true,
    rowSelection: { mode: 'multiple', selectedKeys: ['ORD-002'] },
  }));
  assert.match(selectable, /aria-label="选择行 ORD-002"/);
  assert.match(selectable, /data-row-key="ORD-002" aria-selected="true"/);
  assert.match(selectable, /data-select-all="page"/);

  const states = {
    loading: a08.renderVNodeToString(a01.Table({ columns, rows, loading: true })),
    empty: a08.renderVNodeToString(a01.Table({ columns, rows: [] })),
    error: a08.renderVNodeToString(a01.Table({ columns, rows, error: '加载失败' })),
    disabled: a08.renderVNodeToString(a01.Table({ columns, rows, disabled: true })),
  };
  assert.match(states.loading, /aria-busy="true"/);
  assert.match(states.loading, /table__loading/);
  assert.match(states.empty, /table__empty/);
  assert.match(states.error, /role="alert"/);
  assert.match(states.disabled, /data-state="disabled"/);

  const custom = a08.renderVNodeToString(a01.Table({
    columns, rows, caption: '槽位',
    slots: { toolbar: '工具栏', empty: '自定义空态' },
    renderCell: (row, col) => (col.field === 'customer' ? `★${row.customer}` : undefined),
  }));
  assert.match(custom, /table__toolbar/);
  assert.match(custom, /★华东建材/);

  const pinned = a08.renderVNodeToString(a01.Table({
    columns, rows, caption: '固定列', columnPinning: { start: ['id'], end: ['status'] },
  }));
  assert.match(pinned, /data-col-key="id" data-pinned="start"/);
  assert.match(pinned, /data-col-key="status" data-pinned="end"/);
  assert.match(pinned, /inset-inline-start:0px/);
});

test('A02 Table 控制器：排序/筛选/分页/选择/列操作/键盘/受控模式', async () => {
  const { a02 } = await load();
  const events = { sorting: [], filtering: [], pagination: [], selection: [], visibility: [], order: [], sizing: [], pinning: [] };
  let currentProps = {
    columns: [{ ...columns[0] }, { ...columns[1] }, { ...columns[2] }, { ...columns[3] }],
    rows,
    rowKey: 'id',
    onSortingChange: (v) => events.sorting.push(v),
    onFilteringChange: (v) => events.filtering.push(v),
    onPaginationChange: (v) => events.pagination.push(v),
    onRowSelectionChange: (v) => events.selection.push(v),
    onColumnVisibilityChange: (v) => events.visibility.push(v),
    onColumnOrderChange: (v) => events.order.push(v),
    onColumnSizingChange: (v) => events.sizing.push(v),
    onColumnPinningChange: (v) => events.pinning.push(v),
  };
  let ctrl = a02.createTableController(currentProps);

  ctrl.dispatch({ type: 'sort.toggle', field: 'amount' });
  assert.deepEqual(ctrl.getState().sorting, [{ field: 'amount', dir: 'asc' }]);
  ctrl.dispatch({ type: 'sort.toggle', field: 'amount' });
  assert.deepEqual(ctrl.getState().sorting, [{ field: 'amount', dir: 'desc' }]);
  ctrl.dispatch({ type: 'keydown', context: 'sort', field: 'customer', key: 'Enter', shiftKey: true });
  assert.deepEqual(ctrl.getState().sorting, [{ field: 'amount', dir: 'desc' }, { field: 'customer', dir: 'asc' }]);
  assert.ok(events.sorting.length >= 3);

  ctrl.dispatch({ type: 'filter.column.set', field: 'status', condition: { operator: 'equals', value: '已付款' } });
  ctrl.dispatch({ type: 'filter.global.set', value: '华东' });
  assert.deepEqual(ctrl.getState().columnFilters, { status: { operator: 'equals', value: '已付款' } });
  assert.equal(ctrl.getState().globalFilter, '华东');
  assert.equal(events.filtering.length, 2);

  ctrl.dispatch({ type: 'page.size', pageSize: 2 });
  ctrl.dispatch({ type: 'page.change', action: 'last' });
  ctrl.dispatch({ type: 'page.change', action: 'prev' });
  assert.equal(ctrl.getState().pagination.pageSize, 2);
  assert.equal(ctrl.getState().pagination.pageIndex, 0);
  assert.ok(events.pagination.length >= 3);

  ctrl.dispatch({ type: 'row.select', rowKey: 'ORD-001', checked: true, allKeys: ['ORD-001', 'ORD-002', 'ORD-003'] });
  ctrl.dispatch({ type: 'row.select', rowKey: 'ORD-003', checked: true, shiftKey: true, allKeys: ['ORD-001', 'ORD-002', 'ORD-003'] });
  assert.deepEqual(ctrl.getState().rowSelection.selectedKeys, ['ORD-001', 'ORD-002', 'ORD-003']);
  ctrl.dispatch({ type: 'selection.all', allKeys: ['ORD-001', 'ORD-002', 'ORD-003', 'ORD-004'], checked: true });
  assert.equal(ctrl.getState().rowSelection.selectedKeys.length, 4);

  ctrl.dispatch({ type: 'column.visibility.toggle', field: 'customer' });
  assert.equal(ctrl.getState().columnVisibility.customer, false);
  ctrl.dispatch({ type: 'column.order.move', field: 'status', toIndex: 0 });
  assert.equal(ctrl.getState().columnOrder[0], 'status');
  ctrl.dispatch({ type: 'column.resize', field: 'customer', width: 240 });
  assert.equal(ctrl.getState().columnSizing.customer, 240);
  ctrl.dispatch({ type: 'keydown', context: 'column-resize', field: 'customer', key: 'ArrowLeft' });
  assert.equal(ctrl.getState().columnSizing.customer, 224);
  ctrl.dispatch({ type: 'column.pin', field: 'id', pinned: 'start' });
  assert.deepEqual(ctrl.getState().columnPinning.start, ['id']);
  assert.ok(events.visibility.length === 1 && events.order.length === 1 && events.sizing.length === 2 && events.pinning.length === 1);

  // 受控模式：事件只回调、不自行改源；setProps 同步后状态跟随
  const controlledSorting = [{ field: 'customer', dir: 'asc' }];
  currentProps = { ...currentProps, sorting: controlledSorting };
  ctrl.setProps({ sorting: controlledSorting });
  assert.deepEqual(ctrl.getState().sorting, controlledSorting);
  ctrl.dispatch({ type: 'sort.toggle', field: 'amount' });
  assert.deepEqual(ctrl.getState().sorting, controlledSorting, '受控切片不得被内部改写');
  assert.deepEqual(events.sorting.at(-1), [{ field: 'amount', dir: 'asc' }]);
  ctrl.setProps({ sorting: [{ field: 'amount', dir: 'asc' }] });
  assert.deepEqual(ctrl.getState().sorting, [{ field: 'amount', dir: 'asc' }]);

  ctrl.dispatch({ type: 'state.reset' });
  assert.deepEqual(ctrl.getState().sorting, [{ field: 'amount', dir: 'asc' }], 'reset 仍遵循当前受控 props');
  ctrl.destroy();
});

test('A03 状态 reducer 与 A08 DOM 绑定：事件转发 / 键盘列宽 / 解绑', async () => {
  const { a02, a03, a08 } = await load();
  let state = a03.initialTableState;
  state = a03.tableReducer(state, a03.tableActions.toggleSort('amount'));
  assert.deepEqual(state.sorting, [{ field: 'amount', dir: 'asc' }]);
  state = a03.tableReducer(state, a03.tableActions.setGlobalFilter('华东'));
  state = a03.tableReducer(state, a03.tableActions.reset());
  assert.deepEqual(state, a03.initialTableState);

  const ctrl = a02.createTableController({ columns, rows, rowKey: 'id' });
  const listeners = { click: [], change: [], keydown: [] };
  const root = {
    addEventListener: (type, fn) => listeners[type]?.push(fn),
    removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
  };
  const unbind = a08.bindTableDom(root, ctrl);
  const el = (attrs) => ({
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    parentNode: null,
  });
  listeners.click[0]({ target: el({ 'data-sort-field': 'amount' }), shiftKey: false });
  assert.deepEqual(ctrl.getState().sorting, [{ field: 'amount', dir: 'asc' }]);
  listeners.keydown[0]({ target: el({ 'data-resize-field': 'customer' }), key: 'ArrowRight', preventDefault() {} });
  assert.equal(ctrl.getState().columnSizing.customer, 176);
  const checkbox = { getAttribute: (name) => (name === 'data-row-select' ? 'ORD-002' : null), checked: true };
  listeners.change[0]({ target: checkbox, allKeys: ['ORD-001', 'ORD-002'] });
  assert.deepEqual(ctrl.getState().rowSelection.selectedKeys, ['ORD-002']);
  unbind();
  assert.equal(listeners.click.length, 0);
  assert.equal(listeners.change.length, 0);
  assert.equal(listeners.keydown.length, 0);
  assert.throws(() => a08.bindTableDom(null, ctrl), /根节点/);
  assert.throws(() => a08.bindTableDom(root, null), /控制器/);
});

test('无障碍、对比度与视觉回归：原生表格语义 + look.css 令牌 + 基线摘要一致', async () => {
  const { a01, a08 } = await load();
  const { buildTableSnapshot, baselineFile } = await import('../table-visual-snapshot.mjs');
  const { snapshot, text } = await buildTableSnapshot();
  assert.equal(read(baselineFile), text, '视觉基线漂移：确认有意改动后运行 update-table-visual-baseline.mjs');
  assert.equal(Object.keys(snapshot.previews).length, 42);
  assert.equal(snapshot.schema, 'component-visual-baseline/1');

  const html = a08.renderVNodeToString(a01.Table({
    columns, rows, caption: '订单列表（可访问名称）', selectable: true,
    sorting: [{ field: 'amount', dir: 'asc' }], rowSelection: { mode: 'multiple', selectedKeys: ['ORD-004'] },
    pagination: { pageIndex: 0, pageSize: 2 },
  }));
  assert.match(html, /<th scope="col"/);
  assert.match(html, /aria-sort="ascending"/);
  assert.match(html, /aria-selected="true"/);
  assert.match(html, /class="table__checkbox"[^>]*aria-label="选择行 ORD-004"/);
  assert.match(html, /class="table__pagination" role="navigation" aria-label="分页"/);
  assert.match(html, /共 4 条 · 第 1 \/ 2 页/);

  const lookCss = read(path.join(skeleton, 'design-system/A10_design_system/components/table/default/look.css'));
  for (const token of manifest.tokens) assert.ok(lookCss.includes(token), `look.css 缺令牌 ${token}`);
  for (const value of manifest.variants) assert.ok(lookCss.includes(`data-variant="${value}"`), `look.css 缺 variant ${value}`);
  for (const value of ['compact', 'standard', 'comfortable']) assert.ok(lookCss.includes(`data-density="${value}"`));
  assert.ok(lookCss.includes(':focus-visible'));
  assert.ok(lookCss.includes('aria-selected="true"'));
  assert.ok(lookCss.includes('table__loading') && lookCss.includes('table__error') && lookCss.includes('table__empty'));
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(lookCss), 'look.css 不得出现硬编码十六进制色值');

  const pkgRoot = readJson(path.join(path.resolve(skeleton, '..'), 'package.json'));
  assert.ok(pkgRoot.imports['#a05'], '根 package.json 需同步 #a05 公开面别名');
});
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCrudView,
  renderCrudTable,
  renderCrudForm,
  renderCrudPage,
  escapeHtml,
} from '../src/index.mjs';
import { defineResourceContract } from '#b07';

const contract = defineResourceContract({
  name: 'products',
  title: '商品',
  fields: [
    { name: 'name', label: '名称', type: 'string', required: true, query: 'like', searchable: true, maxLength: 20 },
    { name: 'price', label: '售价', type: 'number', min: 0 },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], default: 'draft', query: 'eq' },
    { name: 'active', label: '上架', type: 'boolean', default: false },
    { name: 'note', label: '备注', type: 'text', list: false },
    { name: 'meta', label: '扩展', type: 'json' },
    { name: 'secret', label: '内部', type: 'string', readonly: true },
  ],
});

test('buildCrudView：列/筛选/表单/搜索/按钮权限由契约与权限决定', () => {
  const view = buildCrudView(contract, {
    can: (p) => p === 'products:list' || p === 'products:add',
    dictionaries: { status: [{ value: 'draft', label: '草稿' }, { value: 'on', label: '上架' }] },
  });
  assert.equal(view.title, '商品');
  assert.deepEqual(view.columns.map((c) => c.name), ['name', 'price', 'status', 'active', 'secret']);
  assert.deepEqual(view.filters.map((f) => f.name), ['name', 'status']);
  assert.deepEqual(view.formFields.map((f) => f.name), ['name', 'price', 'status', 'active', 'note', 'meta']);
  assert.equal(view.searchable, true);
  assert.deepEqual(view.searchFields, ['name']);
  assert.deepEqual(view.actions, { create: true, edit: false, remove: false });
  assert.equal(view.columns.find((c) => c.name === 'status').dict.length, 2);
  assert.equal(Object.isFrozen(view), true);
  assert.equal(escapeHtml('<a href="x">&"'), '&lt;a href=&quot;x&quot;&gt;&amp;&quot;');
  assert.throws(() => buildCrudView(null), /需要资源契约/);
});

test('renderCrudTable：空/加载/出错/有数据/转义/无内联脚本与样式', () => {
  const view = buildCrudView(contract, { can: () => true });
  const empty = renderCrudTable(view, { status: 'success', rows: [], total: 0 });
  assert.match(empty, /data-state="empty"/);
  assert.match(empty, /data-action="create"/);
  const loading = renderCrudTable(view, { status: 'loading' });
  assert.match(loading, /data-state="loading"/);
  const error = renderCrudTable(view, { status: 'error', error: '<坏>' });
  assert.match(error, /data-state="error"/);
  assert.match(error, /&lt;坏&gt;/);

  const html = renderCrudTable(view, {
    status: 'success',
    page: 1,
    total: 2,
    rows: [
      { id: 'p1', name: '<铜线>', price: 12.5, status: 'on', active: true, meta: { a: 1 } },
      { id: 'p2', name: '开关', price: 3, status: 'draft', active: false },
    ],
  });
  assert.match(html, /<th scope="col">名称<\/th>/);
  assert.match(html, /&lt;铜线&gt;/);
  assert.match(html, /<td>12.5<\/td>/);
  assert.match(html, /<td>是<\/td>/);
  assert.match(html, /<td>否<\/td>/);
  assert.match(html, /共 2 条 · 第 1 页/);
  assert.doesNotMatch(html, /<script|style=|on[a-z]+=/i);
});

test('renderCrudForm/renderCrudPage：字段控件、错误回填、默认值、纯结构', () => {
  const view = buildCrudView(contract, { can: () => true });
  const form = renderCrudForm(view, {
    mode: 'edit',
    id: 'p1',
    values: { name: '铜线', status: 'on', active: true, meta: { a: 1 } },
    errors: { name: '名称必填' },
  });
  assert.match(form, /data-mode="edit" data-id="p1"/);
  assert.match(form, /value="铜线"/);
  assert.match(form, /<option value="on" selected>on<\/option>/);
  assert.match(form, /type="checkbox" checked/);
  assert.match(form, /<textarea[^>]*>\{&quot;a&quot;:1\}<\/textarea>/);
  assert.match(form, /role="alert">名称必填/);
  assert.match(form, /data-action="cancel"/);
  assert.doesNotMatch(form, /name="secret"|name="createdAt"/);

  const page = renderCrudPage(view, { status: 'success', rows: [{ id: 'p1', name: '铜线' }], form: { mode: 'add' } });
  assert.match(page, /crud-resource__table/);
  assert.match(page, /crud-form/);
  assert.doesNotMatch(page, /<script|style=|on[a-z]+=/i);
});
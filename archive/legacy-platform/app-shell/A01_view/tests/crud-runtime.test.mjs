import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCrudView, renderCrudTable, renderCrudForm, renderCrudRuntimePage,
} from '../src/index.mjs';
import {
  filtersFromValues, buildQuery, nextSort, coerceFormValue, validateFormValues, mountCrudRuntime,
} from '../src/crud-runtime.client.mjs';
import { defineResourceContract, systemAdminContractsByName } from '#b07';

test('S28 运行时纯 helper：筛选/查询/排序/表单值收敛与必填预检', () => {
  const filtersDef = [
    { name: 'name', query: 'like' },
    { name: 'amount', query: 'range' },
    { name: 'status', query: 'eq' },
  ];
  const filters = filtersFromValues(filtersDef, { 'filter-name': '铜', 'filter-amount-min': '10', 'filter-amount-max': '', 'filter-status': '' });
  assert.deepEqual(filters, { name: '铜', amount: ['10', null] });
  const query = buildQuery({ page: 2, pageSize: 20, keyword: '铜', filters, sort: { field: 'name', direction: 'desc' }, deleted: true });
  assert.deepEqual(query, { page: 2, pageSize: 20, filters, keyword: '铜', sort: { field: 'name', direction: 'desc' }, deleted: true });
  assert.deepEqual(buildQuery({ page: 1 }), { page: 1, pageSize: 20 });
  assert.deepEqual(nextSort(null, 'name'), { field: 'name', direction: 'asc' });
  assert.deepEqual(nextSort({ field: 'name', direction: 'asc' }, 'name'), { field: 'name', direction: 'desc' });
  assert.deepEqual(nextSort({ field: 'name', direction: 'desc' }, 'status'), { field: 'status', direction: 'asc' });

  assert.equal(coerceFormValue({ type: 'number' }, '12.5'), 12.5);
  assert.equal(coerceFormValue({ type: 'number' }, ''), null);
  assert.equal(coerceFormValue({ type: 'boolean' }, '', { checked: true }), true);
  assert.equal(coerceFormValue({ type: 'boolean' }, '', { checked: false }), false);
  assert.equal(coerceFormValue({ type: 'file' }, '', { fileKey: 'uploads/a.pdf' }), 'uploads/a.pdf');
  assert.equal(coerceFormValue({ type: 'file' }, '', { fileKey: '' }), null);
  assert.equal(coerceFormValue({ type: 'json' }, '["a"]'), '["a"]');

  const contract = defineResourceContract({
    name: 'notes', title: '备注',
    fields: [{ name: 'title', label: '标题', type: 'string', required: true }, { name: 'memo', label: '备忘', type: 'text' }],
  });
  const view = buildCrudView(contract);
  assert.deepEqual(validateFormValues(view, { title: 'ok' }), {});
  assert.deepEqual(validateFormValues(view, { title: '  ' }), { title: '标题必填' });
});

test('S28 运行时视图：筛选/排序/回收站/附件进度/只读投影', () => {
  const contract = defineResourceContract({
    name: 'orders', title: '订单', softDelete: true, timestamps: true, audit: true,
    fields: [
      { name: 'name', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
      { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid'], default: 'draft', query: 'eq' },
      { name: 'attachment', label: '附件', type: 'file' },
      { name: 'customerId', label: '客户', type: 'string', query: 'eq' },
    ],
    relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId' }],
    workflow: { stateField: 'status', actions: { pay: { title: '收款', from: 'draft', to: 'paid', permission: 'orders:pay' } } },
  });
  const view = buildCrudView(contract);
  const html = renderCrudTable(view, {
    runtime: true, status: 'success', page: 1, pageSize: 20, total: 1,
    rows: [{ id: 'o1', name: '订单甲', status: 'draft', attachment: '', customerId: 'c1', deleted: false, version: 1 }],
    filters: { name: '甲', status: 'draft' }, sort: { field: 'name', direction: 'desc' }, deleted: true,
  });
  assert.match(html, /data-role="filters"/);
  assert.match(html, /name="filter-name" value="甲"/);
  assert.match(html, /data-role="select-all"/);
  assert.match(html, /data-role="row-select"/);
  // 标准 Checkbox 标记后属性顺序由组件助手统一输出，断言改为顺序无关：同一 input 同时带 data-role 与 checked
  assert.match(html, /<input[^>]*data-role="show-deleted"[^>]*checked|<input[^>]*checked[^>]*data-role="show-deleted"/);
  assert.match(html, /data-action="sort" data-field="name"/);
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /data-action="workflow" data-verb="pay"/);

  const form = renderCrudForm(view, {
    mode: 'edit', id: 'o1', version: 1,
    values: { name: '订单甲', status: 'draft', attachment: { key: 'uploads/a.pdf', name: '合同.pdf' }, customerId: 'c1' },
    errors: { name: '名称重复' },
  });
  assert.match(form, /data-role="form-errors"/);
  assert.match(form, /data-field="attachment"/);
  assert.match(form, /data-role="upload-progress"/);
  assert.match(form, /data-action="retry-upload"/);
  assert.match(form, /data-name="attachmentKey"|name="attachmentKey"/);
  assert.match(form, /href="\/files\/uploads%2Fa\.pdf"/);
  assert.match(form, /data-relation="customer" data-target="customers"/);
  assert.match(form, /required aria-required="true"/);
  assert.match(form, /novalidate/);

  const audit = systemAdminContractsByName['audit-logs'];
  const auditView = buildCrudView(audit, { can: () => true });
  assert.equal(auditView.readOnly, true);
  assert.equal(auditView.actions.create, false);
  assert.equal(auditView.actions.edit, false);
  assert.equal(auditView.actions.remove, false);
  assert.equal(auditView.capabilities.batchUpdate, false);
  assert.equal(auditView.capabilities.batchRemove, false);
  assert.equal(auditView.capabilities.import, false);
  const auditHtml = renderCrudTable(auditView, { runtime: true, status: 'success', rows: [], total: 0 });
  assert.doesNotMatch(auditHtml, /data-action="create"/);
  assert.doesNotMatch(auditHtml, /data-action="batch-delete"/);

  const users = systemAdminContractsByName.users;
  const usersView = buildCrudView(users, { can: () => true });
  const usersForm = renderCrudForm(usersView, { mode: 'add', values: {} });
  assert.match(usersForm, /type="password"/);
  assert.match(usersForm, /autocomplete="new-password"/);
  assert.match(usersForm, /placeholder="新增必填；编辑留空表示不改"/);
});

test('S28 运行时整页：注入 boot JSON 与模块脚本，转义脚本闭合', () => {
  const contract = systemAdminContractsByName.users;
  const view = buildCrudView(contract, { can: () => true });
  const html = renderCrudRuntimePage({
    app: { title: '测试', brand: '测试' },
    menu: [{ key: 'users', label: '用户', href: '/?resource=users' }],
    current: 'users',
    view,
    state: { status: 'success', rows: [], total: 0 },
    runtime: { scriptUrl: '/runtime/app-shell/A01_view/src/crud-runtime.client.mjs', boot: { resource: 'users', view: { title: '</script><x>' }, a02: {} } },
  });
  assert.match(html, /id="crud-runtime-boot"/);
  assert.match(html, /<script type="importmap">/);
  assert.match(html, /"#a03":"\/runtime\/client-runtime\/A03_state\/src\/index\.mjs"/);
  assert.match(html, /src="\/runtime\/app-shell\/A01_view\/src\/crud-runtime\.client\.mjs"/);
  assert.doesNotMatch(html, /<\/script><x>/);
  assert.match(html, /\\u003c\/script>/);
  assert.match(html, /data-role="crud-dialog"/);
  assert.match(html, /data-role="live"/);
});

// 最小 DOM 桩：仅满足挂载期外壳装配与事件注册，不模拟真实布局。
function fakeEl() {
  const el = {
    dataset: {},
    children: [],
    innerHTML: '',
    addEventListener() {},
    removeEventListener() {},
    focus() {},
    showModal() {},
    close() {},
    contains: () => true,
    querySelector: () => fakeEl(),
    querySelectorAll: () => [],
    appendChild(child) { this.children.push(child); },
    setAttribute() {},
  };
  return el;
}
function fakeDoc() {
  const main = fakeEl();
  return {
    getElementById: (id) => (id === 'main' ? main : null),
    createElement: () => fakeEl(),
    addEventListener() {},
    activeElement: null,
  };
}

test('S28 运行时装配：拓扑凭证策略由 resolveShellTopology 单一事实源透传到 fetch', async () => {
  const contract = defineResourceContract({
    name: 'notes', title: '备注',
    fields: [{ name: 'title', label: '标题', type: 'string', required: true }],
  });
  const view = buildCrudView(contract, { can: () => true });

  async function mount(boot) {
    const fetchCalls = [];
    const runtime = mountCrudRuntime({
      boot,
      document: fakeDoc(),
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url, init });
        return { ok: true, status: 200, text: async () => '{"rows":[],"total":0}' };
      },
    });
    return { runtime, fetchCalls };
  }

  // full-separated：跨域配对，凭证 include，apiBase 一并透传
  const separated = await mount({ resource: 'notes', view, topology: 'full-separated', apiBase: 'https://api.example.test' });
  assert.ok(separated.runtime);
  assert.equal(separated.runtime.client.baseUrl, 'https://api.example.test');
  assert.equal(separated.runtime.client.credentials, 'include');
  await separated.runtime.client.page({});
  assert.equal(separated.fetchCalls.at(-1).init.credentials, 'include');

  // full-integrated（默认）：同源装配，凭证 same-origin
  const integrated = await mount({ resource: 'notes', view });
  assert.ok(integrated.runtime);
  assert.equal(integrated.runtime.client.baseUrl, '/api');
  assert.equal(integrated.runtime.client.credentials, 'same-origin');
  await integrated.runtime.client.page({});
  assert.equal(integrated.fetchCalls.at(-1).init.credentials, 'same-origin');

  // client-only：无后端配对，凭证 omit
  const clientOnly = await mount({ resource: 'notes', view, topology: 'client-only' });
  assert.ok(clientOnly.runtime);
  assert.equal(clientOnly.runtime.client.credentials, 'omit');
  await clientOnly.runtime.client.page({});
  assert.equal(clientOnly.fetchCalls.at(-1).init.credentials, 'omit');
});

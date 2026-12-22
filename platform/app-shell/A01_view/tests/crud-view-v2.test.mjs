import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCrudView, renderCrudTable, renderCrudForm, renderCrudRuntimePage } from '../src/index.mjs';
import { defineResourceContract } from '#b07';

const contract = defineResourceContract({
  name: 'orders',
  title: '订单',
  fields: [
    { name: 'customerId', type: 'string', required: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', sensitive: true, searchable: true },
    { name: 'note', label: '备注', type: 'string', query: 'like', searchable: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted', 'paid'], default: 'draft', query: 'eq' },
    { name: 'attachment', label: '附件', type: 'file' },
  ],
  relations: [
    { name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId', label: '客户' },
    { name: 'items', type: 'hasMany', target: 'order_items', foreignKey: 'orderId', label: '明细' },
  ],
  workflow: {
    stateField: 'status',
    actions: {
      submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' },
      pay: { title: '收款', from: 'submitted', to: 'paid', permission: 'orders:pay', confirm: true },
    },
  },
  softDelete: true,
});

test('buildCrudView v2：能力/关系/流程/字段级只读/搜索排除敏感字段', () => {
  const view = buildCrudView(contract, { can: (p) => ['orders:list', 'orders:update'].includes(p) });
  assert.deepEqual(view.actions, { create: false, edit: true, remove: false });
  assert.equal(view.capabilities.batchUpdate, true);
  assert.equal(view.capabilities.batchRemove, false);
  assert.equal(view.capabilities.export, true);
  assert.equal(view.capabilities.import, false);
  assert.equal(view.capabilities.restore, false);
  assert.equal(view.capabilities.purge, false);
  assert.deepEqual(view.capabilities.include, ['customer', 'items']);
  assert.deepEqual(view.relations.map((r) => [r.name, r.type, r.target, r.field ?? r.foreignKey]), [
    ['customer', 'belongsTo', 'customers', 'customerId'],
    ['items', 'hasMany', 'order_items', 'orderId'],
  ]);
  assert.equal(view.workflow.stateField, 'status');
  assert.deepEqual(view.workflow.actions.map((a) => [a.name, a.allowed, a.confirm]), [['submit', true, false], ['pay', false, true]]);
  assert.deepEqual(view.softDelete, { deletedField: 'deleted', deletedAtField: 'deletedAt' });
  assert.deepEqual(view.searchFields, ['note'], '敏感字段不进入搜索字段');
  assert.equal(view.formFields.find((f) => f.name === 'amount').readonly, true);
  assert.equal(view.formFields.find((f) => f.name === 'amount').writeRestricted, true);
  assert.equal(view.formFields.find((f) => f.name === 'note').readonly, false);
  assert.equal(view.formFields.find((f) => f.name === 'note').writeRestricted, undefined);
});

test('renderCrudTable v2：工具栏/勾选/流程按钮/恢复/文件值/分页', () => {
  const view = buildCrudView(contract, { can: () => true });
  const html = renderCrudTable(view, {
    status: 'success',
    page: 1,
    pageSize: 10,
    total: 25,
    rows: [
      { id: 'o1', customerId: 'c1', amount: 10, note: '草稿单', status: 'draft', attachment: { key: 'ok/1.txt', name: '合同.pdf' } },
      { id: 'o2', customerId: 'c1', amount: 20, note: '已删单', status: 'submitted', deleted: true, deletedAt: 100 },
    ],
  });
  assert.match(html, /data-action="export"/);
  assert.match(html, /data-action="import"/);
  assert.match(html, /data-role="toolbar"/);
  assert.match(html, /data-action="batch-delete"/);
  assert.match(html, /data-action="batch-update"/);
  assert.match(html, /data-role="row-select" value="o1"/);
  assert.match(html, /data-action="workflow" data-verb="submit" data-id="o1"/);
  assert.doesNotMatch(html, /data-verb="pay" data-id="o1"/, 'draft 状态不可收款');
  assert.match(html, /合同\.pdf/);
  assert.match(html, /data-action="restore" data-id="o2"/);
  assert.doesNotMatch(html, /data-action="edit" data-id="o2"/, '已删行不显示编辑');
  assert.match(html, /data-action="page-prev" disabled/);
  assert.match(html, /data-action="page-next">下一页/);
  assert.match(html, /共 25 条 · 第 1 页/);
  const submitted = renderCrudTable(view, { status: 'success', rows: [{ id: 'o3', status: 'submitted', note: '已提交' }] });
  assert.match(submitted, /data-action="workflow" data-verb="pay" data-id="o3" data-confirm="true"/);
  assert.doesNotMatch(submitted, /data-verb="submit" data-id="o3"/);
});

test('renderCrudForm v2：file 控件与 hidden key、只读字段 disabled、运行时整页外壳', () => {
  const view = buildCrudView(contract, { can: (p) => p === 'orders:list' });
  const form = renderCrudForm(view, {
    mode: 'edit',
    id: 'o1',
    values: { customerId: 'c1', amount: 99, note: 'x', status: 'draft', attachment: { key: 'k/1.txt', name: 'a.txt' } },
  });
  assert.match(form, /type="file" data-role="file"/);
  assert.match(form, /name="attachmentKey" value="k\/1\.txt"/);
  assert.match(form, /name="amount"[^>]*disabled/, '无写权限字段渲染为禁用');
  const page = renderCrudRuntimePage({
    app: { title: '业务后台', brand: '开物' },
    menu: [{ key: 'orders', label: '订单', href: '#/orders' }, { key: 'customers', label: '客户', href: '#/customers' }],
    current: 'orders',
    view,
    state: { status: 'success', rows: [{ id: 'o1', status: 'draft', note: 'x' }], total: 1, page: 1 },
  });
  assert.match(page, /class="skip-link" href="#main"/);
  assert.match(page, /class="app-shell__brand">开物/);
  assert.match(page, /aria-current="page">订单/);
  assert.match(page, /<main id="main"/);
  assert.match(page, /crud-resource__table/);
  assert.throws(() => renderCrudRuntimePage({}), /view/);
});

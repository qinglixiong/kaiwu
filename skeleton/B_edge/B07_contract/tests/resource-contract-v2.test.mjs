import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defineResourceContract, allVerbsOf, allActionsOf, workflowActionsOf, relationsOf,
  readPermissionOf, writePermissionOf, aiToolsFromContract, createCrudProtocol, actionsOf,
} from '../src/index.mjs';

const base = {
  name: 'orders',
  title: '订单',
  fields: [
    { name: 'customerId', type: 'string', required: true },
    { name: 'status', type: 'enum', enum: ['draft', 'submitted', 'paid'], default: 'draft' },
    { name: 'amount', type: 'number', sensitive: true },
    { name: 'attachment', type: 'file' },
    { name: 'ownerId', type: 'string' },
  ],
  relations: [
    { name: 'customer', type: 'belongsTo', target: 'customers', label: '客户' },
    { name: 'items', type: 'hasMany', target: 'order-items', foreignKey: 'orderId' },
    { name: 'tags', type: 'manyToMany', target: 'tags', through: 'order-tags', foreignKey: 'orderId', targetForeignKey: 'tagId' },
  ],
  workflow: {
    stateField: 'status',
    actions: {
      submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' },
      pay: { title: '收款', from: 'submitted', to: 'paid', guards: ['payLimit'], confirm: true },
    },
  },
  softDelete: true,
};

test('契约 v2：file/sensitive/softDelete/relations/workflow 归一化与冻结', () => {
  const c = defineResourceContract(base);
  assert.equal(c.fields.find((f) => f.name === 'attachment').type, 'file');
  assert.equal(c.fields.find((f) => f.name === 'amount').sensitive, true);
  assert.equal(readPermissionOf(c, c.fields.find((f) => f.name === 'amount')), 'orders:read:amount');
  assert.equal(writePermissionOf(c, c.fields.find((f) => f.name === 'amount')), 'orders:write:amount');
  assert.deepEqual(c.softDelete, { deletedField: 'deleted', deletedAtField: 'deletedAt' });
  assert.deepEqual(relationsOf(c).map((r) => [r.name, r.type, r.foreignKey]), [
    ['customer', 'belongsTo', 'customerId'],
    ['items', 'hasMany', 'orderId'],
    ['tags', 'manyToMany', 'orderId'],
  ]);
  assert.equal(relationsOf(c)[2].through, 'order-tags');
  assert.equal(relationsOf(c)[2].targetForeignKey, 'tagId');
  assert.deepEqual(workflowActionsOf(c).map((a) => [a.name, a.from, a.to, a.permission, a.confirm]), [
    ['submit', ['draft'], 'submitted', 'orders:update', false],
    ['pay', ['submitted'], 'paid', 'orders:pay', true],
  ]);
  assert.deepEqual(allVerbsOf(c), ['list', 'page', 'info', 'add', 'update', 'remove', 'batchUpdate', 'batchRemove', 'import', 'export', 'restore', 'purge', 'submit', 'pay']);
  assert.deepEqual(actionsOf(c), ['api/orders/list', 'api/orders/page', 'api/orders/info', 'api/orders/add', 'api/orders/update', 'api/orders/remove']);
  assert.ok(allActionsOf(c).includes('api/orders/pay'));
  assert.equal(Object.isFrozen(c), true);
});

test('契约 v2：非法声明 fail-fast', () => {
  assert.throws(() => defineResourceContract({ ...base, relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'missingId' }] }), /外键字段/);
  assert.throws(() => defineResourceContract({ ...base, workflow: { stateField: 'missing', actions: { go: { from: 'a', to: 'b' } } } }), /stateField/);
  assert.throws(() => defineResourceContract({ ...base, workflow: { stateField: 'status', actions: { submit: { from: 'draft', to: 'nope' } } } }), /不在/);
  assert.throws(() => defineResourceContract({ ...base, workflow: { stateField: 'status', actions: { remove: { from: 'draft', to: 'paid' } } } }), /占用内建动作/);
  assert.throws(() => defineResourceContract({ ...base, fields: [{ name: 'deleted', type: 'boolean' }], softDelete: true }), /softDelete/);
  assert.throws(() => defineResourceContract({ ...base, fields: [{ name: 'x', type: 'string', readPermission: 'bad perm' }] }), /权限点/);
  const simple = defineResourceContract({ name: 'notes', title: '备注', fields: [{ name: 'text' }] });
  assert.deepEqual(allVerbsOf(simple), ['list', 'page', 'info', 'add', 'update', 'remove', 'batchUpdate', 'batchRemove', 'import', 'export']);
  assert.equal(simple.workflow, null);
  assert.equal(simple.softDelete, null);
});

test('AI 工具定义：工具名合法、写动作需审批、含流程动作', () => {
  const c = defineResourceContract(base);
  const defs = aiToolsFromContract(c);
  assert.ok(defs.every((d) => /^[a-z0-9_]+$/.test(d.name)));
  const byVerb = Object.fromEntries(defs.map((d) => [d.verb, d]));
  assert.equal(byVerb.list.requiresApproval, false);
  assert.equal(byVerb.export.requiresApproval, false);
  assert.equal(byVerb.add.requiresApproval, true);
  assert.equal(byVerb.pay.requiresApproval, true);
  assert.equal(byVerb.pay.parameters.required[0], 'payload');
});

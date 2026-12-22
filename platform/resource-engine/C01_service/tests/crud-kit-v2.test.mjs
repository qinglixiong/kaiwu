import test from 'node:test';
import assert from 'node:assert/strict';
import { defineCrudModule, ForbiddenError, ValidationError, RuleViolationError, NotFoundError } from '../src/index.mjs';
import { ConflictError } from '#d06';
import { defineResourceContract } from '#b07';


function createFakeSource({ versioned = true } = {}) {
  const rows = new Map();
  return {
    rows,
    async get(id) { return rows.has(id) ? structuredClone(rows.get(id)) : null; },
    async list() { return { rows: [...rows.values()].map((r) => structuredClone(r)) }; },
    async save(entity, options = {}) {
      const current = rows.get(entity.id) ?? null;
      const copy = structuredClone(entity);
      if (versioned) {
        if (current) {
          if (options.expectVersion !== undefined && options.expectVersion !== current.version) {
            throw new ConflictError(`期望 ${options.expectVersion} 实际 ${current.version}`, options.expectVersion, current.version);
          }
          copy.version = current.version + 1;
        } else {
          copy.version = 1;
        }
        entity.version = copy.version;
      }
      rows.set(entity.id, copy);
    },
    async remove(id) { rows.delete(id); },
  };
}

const customerContract = defineResourceContract({
  name: 'customers',
  title: '客户',
  fields: [
    { name: 'name', label: '客户名', type: 'string', required: true, query: 'like', searchable: true, maxLength: 40 },
    { name: 'phone', label: '电话', type: 'string', sensitive: true },
    { name: 'ownerId', label: '归属人', type: 'string', default: 'u1', query: 'eq' },
    { name: 'deptId', label: '部门', type: 'string', default: 'd1' },
  ],
  relations: [{ name: 'orders', type: 'hasMany', target: 'orders', foreignKey: 'customerId', label: '订单', readPermission: 'orders:list' }],
  softDelete: true,
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
});

const orderContract = defineResourceContract({
  name: 'orders',
  title: '订单',
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, min: 0, sensitive: true },
    { name: 'note', label: '备注', type: 'string', query: 'like', searchable: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted', 'paid', 'cancelled'], default: 'draft', query: 'eq' },
    { name: 'attachment', label: '附件', type: 'file' },
    { name: 'ownerId', label: '归属人', type: 'string', default: 'u1', query: 'eq' },
    { name: 'deptId', label: '部门', type: 'string', default: 'd1' },
  ],
  relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId', label: '客户' }],
  workflow: {
    stateField: 'status',
    actions: {
      submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' },
      pay: { title: '收款', from: 'submitted', to: 'paid', permission: 'orders:pay', guards: ['payLimit'] },
      cancel: { title: '取消', from: ['draft', 'submitted'], to: 'cancelled', permission: 'orders:update', confirm: true },
    },
  },
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
});

function setup(overrides = {}) {
  const customerSource = createFakeSource();
  const orderSource = createFakeSource();
  const files = new Set(['ok/a.txt']);
  const events = [];
  const audits = [];
  let seq = 0;
  let now = 1000;
  const policy = {
    can: (user, permission) => Array.isArray(user.perms) ? (user.perms.includes('*') || user.perms.includes(permission)) : true,
    scope: (user) => user.allScope === false
      ? { allScope: false, userId: user.id, deptIds: user.deptIds ?? [] }
      : { allScope: true, userId: null, deptIds: [] },
  };
  const relatedSources = {
    customers: { source: customerSource, isDeleted: (row) => row.deleted === true },
    orders: { source: orderSource },
  };
  const filesPort = { exists: async (key) => files.has(key) };
  const guards = {
    payLimit: ({ input }) => (input.amount > 10000 ? '单笔收款不得超过 10000' : null),
    ...(overrides.guards ?? {}),
  };
  const base = {
    ids: { newId: () => `id${++seq}` },
    clock: { now: () => (now += 10) },
    policy,
    guards,
    audit: { record: (entry) => audits.push(entry) },
    events: { emit: (ev) => events.push(ev) },
    files: filesPort,
  };
  const customers = defineCrudModule(customerContract, { ...base, source: customerSource, relatedSources });
  const orders = defineCrudModule(orderContract, { ...base, source: orderSource, relatedSources });
  return { customers, orders, customerSource, orderSource, files, events, audits, guards, base, relatedSources };
}

const admin = { id: 'admin', perms: ['*'] };
const clerk = { id: 'u1', perms: ['customers:list', 'customers:add', 'customers:update', 'orders:list', 'orders:add', 'orders:update', 'orders:pay'] };

test('软删除：默认过滤/隐藏、restore、purge、权限与审计事件', async () => {
  const { customers, audits, events } = setup();
  const c = await customers.add({ user: admin }, { name: '客户甲', phone: '13800000000' });
  assert.equal(c.deleted, false);
  assert.equal(c.deletedAt, null);
  const removed = await customers.remove({ user: admin }, { id: c.id, version: 1 });
  assert.deepEqual(removed, { ok: true, id: c.id, softDeleted: true });
  assert.equal((await customers.page({ user: admin }, {})).total, 0);
  await assert.rejects(() => customers.info({ user: admin }, { id: c.id }), NotFoundError);
  const raw = await customers.list({ user: admin }, {});
  assert.equal(raw.rows.length, 0);
  await assert.rejects(() => customers.restore({ user: clerk }, { id: c.id }), ForbiddenError);
  const restored = await customers.restore({ user: admin }, { id: c.id, version: 2 });
  assert.equal(restored.deleted, false);
  assert.equal((await customers.page({ user: admin }, {})).total, 1);
  await customers.remove({ user: admin }, { id: c.id });
  await assert.rejects(() => customers.purge({ user: admin }, { id: c.id, version: 999 }), /版本|冲突/);
  const purged = await customers.purge({ user: admin }, { id: c.id });
  assert.equal(purged.purged, true);
  assert.equal(await (setup().customerSource.get('x')), null);
  assert.ok(audits.some((a) => a.action === 'restore'));
  assert.ok(events.some((e) => e.action === 'remove' && e.softDeleted === true));
  assert.ok(events.some((e) => e.action === 'purge'));
  const again = await customers.add({ user: admin }, { name: '客户乙' });
  await assert.rejects(() => customers.restore({ user: admin }, { id: again.id }), /未删除/);
});

test('关联：belongsTo 存在性校验、include 展开与权限、字段脱敏', async () => {
  const { customers, orders, files } = setup();
  const customer = await customers.add({ user: admin }, { name: '客户甲', phone: '13800000000' });
  await assert.rejects(
    () => orders.add({ user: admin }, { customerId: 'missing', amount: 10, attachment: 'ok/a.txt' }),
    (e) => e instanceof ValidationError && /关联的客户不存在/.test(e.fields.customerId),
  );
  await assert.rejects(
    () => orders.add({ user: admin }, { customerId: customer.id, amount: 10, attachment: 'missing.txt' }),
    (e) => e instanceof ValidationError && /文件引用不存在/.test(e.fields.attachment),
  );
  const order = await orders.add({ user: admin }, { customerId: customer.id, amount: 123.45, attachment: { key: 'ok/a.txt', name: '合同.txt' } });
  assert.equal(order.amount, 123.45);
  const included = await orders.info({ user: admin }, { id: order.id, include: ['customer'] });
  assert.equal(included.customer.id, customer.id);
  assert.equal(included.customer.name, '客户甲');
  const masked = await orders.info({ user: clerk }, { id: order.id });
  assert.equal(masked.amount, '***', '无 read 权限字段读脱敏');
  const withCustomer = await customers.info({ user: clerk }, { id: customer.id, include: ['orders'] });
  assert.equal(withCustomer.orders.length, 1);
  const noPhone = await customers.info({ user: clerk }, { id: customer.id });
  assert.equal(noPhone.phone, '***');
  await assert.rejects(() => orders.info({ user: { id: 'x', perms: ['orders:list'] } }, { id: order.id, include: ['customer'] }), ForbiddenError);
  assert.equal(files.has('ok/a.txt'), true);
});

test('字段级写权限：无 write 权限 403；有权限可写且不被脱敏', async () => {
  const { orders, customers } = setup();
  const customer = await customers.add({ user: admin }, { name: '客户甲' });
  const order = await orders.add({ user: admin }, { customerId: customer.id, amount: 50 });
  await assert.rejects(
    () => orders.update({ user: clerk }, { id: order.id, values: { amount: 60 } }),
    (e) => e instanceof ForbiddenError && /金额/.test(e.message),
  );
  const adminUpdated = await orders.update({ user: admin }, { id: order.id, values: { amount: 60 } });
  assert.equal(adminUpdated.amount, 60);
  const limited = { id: 'u3', perms: ['orders:list', 'orders:update'] };
  const mod2 = defineCrudModule({
    ...orderContract,
    fields: orderContract.fields.map((f) => f.name === 'amount' ? { ...f, readPermission: 'orders:read:amount', writePermission: 'orders:write:amount' } : f),
  }, {
    source: createFakeSource(),
    ids: { newId: () => 'x1' },
    clock: { now: () => 1 },
    policy: { can: (usr, p) => usr.perms.includes('*') || usr.perms.includes(p), scope: () => ({ allScope: true, userId: null, deptIds: [] }) },
    audit: { record: () => {} },
    guards: { payLimit: () => null },
    files: { exists: () => true },
    relatedSources: { customers: { source: { get: async () => ({ id: 'c1' }), list: async () => ({ rows: [] }), save: async () => {}, remove: async () => {} } }, orders: { source: { get: async () => null, list: async () => ({ rows: [] }), save: async () => {}, remove: async () => {} } } },
  });
  const created = await mod2.add({ user: { id: 'root', perms: ['*'] } }, { customerId: 'c1', amount: 99 });
  const read = await mod2.info({ user: limited }, { id: created.id });
  assert.equal(read.amount, '***');
  await assert.rejects(() => mod2.update({ user: limited }, { id: created.id, values: { amount: 100 } }), ForbiddenError);
  const writeOnly = { id: 'u4', perms: ['orders:list', 'orders:update', 'orders:write:amount'] };
  const updated = await mod2.update({ user: writeOnly }, { id: created.id, values: { amount: 100 } });
  assert.equal(updated.amount, '***', '可写但不可读仍脱敏');
});

test('流程状态机：守卫/权限/版本/非法迁移/非法改状态/审计事件', async () => {
  const { orders, customers, audits, events } = setup();
  const customer = await customers.add({ user: admin }, { name: '客户甲' });
  const order = await orders.add({ user: admin }, { customerId: customer.id, amount: 500 });
  assert.equal(order.status, 'draft');
  await assert.rejects(() => orders.dispatch({ user: admin }, 'pay', { id: order.id }), RuleViolationError);
  await assert.rejects(() => orders.dispatch({ user: admin }, 'submit', { id: order.id, values: { status: 'paid' } }), ValidationError);
  const submitted = await orders.dispatch({ user: clerk }, 'submit', { id: order.id, version: 1 });
  assert.equal(submitted.status, 'submitted');
  const noPay = { id: 'nopay', perms: ['orders:list', 'orders:update'] };
  await assert.rejects(() => orders.dispatch({ user: noPay }, 'pay', { id: order.id }), ForbiddenError);
  await assert.rejects(() => orders.dispatch({ user: admin }, 'submit', { id: order.id }), RuleViolationError);
  const paid = await orders.dispatch({ user: clerk }, 'pay', { id: order.id });
  assert.equal(paid.status, 'paid');
  const big = await orders.add({ user: admin }, { customerId: customer.id, amount: 20000 });
  await orders.dispatch({ user: admin }, 'submit', { id: big.id });
  await assert.rejects(() => orders.dispatch({ user: admin }, 'pay', { id: big.id }), (e) => e instanceof RuleViolationError && /10000/.test(e.message));
  assert.ok(audits.some((a) => a.action === 'pay' && a.after.status === 'paid'));
  assert.ok(events.some((e) => e.action === 'pay' && e.to === 'paid' && e.from === 'submitted'));
});

test('批量更新/批量删除与导入导出 CSV', async () => {
  const { customers } = setup();
  const a = await customers.add({ user: admin }, { name: '甲', phone: '111' });
  const b = await customers.add({ user: admin }, { name: '乙', phone: '222' });
  const batch = await customers.batchUpdate({ user: clerk }, { ids: [a.id, b.id], values: { deptId: 'd9' } });
  assert.equal(batch.affected, 2);
  assert.ok(batch.rows.every((r) => r.deptId === 'd9' && r.phone === '***'));
  const csv = 'name,phone,ownerId\n丙,333,u1\n丁,,u1\n';
  const imported = await customers.importRows({ user: admin }, { csv });
  assert.equal(imported.created, 2);
  assert.equal(imported.failed, 0);
  const bad = await customers.importRows({ user: admin }, { rows: [{ phone: 'x' }, { name: '戊' }] });
  assert.equal(bad.created, 1);
  assert.equal(bad.failed, 1);
  assert.equal(bad.errors[0].index, 0);
  const exported = await customers.exportRows({ user: admin }, { include: undefined });
  assert.equal(exported.total, 5);
  assert.match(exported.csv, /^name,phone,ownerId/);
  assert.match(exported.csv, /甲/);
  const maskedExport = await customers.exportRows({ user: clerk }, {});
  assert.match(maskedExport.csv, /\*\*\*/);
  const removed = await customers.batchRemove({ user: admin }, { ids: [a.id, b.id] });
  assert.equal(removed.softDeleted, true);
  assert.equal((await customers.page({ user: admin }, {})).total, 3);
});

test('装配 fail-fast：relations 缺 relatedSources / file 缺 files / workflow 缺守卫', () => {
  const src = createFakeSource();
  const base = { source: src, ids: { newId: () => 'x' }, policy: { can: () => true, scope: () => ({ allScope: true, userId: null, deptIds: [] }) }, audit: { record: () => {} }, clock: { now: () => 1 } };
  assert.throws(() => defineCrudModule(customerContract, base), /relatedSources/);
  assert.throws(() => defineCrudModule(orderContract, { ...base, relatedSources: { customers: { source: src }, orders: { source: src } } }), /files/);
  assert.throws(() => defineCrudModule(orderContract, { ...base, files: { exists: () => true }, relatedSources: { customers: { source: src }, orders: { source: src } }, guards: {} }), /守卫/);
});

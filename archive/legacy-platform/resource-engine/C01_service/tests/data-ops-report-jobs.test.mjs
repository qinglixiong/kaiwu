import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createLocalMemorySource } from './local-fixtures.mjs';
import { createDataOperations, createReportService, createAsyncJobQueue } from '../src/index.mjs';

function createAudit() {
  const entries = [];
  return { entries, record: async (entry) => { entries.push(entry); } };
}

function createPolicy() {
  return {
    async can(user, perm) {
      if (!user) return false;
      return user.perms.includes('*') || user.perms.includes(perm);
    },
    async scope(user) {
      return user.scope ?? { allScope: true, userId: user.id, deptIds: [] };
    },
  };
}

function setup() {
  let tick = 1000;
  const clock = { now: () => tick, advance: (n) => { tick += n; } };
  const ids = { newId: (() => { let n = 0; return () => `id-${++n}`; })() };
  const customers = defineResourceContract({
    name: 'customers', title: '客户', softDelete: true, timestamps: true, audit: true,
    dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
    rowPolicy: { condition: { any: [
      { field: 'ownerId', op: 'eq', value: { $user: 'id' } },
      { field: 'deptId', op: 'in', value: { $user: 'deptIds' } },
    ] }, bypassPermission: 'customers:read:all' },
    sharing: true,
    fields: [
      { name: 'code', label: '编码', type: 'string', required: true, unique: true },
      { name: 'name', label: '名称', type: 'string', required: true },
      { name: 'phone', label: '电话', type: 'string', sensitive: true, encrypted: true },
      { name: 'ownerId', label: '负责人', type: 'string', required: true },
      { name: 'deptId', label: '部门', type: 'string' },
      { name: 'status', label: '状态', type: 'string', default: 'open' },
      { name: 'remark', label: '备注', type: 'string', readWhen: { field: 'status', op: 'ne', value: 'closed' }, writeWhen: { field: 'status', op: 'ne', value: 'closed' } },
      { name: 'amount', label: '金额', type: 'number', sensitive: true },
    ],
  });
  const products = defineResourceContract({
    name: 'products', title: '商品', audit: true, dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
    fields: [
      { name: 'name', label: '名称', type: 'string', required: true },
      { name: 'ownerId', label: '负责人', type: 'string' },
      { name: 'status', label: '状态', type: 'string', default: 'open' },
      { name: 'amount', label: '金额', type: 'number', sensitive: true },
    ],
  });
  const rawSource = createLocalMemorySource({ versioned: true });
  const rawProducts = createLocalMemorySource({ versioned: true });
  const audit = createAudit();
  const encryption = {
    async encrypt(value) { return `k:v1:enc:${Buffer.from(String(value)).reverse().toString('base64url')}`; },
    async decrypt(token) {
      const t = String(token);
      if (!t.startsWith('k:v1:enc:')) throw new Error('bad');
      return Buffer.from(t.slice(9), 'base64url').reverse().toString('utf8');
    },
  };
  const dataOps = createDataOperations({
    contracts: [customers, products], sources: { customers: rawSource, products: rawProducts },
    policy: createPolicy(), ids, clock, audit, encryption,
    deptRows: [{ id: 'd-root', parentId: null }, { id: 'd-east', parentId: 'd-root' }],
  });
  const admin = { id: 'u-admin', perms: ['*'], scope: { allScope: true, userId: 'u-admin', deptIds: [] } };
  const sales1 = { id: 'u1', perms: ['customers:list', 'customers:add', 'customers:update', 'customers:remove', 'products:list', 'products:add'], scope: { allScope: false, userId: 'u1', deptIds: ['d-east'] } };
  const sales2 = { id: 'u2', perms: ['customers:list', 'customers:add', 'customers:update', 'products:list', 'products:add', 'products:write:amount'], scope: { allScope: false, userId: 'u2', deptIds: ['d-west'] } };
  const viewer = { id: 'u3', perms: ['customers:list'], scope: { allScope: false, userId: 'u3', deptIds: [] } };
  return { clock, ids, customers, products, rawSource, rawProducts, audit, encryption, dataOps, admin, sales1, sales2, viewer };
}

test('C01 S30 数据运营：加密落库、权限脱敏、行级条件、共享过期、字段条件读/写与软删除', async () => {
  const { clock, dataOps, rawSource, audit, admin, sales1, sales2, viewer } = setup();
  const created = await dataOps.create({
    resource: 'customers', user: admin, tenant: 't1',
    input: { code: 'C001', name: '张三', phone: '13800001234', ownerId: 'u1', deptId: 'd-east', amount: 100 },
  });
  assert.equal(created.phone, '13800001234');
  assert.equal(created.remark, undefined);
  assert.equal((await dataOps.info({ resource: 'customers', user: sales1, tenant: 't1', id: created.id })).phone, '***');
  const rawRow = await rawSource.get(created.id);
  assert.ok(rawRow.phone.startsWith('k:v1:enc:'));
  assert.ok(!JSON.stringify(rawRow).includes('13800001234'));
  assert.ok(!JSON.stringify(audit.entries).includes('13800001234'));
  assert.equal(audit.entries.at(-1).after.phone, '***');
  assert.equal(audit.entries.at(-1).after._shares, undefined);

  const adminInfo = await dataOps.info({ resource: 'customers', user: admin, tenant: 't1', id: created.id });
  assert.equal(adminInfo.phone, '13800001234');
  assert.equal(admin.phone, undefined);

  // 行级条件 + 数据范围：u2 不可见/不可改；u1 可见
  await assert.rejects(() => dataOps.info({ resource: 'customers', user: sales2, tenant: 't1', id: created.id }), (e) => e.status === 403);
  assert.equal((await dataOps.list({ resource: 'customers', user: sales2, tenant: 't1' })).length, 0);
  assert.equal((await dataOps.list({ resource: 'customers', user: sales1, tenant: 't1' })).length, 1);
  await assert.rejects(() => dataOps.update({ resource: 'customers', user: sales2, tenant: 't1', id: created.id, input: { name: 'hack' } }), (e) => e.status === 403);

  // 共享协作者与过期
  await dataOps.share({ resource: 'customers', user: admin, tenant: 't1', id: created.id, targetUserId: 'u3', expiresAt: 2500 });
  const shared = await dataOps.info({ resource: 'customers', user: viewer, tenant: 't1', id: created.id });
  assert.equal(shared.name, '张三');
  assert.equal(shared.phone, '***');
  clock.advance(2000);
  await assert.rejects(() => dataOps.info({ resource: 'customers', user: viewer, tenant: 't1', id: created.id }), (e) => e.status === 403);

  // 字段条件读/写：状态 closed 时 remark 读取脱敏、写入拒绝
  await dataOps.update({ resource: 'customers', user: admin, tenant: 't1', id: created.id, input: { remark: '正常' } });
  await dataOps.update({ resource: 'customers', user: admin, tenant: 't1', id: created.id, input: { status: 'closed' } });
  const closed = await dataOps.info({ resource: 'customers', user: admin, tenant: 't1', id: created.id });
  assert.equal(closed.remark, '***');
  await assert.rejects(() => dataOps.update({ resource: 'customers', user: admin, tenant: 't1', id: created.id, input: { remark: '改不了' } }), (e) => e.status === 403);
  await assert.rejects(() => dataOps.update({ resource: 'customers', user: sales1, tenant: 't1', id: created.id, input: { phone: '13900000000' } }), (e) => e.status === 403);

  // 唯一性、软删除与审计脱敏
  await assert.rejects(() => dataOps.create({ resource: 'customers', user: admin, tenant: 't1', input: { code: 'C001', name: '重复', ownerId: 'u-admin' } }), (e) => e.status === 400);
  const removed = await dataOps.remove({ resource: 'customers', user: admin, tenant: 't1', id: created.id });
  assert.equal(removed.softDeleted, true);
  assert.equal((await dataOps.list({ resource: 'customers', user: admin, tenant: 't1' })).length, 0);
  assert.equal((await dataOps.list({ resource: 'customers', user: admin, tenant: 't1', includeDeleted: true })).length, 1);
  assert.ok(!JSON.stringify(audit.entries).includes('13800001234'));
});

test('C01 S30 报表/打印同口径、导出与权限字段校验；任务队列异步进度/重试/错误报告', async () => {
  const { dataOps, admin, sales1, sales2 } = setup();
  await dataOps.create({ resource: 'products', user: admin, tenant: 't1', input: { name: 'A', status: 'open', amount: 100 } });
  await dataOps.create({ resource: 'products', user: admin, tenant: 't1', input: { name: 'B', status: 'open', amount: 50 } });
  await dataOps.create({ resource: 'products', user: sales2, tenant: 't1', input: { name: 'C', status: 'paid', amount: 30, ownerId: 'u2' } });
  const reportSpec = { name: 'byStatus', title: '按状态汇总', resource: 'products', groupBy: ['status'], metrics: [{ kind: 'count', as: 'count' }, { kind: 'sum', field: 'amount', as: 'total' }], sort: { key: 'status', direction: 'asc' } };
  const reports = createReportService({ dataOps, reports: { byStatus: reportSpec }, dashboards: { main: { name: 'main', title: '看板', widgets: [{ id: 'k', type: 'kpi', report: 'byStatus', metric: 'total', title: '总额' }, { id: 'bar', type: 'chart', report: 'byStatus', chart: 'bar' }] } }, xlsx: { writeXlsx: () => Buffer.from('xlsx-body') } });
  const r = await reports.run({ name: 'byStatus', user: admin, tenant: 't1' });
  assert.deepEqual(r.rows, [{ status: 'open', count: 2, total: 150 }, { status: 'paid', count: 1, total: 30 }]);
  const csv = await reports.exportReport({ name: 'byStatus', format: 'csv', user: admin, tenant: 't1' });
  assert.ok(csv.body.includes('open,2,150'));
  const xlsx = await reports.exportReport({ name: 'byStatus', format: 'xlsx', user: admin, tenant: 't1' });
  assert.equal(xlsx.contentType.includes('spreadsheetml'), true);
  const dash = await reports.dashboard({ name: 'main', user: admin, tenant: 't1' });
  assert.ok(dash.html.includes('kw-grid') && dash.html.includes('<svg'));
  const p = await reports.print({ resource: 'products', user: admin, tenant: 't1', template: '<h1>{{name}}</h1>', header: '<x>', watermark: 'W', batch: true });
  assert.equal(p.count, 3);
  assert.ok(p.html.includes('kw-page'));

  // 字段权限：无 amount 权限的 sales1 报表使用 amount 应拒绝
  await assert.rejects(() => reports.run({ name: 'byStatus', user: sales1, tenant: 't1' }), (e) => e.status === 403);

  // 异步队列：分块进度、失败重试、错误报告
  let calls = 0;
  const queue = createAsyncJobQueue({
    ids: { newId: (() => { let n = 0; return () => `job-${++n}`; })() },
    clock: { now: () => 5000 },
    maxAttempts: 2,
    handlers: {
      demo: {
        async init(job) { return { state: { n: 0 }, total: 10, cursor: 0 }; },
        async step(job, state, cursor) {
          calls += 1;
          if (state.n === 2 && calls === 3) { state.n += 1; throw new Error('偶发失败'); }
          state.n += 1;
          return { state, cursor: cursor + 2, progress: Math.min(100, (cursor + 2) * 10), done: cursor + 2 >= 10, errors: state.n === 4 ? [{ row: 4, message: 'bad' }] : [], result: { ok: true } };
        },
      },
    },
  });
  const job = await queue.submit({ type: 'demo', tenant: 't1', actorId: 'u1', payload: {} });
  assert.equal(job.status, 'queued');
  let cur = await queue.tick(job.id);
  assert.equal(cur.status, 'running'); // init tick 返回运行中
  for (let i = 0; i < 8; i += 1) cur = await queue.tick(job.id);
  assert.equal(cur.status, 'done');
  assert.equal(cur.progress, 100);
  assert.equal(cur.errorCount, 1);
  assert.ok(queue.errorReportCsv(job.id).includes('bad'));
  await assert.rejects(() => queue.submit({ type: 'nope', tenant: 't1', actorId: 'u1' }), (e) => e.status === 400);
});

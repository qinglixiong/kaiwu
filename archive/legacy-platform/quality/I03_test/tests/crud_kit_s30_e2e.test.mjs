import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { contractSuitePlan, isV2Contract } from '#i02';
import { createMemoryDataSource } from '#e04';
import { createMemoryCache } from '#e03';
import { writeXlsx, readXlsx, createFieldCipher, bytesToBase64Url, sha256 } from '#f07';
import { createDataOperationsBridge } from '#c05';
import { renderReportPage, renderImportWizard } from '#a01';
import { createImportWizardState, reduceImportWizard } from '#a03';
import { createDataOpsClient } from '#a06';
import { DATA_OPS_SLOTS, slotOf } from '#a10';

const orders = defineResourceContract({
  name: 'orders', title: '订单', audit: true, sharing: true, timestamps: true,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
  rowPolicy: { condition: { any: [
    { field: 'ownerId', op: 'eq', value: { $user: 'id' } },
    { field: 'deptId', op: 'in', value: { $user: 'deptIds' } },
  ] }, bypassPermission: 'orders:read:all' },
  fields: [
    { name: 'code', label: '单号', type: 'string', required: true, unique: true },
    { name: 'status', label: '状态', type: 'string', default: 'open' },
    { name: 'amount', label: '金额', type: 'number', required: true, sensitive: true },
    { name: 'contact', label: '联系方式', type: 'string', sensitive: true, encrypted: true },
    { name: 'ownerId', label: '归属人', type: 'string', required: true },
    { name: 'deptId', label: '部门', type: 'string' },
    { name: 'remark', label: '备注', type: 'string' },
  ],
});

test('S30 I03 验收：计划投影/加密/行级/报表/异步导入/导出/客户端与视图投影', async () => {
  assert.equal(isV2Contract(orders), true);
  const plan = contractSuitePlan([orders])[0];
  assert.deepEqual(plan.dataOps.encryptedFields, ['contact']);
  assert.equal(plan.dataOps.sharing, true);
  assert.equal(plan.dataOps.rowPolicy.bypassPermission, 'orders:read:all');
  assert.equal(plan.dataOps.rowPolicy.condition.any.length, 2);

  let tick = 1000;
  let seq = 0;
  const clock = () => tick;
  const source = createMemoryDataSource({ versioned: true });
  const cache = createMemoryCache({ now: clock });
  const cipher = createFieldCipher({ keys: { v1: bytesToBase64Url(sha256('s30-i03-key')) }, active: 'v1' });
  const audit = { entries: [], async record(e) { this.entries.push(e); } };
  const policy = {
    async can(user, perm) { return user && (user.perms.includes('*') || user.perms.includes(perm)); },
    async scope(user) { return user.scope ?? { allScope: true, userId: user.id, deptIds: [] }; },
  };
  const admin = { id: 'u-admin', perms: ['*'], scope: { allScope: true, userId: 'u-admin', deptIds: [] } };
  const sales = { id: 'u-sales', perms: ['orders:list', 'orders:add', 'orders:update'], scope: { allScope: false, userId: 'u-sales', deptIds: [] } };
  const viewer = { id: 'u-viewer', perms: ['orders:list'], scope: { allScope: false, userId: 'u-viewer', deptIds: [] } };
  const bridge = createDataOperationsBridge({
    contracts: [orders], sources: { orders: source }, policy, ids: { newId: () => `id-${++seq}` },
    clock: { now: clock }, audit, fieldCipher: cipher, cache,
    reports: { byStatus: { name: 'byStatus', title: '状态汇总', resource: 'orders', groupBy: ['status'], metrics: [{ kind: 'count', as: 'count' }, { kind: 'sum', field: 'amount', as: 'total' }], sort: { key: 'status', direction: 'asc' } } },
    dashboards: { main: { name: 'main', title: '看板', widgets: [{ id: 'k', type: 'kpi', report: 'byStatus', metric: 'total' }, { id: 'p', type: 'chart', report: 'byStatus', chart: 'pie', metric: 'total' }] } },
    resolveActor: async (actorId) => ({ 'u-admin': admin, 'u-sales': sales, 'u-viewer': viewer }[actorId] ?? null),
  });
  const created = await bridge.dataOps.create({ resource: 'orders', user: admin, tenant: 't1', input: { code: 'O1', amount: 100, contact: '13800001111', ownerId: 'u-sales', deptId: 'd-x' } });
  const raw = await source.get(created.id);
  assert.ok(raw.contact.startsWith('k:v1:') && !JSON.stringify(raw).includes('13800001111'));
  assert.equal((await bridge.dataOps.info({ resource: 'orders', user: admin, tenant: 't1', id: created.id })).contact, '13800001111');
  assert.equal((await bridge.dataOps.info({ resource: 'orders', user: sales, tenant: 't1', id: created.id })).contact, '***');
  assert.equal((await bridge.dataOps.list({ resource: 'orders', user: sales, tenant: 't1' })).length, 1);
  assert.equal((await bridge.dataOps.list({ resource: 'orders', user: viewer, tenant: 't1' })).length, 0);
  await bridge.dataOps.share({ resource: 'orders', user: admin, tenant: 't1', id: created.id, targetUserId: 'u-viewer', expiresAt: 9999 });
  assert.equal((await bridge.dataOps.info({ resource: 'orders', user: viewer, tenant: 't1', id: created.id })).amount, '***');
  tick = 10000;
  await assert.rejects(() => bridge.dataOps.info({ resource: 'orders', user: viewer, tenant: 't1', id: created.id }), (e) => e.status === 403);

  const report = await bridge.reports.run({ name: 'byStatus', user: admin, tenant: 't1' });
  assert.deepEqual(report.rows, [{ status: 'open', count: 1, total: 100 }]);
  const xlsx = await bridge.reports.exportReport({ name: 'byStatus', format: 'xlsx', user: admin, tenant: 't1' });
  assert.ok(Buffer.isBuffer(xlsx.body));
  const dash = await bridge.reports.dashboard({ name: 'main', user: admin, tenant: 't1' });
  assert.ok(dash.html.includes('kw-grid') && dash.html.includes('<svg'));
  const print = await bridge.reports.print({ resource: 'orders', user: admin, tenant: 't1', template: '<p>{{remark}}</p>', watermark: '内部' });
  assert.ok(print.html.includes('kw-watermark'));

  // 异步 XLSX 导入（2 行）+ 导出 XLSX
  const buf = writeXlsx({ columns: [{ name: 'code', label: 'code' }, { name: 'status', label: 'status' }, { name: 'amount', label: 'amount' }, { name: 'contact', label: 'contact' }, { name: 'ownerId', label: 'ownerId' }, { name: 'deptId', label: 'deptId' }], rows: [
    { code: 'O2', status: 'paid', amount: 50, contact: '13900002222', ownerId: 'u-admin', deptId: 'd-x' },
    { code: 'O3', status: 'paid', amount: 'bad', contact: '13900003333', ownerId: 'u-admin', deptId: 'd-x' },
  ] });
  const job = await bridge.submitImport({ tenant: 't1', actorId: 'u-admin', resource: 'orders', format: 'xlsx', buffer: buf, chunkSize: 1 });
  let j = await bridge.jobs.tick(job.id);
  for (let i = 0; i < 10 && j.status !== 'done'; i += 1) j = await bridge.jobs.tick(job.id);
  assert.equal(j.status, 'done');
  assert.equal(j.result.created, 1);
  assert.equal(j.result.failed, 1);
  assert.ok(bridge.errorReport(job.id).body.includes('3'));
  const rawO2 = (await source.list({})).rows.find((r) => r.code === 'O2');
  assert.ok(rawO2.contact.startsWith('k:v1:') && !JSON.stringify(rawO2).includes('13900002222'));

  const ex = await bridge.submitExport({ tenant: 't1', actorId: 'u-admin', resource: 'orders', format: 'xlsx' });
  let ej = await bridge.jobs.tick(ex.id);
  for (let i = 0; i < 4 && ej.status !== 'done'; i += 1) ej = await bridge.jobs.tick(ex.id);
  assert.equal(ej.status, 'done');
  const exported = readXlsx(ej.result.body);
  assert.equal(exported.rows.length, 2);

  // A 侧：视图/状态/客户端/槽位
  const page = renderReportPage({ report });
  assert.ok(page.includes('data-action="report-export"') && page.includes('O2') === false);
  const wizard = renderImportWizard({ resource: 'orders', columns: [{ name: 'code', label: '单号' }] });
  assert.ok(wizard.includes('data-action="import-dry-run"'));
  let state = createImportWizardState();
  state = reduceImportWizard(state, { type: 'file-selected', name: 'orders.xlsx' });
  assert.equal(state.format, 'xlsx');
  state = reduceImportWizard(state, { type: 'import-submitted', jobId: 'job-1' });
  assert.equal(state.step, 'running');
  assert.equal(slotOf('print-preview').region, 'overlay');
  assert.equal(DATA_OPS_SLOTS.length, 4);
  const calls = [];
  const client = createDataOpsClient({ baseUrl: 'https://demo.test', fetchImpl: async (url, init) => { calls.push([url, init.method]); return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ ok: true }) }; } });
  await client.runReport('byStatus');
  await client.getJob('job-1');
  assert.deepEqual(calls.map((c) => c[0]), ['https://demo.test/data-ops/reports/run', 'https://demo.test/data-ops/jobs/job-1']);
  assert.ok(Buffer.isBuffer(xlsx.body) && xlsx.body.length > 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createBusinessExample } from '../shared/business.mjs';

test('S30 数据运营端到端：字段加密/脱敏审计、行级条件/共享过期、报表打印、缓存与预签名', async () => {
  const example = await createBusinessExample();
  const { s30, sources, auditEntries } = example;
  const admin = s30.adminActor;
  const sales = s30.salesActor;
  const viewer = s30.viewerActor;

  // 1) 字段级加密落库、权限读取脱敏、审计/日志无明文
  const customer = await s30.dataOps.create({
    resource: 'customers', user: admin, tenant: 't1',
    input: { name: 'S30 加密客户', phone: '13800009999', level: 'normal', ownerId: sales.id, deptId: 'd-root' },
  });
  const rawCustomer = (await sources.customers.list({})).rows.find((r) => r.id === customer.id);
  assert.ok(rawCustomer.phone.startsWith('k:v1:'));
  assert.ok(!JSON.stringify(rawCustomer).includes('13800009999'));
  assert.ok(!JSON.stringify(auditEntries).includes('13800009999'));
  assert.ok(!JSON.stringify((await sources['audit-logs'].list({})).rows).includes('13800009999'));
  assert.equal(auditEntries.at(-1).after.phone, '***');
  assert.equal((await s30.dataOps.info({ resource: 'customers', user: admin, tenant: 't1', id: customer.id })).phone, '13800009999');
  assert.equal((await s30.dataOps.info({ resource: 'customers', user: sales, tenant: 't1', id: customer.id })).phone, '***');

  // 2) 行级条件覆盖列表/详情/更新/删除/导出/报表；共享协作者可读与过期失效
  const otherOrder = await s30.dataOps.create({
    resource: 'orders', user: admin, tenant: 't1',
    input: { customerId: customer.id, amount: 6000, remark: '<script>alert(1)</script>', ownerId: admin.id, deptId: 'd-root' },
  });
  const salesOrder = await s30.dataOps.create({
    resource: 'orders', user: admin, tenant: 't1',
    input: { customerId: customer.id, amount: 1200, remark: '销售自己的单', ownerId: sales.id, deptId: 'd-root' },
  });
  const salesList = await s30.dataOps.list({ resource: 'orders', user: sales, tenant: 't1' });
  assert.equal(salesList.some((o) => o.id === otherOrder.id), false);
  assert.equal(salesList.some((o) => o.id === salesOrder.id), true);
  await assert.rejects(() => s30.dataOps.info({ resource: 'orders', user: sales, tenant: 't1', id: otherOrder.id }), (e) => e.status === 403);
  await assert.rejects(() => s30.dataOps.update({ resource: 'orders', user: sales, tenant: 't1', id: otherOrder.id, input: { remark: '越权' } }), (e) => e.status === 403);
  await assert.rejects(() => s30.dataOps.remove({ resource: 'orders', user: sales, tenant: 't1', id: otherOrder.id }), (e) => e.status === 403);
  const salesExport = await s30.dataOps.exportRows({ resource: 'orders', user: sales, tenant: 't1' });
  assert.equal(salesExport.rows.some((o) => o.id === otherOrder.id), false);
  await assert.rejects(() => s30.dataOps.info({ resource: 'orders', user: viewer, tenant: 't1', id: salesOrder.id }), (e) => e.status === 403);
  await s30.dataOps.share({ resource: 'orders', user: admin, tenant: 't1', id: salesOrder.id, targetUserId: viewer.id, expiresAt: 1800000000000 });
  const shared = await s30.dataOps.info({ resource: 'orders', user: viewer, tenant: 't1', id: salesOrder.id });
  assert.equal(shared.amount, '***');
  await s30.dataOps.share({ resource: 'orders', user: admin, tenant: 't1', id: salesOrder.id, targetUserId: viewer.id, expiresAt: 1 });
  await assert.rejects(() => s30.dataOps.info({ resource: 'orders', user: viewer, tenant: 't1', id: salesOrder.id }), (e) => e.status === 403);

  // 3) 报表/看板/打印/导出同口径；字段权限不足拒绝
  const rawOrders = (await sources.orders.list({})).rows;
  const expectedTotal = rawOrders.reduce((n, r) => n + Number(r.amount ?? 0), 0);
  const report = await s30.reports.run({ name: 'orderByStatus', user: admin, tenant: 't1' });
  assert.equal(report.rows.reduce((n, r) => n + Number(r.total ?? 0), 0), expectedTotal);
  const csv = await s30.reports.exportReport({ name: 'orderByStatus', format: 'csv', user: admin, tenant: 't1' });
  assert.ok(csv.body.includes('status'));
  const xlsx = await s30.reports.exportReport({ name: 'orderByStatus', format: 'xlsx', user: admin, tenant: 't1' });
  assert.ok(Buffer.isBuffer(xlsx.body) && xlsx.body.length > 0);
  const dash = await s30.reports.dashboard({ name: 'orders', user: admin, tenant: 't1' });
  assert.ok(dash.html.includes('kw-grid') && dash.html.includes('<svg'));
  const printed = await s30.reports.print({ resource: 'orders', user: admin, tenant: 't1', template: '<h1>{{remark}}</h1>', header: '页眉', watermark: '内部', batch: true });
  assert.ok(printed.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!printed.html.includes('<script>alert(1)</script>'));
  await assert.rejects(() => s30.reports.run({ name: 'orderByStatus', user: sales, tenant: 't1' }), (e) => e.status === 403);
  const page = s30.view.renderReportPage({ report });
  assert.ok(page.includes('data-action="report-export"') && page.includes('kw-report'));
  const wizard = s30.view.renderImportWizard({ resource: 'customers', columns: [{ name: 'name', label: '客户名' }], jobs: s30.jobs.list({ tenant: 't1' }) });
  assert.ok(wizard.includes('data-action="import-submit"'));

  // 4) 缓存命中与事件失效、配额、限流装配与预签名直传
  const hitsBefore = s30.dataOps.stats().cacheHits;
  await s30.dataOps.list({ resource: 'orders', user: admin, tenant: 't1' });
  await s30.dataOps.list({ resource: 'orders', user: admin, tenant: 't1' });
  assert.ok(s30.dataOps.stats().cacheHits > hitsBefore);
  const invBefore = s30.dataOps.stats().invalidations;
  assert.equal(await s30.invalidator.handleEvent({ data: { resource: 'orders', tenant: 't1' } }), true);
  assert.ok(s30.dataOps.stats().invalidations > invBefore);
  await assert.rejects(() => s30.quotaManager.check({ tenant: 't1', kind: 'importRows', amount: 99999 }), (e) => e.status === 413);
  const url = s30.presignUpload('uploads/s30/customers.csv');
  assert.equal(s30.verifyPresigned(url, 'PUT').ok, true);
  assert.throws(() => s30.verifyPresigned(url, 'GET'), /仅限 PUT/);
  const tampered = url.replace(/X-Kaiwu-Signature=([0-9a-f])/, (m, c) => `X-Kaiwu-Signature=${c === '0' ? '1' : '0'}`);
  assert.throws(() => s30.verifyPresigned(tampered, 'PUT'), /签名不匹配/);
});

test('S30 数据运营端到端：异步 CSV 导入加密落库、错误报告、异步导出到对象存储', async () => {
  const example = await createBusinessExample();
  const { s30, sources } = example;
  const admin = s30.adminActor;
  const csv = `name,phone,level,ownerId,deptId\n导入客户甲,13900001111,vip,${admin.id},d-root\n导入客户乙,13900002222,不存在等级,${admin.id},d-root`;
  const job = await s30.submitImport({ tenant: 't1', actorId: admin.id, resource: 'customers', format: 'csv', text: csv, chunkSize: 1 });
  let cur = await s30.jobs.tick(job.id);
  for (let i = 0; i < 12 && cur.status !== 'done' && cur.status !== 'failed'; i += 1) cur = await s30.jobs.tick(job.id);
  assert.equal(cur.status, 'done');
  assert.equal(cur.result.total, 2);
  assert.equal(cur.result.created, 1);
  assert.equal(cur.result.failed, 1);
  assert.equal(cur.errorCount, 1);
  const report = s30.errorReport(job.id);
  assert.ok(report && report.body.includes('导入客户乙') === false && report.body.includes('3'));
  const imported = (await sources.customers.list({})).rows.find((r) => r.name === '导入客户甲');
  assert.ok(imported && imported.phone.startsWith('k:v1:'));
  assert.ok(!JSON.stringify(imported).includes('13900001111'));

  const exportJob = await s30.submitExport({ tenant: 't1', actorId: admin.id, resource: 'customers', format: 'csv', store: example.objectStore });
  let ex = await s30.jobs.tick(exportJob.id);
  for (let i = 0; i < 6 && ex.status !== 'done' && ex.status !== 'failed'; i += 1) ex = await s30.jobs.tick(exportJob.id);
  assert.equal(ex.status, 'done');
  assert.equal(ex.result.format, 'csv');
  assert.ok(ex.result.count >= 2);
  assert.ok(await example.objectStore.head(ex.result.key));
});

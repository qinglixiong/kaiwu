import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createMemoryCache } from '#e03';
import { writeXlsx, readXlsx } from '#f07';
import {
  createTenantQuotaManager, createRateLimiter, createEventCacheInvalidator, createDataOperationsBridge,
} from '../src/index.mjs';

function createSource() {
  const rows = new Map();
  return {
    rows,
    async get(id) { return rows.has(id) ? structuredClone(rows.get(id)) : null; },
    async list() { return { rows: [...rows.values()].map((r) => structuredClone(r)) }; },
    async save(entity) { rows.set(entity.id, structuredClone(entity)); },
    async remove(id) { rows.delete(id); },
  };
}

function setup({ quota = {}, rate = { limit: 1000, windowMs: 60000 } } = {}) {
  let tick = 1000;
  const clock = { now: () => tick, set: (v) => { tick = v; }, advance: (n) => { tick += n; } };
  let seq = 0;
  const ids = { newId: () => `id-${++seq}` };
  const items = defineResourceContract({
    name: 'items', title: '商品', audit: true,
    fields: [
      { name: 'sku', label: 'SKU', type: 'string', required: true, unique: true },
      { name: 'name', label: '名称', type: 'string', required: true },
      { name: 'qty', label: '数量', type: 'integer', required: true },
    ],
  });
  const source = createSource();
  const audit = { entries: [], async record(e) { this.entries.push(e); } };
  const policy = {
    async can(user, perm) { return user && (user.perms.includes('*') || user.perms.includes(perm)); },
    async scope(user) { return user.scope ?? { allScope: true, userId: user.id, deptIds: [] }; },
  };
  const admin = { id: 'u-admin', perms: ['*'], scope: { allScope: true, userId: 'u-admin', deptIds: [] } };
  const cache = createMemoryCache({ now: () => tick });
  const quotaManager = createTenantQuotaManager({ quotas: quota, now: () => tick });
  const rateLimiter = createRateLimiter({ cache, ...rate, now: () => tick });
  const bridge = createDataOperationsBridge({
    contracts: [items], sources: { items: source }, policy, ids, clock, audit,
    fieldCipher: null, cache, quotaManager, rateLimiter,
    reports: { byQty: { name: 'bySku', title: '按 SKU', resource: 'items', groupBy: ['sku'], metrics: [{ kind: 'sum', field: 'qty', as: 'total' }] } },
    dashboards: {},
    resolveActor: async () => admin,
    maxImportRows: 20000,
  });
  return { clock, ids, items, source, audit, admin, cache, quotaManager, rateLimiter, bridge };
}

test('C05 S30 万行级异步导入：进度分块、错误定位、错误报告、干跑预检、XLSX 与续跑更新', { timeout: 60000 }, async () => {
  const { bridge, source, admin } = setup({ quota: { maxImportRows: 20000 } });
  const lines = ['sku,name,qty'];
  for (let i = 1; i <= 10000; i += 1) lines.push(`SKU${String(i).padStart(5, '0')},商品${i},${i === 5000 ? 'bad' : i}`);
  const csv = lines.join('\n');
  const submitted = await bridge.submitImport({ tenant: 't1', actorId: 'u-admin', resource: 'items', format: 'csv', text: csv, chunkSize: 2000 });
  assert.equal(submitted.status, 'queued');
  assert.equal(submitted.progress, 0);
  let job = await bridge.jobs.tick(submitted.id);
  assert.equal(job.status, 'running');
  job = await bridge.jobs.tick(submitted.id);
  assert.equal(job.progress, 20);
  assert.equal(job.total, 10000);
  for (let i = 0; i < 10 && job.status !== 'done' && job.status !== 'failed'; i += 1) job = await bridge.jobs.tick(submitted.id);
  assert.equal(job.status, 'done');
  assert.equal(job.progress, 100);
  assert.equal(job.result.total, 10000);
  assert.equal(job.result.created, 9999);
  assert.equal(job.result.failed, 1);
  assert.equal(job.errorCount, 1);
  const report = bridge.errorReport(submitted.id);
  assert.ok(report && report.body.includes('5001') && report.body.includes('数量必须是整数'));
  assert.equal(source.rows.size, 9999);
  const stored = [...source.rows.values()][0];
  assert.equal(stored.sku.startsWith('SKU'), true);

  // dry-run 不落库，仅返回预览与错误行
  const before = source.rows.size;
  const dry = await bridge.submitImport({ tenant: 't1', actorId: 'u-admin', resource: 'items', format: 'csv', text: 'sku,name,qty\nD1,干跑1,1\nD2,干跑2,bad', dryRun: true });
  let dryJob = await bridge.jobs.tick(dry.id);
  for (let i = 0; i < 5 && dryJob.status !== 'done'; i += 1) dryJob = await bridge.jobs.tick(dry.id);
  assert.equal(dryJob.status, 'done');
  assert.equal(dryJob.result.dryRun, true);
  assert.equal(dryJob.result.failed, 1);
  assert.equal(dryJob.result.preview.length, 1);
  assert.equal(source.rows.size, before);

  // XLSX 导入 + upsert 已有 SKU
  const buf = writeXlsx({ columns: [{ name: 'sku', label: 'sku' }, { name: 'name', label: 'name' }, { name: 'qty', label: 'qty' }], rows: [{ sku: 'X1', name: '表一', qty: 5 }, { sku: 'SKU00001', name: '更新一', qty: 99 }] });
  const xj = await bridge.submitImport({ tenant: 't1', actorId: 'u-admin', resource: 'items', format: 'xlsx', buffer: buf });
  let xjob = await bridge.jobs.tick(xj.id);
  for (let i = 0; i < 6 && xjob.status !== 'done'; i += 1) xjob = await bridge.jobs.tick(xj.id);
  assert.equal(xjob.status, 'done');
  assert.equal(xjob.result.created, 1);
  assert.equal(xjob.result.updated, 1);
  assert.equal(source.rows.size, before + 1);

  // 异步导出 XLSX 到对象存储并保持公式防护
  const putObjects = new Map();
  const store = { async put(key, body, opts) { putObjects.set(key, { body, opts }); } };
  const ex = await bridge.submitExport({ tenant: 't1', actorId: 'u-admin', resource: 'items', format: 'xlsx', store });
  let exJob = await bridge.jobs.tick(ex.id);
  for (let i = 0; i < 4 && exJob.status !== 'done'; i += 1) exJob = await bridge.jobs.tick(ex.id);
  assert.equal(exJob.status, 'done');
  assert.ok(exJob.result.key.startsWith('exports/'));
  const exported = readXlsx(putObjects.get(exJob.result.key).body);
  assert.equal(exported.rows.length, source.rows.size);
});

test('C05 S30 配额/限流/缓存事件失效：413、429 与命中失效', async () => {
  const { bridge, admin, cache, quotaManager, rateLimiter, clock, source } = setup({ quota: { maxImportRows: 2, maxExportRows: 1 }, rate: { limit: 2, windowMs: 1000 } });
  assert.equal((await quotaManager.consume({ tenant: 't1', kind: 'reports', amount: 1 })), 1);
  await assert.rejects(() => quotaManager.check({ tenant: 't1', kind: 'importRows', amount: 3 }), (e) => e.status === 413 && e.code === 'QUOTA_EXCEEDED');

  // 限流窗口内第 3 次拒绝
  await rateLimiter.hit('t1', 'import');
  await rateLimiter.hit('t1', 'import');
  await assert.rejects(() => rateLimiter.hit('t1', 'import'), (e) => e.status === 429 && e.code === 'RATE_LIMITED');
  clock.advance(1000);
  assert.equal((await rateLimiter.hit('t1', 'import')).ok, true);

  // 缓存命中与事件失效
  await bridge.dataOps.list({ resource: 'items', user: admin, tenant: 't1' });
  const s1 = bridge.dataOps.stats();
  assert.equal(s1.cacheMisses, 1);
  await bridge.dataOps.list({ resource: 'items', user: admin, tenant: 't1' });
  assert.equal(bridge.dataOps.stats().cacheHits, 1);
  const invalidator = createEventCacheInvalidator({ dataOps: bridge.dataOps });
  assert.equal(await invalidator.handleEvent({ data: { resource: 'items', tenant: 't1' } }), true);
  assert.equal(await invalidator.handleEvent({ data: { resource: 'unknown' } }), false);
  await source.save({ id: 'extra', sku: 'Z1', name: '后加', qty: 1 });
  const after = await bridge.dataOps.list({ resource: 'items', user: admin, tenant: 't1' });
  assert.equal(after.length, 1);
  assert.equal(after[0].sku, 'Z1');

  // 配额超限直接拒绝导入任务初始化（重试后失败可定位）
  const job = await bridge.submitImport({ tenant: 't1', actorId: 'u-admin', resource: 'items', format: 'csv', text: 'sku,name,qty\nQ1,a,1\nQ2,b,2\nQ3,c,3' });
  let j = await bridge.jobs.tick(job.id);
  for (let i = 0; i < 4 && j.status !== 'failed'; i += 1) j = await bridge.jobs.tick(job.id);
  assert.equal(j.status, 'failed');
  assert.match(j.lastError, /配额超限/);
});

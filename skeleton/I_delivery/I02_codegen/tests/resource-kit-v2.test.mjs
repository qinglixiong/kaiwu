import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tableFromContract, menuSeedFromContract, openApiFromContract,
  resourceScaffold, resourceScaffoldFull, isV2Contract,
  migrationFromContract, migrateContracts,
} from '../src/index.mjs';
import { defineResourceContract, allActionsOf } from '#b07';
import { createSqliteStore } from '#e04';

const contract = defineResourceContract({
  name: 'orders',
  title: '订单',
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, min: 0, sensitive: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted'], default: 'draft', query: 'eq' },
    { name: 'attachment', label: '附件', type: 'file' },
    { name: 'ownerId', label: '归属人', type: 'string', query: 'eq' },
  ],
  relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId' }],
  workflow: { stateField: 'status', actions: { submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' } } },
  softDelete: true,
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'ownerId', deptField: 'ownerId' },
});

test('I02 v2：tableFromContract(file→TEXT/软删列)、isV2Contract、menuSeed 扩展权限', () => {
  assert.equal(isV2Contract(contract), true);
  const def = tableFromContract(contract);
  const table = { schema: def.schema, boolFields: def.boolFields, jsonFields: def.jsonFields };
  const byField = Object.fromEntries(def.schema.columns.map((c) => [c.field, c]));
  assert.equal(byField.attachment.type, 'TEXT');
  assert.equal(byField.deleted.type, 'INTEGER');
  assert.equal(byField.deleted.default, '0');
  assert.equal(byField.deleted.notNull, true);
  assert.equal(byField.deletedAt.type, 'INTEGER');
  assert.ok(def.boolFields.includes('deleted'));
  const seed = menuSeedFromContract(contract);
  assert.deepEqual(seed.map((m) => m.code), [
    'orders:list', 'orders:add', 'orders:update', 'orders:remove',
    'orders:restore', 'orders:update',
  ]);
  assert.equal(seed.at(-1).label, '提交');
  const editSeed = menuSeedFromContract(defineResourceContract({ name: 'notes', title: '备注', fields: [{ name: 'text' }] }));
  assert.equal(editSeed.length, 4);
});

test('I02 v2：OpenAPI 展开全部动作与 file/软删 schema；普通契约仍六动作', () => {
  const api = openApiFromContract(contract);
  assert.deepEqual(Object.keys(api.paths).map((p) => p.slice(1)).sort(), [...allActionsOf(contract)].sort());
  assert.ok(api.paths['/api/orders/submit']);
  assert.ok(api.paths['/api/orders/restore']);
  assert.ok(api.paths['/api/orders/import']);
  assert.equal(api.paths['/api/orders/submit'].post.summary, '业务动作提交');
  assert.equal(api.components.schemas.Entity.properties.attachment.oneOf.length, 2);
  assert.equal(api.components.schemas.Entity.properties.deleted.type, 'boolean');
  assert.equal(api.components.schemas.Entity.properties.deletedAt.type[1], 'null');
  const normal = defineResourceContract({ name: 'notes', title: '备注', fields: [{ name: 'text' }] });
  assert.equal(Object.keys(openApiFromContract(normal).paths).length, 6);
  assert.equal(Object.keys(openApiFromContract(normal, { includeExtended: true }).paths).length, 10);
});

test('I02 v2：resourceScaffold 保持四件套，resourceScaffoldFull 增 ai-tools.json/migration.mjs', () => {
  const base = resourceScaffold(contract);
  assert.equal(base.length, 4);
  const files = resourceScaffoldFull(contract, { baseDir: 'src/modules' });
  assert.deepEqual(files.map((f) => f.path), [
    'src/modules/orders/resource.json',
    'src/modules/orders/contract.mjs',
    'src/modules/orders/table.mjs',
    'src/modules/orders/README.md',
    'src/modules/orders/ai-tools.json',
    'src/modules/orders/migration.mjs',
  ]);
  const tools = JSON.parse(files[4].content);
  assert.ok(tools.tools.some((t) => t.name === 'orders_submit' && t.requiresApproval === true));
  assert.ok(tools.tools.some((t) => t.name === 'orders_export' && t.requiresApproval === false));
  assert.match(files[5].content, /runSchemaMigrations/);
  assert.match(files[5].content, /export function migrate/);
  assert.doesNotMatch(files[5].content, /<script/i);
});

test('I02 v2：migrateContracts 在 SQLite 实跑建表、幂等跳过、ensureSchema 补列', async () => {
  const sql = createSqliteStore();
  try {
    const report = await migrateContracts(sql, [contract], { now: 1000 });
    assert.equal(report.migrations.applied.length, 1);
    assert.equal(report.migrations.skipped.length, 0);
    assert.equal(report.migrationList[0].id, 'create_orders');
    const tables = await sql.exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name", []);
    assert.ok(tables.some((t) => t.name === 'orders'));
    assert.ok(tables.some((t) => t.name.includes('migration')), 'E08 历史表已建');
    const cols = await sql.exec('PRAGMA table_info(orders)', []);
    const names = cols.map((c) => c.name);
    for (const expected of ['id', 'customerId', 'amount', 'status', 'attachment', 'ownerId', 'deleted', 'deletedAt', 'createdAt', 'updatedAt', 'version']) {
      assert.ok(names.includes(expected), `列 ${expected} 应存在`);
    }
    const again = await migrateContracts(sql, [contract], { now: 2000 });
    assert.equal(again.migrations.applied.length, 0);
    assert.equal(again.migrations.skipped.length, 1);

    const contractV2 = defineResourceContract({
      ...contract,
      fields: [...contract.fields, { name: 'remark', label: '说明', type: 'text' }],
    });
    const upgraded = await migrateContracts(sql, [contractV2], { now: 3000 });
    assert.equal(upgraded.migrations.skipped.length, 1);
    const cols2 = (await sql.exec('PRAGMA table_info(orders)', [])).map((c) => c.name);
    assert.ok(cols2.includes('remark'), '声明式补列同步新增字段');
  } finally {
    if (typeof sql.close === 'function') sql.close();
  }
});

test('I02 v2：migrationFromContract 校验 id 与 up(tx)', async () => {
  const m = migrationFromContract(contract, { id: 'v1_orders' });
  assert.equal(m.id, 'v1_orders');
  assert.match(m.sql, /CREATE TABLE/);
  assert.match(m.sql, /attachment TEXT/);
  assert.throws(() => migrationFromContract(contract, { id: '坏 id' }), /迁移 id/);
  const ran = [];
  await m.up({ exec: async (text, params) => { ran.push([text, params]); } });
  assert.equal(ran.length, 1);
  await assert.rejects(() => m.up(null), /tx\.exec/);
});

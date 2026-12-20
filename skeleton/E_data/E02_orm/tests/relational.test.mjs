/** 关系映射契约：字段↔列、bool/json/int 编解码、可空列、版本 CAS、缺省 DDL、非法标识符。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConflictError,
  RelationalSqlDataSource,
  assertVersion,
  defineTable,
  initialVersion,
  isConflict,
  nextVersion,
  tableAddColumnSql,
  tableCreateSql,
  toColName,
  versionMatches,
} from '../src/index.mjs';
import { createSqliteStore } from '../../E04_persistence/src/sqlite.mjs';

function makeSource(versioned = true) {
  const sql = createSqliteStore();
  const columns = [
    { field: 'title', col: 'title', type: 'TEXT', notNull: true, filter: true },
    { field: 'done', col: 'done', type: 'INTEGER', filter: true },
    { field: 'meta', col: 'meta', type: 'TEXT', json: true },
    { field: 'retries', col: 'retries', type: 'INTEGER' },
    { field: 'tenantId', col: 'tenant_id', type: 'TEXT', filter: true },
  ];
  if (versioned) columns.push({ field: 'version', col: 'version', type: 'INTEGER' });
  const schema = defineTable({ collection: 'tasks', schema: { table: 'tasks', columns, ddl: ['CREATE INDEX IF NOT EXISTS idx_tasks_tenant ON tasks (tenant_id)'] } }).schema;
  const ds = new RelationalSqlDataSource({
    sql,
    schema,
    boolFields: ['done'],
    intFields: ['retries'],
    jsonFields: ['meta'],
  });
  return { sql, ds, schema };
}

test('对象 ↔ 表映射：camelCase 字段 ↔ snake_case 列 + bool/json/int 编解码 + 可空列', async () => {
  const { sql, ds } = makeSource(true);
  await ds.ensureSchema();
  const row = { id: 't1', title: '写报告', done: true, meta: { owner: 'amy', tags: ['x', 'y'] }, retries: 3, tenantId: 'T-1' };
  await ds.save(row);
  const raw = await sql.exec('SELECT * FROM tasks WHERE id = ?', ['t1']);
  assert.equal(raw[0].tenant_id, 'T-1');
  assert.equal(raw[0].done, 1);
  assert.equal(raw[0].meta, JSON.stringify(row.meta));
  assert.equal(raw[0].version, 1);
  const got = await ds.get('t1');
  assert.equal(got.done, true);
  assert.deepEqual(got.meta, row.meta);
  assert.equal(got.retries, 3);
  assert.equal(got.version, 1);

  // 可空/缺省字段：缺省 done 走列默认；缺省 meta/retries 为 null → 读回不出现
  const minimal = { id: 't2', title: 'min' };
  await ds.save(minimal);
  const got2 = await ds.get('t2');
  assert.deepEqual(got2, { id: 't2', title: 'min', version: 1 });
  assert.deepEqual(ds.fields, ['id', 'title', 'done', 'meta', 'retries', 'tenantId', 'version']);
  assert.equal(toColName('tenantId'), 'tenant_id');
  assert.equal(initialVersion(), 1);
  assert.equal(nextVersion(2), 3);
  assert.equal(versionMatches(undefined, 1), true);
  assert.equal(versionMatches(2, 1), false);
});

test('版本 CAS：普通 save 自增 / expectVersion 命中 / 陈旧 409 / 新行落 1', async () => {
  const { sql, ds } = makeSource(true);
  await ds.ensureSchema();
  const row = { id: 'c1', title: 'v1', done: false, tenantId: 'T' };
  await ds.save(row);
  assert.equal(row.version, 1);
  await ds.save({ ...row, title: 'v2' });
  assert.equal((await ds.get('c1')).version, 2);
  await ds.save({ id: 'c1', title: 'v3', done: true, tenantId: 'T' }, { expectVersion: 2 });
  const after = await ds.get('c1');
  assert.equal(after.version, 3);
  assert.equal(after.title, 'v3');
  await assert.rejects(
    () => ds.save({ id: 'c1', title: 'stale', done: false, tenantId: 'T' }, { expectVersion: 2 }),
    (error) => error instanceof ConflictError && error.status === 409 && error.expected === 2 && error.actual === 3,
  );
  const unchanged = await ds.get('c1');
  assert.equal(unchanged.title, 'v3');
  assert.equal(unchanged.version, 3);
  await ds.save({ id: 'c2', title: 'new', done: false, tenantId: 'T' }, { expectVersion: 1 });
  assert.equal((await ds.get('c2')).version, 1);
  assert.equal((await sql.exec('SELECT version FROM tasks WHERE id = ?', ['c2']))[0].version, 1);
  assert.equal(isConflict(new ConflictError('x', 1, 2)), true);
  assert.equal(isConflict(new Error('x')), false);
  assert.throws(() => assertVersion(2, 1), ConflictError);
});

test('无 version 列的表不启用版本语义（普通覆盖写）', async () => {
  const { ds } = makeSource(false);
  await ds.ensureSchema();
  const row = { id: 'p1', title: 'plain', done: false, tenantId: 'T' };
  await ds.save(row);
  assert.equal('version' in (await ds.get('p1')), false);
  await ds.save({ id: 'p1', title: 'plain2', done: true, tenantId: 'T' }, { expectVersion: 99 });
  assert.equal((await ds.get('p1')).title, 'plain2');
});

test('事务透传：提交/回滚/嵌套复用', async () => {
  const { ds } = makeSource(true);
  await ds.ensureSchema();
  await ds.transaction(async (tx) => {
    await tx.save({ id: 'x1', title: 'x1', done: false, tenantId: 'T' });
    await tx.transaction(async (inner) => {
      await inner.save({ id: 'x2', title: 'x2', done: true, tenantId: 'T' });
    });
    assert.equal((await tx.get('x2')).title, 'x2', '事务内可读到自己未提交写');
  });
  assert.equal((await ds.get('x2')).title, 'x2');
  await assert.rejects(() => ds.transaction(async (tx) => {
    await tx.save({ id: 'x3', title: 'x3', done: false, tenantId: 'T' });
    throw new Error('rollback-me');
  }), /rollback-me/);
  assert.equal(await ds.get('x3'), null);
  assert.equal((await ds.get('x1')).title, 'x1');
});

test('DDL 与标识符守卫', async () => {
  const schema = makeSource(true).schema;
  const createSql = tableCreateSql(schema);
  assert.match(createSql, /^CREATE TABLE IF NOT EXISTS tasks \(id TEXT PRIMARY KEY, title TEXT NOT NULL/);
  assert.match(tableAddColumnSql('tasks', { field: 'note', col: 'note', type: 'TEXT' }), /^ALTER TABLE tasks ADD COLUMN note TEXT$/);
  assert.throws(() => tableAddColumnSql('tasks; DROP TABLE x', { col: 'a', type: 'TEXT' }), /表名不合法/);
  assert.throws(() => defineTable({ schema: { table: 'Bad-Table', columns: [] } }), /表名不合法/);
  const { ds } = makeSource(false);
  await ds.ensureSchema();
  await assert.rejects(() => ds.list({ where: { secret: 1 } }), /字段不支持查询/);
  await assert.rejects(() => ds.select({ filters: [{ field: 'secret', op: 'eq', value: 1 }] }), /字段不支持查询/);
});
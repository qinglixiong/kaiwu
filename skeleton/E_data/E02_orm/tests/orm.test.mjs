import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MappingError,
  compileAggregateSelect,
  compileGroupedSelect,
  compileKeySelect,
  compileQuerySelect,
  createMapper,
  defineTable,
  hasVersionColumn,
  safeIdentifier,
  tableAddColumnSql,
  tableCreateSql,
} from '../src/index.mjs';
import { QueryError, encodeCursor } from '../../../D_domain/D04_value_object/src/query-kernel.mjs';

const noteTable = defineTable({
  collection: 'notes',
  schema: {
    table: 'c_notes',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT' },
      { field: 'category', col: 'category', type: 'TEXT' },
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'body', col: 'body', type: 'TEXT' },
      { field: 'at', col: 'at', type: 'INTEGER' },
      { field: 'pinned', col: 'pinned', type: 'INTEGER' },
      { field: 'score', col: 'score', type: 'INTEGER' },
      { field: 'meta', col: 'meta', type: 'TEXT' },
      { field: 'version', col: 'version', type: 'INTEGER', notNull: true, default: '1' },
    ],
    ddl: ['CREATE INDEX IF NOT EXISTS idx_c_notes_project_at ON c_notes (project_id, at DESC)'],
  },
  boolFields: ['pinned'],
  jsonFields: ['meta'],
});

test('defineTable：声明冻结、标识符白名单、重复字段/列名与非法类型直接报错', () => {
  assert.equal(Object.isFrozen(noteTable), true);
  assert.equal(hasVersionColumn(noteTable), true);
  assert.equal(tableCreateSql(noteTable), 'CREATE TABLE IF NOT EXISTS c_notes (id TEXT PRIMARY KEY, project_id TEXT, category TEXT, title TEXT, body TEXT, at INTEGER, pinned INTEGER, score INTEGER, meta TEXT, version INTEGER NOT NULL DEFAULT 1)');
  assert.equal(tableAddColumnSql('c_notes', { field: 'newCol', col: 'new_col', type: 'INTEGER', notNull: true, default: '0' }), 'ALTER TABLE c_notes ADD COLUMN new_col INTEGER NOT NULL DEFAULT 0');

  assert.throws(() => defineTable({ schema: { table: 'bad-name', columns: [{ field: 'a', col: 'a', type: 'TEXT' }] } }), MappingError);
  assert.throws(() => defineTable({ schema: { table: 't', columns: [{ field: 'a', col: 'a', type: 'BLOB' }] } }), /只允许 TEXT 或 INTEGER/);
  assert.throws(() => defineTable({ schema: { table: 't', columns: [{ field: 'a', col: 'a', type: 'TEXT' }, { field: 'a', col: 'b', type: 'TEXT' }] } }), /字段重复/);
  assert.throws(() => defineTable({ schema: { table: 't', columns: [{ field: 'a', col: 'x', type: 'TEXT' }, { field: 'b', col: 'x', type: 'TEXT' }] } }), /列名重复/);
  assert.throws(() => defineTable({ schema: { table: 't', columns: [{ field: 'a', col: 'a', type: 'TEXT', default: ' ' }] } }), /default/);
  assert.throws(() => defineTable({ collection: 'bad name', schema: { table: 't', columns: [{ field: 'a', col: 'a', type: 'TEXT' }] } }), /集合名/);
  assert.throws(() => safeIdentifier('1abc', '列名'), MappingError);
});

test('tableCreateSql：支持自定义主键、非空与默认值', () => {
  const ddl = tableCreateSql({
    table: 'demo_tokens',
    primaryKey: 'token',
    columns: [
      { field: 'token', col: 'token', type: 'TEXT' },
      { field: 'note', col: 'note', type: 'TEXT', notNull: true, default: "''" },
      { field: 'at', col: 'at', type: 'INTEGER' },
    ],
  });
  assert.match(ddl, /token TEXT PRIMARY KEY/);
  assert.match(ddl, /note TEXT NOT NULL DEFAULT ''/);
});

test('createMapper：实体↔行往返，布尔/JSON/整数/缺省字段与字段白名单', () => {
  const mapper = createMapper(noteTable);
  assert.deepEqual(mapper.fields, ['id', 'projectId', 'category', 'title', 'body', 'at', 'pinned', 'score', 'meta', 'version']);
  const row = mapper.toRow({ id: 'n1', projectId: 'p1', title: '报价', at: 100.9, pinned: true, score: 5, meta: { tags: ['a'] }, version: 3 });
  assert.deepEqual(row, { id: 'n1', project_id: 'p1', category: null, title: '报价', body: null, at: 100, pinned: 1, score: 5, meta: '{"tags":["a"]}', version: 3 });
  const entity = mapper.fromRow(row);
  assert.deepEqual(entity, { id: 'n1', projectId: 'p1', title: '报价', at: 100, pinned: true, score: 5, meta: { tags: ['a'] }, version: 3 });
  assert.equal('category' in entity, false, 'NULL 列不回写成 undefined 字段');
  assert.equal('body' in entity, false);
  assert.equal(mapper.fromRow({ id: 'n2', pinned: 0, at: '250', version: '7' }).at, 250);
  assert.equal(mapper.fromRow({ id: 'n2', pinned: 0, at: '250', version: '7' }).version, 7);
  assert.equal(mapper.fromRow({ id: 'n2', pinned: 0 }).pinned, false);
  assert.equal(mapper.fromRow(null), null);
  assert.equal(mapper.columnOf('projectId'), 'project_id');
  assert.equal(mapper.columnOf('id'), 'id');
  assert.equal(mapper.columnOf('nope'), undefined);
  const resolver = mapper.resolve('pinned');
  assert.equal(resolver.col, 'pinned');
  assert.equal(resolver.encode(true), 1);
});

test('SQL 编译：标识符白名单＋参数化，未知字段/非法别名直接抛 QueryError', () => {
  const mapper = createMapper(noteTable);
  assert.throws(() => compileQuerySelect('c_notes; DROP TABLE x', {}, mapper.resolve), /表名不合法/);
  assert.throws(() => compileQuerySelect('c_notes', { filters: [{ field: 'nope', op: 'eq', value: 1 }] }, mapper.resolve), /字段不支持查询：nope/);
  assert.throws(() => compileQuerySelect('c_notes', { sort: [{ field: 'nope', direction: 'asc' }] }, mapper.resolve), /字段不支持查询：nope/);
  assert.throws(() => compileAggregateSelect('c_notes', { metrics: [{ kind: 'count', as: 'bad alias' }] }, mapper.resolve), /统计列名不合法/);
  assert.throws(() => compileAggregateSelect('c_notes', { metrics: [{ kind: 'sum', field: 'nope' }] }, mapper.resolve), /字段不支持查询：nope/);
  assert.throws(() => compileGroupedSelect('c_notes', { groupBy: ['nope'] }, mapper.resolve), /字段不支持查询：nope/);
  assert.throws(() => compileKeySelect('c_notes', { filters: [{ field: 'nope', op: 'eq', value: 1 }] }, mapper.resolve), /字段不支持查询：nope/);
  assert.throws(() => compileQuerySelect('c_notes', {}, mapper.resolve, { dialect: 'mysql' }), /不支持的 SQL 方言/);
});

test('SQL 编译：eq/ne/in/notLike 的 NULL 语义与内存内核一致（sqlite 与 postgres 两方言）', () => {
  const mapper = createMapper(noteTable);
  const sqlite = compileQuerySelect('c_notes', { filters: [{ field: 'category', op: 'eq', value: null }] }, mapper.resolve);
  assert.match(sqlite.sql, /category IS \?/);
  assert.deepEqual(sqlite.params, [null, 101]);

  const pg = compileQuerySelect('c_notes', { filters: [{ field: 'category', op: 'ne', value: null }] }, mapper.resolve, { dialect: 'postgres' });
  assert.match(pg.sql, /category IS DISTINCT FROM \?/);
  assert.deepEqual(pg.params, [null, 101]);

  const inList = compileQuerySelect('c_notes', { filters: [{ field: 'category', op: 'in', value: ['a', null] }] }, mapper.resolve);
  assert.match(inList.sql, /\(category IN \(\?\) OR category IS NULL\)/);
  assert.deepEqual(inList.params, ['a', 101]);

  const notLike = compileQuerySelect('c_notes', { filters: [{ field: 'body', op: 'notLike', value: '铜线' }] }, mapper.resolve);
  assert.match(notLike.sql, /\(body IS NULL OR body NOT LIKE \? ESCAPE '\\'\)/);
  assert.deepEqual(notLike.params, ['%铜线%', 101]);

  const likeEsc = compileQuerySelect('c_notes', { filters: [{ field: 'title', op: 'like', value: '10%_折' }] }, mapper.resolve);
  assert.deepEqual(likeEsc.params, ['%10\\%\\_折%', 101]);

  const emptyIn = compileQuerySelect('c_notes', { filters: [{ field: 'category', op: 'in', value: [] }] }, mapper.resolve);
  assert.match(emptyIn.sql, /1 = 0/);
});

test('SQL 编译：过滤/OR/关键字/排序/偏移/键集游标参数顺序与别名', () => {
  const mapper = createMapper(noteTable);
  const keyset = compileQuerySelect('c_notes', {
    filters: [{ field: 'projectId', op: 'eq', value: 'p1' }],
    orFilters: [{ field: 'category', op: 'eq', value: 'a' }, { field: 'at', op: 'gte', value: 150 }],
    match: { fields: ['title', 'body'], term: '报价' },
    sort: [{ field: 'at', direction: 'desc' }],
    limit: 2,
  }, mapper.resolve);
  assert.match(keyset.sql, /WHERE project_id IS \? AND \(category IS \? OR at >= \?\) AND \(LOWER\(title\) LIKE \? ESCAPE '\\' OR LOWER\(body\) LIKE \? ESCAPE '\\'\) ORDER BY at DESC, id ASC LIMIT \?$/);
  assert.deepEqual(keyset.params, ['p1', 'a', 150, '%报价%', '%报价%', 3]);
  assert.deepEqual(keyset.sorts, [{ field: 'at', direction: 'desc' }, { field: 'id', direction: 'asc' }]);

  const cursor = encodeCursor([200, 'n2']);
  const page2 = compileQuerySelect('c_notes', { sort: [{ field: 'at', direction: 'desc' }], limit: 1, cursor }, mapper.resolve);
  assert.match(page2.sql, /\(at < \?\) OR \(at IS \? AND id > \?\)/);
  assert.deepEqual(page2.params, [200, 200, 'n2', 2]);

  const pgKeyset = compileQuerySelect('c_notes', { sort: [{ field: 'at', direction: 'desc' }], limit: 1, cursor }, mapper.resolve, { dialect: 'postgres' });
  assert.match(pgKeyset.sql, /\(at < \?\) OR \(at IS NOT DISTINCT FROM \? AND id > \?\)/);

  const offset = compileQuerySelect('c_notes', { sort: [{ field: 'at', direction: 'asc' }], limit: 2, offset: 2 }, mapper.resolve);
  assert.match(offset.sql, /LIMIT \? OFFSET \?$/);
  assert.deepEqual(offset.params, [3, 2]);
});

test('SQL 编译：聚合/分组/键查询的结构与组键游标', () => {
  const mapper = createMapper(noteTable);
  const agg = compileAggregateSelect('c_notes', {
    groupBy: ['category'],
    metrics: [{ kind: 'count', as: 'total' }, { kind: 'sum', field: 'score', as: 'score' }, { kind: 'max', field: 'at' }],
  }, mapper.resolve);
  assert.equal(agg.sql, 'SELECT category, COUNT(*) AS total, SUM(score) AS score, MAX(at) AS max_at FROM c_notes GROUP BY category ORDER BY category ASC');
  assert.deepEqual(agg.params, []);

  const grouped = compileGroupedSelect('c_notes', {
    groupBy: ['category'],
    sort: [{ field: 'at', direction: 'desc' }],
    metrics: [{ kind: 'count', as: 'n' }],
    limit: 2,
  }, mapper.resolve);
  assert.match(grouped.sql, /SELECT category, COUNT\(\*\) AS __hs_count, COUNT\(\*\) AS n FROM c_notes GROUP BY category ORDER BY category ASC LIMIT \?$/);
  assert.deepEqual(grouped.params, [3]);
  const rows = grouped.rowsSqlFor([{ category: null }, { category: 'a' }]);
  assert.match(rows.sql, /WHERE \(\(category IS \?\) OR \(category IS \?\)\) ORDER BY at DESC, id ASC$/);
  assert.deepEqual(rows.params, [null, 'a']);

  const keys = compileKeySelect('c_notes', { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], limit: 2 }, mapper.resolve);
  assert.equal(keys.sql, 'SELECT id AS __hs_id FROM c_notes WHERE project_id IS ? ORDER BY id ASC LIMIT ?');
  assert.deepEqual(keys.params, ['p1', 3]);

  assert.throws(() => compileGroupedSelect('c_notes', { groupBy: [] }, mapper.resolve), /分组查询至少需要一个分组字段/);
  assert.throws(() => compileGroupedSelect('c_notes', { groupBy: ['category'], cursor: encodeCursor(['a', 'b']) }, mapper.resolve), /游标与分组字段不匹配/);
  assert.throws(() => compileKeySelect('c_notes', { cursor: encodeCursor(['a', 'b']) }, mapper.resolve), /游标与键查询不匹配/);
  assert.throws(() => compileAggregateSelect('c_notes', { metrics: [] }, mapper.resolve), QueryError);
});
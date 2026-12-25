/**
 * E04 持久化引擎层 · 适配器细节测试（契约之外的行为：事务/回滚、方言、Hrana 管线、错误映射、能力诚实性）
 * 运行：node --test data/E04_persistence/tests/sql-adapters.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createHttpDataSource,
  createKvDataSource,
  createLocalDataSource,
  createMemoryDataSource,
  createPostgresStore,
  createSqlDataSource,
  createSqliteStore,
  createTursoStore,
  keyPart,
  translatePlaceholders,
} from '../src/index.mjs';
import { createContractTable, contractTable, seedNotes } from './contract-suite.mjs';
import {
  createFakeHranaServer,
  createFakeHotboxDb,
  createFakeIndexedDB,
  createFakePostgresQuery,
  createFakeRemoteFetch,
} from './fakes.mjs';
import { ConflictError } from '#d06';
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
} from '#d04';

test('sqlite：事务提交/回滚、嵌套复用、batch、RETURNING、文件持久化跨连接', async () => {
  const sql = createSqliteStore();
  await createContractTable(sql);
  const source = createSqlDataSource({ sql, table: contractTable });
  assert.equal(typeof source.transaction, 'function');

  await assert.rejects(
    () => source.transaction(async (tx) => {
      await tx.save(structuredClone(seedNotes[0]));
      throw new Error('回滚我');
    }),
    /回滚我/,
  );
  assert.equal(await source.get('n1'), null);

  // 嵌套事务复用最外层（不承诺保存点）：内层失败被外层吞掉时，内层已写内容随外层提交仍在
  const committed = await source.transaction(async (tx) => {
    await tx.save(structuredClone(seedNotes[0]));
    await assert.rejects(() => tx.transaction(async (inner) => {
      await inner.save(structuredClone(seedNotes[1]));
      throw new Error('内层失败');
    }), /内层失败/);
    return (await tx.list()).rows.map((r) => r.id);
  });
  assert.deepEqual(committed, ['n1', 'n2']);
  assert.equal((await source.get('n1')).version, 1);

  // batch 空表插入 + RETURNING 语句返回行
  await sql.batch([
    [`INSERT INTO c_notes (id, title, version) VALUES (?, ?, ?)`, ['b1', '批一', 1]],
    { text: `INSERT INTO c_notes (id, title, version) VALUES (?, ?, ?)`, params: ['b2', '批二', 1] },
  ]);
  const returned = await sql.exec(`UPDATE c_notes SET version = version + 1 WHERE id = ? RETURNING version`, ['b1']);
  assert.equal(returned.length, 1);
  assert.equal(Number(returned[0].version), 2);

  // 约束失败时事务回滚，不留下半截数据
  await assert.rejects(() => source.transaction(async (tx) => {
    await tx.save({ id: 'tx1', title: '正常' });
    await tx.save({ id: null, title: '非法' });
  }));
  assert.equal(await source.get('tx1'), null);
  sql.close();

  // 文件持久化：关掉再开同一文件数据仍在
  const dir = mkdtempSync(join(tmpdir(), 'kaiwu-sqlite-'));
  const file = join(dir, 'nested', 'data.sqlite');
  try {
    const s1 = createSqliteStore({ file });
    await createContractTable(s1);
    const src1 = createSqlDataSource({ sql: s1, table: contractTable });
    await src1.save(structuredClone(seedNotes[1]));
    s1.close();
    const s2 = createSqliteStore({ file });
    const src2 = createSqlDataSource({ sql: s2, table: contractTable });
    assert.equal((await src2.get('n2')).title, '铜线拿货');
    s2.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sqlite：save 写回新版本；比较写无命中返回 409 且不篡改库内数据', async () => {
  const sql = createSqliteStore();
  await createContractTable(sql);
  const source = createSqlDataSource({ sql, table: contractTable });
  const row = structuredClone(seedNotes[0]);
  await source.save(row);
  assert.equal(row.version, 1);
  row.title = '第二版';
  await source.save(row);
  assert.equal(row.version, 2);
  await assert.rejects(
    () => source.save({ ...structuredClone(seedNotes[0]), title: '陈旧覆盖' }, { expectVersion: 1 }),
    (error) => error instanceof ConflictError && error.status === 409 && error.expected === 1 && error.actual === 2,
  );
  const stored = await source.get('n1');
  assert.equal(stored.title, '第二版');
  assert.equal(stored.version, 2);
  sql.close();
});

test('postgres：占位符翻译跳过字符串字面量；驱动收 $n；批处理顺序；注入 transact 才有 transaction', async () => {
  assert.equal(translatePlaceholders(`SELECT * FROM t WHERE a = ? AND b = 'what? ''x?''' AND c = ?`), `SELECT * FROM t WHERE a = $1 AND b = 'what? ''x?''' AND c = $2`);

  const calls = [];
  const store = createPostgresStore({
    query: async (text, params) => {
      calls.push([text, params]);
      return text.startsWith('SELECT') ? [{ ok: 1 }] : [];
    },
  });
  assert.equal(store.dialect, 'postgres');
  assert.equal(store.transaction, undefined);
  await store.exec(`INSERT INTO t (a, b) VALUES (?, ?)`, [1, 'x']);
  await store.batch([{ text: 'UPDATE t SET a = ? WHERE b = ?', params: [2, 'y'] }]);
  assert.deepEqual(calls, [
    ['INSERT INTO t (a, b) VALUES ($1, $2)', [1, 'x']],
    ['UPDATE t SET a = $1 WHERE b = $2', [2, 'y']],
  ]);

  const txCalls = [];
  const txStore = createPostgresStore({
    query: async () => [],
    transact: async (work) => work(async (text, params) => { txCalls.push([text, params]); return []; }),
  });
  await txStore.transaction(async (tx) => {
    await tx.exec('UPDATE t SET a = ? WHERE id = ?', [5, 'n1']);
    assert.equal(typeof tx.batch, 'function');
  });
  assert.deepEqual(txCalls, [['UPDATE t SET a = $1 WHERE id = $2', [5, 'n1']]]);
});

test('postgres：关系源在方言层生成 IS NOT DISTINCT FROM 与 $n，参数顺序正确', async () => {
  const shim = createFakePostgresQuery();
  const seen = [];
  const store = createPostgresStore({
    query: async (text, params) => {
      seen.push([text, params]);
      return shim.query(text, params);
    },
  });
  await createContractTable(store);
  const source = createSqlDataSource({ sql: store, table: contractTable });
  await source.save(structuredClone(seedNotes[0]));
  await source.save(structuredClone(seedNotes[5]));
  const page = await source.select({ filters: [{ field: 'category', op: 'eq', value: null }], limit: 10 });
  assert.deepEqual(page.rows.map((r) => r.id), ['n6']);
  const selectCall = seen.find(([text]) => text.includes('IS NOT DISTINCT FROM'));
  assert.ok(selectCall, '应生成 Postgres NULL 安全等值 SQL');
  assert.match(selectCall[0], /category IS NOT DISTINCT FROM \$1/);
  shim.close();
});

test('turso：Hrana 管线单次往返 batch；baton 事务 BEGIN/exec/COMMIT 同一 baton；失败发 ROLLBACK；token 不进异常', async () => {
  const fetchImpl = createFakeHranaServer({ token: 'secret-token-xyz' });
  const store = createTursoStore({ url: 'libsql://fake-turso.test/', token: 'secret-token-xyz', fetch: fetchImpl });
  await createContractTable(store);

  const before = fetchImpl.seen.length;
  await store.batch([
    { text: 'INSERT INTO c_notes (id, title, version) VALUES (?, ?, ?)', params: ['b1', '一', 1] },
    { text: 'INSERT INTO c_notes (id, title, version) VALUES (?, ?, ?)', params: ['b2', '二', 1] },
  ]);
  assert.equal(fetchImpl.seen.length - before, 1, 'batch 应只发一次 HTTP pipeline');
  const batchReq = fetchImpl.seen[fetchImpl.seen.length - 1];
  assert.equal(batchReq.requests.filter((r) => r.type === 'execute').length, 2);
  assert.equal(batchReq.requests.at(-1).type, 'close');

  // 事务：BEGIN → 两条 exec → COMMIT 都在同一 baton 上
  const start = fetchImpl.seen.length;
  await store.transaction(async (tx) => {
    await tx.exec(`UPDATE c_notes SET title = ? WHERE id = ?`, ['一改', 'b1']);
    await tx.exec(`UPDATE c_notes SET title = ? WHERE id = ?`, ['二改', 'b2']);
  });
  const txRequests = fetchImpl.seen.slice(start);
  const begin = txRequests[0];
  assert.equal(begin.requests[0].stmt.sql, 'BEGIN');
  assert.equal(begin.bath, null, 'BEGIN 请求尚未携带 baton');
  // BEGIN 响应返回 baton 后，后续请求都携带它
  assert.equal(txRequests.length, 4);
  assert.ok(txRequests.slice(1).every((r) => typeof r.bath === 'string' && r.bath.length > 0), '后续请求都必须带 baton');
  assert.equal(new Set(txRequests.slice(1).map((r) => r.bath)).size, 1, '同一事务只用一个 baton');
  const commit = txRequests.at(-1);
  assert.equal(commit.requests[0].stmt.sql, 'COMMIT');
  assert.equal(commit.requests.at(-1).type, 'close');
  const list = await store.exec('SELECT * FROM c_notes ORDER BY id ASC', []);
  assert.deepEqual(list.map((r) => r.title), ['一改', '二改']);

  // 失败事务：发 ROLLBACK 且不留下写入
  await assert.rejects(() => store.transaction(async (tx) => {
    await tx.exec(`UPDATE c_notes SET title = ? WHERE id = ?`, ['不该留下', 'b1']);
    throw new Error('业务失败');
  }), /业务失败/);
  const rollback = fetchImpl.seen.at(-1);
  assert.equal(rollback.requests[0].stmt.sql, 'ROLLBACK');
  const after = await store.exec('SELECT * FROM c_notes ORDER BY id ASC', []);
  assert.deepEqual(after.map((r) => r.title), ['一改', '二改']);

  // token 不进错误文案
  const badFetch = async () => new Response('nope', { status: 500 });
  const badStore = createTursoStore({ url: 'https://fake.test', token: 'secret-token-xyz', fetch: badFetch });
  await assert.rejects(() => badStore.exec('SELECT 1', []), (error) => {
    assert.equal(error.message.includes('secret-token-xyz'), false);
    assert.match(error.message, /Turso HTTP 500/);
    return true;
  });
  fetchImpl.close();
});

test('kv：keyPart 转义非法键字符；无 getMany 时分批 get 回退；集合前缀隔离；不挂 transaction', async () => {
  assert.equal(keyPart('status:p1/报价'), 'status-p1---');
  const db = createFakeHotboxDb({ withGetMany: false });
  const notes = createKvDataSource({ db, collection: 'notes', table: contractTable });
  const other = createKvDataSource({ db, collection: 'other', table: contractTable });
  assert.equal(typeof notes.transaction, 'undefined');
  const row = structuredClone(seedNotes[0]);
  await notes.save({ ...row, id: 'status:p1' });
  await other.save(structuredClone(seedNotes[1]));
  assert.deepEqual((await notes.list()).rows.map((r) => r.id), ['status:p1']);
  assert.deepEqual((await other.list()).rows.map((r) => r.id), ['n2']);
  // 脏键（非 JSON）跳过，不炸列表
  db.set('hs_notes_bad', 'not-json');
  assert.deepEqual((await notes.list()).rows.map((r) => r.id), ['status:p1']);
});

test('local：无工厂时显式报错不静默退化；注入工厂按库隔离，互不串扰', async () => {
  assert.throws(() => createLocalDataSource({ indexedDB: undefined }), /没有 IndexedDB/);

  const first = createFakeIndexedDB();
  const second = createFakeIndexedDB();
  const a = createLocalDataSource({ dbName: 'db-a', store: 'rows', indexedDB: first, table: contractTable });
  const b = createLocalDataSource({ dbName: 'db-b', store: 'rows', indexedDB: second, table: contractTable });
  await a.save(structuredClone(seedNotes[0]));
  assert.equal(await b.get('n1'), null, '两个注入工厂的库互不串扰');
  assert.equal((await a.get('n1')).id, 'n1');
  await a.close();
  await b.close();
});

test('remote：If-Match 透传 expectVersion，409 映射 ConflictError，400 文案原样抛出', async () => {
  const server = createMemoryDataSource({ table: contractTable });
  const fetchImpl = createFakeRemoteFetch(server, { resource: 'notes' });
  const remote = createHttpDataSource({ baseUrl: 'http://fake.test', resource: 'notes', fetchImpl });
  assert.equal(typeof remote.transaction, 'undefined');

  await remote.save(structuredClone(seedNotes[0]));
  const saved = await remote.get('n1');
  assert.equal(saved.version, 1);

  await remote.save({ ...saved, title: '条件写' }, { expectVersion: 1 });
  const putCall = fetchImpl.calls.filter((c) => c.method === 'PUT').at(-1);
  assert.equal(putCall.headers['if-match'], '1');
  assert.equal((await remote.get('n1')).version, 2);

  await assert.rejects(
    () => remote.save({ ...saved, title: '陈旧' }, { expectVersion: 1 }),
    (error) => {
      assert.equal(error instanceof ConflictError, true);
      assert.equal(error.status, 409);
      assert.equal(error.expected, 1);
      assert.equal(error.actual, 2);
      return true;
    },
  );
  assert.equal((await remote.get('n1')).title, '条件写');

  await assert.rejects(
    () => remote.select({ filters: [{ field: 'nope', op: 'eq', value: 1 }] }),
    /字段不支持查询：nope/,
  );
});

test('remote：查询 spec 经 wire 透传服务端查询端点，端到端结果与 D04 内核逐行一致', async () => {
  const server = createMemoryDataSource({ table: contractTable });
  const fetchImpl = createFakeRemoteFetch(server, { resource: 'notes' });
  const remote = createHttpDataSource({ baseUrl: 'http://fake.test', resource: 'notes', fetchImpl });

  for (const row of seedNotes) await remote.save(structuredClone(row));

  // 结构化查询：spec 原样 POST 到 /notes/query，结果由服务端内核求值
  const querySpec = { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'desc' }], limit: 2 };
  const viaRemote = await remote.select(querySpec);
  const queryCall = fetchImpl.calls.find((c) => c.method === 'POST' && c.pathname === '/notes/query');
  assert.ok(queryCall, '应向 /notes/query 发 POST');
  assert.deepEqual(queryCall.body, querySpec, '查询 spec 必须原样透传服务端');
  const queryKernel = await querySource(server, querySpec);
  assert.deepEqual(viaRemote.rows, queryKernel.rows, '远端结果与内核逐行一致');
  assert.equal(viaRemote.nextCursor, queryKernel.nextCursor);

  // 分组查询 → /notes/grouped
  const groupedSpec = { groupBy: ['category'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }] };
  const grouped = await remote.selectGrouped(groupedSpec);
  const groupedCall = fetchImpl.calls.find((c) => c.pathname === '/notes/grouped');
  assert.deepEqual(groupedCall.body, groupedSpec);
  const groupedKernel = await groupedQuerySource(server, groupedSpec);
  assert.deepEqual(grouped.groups, groupedKernel.groups);

  // 键查询 → /notes/keys
  const keysSpec = { filters: [{ field: 'category', op: 'eq', value: 'a' }] };
  const keys = await remote.selectKeys(keysSpec);
  const keysCall = fetchImpl.calls.find((c) => c.pathname === '/notes/keys');
  assert.deepEqual(keysCall.body, keysSpec);
  const keysKernel = await queryKeysSource(server, keysSpec);
  assert.deepEqual(keys.ids, keysKernel.ids);

  // 聚合 → /notes/aggregate
  const aggSpec = { metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }] };
  const agg = await remote.aggregate(aggSpec);
  const aggCall = fetchImpl.calls.find((c) => c.pathname === '/notes/aggregate');
  assert.deepEqual(aggCall.body, aggSpec);
  const aggKernel = await aggregateSource(server, aggSpec);
  assert.deepEqual(agg, aggKernel);

  // 列表查询条件经 query string 带到服务端
  const listPage = await remote.list({ orderBy: { field: 'at', direction: 'desc' }, limit: 3 });
  const listCall = fetchImpl.calls.find((c) => c.method === 'GET' && c.pathname === '/notes');
  assert.ok(listCall);
  assert.match(listCall.search, /orderBy=at/);
  assert.equal(listPage.rows.length, 3);
});

test('memory：能力诚实（不挂 select，由 D04 显式走内存求值），实体 id 校验', async () => {
  const source = createMemoryDataSource({ table: contractTable });
  assert.equal(typeof source.select, 'undefined');
  assert.equal(typeof source.selectGrouped, 'undefined');
  await assert.rejects(() => source.save({ title: '无 id' }), /非空字符串 id/);
  await assert.rejects(() => source.save({ id: '   ' }), /非空字符串 id/);
});

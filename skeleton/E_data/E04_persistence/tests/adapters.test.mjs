/** E04 适配器专项：SqlStore 事务/落盘、Turso 协议错误、Postgres $n 占位、KV 键名与上限、local 浏览器守卫、内存隔离。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  HotboxDataSource,
  LocalDataSource,
  MemoryDataSource,
  PostgresDataSource,
  SqliteDataSource,
  createIndexedDbBackend,
  createJsonSqlDataSource,
  createMemoryDataSource,
  createSqliteStore,
  createTursoSql,
  createTursoStore,
  ensureJsonTableSql,
  getHotboxDatabase,
  keyPart,
  safeTableName,
} from '../src/index.mjs';

test('sqlite SqlStore：串行事务提交/回滚/嵌套 + 批量 + 落盘重开', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e04-sqlite-'));
  const file = path.join(dir, 'notes.db');
  try {
    const store = createSqliteStore({ file });
    await store.batch([
      { text: 'CREATE TABLE IF NOT EXISTS k (id TEXT PRIMARY KEY, v INTEGER)' },
      { text: "INSERT INTO k (id, v) VALUES ('a', 1)" },
    ]);
    assert.deepEqual(await store.exec('SELECT v FROM k WHERE id = ?', ['a']), [{ v: 1 }]);
    await assert.rejects(() => store.transaction(async (tx) => {
      await tx.exec("INSERT INTO k (id, v) VALUES ('b', 2)");
      throw new Error('nope');
    }), /nope/);
    assert.deepEqual(await store.exec("SELECT id FROM k WHERE id = 'b'"), []);
    await store.transaction(async (tx) => {
      await tx.exec("INSERT INTO k (id, v) VALUES ('c', 3)");
      await tx.transaction(async (inner) => {
        await inner.exec("INSERT INTO k (id, v) VALUES ('d', 4)");
      });
    });
    assert.equal((await store.exec('SELECT COUNT(*) AS n FROM k'))[0].n, 3);
    store.close();

    const reopened = createSqliteStore({ file });
    assert.equal((await reopened.exec('SELECT COUNT(*) AS n FROM k'))[0].n, 3);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sqlite SqliteDataSource：落盘重开可读回 + ensureSchema 幂等', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e04-ds-'));
  const file = path.join(dir, 'notes.db');
  try {
    const ds1 = new SqliteDataSource({ file, table: 'notes', versioned: true });
    await ds1.init();
    await ds1.init();
    const row = { id: 'p1', title: '落盘', done: false };
    await ds1.save(row);
    assert.equal(row.version, 1);
    ds1.close();

    const ds2 = new SqliteDataSource({ file, table: 'notes', versioned: true });
    await ds2.init();
    const got = await ds2.get('p1');
    assert.deepEqual(got, { id: 'p1', title: '落盘', done: false, version: 1 });
    ds2.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JSON 行 SQL 通用：表名白名单 + versioned DDL', () => {
  assert.equal(safeTableName('notes_1'), 'notes_1');
  assert.throws(() => safeTableName('notes; DROP TABLE x'), /表名不合法/);
  assert.match(ensureJsonTableSql('notes'), /^CREATE TABLE IF NOT EXISTS notes \(id TEXT PRIMARY KEY, data TEXT NOT NULL\)$/);
  assert.match(ensureJsonTableSql('notes', { versioned: true }), /version INTEGER NOT NULL DEFAULT 1/);
  assert.throws(() => createJsonSqlDataSource({ table: 'notes' }), /需要注入 sql/);
});

test('postgres 适配器：SQL 一律 $n 占位（注入 query 检查）', async () => {
  const seen = [];
  const query = async (text, params) => {
    seen.push({ text, params });
    if (text.startsWith('SELECT version')) return [{ version: 1 }];
    if (text.includes('RETURNING version')) return [{ version: 2 }];
    if (text.includes('RETURNING id')) return [{ id: 'p1' }];
    return [];
  };
  const ds = new PostgresDataSource({ query, table: 'notes', versioned: true, fields: ['id', 'title'] });
  await ds.init();
  await ds.save({ id: 'p1', title: '中文标题' });
  await ds.save({ id: 'p1', title: 'cas' }, { expectVersion: 1 });
  assert.match(seen[0].text, /^CREATE TABLE IF NOT EXISTS notes/);
  const update = seen.find((s) => s.text.startsWith('UPDATE notes SET data = $1'));
  assert.ok(update, '应生成 UPDATE ... RETURNING version');
  assert.match(seen[1].text, /SET data = \$1, version = version \+ 1 WHERE id = \$2 RETURNING version/);
  assert.deepEqual(seen[1].params, ['{"id":"p1","title":"中文标题"}', 'p1']);
  assert.match(seen[2].text, /SET data = \$1, version = \$2 WHERE id = \$3 AND version = \$4 RETURNING id/);
  assert.doesNotMatch(seen[1].text, /\?/);
});

test('turso 适配器：Hrana URL 规范化、HTTP 错误、服务端错误文案透传', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (calls.length === 1) return new Response('', { status: 500 });
    return new Response(JSON.stringify({
      results: [{ type: 'error', error: { message: 'SQLITE_ERROR: no such table: missing' } }],
    }), { status: 200 });
  };
  const sql = createTursoSql({ url: 'libsql://example-org.turso.io/', token: 'tok', fetch: fetchImpl });
  await assert.rejects(() => sql('SELECT 1'), /Turso HTTP 500/);
  await assert.rejects(() => sql('SELECT * FROM missing'), /no such table: missing/);
  assert.equal(calls[0].url, 'https://example-org.turso.io/v2/pipeline');
  assert.equal(calls[0].headers.authorization, 'Bearer tok');
  assert.equal(calls[0].body.requests[0].stmt.args.length, 0);
  assert.equal(calls[0].body.requests[1].type, 'close');

  const store = createTursoStore({ url: 'libsql://example-org.turso.io', token: 'tok', fetch: async () => new Response('', { status: 503 }) });
  await assert.rejects(() => store.transaction(async () => {}), /Turso HTTP 503|503/);
});

test('kv 适配器：键名清洗、集合前缀隔离、值上限、非云函数环境守卫', async () => {
  assert.equal(keyPart('status:p1/a b'), 'status-p1-a-b');
  const map = new Map();
  const db = {
    async get(k) { return map.has(k) ? map.get(k) : null; },
    set(k, v) { map.set(k, v); },
    delete(k) { map.delete(k); },
    async listKeys() { return [...map.keys()]; },
  };
  const a = new HotboxDataSource(db, 'notes');
  const b = new HotboxDataSource(db, 'users');
  await a.save({ id: 'n:1', title: 'A' });
  await b.save({ id: 'n:1', title: 'B' });
  assert.equal((await a.get('n:1')).title, 'A');
  assert.equal((await b.get('n:1')).title, 'B');
  assert.equal(map.has('hs_notes_n-1'), true);
  assert.equal((await a.list()).rows.length, 1);
  await assert.rejects(() => a.save({ id: 'big', title: 'x'.repeat(70000) }), /超过平台上限/);
  assert.equal(typeof a.transaction, 'undefined', 'KV 不支持事务，不得伪造');
  assert.throws(() => getHotboxDatabase('x'), /热铁盒 Database 全局不存在/);
});

test('local 适配器：无 indexedDB 时明确报错；注入后端时可完整读写', async () => {
  const prev = globalThis.indexedDB;
  delete globalThis.indexedDB;
  try {
    assert.throws(() => createIndexedDbBackend({ dbName: 'd', store: 's' }), /没有 indexedDB/);
    assert.throws(() => new LocalDataSource({ dbName: 'd', store: 's' }), /没有 indexedDB/);
  } finally {
    if (prev !== undefined) globalThis.indexedDB = prev;
  }
  const map = new Map();
  const backend = {
    async get(id) { return map.has(id) ? structuredClone(map.get(id)) : null; },
    async getAll() { return [...map.values()].map((v) => structuredClone(v)); },
    async put(e) { map.set(e.id, structuredClone(e)); },
    async delete(id) { map.delete(id); },
  };
  const ds = new LocalDataSource({ backend, versioned: true, fields: ['id', 'title'] });
  const row = { id: 'l1', title: '离线' };
  await ds.save(row);
  assert.equal(row.version, 1);
  row.title = '改外部对象';
  assert.equal((await ds.get('l1')).title, '离线', '外部修改不得污染存储');
  assert.equal(typeof ds.transaction, 'undefined');
});

test('memory 适配器：读写隔离 + 事务排队与回滚', async () => {
  const ds = createMemoryDataSource({ versioned: true, fields: ['id', 'title'] });
  const row = { id: 'm1', title: '原始' };
  await ds.save(row);
  row.title = '外部改动';
  assert.equal((await ds.get('m1')).title, '原始');
  const got = await ds.get('m1');
  got.title = '又被外部改';
  assert.equal((await ds.get('m1')).title, '原始');

  const order = [];
  const tx1 = ds.transaction(async (tx) => {
    order.push('tx1-start');
    await tx.save({ id: 'm2', title: 'two' });
    await new Promise((r) => setTimeout(r, 5));
    order.push('tx1-end');
  });
  const tx2 = ds.transaction(async (tx) => {
    order.push('tx2-start');
    await tx.save({ id: 'm3', title: 'three' });
  });
  await Promise.all([tx1, tx2]);
  assert.deepEqual(order, ['tx1-start', 'tx1-end', 'tx2-start'], '事务串行执行');
  assert.equal((await ds.get('m3')).title, 'three');
  await assert.rejects(() => ds.transaction(async (tx) => {
    await tx.save({ id: 'm4', title: 'four' });
    throw new Error('x');
  }), /x/);
  assert.equal(await ds.get('m4'), null);
});

test('内存适配器默认无 fields：不启用白名单但查询口径仍生效', async () => {
  const ds = new MemoryDataSource();
  await ds.save({ id: 'a', n: 1 });
  await ds.save({ id: 'b', n: 2 });
  const result = await ds.select({ filters: [{ field: 'n', op: 'gt', value: 1 }] });
  assert.deepEqual(result.rows.map((r) => r.id), ['b']);
  assert.equal(ds.fields, undefined);
});
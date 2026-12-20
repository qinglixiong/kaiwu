/**
 * 每套 E04 持久化适配器对同一份 DataSource 契约的验收（memory / sqlite / turso / postgres / kv / local / remote / sql 通用 + 关系映射）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  HotboxDataSource,
  HttpDataSource,
  JsonSqlDataSource,
  LocalDataSource,
  MemoryDataSource,
  PostgresDataSource,
  SqliteDataSource,
  TursoDataSource,
  createResourceWireHandler,
  createSqliteStore,
} from '../src/index.mjs';
import { RelationalSqlDataSource, defineTable } from '../../E02_orm/src/index.mjs';
import { dataSourceContract, FIELDS } from './contract-suite.mjs';

const clone = (v) => structuredClone(v);

// ---------- 关系表声明（按 versioned 决定是否含 version 列） ----------
function notesSchema(versioned) {
  const columns = [
    { field: 'title', col: 'title', type: 'TEXT', filter: true },
    { field: 'done', col: 'done', type: 'INTEGER', filter: true, notNull: true, default: 0 },
    { field: 'priority', col: 'priority', type: 'INTEGER', filter: true },
    { field: 'bucket', col: 'bucket', type: 'TEXT', filter: true },
    { field: 'score', col: 'score', type: 'INTEGER', filter: true },
    { field: 'category', col: 'category', type: 'TEXT', filter: true },
    { field: 'tags', col: 'tags', type: 'TEXT', json: true },
  ];
  if (versioned) columns.push({ field: 'version', col: 'version', type: 'INTEGER' });
  return defineTable({
    collection: 'notes',
    schema: {
      table: 'notes',
      columns,
      ddl: ['CREATE INDEX IF NOT EXISTS idx_notes_bucket ON notes (bucket)'],
    },
  });
}

function relationalFor(sql, versioned) {
  return new RelationalSqlDataSource({
    sql,
    schema: notesSchema(versioned).schema,
    boolFields: ['done'],
    intFields: ['priority', 'score'],
    jsonFields: ['tags'],
  });
}

// ---------- 假件 ----------
class FakeHotbox {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.has(key) ? this.map.get(key) : null; }
  set(key, value) { this.map.set(key, value); }
  delete(key) { this.map.delete(key); }
  async listKeys() { return [...this.map.keys()]; }
  async getMany(keys) { return new Map(keys.map((k) => [k, this.map.get(k) ?? null])); }
}

function createFakeLocalBackend() {
  const map = new Map();
  return {
    async get(id) { return map.has(id) ? clone(map.get(id)) : null; },
    async getAll() { return [...map.values()].map(clone); },
    async put(entity) { map.set(entity.id, clone(entity)); },
    async delete(id) { map.delete(id); },
  };
}

function toHranaArg(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value: String(value) };
  }
  if (value instanceof Uint8Array) return { type: 'blob', value: Buffer.from(value).toString('base64') };
  return { type: 'text', value: String(value) };
}

function fromHranaArg(arg) {
  switch (arg?.type) {
    case 'null': return null;
    case 'integer': return Number.parseInt(arg.value, 10);
    case 'float': return Number.parseFloat(arg.value);
    case 'blob': return new Uint8Array(Buffer.from(arg.value, 'base64'));
    default: return arg?.value ?? null;
  }
}

function toHranaCell(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value: String(value) };
  }
  if (value instanceof Uint8Array) return { type: 'blob', value: Buffer.from(value).toString('base64') };
  return { type: 'text', value: String(value) };
}

/** 用真 SQLite 模拟 Turso Hrana v2 服务端：验证协议编码/批处理/baton 事务 + 真 SQL 语义。 */
function createHranaStub() {
  const db = new DatabaseSync(':memory:');
  let seq = 0;
  const fetchImpl = async (_url, init) => {
    const payload = JSON.parse(init.body);
    const results = [];
    for (const req of payload.requests) {
      if (req.type === 'close') { results.push({ type: 'close' }); continue; }
      if (req.type !== 'execute') { results.push({ type: 'error', error: { message: `unsupported ${req.type}` } }); continue; }
      try {
        const args = (req.stmt.args ?? []).map(fromHranaArg);
        const text = req.stmt.sql;
        const db2 = db;
        const stmt = db2.prepare(text);
        const upper = text.trim().slice(0, 6).toUpperCase();
        if (upper === 'SELECT' || upper === 'PRAGMA' || /\bRETURNING\b/i.test(text)) {
          const rows = stmt.all(...args);
          const cols = rows.length ? Object.keys(rows[0]).map((name) => ({ name })) : [];
          results.push({
            type: 'ok',
            response: { type: 'execute', result: { cols, rows: rows.map((r) => cols.map((c) => toHranaCell(r[c.name]))) } },
          });
        } else {
          stmt.run(...args);
          results.push({ type: 'ok', response: { type: 'execute', result: { cols: [], rows: [] } } });
        }
      } catch (error) {
        results.push({ type: 'error', error: { message: error.message } });
      }
    }
    return new Response(JSON.stringify({
      baton: `b${++seq}`,
      base_url: 'https://stub.turso.io',
      results,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetchImpl, close: () => db.close() };
}

/** 用真 SQLite 模拟 Postgres 驱动注入的 query(text, $n params)。 */
function createPgQueryStub() {
  const store = createSqliteStore();
  return async (text, params = []) => {
    const order = [];
    const sqliteText = text.replace(/\$(\d+)/g, (_m, n) => {
      order.push(Number(n));
      return '?';
    });
    const ordered = order.length ? order.map((i) => params[i - 1]) : params;
    return store.exec(sqliteText, ordered);
  };
}

const ADAPTERS = [
  {
    name: 'memory',
    options: { versionedCapable: true, transaction: true, queryEngine: 'memory' },
    make: ({ versioned } = {}) => new MemoryDataSource({ versioned, fields: FIELDS }),
  },
  {
    name: 'sqlite（JSON 行，SqlStore 底层）',
    options: { versionedCapable: true, transaction: true, queryEngine: 'memory' },
    make: ({ versioned } = {}) => new SqliteDataSource({ file: ':memory:', table: 'notes', versioned, fields: FIELDS }),
  },
  {
    name: 'sql 通用（JsonSqlDataSource 注入 query）',
    options: { versionedCapable: true, transaction: false, queryEngine: 'memory' },
    make: ({ versioned } = {}) => {
      const query = createPgQueryStub();
      return new JsonSqlDataSource({ query, table: 'notes', versioned, fields: FIELDS });
    },
  },
  {
    name: 'postgres（注入 query，$n 占位）',
    options: { versionedCapable: true, transaction: false, queryEngine: 'memory' },
    make: ({ versioned } = {}) => new PostgresDataSource({ query: createPgQueryStub(), table: 'notes', versioned, fields: FIELDS }),
  },
  {
    name: 'turso（Hrana v2 HTTP + baton 事务）',
    options: { versionedCapable: true, transaction: true, queryEngine: 'memory' },
    make: ({ versioned } = {}) => {
      const stub = createHranaStub();
      return new TursoDataSource({
        url: 'libsql://stub.turso.io',
        token: 'test-token',
        table: 'notes',
        versioned,
        fields: FIELDS,
        fetch: stub.fetchImpl,
      });
    },
  },
  {
    name: 'kv（热铁盒 KV）',
    options: { versionedCapable: true, transaction: false, queryEngine: 'memory' },
    make: ({ versioned } = {}) => new HotboxDataSource(new FakeHotbox(), 'notes', { versioned, fields: FIELDS }),
  },
  {
    name: 'local（IndexedDB 后端注入）',
    options: { versionedCapable: true, transaction: false, queryEngine: 'memory' },
    make: ({ versioned } = {}) => new LocalDataSource({ backend: createFakeLocalBackend(), versioned, fields: FIELDS }),
  },
  {
    name: 'remote（B07 wire + relational sqlite 后端）',
    options: { versionedCapable: false, transaction: false, queryEngine: 'sql' },
    make: async () => {
      const source = relationalFor(createSqliteStore(), false);
      await source.ensureSchema();
      const handler = createResourceWireHandler({ notes: source });
      return new HttpDataSource({
        baseUrl: 'http://wire.test',
        resource: 'notes',
        fetchImpl: handler,
        fields: FIELDS,
      });
    },
  },
  {
    name: 'sqlite 关系映射（RelationalSqlDataSource，SQL 下推）',
    options: { versionedCapable: true, transaction: true, queryEngine: 'sql' },
    make: ({ versioned } = {}) => relationalFor(createSqliteStore(), versioned),
  },
];

for (const adapter of ADAPTERS) {
  test(`DataSource 契约 · ${adapter.name}`, async () => {
    await dataSourceContract({ label: adapter.name, ...adapter.options, make: adapter.make });
  });
}

test('sql 通用适配器：未注 sql/query 时明确报错', () => {
  assert.throws(() => new JsonSqlDataSource({ table: 'notes' }), /需要注入 sql/);
});

test('http remote：错误文案透传 + expectVersion 明确拒绝', async () => {
  const source = relationalFor(createSqliteStore(), false);
  await source.ensureSchema();
  const handler = createResourceWireHandler({ notes: source });
  const remote = new HttpDataSource({ baseUrl: 'http://wire.test', resource: 'notes', fetchImpl: handler });
  await assert.rejects(() => remote.select({ filters: [{ field: 'nope', op: 'eq', value: 1 }] }), /字段不支持查询/);
  await assert.rejects(
    () => remote.save({ id: 'x', title: 'x' }, { expectVersion: 1 }),
    /remote 适配器不支持 expectVersion/,
  );
  assert.equal(await remote.get('missing'), null);
  await assert.rejects(
    () => new HttpDataSource({ baseUrl: 'http://wire.test', resource: 'unknown', fetchImpl: handler }).list(),
    /not_found/,
  );
});
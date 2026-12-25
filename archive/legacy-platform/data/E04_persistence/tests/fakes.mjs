/**
 * E04 持久化引擎层 · 测试替身（只住 tests/support，不参与 src）
 *  - createFakeIndexedDB：浏览器 IndexedDB 最小子集（open/objectStoreNames/createObjectStore/transaction/{get,getAll,put,delete}）
 *  - createFakeHranaServer：Hrana v2 pipeline + baton 协议替身，底层用 node:sqlite 真执行
 *  - createFakePostgresQuery：Postgres 方言查询替身（$n → ? 后交给 SQLite 执行，验证方言 SQL 与参数顺序）
 *  - createFakeRemoteFetch：B07 remote-wire 服务端替身（REST + query/grouped/keys/aggregate，409/400 错误形状）
 *  - createFakeHotboxDb：热铁盒 Database 形状替身（可关掉 getMany 测分批回退）
 */
import { createRequire } from 'node:module';
import { createSqliteStore } from '../src/sqlite.mjs';
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
} from '#d04';
import { ConflictError } from '#d06';

const require = createRequire(import.meta.url);

// ---------------- IndexedDB 替身 ----------------

export function createFakeIndexedDB() {
  const databases = new Map();
  return {
    open(name) {
      const request = {};
      queueMicrotask(() => {
        let state = databases.get(name);
        const fresh = !state;
        if (fresh) {
          state = { stores: new Map() };
          databases.set(name, state);
        }
        const db = {
          objectStoreNames: { contains: (storeName) => state.stores.has(storeName) },
          createObjectStore(storeName) {
            if (!state.stores.has(storeName)) state.stores.set(storeName, new Map());
            return {};
          },
          close() {},
          transaction(storeName, mode = 'readonly') {
            const map = state.stores.get(storeName);
            if (!map) throw new Error(`IndexedDB 对象仓库不存在：${storeName}`);
            const ops = [];
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            const queueOp = (fn) => {
              const req = { result: undefined, error: null, onsuccess: null, onerror: null };
              ops.push(() => {
                try {
                  req.result = fn();
                  queueMicrotask(() => req.onsuccess?.());
                } catch (error) {
                  req.error = error;
                  queueMicrotask(() => req.onerror?.());
                  tx.error = error;
                  tx.onerror?.();
                }
              });
              return req;
            };
            tx.objectStore = () => ({
              getAll: () => queueOp(() => [...map.values()].map((value) => structuredClone(value))),
              get: (id) => queueOp(() => (map.has(id) ? structuredClone(map.get(id)) : undefined)),
              put: (value) => {
                if (mode !== 'readwrite') throw new Error('只读事务不能写入');
                return queueOp(() => { map.set(value.id, structuredClone(value)); return value.id; });
              },
              delete: (id) => {
                if (mode !== 'readwrite') throw new Error('只读事务不能删除');
                return queueOp(() => { map.delete(id); });
              },
            });
            // 稍后统一冲刷，保证对象仓库上的同步调用先完成（put/get 都在本轮同步注册）
            setTimeout(() => {
              for (const op of ops) op();
              setTimeout(() => { if (!tx.error) tx.oncomplete?.(); }, 0);
            }, 0);
            return tx;
          },
        };
        request.result = db;
        if (fresh) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

// ---------------- Hrana v2 替身（底层 node:sqlite） ----------------

function hranaArgToValue(arg) {
  switch (arg?.type) {
    case 'null': return null;
    case 'integer': return Number.parseInt(arg.value, 10);
    case 'float': return Number.parseFloat(arg.value);
    case 'blob': return new Uint8Array(Buffer.from(arg.value ?? '', 'base64'));
    default: return arg?.value ?? null;
  }
}

function jsValueToCell(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { type: 'integer', value: String(value) } : { type: 'float', value: String(value) };
  }
  if (typeof value === 'string') return { type: 'text', value };
  if (value instanceof Uint8Array) return { type: 'blob', value: Buffer.from(value).toString('base64') };
  return { type: 'text', value: JSON.stringify(value) };
}

function isRowReturning(sqlText) {
  return /^(SELECT|PRAGMA|WITH)\b/i.test(sqlText) || /\bRETURNING\b/i.test(sqlText);
}

export function createFakeHranaServer({ token = 'test-token' } = {}) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const batons = new Set();
  let seq = 0;
  const seen = [];

  const handleRequest = (req) => {
    if (req?.type === 'close') return { type: 'close' };
    if (req?.type !== 'execute') return { type: 'error', error: { code: 'PROTOCOL', message: `未知请求类型 ${req?.type}` } };
    try {
      const stmt = db.prepare(req.stmt.sql);
      const params = (req.stmt.args ?? []).map(hranaArgToValue);
      if (req.stmt.want_rows && isRowReturning(req.stmt.sql)) {
        const rows = stmt.all(...params);
        const names = rows.length ? Object.keys(rows[0]) : [];
        return {
          type: 'ok',
          response: {
            type: 'execute',
            result: {
              cols: names.map((name) => ({ name })),
              rows: rows.map((row) => names.map((name) => jsValueToCell(row[name]))),
              rows_read: rows.length,
              rows_written: 0,
            },
          },
        };
      }
      stmt.run(...params);
      return { type: 'ok', response: { type: 'execute', result: { cols: [], rows: [], rows_read: 0, rows_written: 1 } } };
    } catch (error) {
      return { type: 'error', error: { code: 'SQLITE_ERROR', message: String(error?.message ?? error) } };
    }
  };

  const fetchImpl = async (url, init = {}) => {
    const auth = init.headers?.authorization;
    if (auth !== `Bearer ${token}`) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    const body = JSON.parse(init.body ?? '{}');
    const requests = body.requests ?? [];
    const hasClose = requests.some((r) => r.type === 'close');
    let baton = body.baton ?? null;
    if (baton === null) {
      baton = `b${++seq}`;
      batons.add(baton);
    } else if (!batons.has(baton)) {
      return new Response(JSON.stringify({ error: 'unknown baton' }), { status: 400 });
    }
    seen.push({ url, bath: body.baton ?? null, requests });
    const results = requests.map(handleRequest);
    if (hasClose) batons.delete(baton);
    const payload = { results, base_url: 'https://fake-turso.test' };
    if (!hasClose) payload.baton = baton;
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  fetchImpl.seen = seen;
  fetchImpl.close = () => db.close();
  return fetchImpl;
}

// ---------------- Postgres 方言替身 ----------------

export function createFakePostgresQuery() {
  const sqlite = createSqliteStore();
  let count = 0;
  const query = async (text, params = []) => {
    count += 1;
    const converted = text.replace(/\$(\d+)/g, () => '?');
    return sqlite.exec(converted, params);
  };
  return { query, close: () => sqlite.close(), calls: () => count };
}

// ---------------- B07 remote-wire 服务端替身 ----------------

export function createFakeRemoteFetch(serverSource, { resource = 'notes' } = {}) {
  const calls = [];
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const empty = (status) => new Response(null, { status });

  const fetchImpl = async (url, init = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    const u = new URL(url);
    const segments = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
    let body;
    if (init.body !== undefined && init.body !== null) {
      try { body = JSON.parse(init.body); } catch { body = init.body; }
    }
    calls.push({ method, pathname: u.pathname, search: u.search, headers: init.headers ?? {}, body });
    try {
      if (segments[0] !== resource) return json(404, { error: 'resource not found' });
      if (method === 'GET' && segments.length === 1) {
        const query = {};
        for (const [k, v] of u.searchParams) {
          if (k === 'limit' || k === 'offset') query[k] = Number(v);
          else if (k === 'cursor') query.cursor = v;
          else if (k === 'orderBy') query.orderBy = { ...(query.orderBy ?? {}), field: v };
          else if (k === 'direction') query.orderBy = { ...(query.orderBy ?? {}), direction: v };
          else if (k === 'where') query.where = JSON.parse(v);
        }
        return json(200, await serverSource.list(query));
      }
      if (method === 'GET' && segments.length === 2) {
        const row = await serverSource.get(decodeURIComponent(segments[1]));
        return row ? json(200, row) : json(404, { error: 'not found' });
      }
      if (method === 'DELETE' && segments.length === 2) {
        await serverSource.remove(decodeURIComponent(segments[1]));
        return empty(204);
      }
      if (method === 'PUT' && segments.length === 2) {
        const entity = JSON.parse(init.body ?? '{}');
        const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
        const options = headers['if-match'] !== undefined ? { expectVersion: Number(headers['if-match']) } : {};
        await serverSource.save(entity, options);
        return empty(204);
      }
      if (method === 'POST' && segments.length === 2) {
        const action = segments[1];
        const body = JSON.parse(init.body ?? '{}');
        if (action === 'query') return json(200, await querySource(serverSource, body));
        if (action === 'grouped') return json(200, await groupedQuerySource(serverSource, body));
        if (action === 'keys') return json(200, await queryKeysSource(serverSource, body));
        if (action === 'aggregate') return json(200, await aggregateSource(serverSource, body));
        return json(404, { error: 'unknown action' });
      }
      return json(404, { error: 'unknown route' });
    } catch (error) {
      if (error instanceof ConflictError) return json(409, { error: error.message, version: error.actual });
      if (error && error.name === 'QueryError') return json(400, { error: error.message });
      return json(500, { error: String(error?.message ?? error) });
    }
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

// ---------------- 热铁盒 Database 替身 ----------------

export function createFakeHotboxDb({ withGetMany = true } = {}) {
  const map = new Map();
  const db = {
    async get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    set(key, value) {
      map.set(key, String(value));
    },
    delete(key) {
      map.delete(key);
    },
    async listKeys() {
      return [...map.keys()];
    },
  };
  if (withGetMany) {
    db.getMany = async (keys) => new Map(keys.map((key) => [key, map.has(key) ? map.get(key) : null]));
  }
  return db;
}

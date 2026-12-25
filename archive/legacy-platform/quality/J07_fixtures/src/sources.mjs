/**
 * J07 测试夹具 · DataSource 假实现工厂（memory / kv / remote / sql 四种适配器形状）。
 * 契约：contracts/D08_port/contracts/data-source.md（get / list / save / remove，可选事务与下推）。
 * 工厂复用 E04 生产适配器接入测试假后端：内存与 KV 走本地假库，remote 走注入的 fetch 替身，
 * sql 走 node:sqlite 内存库；种子行由工厂显式播种，保证用例起点确定。
 * 仅测试使用；业务运行时不得依赖本层。
 */
import {
  createMemoryDataSource,
  createKvDataSource,
  createHttpDataSource,
  createSqliteStore,
  createSqlDataSource,
} from '#e04';
import { ensureSchema } from '#e08';

import { createInMemoryKvDb } from './kv-db.mjs';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

/**
 * 内存适配器假源（全环境可用，含串行事务快照回滚）。
 * @param {{rows?: object[], versioned?: boolean, table?: object, fields?: readonly string[]}} [options]
 * @returns {Promise<import('#e04').DataSource>}
 */
export async function createMemoryFixtureSource({ rows = [], versioned, table, fields } = {}) {
  const source = createMemoryDataSource({ versioned, table });
  if (fields && !table) source.fields = Object.freeze([...fields]);
  for (const row of rows) await source.save(clone(row));
  return source;
}

/**
 * KV 适配器假源（云函数/热铁盒 Database 形状；无服务端索引，下推由内核等价求值）。
 * @param {{collection: string, table?: object, rows?: object[], db?: object}} options
 * @returns {Promise<import('#e04').DataSource>}
 */
export async function createKvFixtureSource({ collection, table, rows = [], db } = {}) {
  if (!collection) throw new TypeError('createKvFixtureSource 需要 collection 名');
  const source = createKvDataSource({ db: db ?? createInMemoryKvDb(), collection, table });
  for (const row of rows) await source.save(clone(row));
  return source;
}

/**
 * HTTP 远端适配器假源（B07 remote-wire；后端由 fetchImpl 替身提供，不连真实网络）。
 * @param {{baseUrl: string, resource: string, fetchImpl?: typeof fetch}} options
 * @returns {import('#e04').DataSource}
 */
export function createRemoteFixtureSource({ baseUrl, resource, fetchImpl } = {}) {
  return createHttpDataSource({ baseUrl, resource, fetchImpl });
}

/**
 * SQL 适配器假源（node:sqlite :memory: 库；表结构由 E02 defineTable 声明，E08 ensureSchema 建表）。
 * @param {{table: object, rows?: object[], store?: object}} options
 * @returns {Promise<{source: import('#e04').DataSource, close: () => void}>}
 */
export async function createSqlFixtureSource({ table, rows = [], store } = {}) {
  if (!table) throw new TypeError('createSqlFixtureSource 需要 E02 defineTable 产出的 table');
  const sqlStore = store ?? createSqliteStore({ file: ':memory:' });
  await ensureSchema(sqlStore, [table]);
  const source = createSqlDataSource({ sql: sqlStore, table });
  for (const row of rows) await source.save(clone(row));
  return { source, close: () => sqlStore.close?.() };
}

/**
 * E04 持久化引擎层 · 关系型 DataSource（任何满足 SqlStore 形状的执行器之上）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 契约：D_domain/D08_port/contracts/data-source.md；SqlStore 形状见 B_edge/B07_contract/contracts/server.md
 * 依赖：E02 表声明/映射/SQL 编译（唯一源）、D04 query-kernel（游标/上限）、D06 乐观并发（版本与 409）
 * 迁移源：foundation/kernel/domain/relational.ts（RelationalSqlDataSource）
 *
 * 能力：get/list/save/remove + select/selectGrouped/selectKeys/aggregate（engine='sql'）+ transaction（若底层 SqlStore 提供）。
 * 版本语义：表声明 version 列才生效；比较写 WHERE id=? AND version=? RETURNING；不匹配 409。
 */
import {
  compileAggregateSelect,
  compileGroupedSelect,
  compileKeySelect,
  compileQuerySelect,
  createMapper,
  hasVersionColumn,
} from '../../E02_orm/src/index.mjs';
import {
  ConflictError,
  assertVersion,
  initialVersion,
  nextVersion,
} from '../../../D_domain/D06_invariant/src/optimistic-concurrency.mjs';
import { clampLimit, decodeCursor, encodeCursor, metricName } from '../../../D_domain/D04_value_object/src/query-kernel.mjs';
import { runList } from './list.mjs';
import { assertWritableEntity } from './versioning.mjs';

function metricNamesOf(spec) {
  return (spec.metrics ?? []).map((m) => metricName(m));
}

function decodeMetricValue(metric, raw, mapper) {
  if (raw === null || raw === undefined) return null;
  switch (metric.kind) {
    case 'count':
    case 'countDistinct':
    case 'sum':
    case 'avg':
      return Number(raw);
    case 'min':
    case 'max': {
      const value = metric.field ? mapper.decode(metric.field, raw) : raw;
      return value === undefined ? null : value;
    }
    default:
      return raw;
  }
}

function decodeMetrics(metrics, metricNames, rawRow, mapper) {
  const out = {};
  for (let i = 0; i < metrics.length; i += 1) out[metricNames[i]] = decodeMetricValue(metrics[i], rawRow[metricNames[i]], mapper);
  return out;
}

/**
 * @param {object} params
 * @param {{ exec: (sql: string, params?: unknown[]) => Promise<object[]>, transaction?: Function, dialect?: 'sqlite'|'postgres' }} params.sql
 * @param {object} params.table defineTable 产出的表声明
 */
export function createSqlDataSource({ sql, table, dialect: dialectOption } = {}) {
  if (!sql || typeof sql.exec !== 'function') throw new TypeError('createSqlDataSource 需要 sql.exec(text, params)');
  if (!table || !table.schema) throw new TypeError('createSqlDataSource 需要 E02 defineTable 产出的表声明');
  if ((table.schema.primaryKey ?? 'id') !== 'id') throw new TypeError('SQL DataSource 需要主键列为 id（自定义主键的表请用 SqlStore 手写）');
  const mapper = createMapper(table);
  const schema = table.schema;
  const tableName = schema.table;
  const dialect = dialectOption ?? sql.dialect ?? 'sqlite';
  const versioned = hasVersionColumn(table);
  const dataColumns = schema.columns.filter((c) => c.field !== 'id' && c.field !== 'version').map((c) => c.col);
  const selectableFields = mapper.fields;

  function txSource(txSql) {
    return createSqlDataSource({ sql: txSql, table, dialect });
  }

  const source = {
    fields: selectableFields,

    async get(id) {
      const rows = await sql.exec(`SELECT * FROM ${tableName} WHERE id = ?`, [id]);
      return rows.length ? mapper.fromRow(rows[0]) : null;
    },

    async list(query) {
      const rows = await sql.exec(`SELECT * FROM ${tableName}`, []);
      const entities = rows.map((row) => mapper.fromRow(row)).filter(Boolean);
      return runList(entities, query);
    },

    async save(entity, saveOptions = {}) {
      assertWritableEntity(entity);
      const row = mapper.toRow(entity);
      const values = dataColumns.map((col) => row[col] ?? null);

      if (!versioned) {
        const cols = ['id', ...dataColumns];
        const marks = cols.map(() => '?').join(', ');
        const updates = dataColumns.map((col) => `${col} = excluded.${col}`).join(', ');
        const conflict = dataColumns.length ? `ON CONFLICT (id) DO UPDATE SET ${updates}` : 'ON CONFLICT (id) DO NOTHING';
        await sql.exec(`INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${marks}) ${conflict}`, [entity.id, ...values]);
        return;
      }

      const assignments = dataColumns.map((col) => `${col} = ?`).join(', ');
      const prefix = assignments ? `${assignments}, ` : '';

      if (saveOptions?.expectVersion !== undefined) {
        const expected = saveOptions.expectVersion;
        if (!Number.isInteger(expected) || expected < 1) throw new ConflictError(`期望版本不合法：${String(expected)}`, expected, null);
        const bumped = nextVersion(expected);
        const updated = await sql.exec(
          `UPDATE ${tableName} SET ${prefix}version = ? WHERE id = ? AND version = ? RETURNING version`,
          [...values, bumped, entity.id, expected],
        );
        if (updated.length) {
          entity.version = bumped;
          return;
        }
        const existing = await sql.exec(`SELECT version FROM ${tableName} WHERE id = ?`, [entity.id]);
        if (!existing.length) throw new ConflictError(`记录不存在，无法按期望版本 ${expected} 比较写`, expected, null);
        const actual = Number(existing[0].version);
        assertVersion(actual, expected);
        // 理论上 assertVersion 已抛错；保留兜底避免静默覆盖
        throw new ConflictError(`记录已被其他写入更新（期望版本 ${expected}，当前 ${actual}），请重读后再改`, expected, actual);
      }

      // 普通 save：库内自增，不信任实体带来的旧版本
      const updated = await sql.exec(
        `UPDATE ${tableName} SET ${prefix}version = version + 1 WHERE id = ? RETURNING version`,
        [...values, entity.id],
      );
      if (updated.length) {
        entity.version = Number(updated[0].version);
        return;
      }
      const initial = initialVersion();
      const cols = ['id', ...dataColumns, 'version'];
      const marks = cols.map(() => '?').join(', ');
      await sql.exec(
        `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${marks}) ON CONFLICT (id) DO UPDATE SET ${[...dataColumns.map((col) => `${col} = excluded.${col}`), 'version = excluded.version'].join(', ')}`,
        [entity.id, ...values, initial],
      );
      entity.version = initial;
    },

    async remove(id) {
      await sql.exec(`DELETE FROM ${tableName} WHERE id = ?`, [id]);
    },

    async select(spec = {}) {
      const compiled = compileQuerySelect(tableName, spec, mapper.resolve, { dialect });
      const limit = clampLimit(spec.limit);
      const raw = await sql.exec(compiled.sql, compiled.params);
      const entities = raw.map((row) => mapper.fromRow(row)).filter(Boolean);
      const hasMore = entities.length > limit;
      const page = entities.slice(0, limit);
      const last = page[page.length - 1];
      const nextCursor = hasMore && last ? encodeCursor(compiled.sorts.map((s) => last[s.field] ?? null)) : undefined;
      return { rows: page, nextCursor, engine: 'sql' };
    },

    async aggregate(spec) {
      const compiled = compileAggregateSelect(tableName, spec, mapper.resolve, { dialect });
      const raw = await sql.exec(compiled.sql, compiled.params);
      const names = metricNamesOf(spec);
      return raw.map((row) => {
        const keys = {};
        for (const field of spec.groupBy ?? []) {
          const col = mapper.columnOf(field);
          const value = mapper.decode(field, row[col]);
          keys[field] = value === undefined ? null : value;
        }
        return { keys, metrics: decodeMetrics(spec.metrics, names, row, mapper) };
      });
    },

    async selectGrouped(spec) {
      const compiled = compileGroupedSelect(tableName, spec, mapper.resolve, { dialect });
      const raw = await sql.exec(compiled.sql, compiled.params);
      const hasMore = raw.length > compiled.limit;
      const pageRaw = raw.slice(0, compiled.limit);
      const decoded = pageRaw.map((row) => {
        const keys = {};
        for (let i = 0; i < compiled.groupFields.length; i += 1) {
          const field = compiled.groupFields[i];
          const value = mapper.decode(field, row[compiled.groupCols[i]]);
          keys[field] = value === undefined ? null : value;
        }
        return { keys, metrics: decodeMetrics(spec.metrics ?? [], compiled.metricNames, row, mapper), rawCount: Number(row.__hs_count ?? 0) };
      });

      let buckets = new Map();
      if (decoded.length) {
        const rowsQuery = compiled.rowsSqlFor(decoded.map((g) => g.keys));
        const rowsRaw = await sql.exec(rowsQuery.sql, rowsQuery.params);
        const entities = rowsRaw.map((row) => mapper.fromRow(row)).filter(Boolean);
        for (const entity of entities) {
          const key = JSON.stringify(compiled.groupFields.map((field) => entity[field] ?? null));
          const bucket = buckets.get(key);
          if (bucket) bucket.push(entity);
          else buckets.set(key, [entity]);
        }
      }
      const groups = decoded.map((g) => {
        const key = JSON.stringify(compiled.groupFields.map((field) => g.keys[field] ?? null));
        const rows = buckets.get(key) ?? [];
        return { keys: g.keys, count: rows.length, metrics: g.metrics, rows };
      });
      const last = decoded[decoded.length - 1];
      const nextCursor = hasMore && last ? encodeCursor(compiled.groupFields.map((field) => last.keys[field] ?? null)) : undefined;
      return { groups, nextCursor, engine: 'sql' };
    },

    async selectKeys(spec = {}) {
      const compiled = compileKeySelect(tableName, spec, mapper.resolve, { dialect });
      const limit = clampLimit(spec.limit);
      const raw = await sql.exec(compiled.sql, compiled.params);
      const ids = raw.map((row) => String(row.__hs_id));
      const hasMore = ids.length > limit;
      const page = ids.slice(0, limit);
      const nextCursor = hasMore && page.length ? encodeCursor([page[page.length - 1]]) : undefined;
      return { ids: page, nextCursor, engine: 'sql' };
    },
  };

  if (typeof sql.transaction === 'function') {
    source.transaction = async (work) => {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(source)');
      return sql.transaction((txSql) => work(txSource(txSql)));
    };
  }
  return Object.freeze(source);
}
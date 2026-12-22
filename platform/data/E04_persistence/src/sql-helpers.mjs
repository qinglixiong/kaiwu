/**
 * E04 关系型 DataSource · createSqlDataSource 拆分出的方法实现。
 * 仅被 sql.mjs 使用；每个方法接收装配好的 ctx，行为与原内联方法逐条对齐。
 */
import {
  compileAggregateSelect,
  compileGroupedSelect,
  compileKeySelect,
  compileQuerySelect,
} from '#e02';
import {
  ConflictError,
  assertVersion,
  initialVersion,
  nextVersion,
} from '#d06';
import { clampLimit, decodeCursor, encodeCursor, metricName } from '#d04';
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

async function getSqlSourceGet({ sql, tableName, mapper }, id) {
  const rows = await sql.exec(`SELECT * FROM ${tableName} WHERE id = ?`, [id]);
  return rows.length ? mapper.fromRow(rows[0]) : null;
}

async function listSqlSource({ sql, tableName, mapper }, query) {
  const rows = await sql.exec(`SELECT * FROM ${tableName}`, []);
  const entities = rows.map((row) => mapper.fromRow(row)).filter(Boolean);
  return runList(entities, query);
}

async function saveSqlSource(ctx, entity, saveOptions = {}) {
  const { sql, tableName, mapper, dataColumns, versioned } = ctx;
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
}

async function removeSqlSource({ sql, tableName }, id) {
  await sql.exec(`DELETE FROM ${tableName} WHERE id = ?`, [id]);
}

async function selectSqlSource({ sql, tableName, mapper, dialect }, spec = {}) {
  const compiled = compileQuerySelect(tableName, spec, mapper.resolve, { dialect });
  const limit = clampLimit(spec.limit);
  const raw = await sql.exec(compiled.sql, compiled.params);
  const entities = raw.map((row) => mapper.fromRow(row)).filter(Boolean);
  const hasMore = entities.length > limit;
  const page = entities.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(compiled.sorts.map((s) => last[s.field] ?? null)) : undefined;
  return { rows: page, nextCursor, engine: 'sql' };
}

async function aggregateSqlSource({ sql, tableName, mapper, dialect }, spec) {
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
}

async function selectGroupedSqlSource({ sql, tableName, mapper, dialect }, spec) {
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
}

async function selectKeysSqlSource({ sql, tableName, mapper, dialect }, spec = {}) {
  const compiled = compileKeySelect(tableName, spec, mapper.resolve, { dialect });
  const limit = clampLimit(spec.limit);
  const raw = await sql.exec(compiled.sql, compiled.params);
  const ids = raw.map((row) => String(row.__hs_id));
  const hasMore = ids.length > limit;
  const page = ids.slice(0, limit);
  const nextCursor = hasMore && page.length ? encodeCursor([page[page.length - 1]]) : undefined;
  return { ids: page, nextCursor, engine: 'sql' };
}

/** 装配 source 对象（含可选 transaction）；方法均为薄封装，保持原方法名与参数形状。 */
export function buildSqlSource(ctx) {
  const { sql, selectableFields, txSource } = ctx;
  const source = {
    fields: selectableFields,

    async get(id) {
      return getSqlSourceGet(ctx, id);
    },

    async list(query) {
      return listSqlSource(ctx, query);
    },

    async save(entity, saveOptions = {}) {
      return saveSqlSource(ctx, entity, saveOptions);
    },

    async remove(id) {
      return removeSqlSource(ctx, id);
    },

    async select(spec = {}) {
      return selectSqlSource(ctx, spec);
    },

    async aggregate(spec) {
      return aggregateSqlSource(ctx, spec);
    },

    async selectGrouped(spec) {
      return selectGroupedSqlSource(ctx, spec);
    },

    async selectKeys(spec = {}) {
      return selectKeysSqlSource(ctx, spec);
    },
  };

  if (typeof sql.transaction === 'function') {
    source.transaction = async (work) => {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(source)');
      return sql.transaction((txSql) => work(txSource(txSql)));
    };
  }
  return source;
}

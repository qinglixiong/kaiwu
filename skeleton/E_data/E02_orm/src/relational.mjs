/**
 * 关系型 DataSource 通用实现（E02 查询与 ORM 映射层）：schema 驱动，真列真表真索引。
 *
 * 领域/仓储只认 DataSource 端口；本实现把实体字段按 schema 映射到关系表的列
 * （布尔→INTEGER 0/1、JSON→TEXT、整数→INTEGER），底层 SqlStore 可换 SQLite / Turso / 其它同 SQL 引擎。
 * 查询通过 query-model 编译下推 SQL（engine='sql'）；版本语义走乐观锁比较写。
 */
import { ConflictError, initialVersion, nextVersion } from './consistency.mjs';
import {
  clampLimit,
  compileAggregateSelect,
  compileGroupedSelect,
  compileKeySelect,
  compileListSelect,
  compileQuerySelect,
  encodeCursor,
} from './query-model.mjs';

function safeTable(name) {
  if (typeof name !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`表名不合法：${name}`);
  return name;
}

export function toColName(field) {
  return field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}

/**
 * 项目内单表声明：collection 为 DataSource 集合名；字段名在编译期/运行期均可校验。
 * lifecycle=legacy 只保留给迁移/历史读取，不再接新业务。
 */
export function defineTable(def) {
  safeTable(def.schema.table);
  if (def.collection !== undefined && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(def.collection)) {
    throw new Error(`集合名不合法：${def.collection}`);
  }
  return def;
}

function columnSql(col) {
  return `${col.col} ${col.type}${col.notNull ? ' NOT NULL' : ''}${col.default !== undefined ? ` DEFAULT ${col.default}` : ''}`;
}

/** 由声明生成幂等建表 SQL（不自动删列/改类型；破坏性变更必须走 E08 版本化迁移）。 */
export function tableCreateSql(schema) {
  const table = safeTable(schema.table);
  const pk = schema.primaryKey ?? 'id';
  const pkSpec = schema.columns.find((c) => c.col === pk);
  const cols = [
    pkSpec ? `${columnSql(pkSpec)} PRIMARY KEY` : `${pk} TEXT PRIMARY KEY`,
    ...schema.columns.filter((c) => c.col !== pk).map(columnSql),
  ];
  return `CREATE TABLE IF NOT EXISTS ${table} (${cols.join(', ')})`;
}

/** 给旧表补一列（由 syncTableSchemas 在探测缺列后调用）。 */
export function tableAddColumnSql(table, col) {
  return `ALTER TABLE ${safeTable(table)} ADD COLUMN ${columnSql(col)}`;
}

/**
 * 声明式同步一组表：幂等建表、按 PRAGMA 探测补缺列、补索引（SQLite / Turso 方言）。
 * 只做加法，不删旧列不改列类型；破坏性演进必须走 E08 迁移。
 */
export async function syncTableSchemas(sql, tables) {
  const creates = tables.map((t) => ({ text: tableCreateSql(t.schema) }));
  if (creates.length) await sql.batch(creates);
  for (const table of tables) {
    const { schema } = table;
    const existing = new Set((await sql.exec(`PRAGMA table_info(${schema.table})`)).map((row) => String(row.name ?? row['name'])));
    for (const column of schema.columns) {
      if (existing.has(column.col)) continue;
      await sql.exec(tableAddColumnSql(schema.table, column));
    }
  }
  const indexes = tables.flatMap((t) => (t.schema.ddl ?? []).map((text) => ({ text })));
  if (indexes.length) await sql.batch(indexes);
}

/** 事务边界帮助：有事务走事务，没有就顺序执行（调用方按幂等设计写入）。 */
export async function withTx(sql, work) {
  return sql.transaction ? sql.transaction(work) : work(sql);
}

export class RelationalSqlDataSource {
  /**
   * @param {{ sql: object, schema: object, jsonFields?: string[], boolFields?: string[], intFields?: string[] }} options
   */
  constructor(options) {
    this.sql = options.sql;
    this.schema = options.schema;
    safeTable(options.schema.table);
    this.jsonFields = new Set(options.jsonFields ?? []);
    this.boolFields = new Set(options.boolFields ?? []);
    this.intFields = new Set(options.intFields ?? []);
    this.colByField = new Map(options.schema.columns.map((c) => [c.field, c]));
    this.fields = [...new Set(['id', ...options.schema.columns.map((c) => c.field)])];
    if (options.sql.transaction) {
      this.transaction = (work) => options.sql.transaction((txStore) => work(
        new RelationalSqlDataSource({ ...options, sql: txStore }),
      ));
    }
    this.resolver = (field) => {
      if (field === 'id') return { col: 'id' };
      const spec = this.colByField.get(field);
      if (!spec) return undefined;
      return { col: spec.col, encode: (value) => this.encode(field, value) };
    };
  }

  /** 幂等建表 + 附加 DDL（启动时调用一次）。 */
  async ensureSchema() {
    const statements = [
      { text: tableCreateSql({ ...this.schema, columns: this.schema.columns }) },
      ...(this.schema.ddl ?? []).map((text) => ({ text })),
    ];
    await this.sql.batch(statements);
  }

  encode(field, value) {
    if (value === undefined || value === null) return null;
    if (this.boolFields.has(field)) return value ? 1 : 0;
    if (this.jsonFields.has(field)) return JSON.stringify(value);
    if (this.intFields.has(field)) {
      if (typeof value === 'number') return Math.trunc(value);
      if (value === '') return null;
    }
    return value;
  }

  decode(field, value) {
    if (value === undefined || value === null) return undefined;
    if (this.boolFields.has(field)) return value === 1 || value === true;
    if (this.jsonFields.has(field)) {
      if (typeof value !== 'string') return value;
      try { return JSON.parse(value); } catch { return value; }
    }
    return value;
  }

  toRow(entity) {
    const row = { id: entity.id };
    for (const c of this.schema.columns) row[c.col] = this.encode(c.field, entity[c.field]);
    return row;
  }

  fromRow(row) {
    if (!row || row.id == null) return null;
    const entity = { id: row.id };
    for (const c of this.schema.columns) {
      const v = this.decode(c.field, row[c.col]);
      if (v !== undefined) entity[c.field] = v;
    }
    return entity;
  }

  async get(id) {
    const rows = await this.sql.exec(`SELECT * FROM ${this.schema.table} WHERE id = ?`, [id]);
    return this.fromRow(rows[0]);
  }

  async list(query = {}) {
    const compiled = compileListSelect(this.schema.table, query, this.resolver);
    const raw = await this.sql.exec(compiled.sql, compiled.params);
    let rows = raw.map((r) => this.fromRow(r)).filter((r) => r != null);
    if (compiled.limit == null) {
      const offset = query.offset != null ? Math.max(0, Math.trunc(Number(query.offset))) : 0;
      if (offset) rows = rows.slice(offset);
      return { rows };
    }
    const hasMore = rows.length > compiled.limit;
    const page = hasMore ? rows.slice(0, compiled.limit) : rows;
    const tail = page[page.length - 1];
    const nextCursor = hasMore && tail
      ? encodeCursor(compiled.sorts.map((s) => tail[s.field]))
      : undefined;
    return nextCursor ? { rows: page, nextCursor } : { rows: page };
  }

  async select(spec = {}) {
    const limit = clampLimit(spec.limit);
    const compiled = compileQuerySelect(this.schema.table, { ...spec, limit }, this.resolver);
    const raw = await this.sql.exec(compiled.sql, compiled.params);
    const entities = raw.map((r) => this.fromRow(r)).filter((r) => r != null);
    const hasMore = entities.length > limit;
    const page = hasMore ? entities.slice(0, limit) : entities;
    const tail = page[page.length - 1];
    const nextCursor = hasMore && tail
      ? encodeCursor(compiled.sorts.map((s) => tail[s.field]))
      : undefined;
    return nextCursor ? { rows: page, nextCursor, engine: 'sql' } : { rows: page, engine: 'sql' };
  }

  async selectGrouped(spec) {
    const compiled = compileGroupedSelect(this.schema.table, spec, this.resolver);
    const raw = await this.sql.exec(compiled.sql, compiled.params);
    const hasMore = raw.length > compiled.limit;
    const pageRaw = hasMore ? raw.slice(0, compiled.limit) : raw;
    const keyIndex = (keys) => JSON.stringify(compiled.groupFields.map((field) => {
      const value = keys[field];
      return value === undefined ? null : value;
    }));
    const colOf = (field) => (field === 'id' ? 'id' : (this.colByField.get(field)?.col ?? field));
    const meta = pageRaw.map((row) => {
      const keys = {};
      for (const field of compiled.groupFields) keys[field] = this.decode(field, row[colOf(field)]) ?? null;
      const metrics = {};
      for (const name of compiled.metricNames) {
        const value = row[name];
        metrics[name] = value == null ? null : Number(value);
      }
      return { keys, count: Number(row.__hs_count ?? 0), metrics };
    });
    const buckets = new Map();
    const rowQuery = compiled.rowsSqlFor(meta.map((item) => item.keys));
    if (rowQuery) {
      const rawRows = await this.sql.exec(rowQuery.sql, rowQuery.params);
      for (const rawRow of rawRows) {
        const entity = this.fromRow(rawRow);
        if (!entity) continue;
        const key = keyIndex(entity);
        const bucket = buckets.get(key);
        if (bucket) bucket.push(entity);
        else buckets.set(key, [entity]);
      }
    }
    const groups = meta.map((item) => ({ ...item, rows: buckets.get(keyIndex(item.keys)) ?? [] }));
    const last = groups[groups.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(compiled.groupFields.map((field) => last.keys[field])) : undefined;
    return nextCursor ? { groups, nextCursor, engine: 'sql' } : { groups, engine: 'sql' };
  }

  async selectKeys(spec = {}) {
    const compiled = compileKeySelect(this.schema.table, spec, this.resolver);
    const rows = await this.sql.exec(compiled.sql, compiled.params);
    const limit = clampLimit(spec.limit);
    const hasMore = rows.length > limit;
    const page = (hasMore ? rows.slice(0, limit) : rows).map((row) => String(row.__hs_id));
    const nextCursor = hasMore && page.length > 0 ? encodeCursor([page[page.length - 1]]) : undefined;
    return nextCursor ? { ids: page, nextCursor, engine: 'sql' } : { ids: page, engine: 'sql' };
  }

  async aggregate(spec) {
    const compiled = compileAggregateSelect(this.schema.table, spec, this.resolver);
    const rows = await this.sql.exec(compiled.sql, compiled.params);
    const metricNames = spec.metrics.map((m) => m.as ?? `${m.kind}_${m.field ?? 'all'}`);
    return rows.map((row) => {
      const keys = {};
      for (const field of spec.groupBy ?? []) {
        const col = this.colByField.get(field)?.col ?? field;
        keys[field] = this.decode(field, row[col]) ?? null;
      }
      const metrics = {};
      for (const name of metricNames) {
        const v = row[name];
        metrics[name] = v == null ? null : Number(v);
      }
      return { keys, metrics };
    });
  }

  /**
   * 写入一条：表声明 version 列时启用版本语义；带 expectVersion 走比较写（WHERE version = ?），
   * 不匹配抛 ConflictError（409），绝不静默覆盖。新行落版本 1。
   */
  async save(entity, options) {
    const versioned = this.colByField.has('version');
    const row = this.toRow(entity);
    if (!versioned) {
      await this.upsert(row);
      return;
    }
    const entityVersion = entity;
    if (options?.expectVersion === undefined) {
      const cols = Object.keys(row).filter((c) => c !== 'id' && c !== 'version');
      const assignments = cols.map((c) => `${c} = ?`);
      const updated = await this.sql.exec(
        `UPDATE ${this.schema.table} SET ${[...assignments, 'version = version + 1'].join(', ')} WHERE id = ? RETURNING version`,
        [...cols.map((c) => row[c]), entity.id],
      );
      if (updated.length) {
        entityVersion.version = Number(updated[0].version);
        return;
      }
      row.version = initialVersion();
      entityVersion.version = initialVersion();
      await this.upsert(row);
      return;
    }
    const expected = options.expectVersion;
    const cols = Object.keys(row).filter((c) => c !== 'id' && c !== 'version');
    const assignments = cols.map((c) => `${c} = ?`);
    const params = cols.map((c) => row[c]);
    const bumped = nextVersion(expected);
    const updated = await this.sql.exec(
      `UPDATE ${this.schema.table} SET ${[...assignments, 'version = ?'].join(', ')} WHERE id = ? AND version = ? RETURNING id`,
      [...params, bumped, entity.id, expected],
    );
    if (updated.length) {
      entityVersion.version = bumped;
      return;
    }
    const existing = await this.sql.exec(`SELECT version FROM ${this.schema.table} WHERE id = ?`, [entity.id]);
    if (!existing.length) {
      row.version = initialVersion();
      entityVersion.version = initialVersion();
      await this.upsert(row);
      return;
    }
    throw new ConflictError(
      `记录已被其他写入更新（期望版本 ${expected}，当前 ${existing[0].version}），请重读后再改`,
      expected,
      Number(existing[0].version),
    );
  }

  async upsert(row) {
    const cols = Object.keys(row);
    const placeholders = cols.map(() => '?').join(', ');
    const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`);
    const suffix = updates.length ? ` ON CONFLICT(id) DO UPDATE SET ${updates.join(', ')}` : '';
    await this.sql.exec(
      `INSERT INTO ${this.schema.table} (${cols.join(', ')}) VALUES (${placeholders})${suffix}`,
      cols.map((c) => row[c]),
    );
  }

  async remove(id) {
    await this.sql.exec(`DELETE FROM ${this.schema.table} WHERE id = ?`, [id]);
  }
}

export function createRelationalDataSource(options) {
  return new RelationalSqlDataSource(options);
}
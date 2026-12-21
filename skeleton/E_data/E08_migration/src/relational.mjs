import { compareValues, ConflictError, initialVersion, nextVersion, paginateCursor, paginateOffset, clampLimit, compileAggregateSelect, compileGroupedSelect, compileKeySelect, compileQuerySelect, encodeCursor } from '#d07';
/** 表声明助手：只做类型约束与规范化，不引入任何运行时框架或 IO。 */
export function defineTable(def) {
    safeTable(def.schema.table);
    if (def.collection !== undefined && def.collection !== def.schema.table) {
        // 集合名与表名可以不同（如 ledgerreg → ledger_categories），但都要满足标识符规则
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(def.collection))
            throw new Error(`集合名不合法：${def.collection}`);
    }
    return def;
}
function columnSql(col) {
    return `${col.col} ${col.type}${col.notNull ? ' NOT NULL' : ''}${col.default !== undefined ? ` DEFAULT ${col.default}` : ''}`;
}
/** 由声明生成幂等建表 SQL（不自动删列/改类型；破坏性变更必须走版本化迁移）。 */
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
/** 给旧表补一列（由 ensure 流程在探测缺列后调用）。 */
export function tableAddColumnSql(table, col) {
    return `ALTER TABLE ${safeTable(table)} ADD COLUMN ${columnSql(col)}`;
}
/**
 * 声明式同步一组表：幂等建表、按 PRAGMA 探测补缺列、补索引。
 * 只做加法，不删除旧列或改列类型；破坏性演进必须走版本化迁移。
 */
export async function syncTableSchemas(sql, tables) {
    const creates = tables.map((table) => ({ text: tableCreateSql(table.schema) }));
    if (creates.length)
        await sql.batch(creates);
    for (const table of tables) {
        const { schema } = table;
        const existing = new Set((await sql.exec(`PRAGMA table_info(${schema.table})`)).map((row) => String(row['name'])));
        for (const column of schema.columns) {
            if (existing.has(column.col))
                continue;
            await sql.exec(tableAddColumnSql(schema.table, column));
        }
    }
    // 索引必须在补列之后建：索引可能引用新增列，过早建会因旧表缺列失败。
    const indexes = tables.flatMap((table) => (table.schema.ddl ?? []).map((text) => ({ text })));
    if (indexes.length)
        await sql.batch(indexes);
}
/**
 * 事务边界帮助函数：把"一个用例的多次写入"收成一个原子单元。
 * - 后端支持事务（SQLite/Turso）→ 真事务，失败整体回滚；
 * - 只有 KV 语义的后端 → 退化为顺序执行（调用方仍需按幂等设计写入）。
 * 用途约定：先删后插、主表+子表、状态+流水这类"半写就是坏数据"的写路径必须包在这里。
 */
export async function withTx(sql, work) {
    return sql.transaction ? sql.transaction(work) : work(sql);
}
/**
 * 顺序执行待执行迁移，并把每一步与 schema_migrations 记录放在同一事务里。
 * - 已执行：校验 checksum，不一致直接报错（防止改坏历史迁移）；
 * - 未执行：在事务内执行 up 与写记录，失败自动回滚；
 * - 适配器不支持事务时退化为逐条执行，仍保证失败不写记录。
 */
export async function runSchemaMigrations(sql, options) {
    const history = safeTable(options.historyTable ?? 'schema_migrations');
    const now = options.now ?? Date.now;
    const migrations = [...options.migrations];
    const seenIds = new Set();
    for (let i = 0; i < migrations.length; i += 1) {
        const m = migrations[i];
        if (!/^[a-zA-Z0-9._-]+$/.test(m.id))
            throw new Error(`迁移 id 不合法：${m.id}`);
        if (seenIds.has(m.id))
            throw new Error(`迁移 id 重复：${m.id}`);
        seenIds.add(m.id);
        if (i > 0 && migrations[i - 1].id > m.id)
            throw new Error(`迁移未按 id 升序排列：${m.id}`);
    }
    await sql.exec(`CREATE TABLE IF NOT EXISTS ${history} (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at INTEGER NOT NULL)`);
    const report = { applied: [], skipped: [] };
    for (const migration of migrations) {
        const checksum = migration.checksum ?? migration.id;
        const existing = await sql.exec(`SELECT checksum FROM ${history} WHERE id = ?`, [migration.id]);
        if (existing[0]) {
            if (String(existing[0]['checksum'] ?? '') !== checksum) {
                throw new Error(`迁移校验和不一致：${migration.id}（历史迁移不可修改，请新增迁移）`);
            }
            report.skipped.push(migration.id);
            continue;
        }
        const apply = async (tx) => {
            const again = await tx.exec(`SELECT checksum FROM ${history} WHERE id = ?`, [migration.id]);
            if (again[0]) {
                if (String(again[0]['checksum'] ?? '') !== checksum) {
                    throw new Error(`迁移校验和不一致：${migration.id}（历史迁移不可修改，请新增迁移）`);
                }
                return false;
            }
            await migration.up(tx);
            await tx.exec(`INSERT INTO ${history} (id, checksum, applied_at) VALUES (?, ?, ?)`, [migration.id, checksum, now()]);
            return true;
        };
        const didApply = sql.transaction ? await sql.transaction(apply) : await apply(sql);
        if (didApply)
            report.applied.push(migration.id);
        else
            report.skipped.push(migration.id);
    }
    return report;
}
function safeTable(name) {
    if (!/^[a-z_][a-z0-9_]*$/.test(name))
        throw new Error(`表名不合法：${name}`);
    return name;
}
function toColName(field) {
    return field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}
export class RelationalSqlDataSource {
    sql;
    schema;
    jsonFields;
    boolFields;
    intFields;
    colByField;
    constructor(options) {
        this.sql = options.sql;
        this.schema = options.schema;
        safeTable(options.schema.table);
        this.fields = ['id', ...options.schema.columns.map((c) => c.field)];
        this.jsonFields = new Set(options.jsonFields ?? []);
        this.boolFields = new Set(options.boolFields ?? []);
        this.intFields = new Set(options.intFields ?? []);
        this.colByField = new Map(options.schema.columns.map((c) => [c.field, c]));
        if (options.sql.transaction) {
            this.transaction = (work) => options.sql.transaction((txStore) => work(new RelationalSqlDataSource({ ...options, sql: txStore })));
        }
    }
    /** 底层 SqlStore 支持事务时透传；不支持则不提供（DataSource.transaction 为可选契约）。 */
    transaction;
    /** 幂等建表 + 附加 DDL（启动时调用一次）。 */
    async ensureSchema() {
        const cols = ['id TEXT PRIMARY KEY'];
        for (const c of this.schema.columns) {
            cols.push(`${c.col} ${c.type}`);
        }
        const statements = [
            { text: `CREATE TABLE IF NOT EXISTS ${this.schema.table} (${cols.join(', ')})` },
            ...this.schema.ddl?.map((text) => ({ text })) ?? [],
        ];
        await this.sql.batch(statements);
    }
    encode(field, value) {
        if (value === undefined)
            return null;
        if (this.boolFields.has(field))
            return value ? 1 : 0;
        if (this.jsonFields.has(field))
            return value == null ? null : JSON.stringify(value);
        if (this.intFields.has(field) && typeof value === 'number')
            return Math.trunc(value);
        if (this.intFields.has(field) && (value === null || value === ''))
            return null;
        return value;
    }
    decode(field, value) {
        if (value == null)
            return undefined;
        if (this.boolFields.has(field))
            return value === 1 || value === true;
        if (this.jsonFields.has(field)) {
            if (typeof value !== 'string')
                return value;
            try {
                return JSON.parse(value);
            }
            catch {
                return value;
            }
        }
        return value;
    }
    toRow(entity) {
        const row = { id: entity.id };
        for (const c of this.schema.columns) {
            row[c.col] = this.encode(c.field, entity[c.field]);
        }
        return row;
    }
    fromRow(row) {
        if (!row || row.id == null)
            return null;
        const entity = { id: row.id };
        for (const c of this.schema.columns) {
            const v = this.decode(c.field, row[c.col]);
            if (v !== undefined)
                entity[c.field] = v;
        }
        return entity;
    }
    async get(id) {
        const rows = await this.sql.exec(`SELECT * FROM ${this.schema.table} WHERE id = ?`, [id]);
        return this.fromRow(rows[0]);
    }
    async list(query = {}) {
        const parts = [];
        const params = [];
        for (const [field, value] of Object.entries(query.where ?? {})) {
            const spec = this.colByField.get(field);
            if (!spec?.filter)
                continue;
            parts.push(`${spec.col} = ?`);
            params.push(this.encode(field, value));
        }
        const where = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
        const order = query.orderBy;
        const orderCol = order ? this.colByField.get(order.field) : undefined;
        const orderSql = order && orderCol?.order
            ? ` ORDER BY ${orderCol.col} ${order.direction === 'desc' ? 'DESC' : 'ASC'}`
            : ' ORDER BY id ASC';
        // 快路径：全部过滤/排序字段都能下推到 SQL，且是 offset/limit 分页时，直接让数据库分页，
        // 不再把所有行拉进内存再 slice。游标分页或内存兜底场景继续走下面的全量路径。
        const allSqlWhere = Object.entries(query.where ?? {}).every(([field]) => this.colByField.get(field)?.filter);
        const orderSqlOk = !order || Boolean(orderCol?.order);
        if (allSqlWhere && orderSqlOk && query.limit != null && query.cursor == null) {
            const limit = Math.max(1, Math.trunc(query.limit));
            const offset = Math.max(0, Math.trunc(query.offset ?? 0));
            // 多取一行判断是否还有下一页；nextCursor 取本页最后一行的 id（与慢路径 paginateCursor 同语义）
            const paged = await this.sql.exec(`SELECT * FROM ${this.schema.table}${where}${orderSql} LIMIT ? OFFSET ?`, [...params, limit + 1, offset]);
            const entities = paged.map((r) => this.fromRow(r)).filter((r) => r != null);
            const rows = entities.slice(0, limit);
            const last = rows[rows.length - 1];
            return entities.length > limit && last
                ? { rows, nextCursor: String(last.id) }
                : { rows };
        }
        const rows = await this.sql.exec(`SELECT * FROM ${this.schema.table}${where}${orderSql}`, params);
        let entities = rows.map((r) => this.fromRow(r)).filter((r) => r != null);
        // 内存兜底过滤：whereFields 之外的等值条件
        const rest = Object.entries(query.where ?? {}).filter(([f]) => !this.colByField.get(f)?.filter);
        if (rest.length) {
            entities = entities.filter((r) => rest.every(([f, v]) => compareValues(r[f], v) === 0));
        }
        // 排序键不在 SQL 层支持的，内存补排
        if (order && (!orderCol?.order)) {
            const dir = order.direction === 'desc' ? -1 : 1;
            entities.sort((a, b) => dir * compareValues(a[order.field], b[order.field]));
        }
        const limit = query.limit ?? entities.length;
        if (query.cursor != null) {
            const { rows: page, nextCursor } = paginateCursor(entities, (r) => String(r.id), query.cursor, limit);
            return { rows: page, nextCursor };
        }
        return { rows: paginateOffset(entities, query.offset ?? 0, limit) };
    }
    /** 可查询字段（schema 声明过的 + id）：查询层字段白名单 */
    fields;
    /** 字段 → 列 + 编码：查询只能碰 schema 声明过的列（不猜、不静默丢条件） */
    resolver = (field) => {
        if (field === 'id')
            return { col: 'id' };
        const spec = this.colByField.get(field);
        if (!spec)
            return undefined;
        return { col: spec.col, encode: (value) => this.encode(field, value) };
    };
    /** 结构化查询下推：过滤/关键字/排序/LIMIT 全部在 SQL 内完成，键集游标翻页 */
    async select(spec = {}) {
        const limit = clampLimit(spec.limit);
        const compiled = compileQuerySelect(this.schema.table, { ...spec, limit }, this.resolver);
        const rows = await this.sql.exec(compiled.sql, compiled.params);
        const entities = rows.map((r) => this.fromRow(r)).filter((r) => r != null);
        const hasMore = entities.length > limit;
        const page = hasMore ? entities.slice(0, limit) : entities;
        const tail = page[page.length - 1];
        const nextCursor = hasMore && tail
            ? encodeCursor(compiled.sorts.map((s) => tail[s.field]))
            : undefined;
        return { rows: page, nextCursor, engine: 'sql' };
    }
    /** 分组查询下推：组聚合、组键游标、组内排序全在 SQL 完成；组行按选定组键一次取回 */
    async selectGrouped(spec) {
        const compiled = compileGroupedSelect(this.schema.table, spec, this.resolver);
        const raw = await this.sql.exec(compiled.sql, compiled.params);
        const hasMore = raw.length > compiled.limit;
        const pageRaw = hasMore ? raw.slice(0, compiled.limit) : raw;
        const keyIndex = (keys) => JSON.stringify(compiled.groupFields.map((field) => {
            const value = keys[field];
            return value === undefined ? null : value;
        }));
        const colOf = (field) => field === 'id' ? 'id' : (this.colByField.get(field)?.col ?? field);
        const meta = pageRaw.map((row) => {
            const keys = {};
            for (const field of compiled.groupFields)
                keys[field] = this.decode(field, row[colOf(field)]) ?? null;
            const metrics = {};
            for (const name of compiled.metricNames) {
                const value = row[name];
                metrics[name] = value == null ? null : Number(value);
            }
            return { keys, count: Number(row['__hs_count'] ?? 0), metrics };
        });
        const buckets = new Map();
        const rowQuery = compiled.rowsSqlFor(meta.map((item) => item.keys));
        if (rowQuery) {
            const rawRows = await this.sql.exec(rowQuery.sql, rowQuery.params);
            for (const rawRow of rawRows) {
                const entity = this.fromRow(rawRow);
                if (!entity)
                    continue;
                const key = keyIndex(entity);
                const bucket = buckets.get(key);
                if (bucket)
                    bucket.push(entity);
                else
                    buckets.set(key, [entity]);
            }
        }
        const groups = meta.map((item) => ({ ...item, rows: buckets.get(keyIndex(item.keys)) ?? [] }));
        const last = groups[groups.length - 1];
        const nextCursor = hasMore && last ? encodeCursor(compiled.groupFields.map((field) => last.keys[field])) : undefined;
        return { groups, nextCursor, engine: 'sql' };
    }
    /** 匹配结果键下推：只 SELECT id，按 id 升序键集游标 */
    async selectKeys(spec = {}) {
        const compiled = compileKeySelect(this.schema.table, spec, this.resolver);
        const rows = await this.sql.exec(compiled.sql, compiled.params);
        const limit = clampLimit(spec.limit);
        const hasMore = rows.length > limit;
        const page = (hasMore ? rows.slice(0, limit) : rows).map((row) => String(row['__hs_id']));
        const nextCursor = hasMore && page.length > 0 ? encodeCursor([page[page.length - 1]]) : undefined;
        return { ids: page, nextCursor, engine: 'sql' };
    }
    /** 分组聚合下推：统计在数据库内完成，不把行拉进内存 */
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
     * 写入一条：
     * - 表声明了 version 列 → 每次成功写入 version+1；
     * - 传了 expectVersion → 走 compare-and-set（WHERE version = ?），不匹配抛 ConflictError（409），
     *   绝不"读到旧值再覆盖"式丢更新；新行首次写入按 initialVersion 落库。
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
            // 普通写：版本由库自增（不信任实体里带来的旧版本），新行落 initialVersion
            const cols = Object.keys(row).filter((c) => c !== 'id' && c !== 'version');
            const assignments = cols.map((c) => `${c} = ?`);
            const updated = await this.sql.exec(`UPDATE ${this.schema.table} SET ${[...assignments, 'version = version + 1'].join(', ')} WHERE id = ? RETURNING version`, [...cols.map((c) => row[c]), entity.id]);
            if (updated.length) {
                entityVersion.version = Number(updated[0]['version']);
                return;
            }
            row['version'] = initialVersion();
            entityVersion.version = initialVersion();
            await this.upsert(row);
            return;
        }
        const expected = options.expectVersion;
        const cols = Object.keys(row).filter((c) => c !== 'id' && c !== 'version');
        const assignments = cols.map((c) => `${c} = ?`);
        const params = cols.map((c) => row[c]);
        const bumped = nextVersion(expected);
        const updated = await this.sql.exec(`UPDATE ${this.schema.table} SET ${[...assignments, 'version = ?'].join(', ')} WHERE id = ? AND version = ? RETURNING id`, [...params, bumped, entity.id, expected]);
        if (updated.length) {
            ;
            entity.version = bumped;
            return;
        }
        const existing = await this.sql.exec(`SELECT version FROM ${this.schema.table} WHERE id = ?`, [entity.id]);
        if (!existing.length) {
            row['version'] = initialVersion();
            await this.upsert(row);
            return;
        }
        throw new ConflictError(`记录已被其他写入更新（期望版本 ${expected}，当前 ${existing[0]['version']}），请重读后再改`, expected, Number(existing[0]['version']));
    }
    async upsert(row) {
        const cols = Object.keys(row);
        const placeholders = cols.map(() => '?').join(', ');
        const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`);
        const suffix = updates.length ? ` ON CONFLICT(id) DO UPDATE SET ${updates.join(', ')}` : '';
        await this.sql.exec(`INSERT INTO ${this.schema.table} (${cols.join(', ')}) VALUES (${placeholders})${suffix}`, cols.map((c) => row[c]));
    }
    async remove(id) {
        await this.sql.exec(`DELETE FROM ${this.schema.table} WHERE id = ?`, [id]);
    }
}

/**
 * E02 查询与 ORM 映射层 · 表声明与 DDL（零 IO / 零驱动依赖）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E02_查询与ORM映射层层内结构标准.md
 * 契约锚：D_domain/D08_port/contracts/data-source.md（实体带字符串 id；表声明 version 列才有乐观锁）
 * 迁移源：foundation/kernel/domain/relational.ts（defineTable / tableCreateSql / tableAddColumnSql）
 */

/** 映射/声明错误（配置写错立刻报，不静默降级）。 */
export class MappingError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'MappingError';
    if (details !== undefined) this.details = details;
  }
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TYPES = new Set(['TEXT', 'INTEGER', 'REAL']);

/** 标识符白名单：表名、列名、集合名只允许字母/数字/下划线且不以数字开头。 */
export function safeIdentifier(name, what = '标识符') {
  if (typeof name !== 'string' || !IDENT.test(name)) {
    throw new MappingError(`${what}不合法：${String(name)}（只允许字母/数字/下划线且不以数字开头）`);
  }
  return name;
}

function uniqueList(list) {
  return [...new Set(list ?? [])];
}

function normalizeColumn(col) {
  if (!col || typeof col !== 'object') throw new MappingError('列声明必须是对象');
  const field = safeIdentifier(col.field, '字段名');
  const column = safeIdentifier(col.col ?? field, '列名');
  const type = col.type ?? 'TEXT';
  if (!TYPES.has(type)) throw new MappingError(`列 ${column} 类型只允许 TEXT、INTEGER 或 REAL：${String(type)}`);
  const out = { field, col: column, type };
  if (col.notNull !== undefined) out.notNull = Boolean(col.notNull);
  if (col.default !== undefined) {
    if (typeof col.default !== 'string' || !col.default.trim()) throw new MappingError(`列 ${column} 的 default 必须是非空 SQL 默认值文本`);
    out.default = col.default;
  }
  if (col.filter !== undefined) out.filter = Boolean(col.filter);
  if (col.order !== undefined) out.order = Boolean(col.order);
  return Object.freeze(out);
}

function assertStringList(list, what) {
  if (list === undefined) return Object.freeze([]);
  if (!Array.isArray(list)) throw new MappingError(`${what} 必须是字符串数组`);
  return Object.freeze(uniqueList(list.map((item) => safeIdentifier(item, what))));
}

/**
 * 声明一张表的映射（对象 ↔ 表/列）。输入宽松、输出冻结：
 *   defineTable({
 *     collection: 'notes',                         // 可选：DataSource 集合名
 *     schema: { table: 'q_notes', primaryKey: 'id', columns: [...], ddl: [...] },
 *     jsonFields: ['payload'], boolFields: ['pinned'], intFields: ['at'],
 *   })
 */
export function defineTable(def) {
  if (!def || typeof def !== 'object') throw new MappingError('defineTable 需要声明对象');
  const rawSchema = def.schema;
  if (!rawSchema || typeof rawSchema !== 'object') throw new MappingError('defineTable 缺少 schema');
  const table = safeIdentifier(rawSchema.table, '表名');
  const primaryKey = safeIdentifier(rawSchema.primaryKey ?? 'id', '主键列名');
  if (!Array.isArray(rawSchema.columns) || rawSchema.columns.length === 0) {
    throw new MappingError(`表 ${table} 至少需要一列声明`);
  }
  const columns = rawSchema.columns.map(normalizeColumn);
  const fields = new Set();
  const cols = new Set();
  for (const c of columns) {
    if (fields.has(c.field)) throw new MappingError(`表 ${table} 字段重复：${c.field}`);
    if (cols.has(c.col)) throw new MappingError(`表 ${table} 列名重复：${c.col}`);
    fields.add(c.field);
    cols.add(c.col);
  }
  if (!cols.has(primaryKey) && primaryKey !== 'id') {
    throw new MappingError(`表 ${table} 的主键列 ${primaryKey} 未在 columns 中声明`);
  }
  const ddl = rawSchema.ddl === undefined ? Object.freeze([]) : Object.freeze((Array.isArray(rawSchema.ddl) ? rawSchema.ddl : []).map((text) => {
    if (typeof text !== 'string' || !text.trim()) throw new MappingError(`表 ${table} 的 ddl 必须是非空字符串数组`);
    return text;
  }));
  if (def.collection !== undefined) safeIdentifier(def.collection, '集合名');
  if (def.lifecycle !== undefined && !['active', 'legacy'].includes(def.lifecycle)) {
    throw new MappingError(`表 ${table} 的 lifecycle 只允许 active 或 legacy`);
  }
  const jsonFields = assertStringList(def.jsonFields, 'jsonFields');
  const boolFields = assertStringList(def.boolFields, 'boolFields');
  const intFields = assertStringList(def.intFields, 'intFields');
  return Object.freeze({
    ...(def.collection !== undefined ? { collection: def.collection } : {}),
    schema: Object.freeze({
      table,
      primaryKey,
      columns: Object.freeze(columns),
      ddl,
    }),
    jsonFields,
    boolFields,
    intFields,
    ...(def.lifecycle ? { lifecycle: def.lifecycle } : {}),
  });
}

/** 接受 TableDefinition 或裸 TableSchema，统一取出冻结的 schema。 */
export function schemaOf(tableOrSchema) {
  if (!tableOrSchema || typeof tableOrSchema !== 'object') throw new MappingError('缺少表声明或 schema');
  return tableOrSchema.schema ? tableOrSchema.schema : tableOrSchema;
}

export function tableNameOf(tableOrSchema) {
  return schemaOf(tableOrSchema).table;
}

/** 是否声明了 version 列（声明了才启用比较写/版本自增，见 data-source 契约）。 */
export function hasVersionColumn(tableOrSchema) {
  return schemaOf(tableOrSchema).columns.some((c) => c.field === 'version');
}

function columnSql(col) {
  return `${col.col} ${col.type}${col.notNull ? ' NOT NULL' : ''}${col.default !== undefined ? ` DEFAULT ${col.default}` : ''}`;
}

/** 幂等建表 SQL（只做加法；不改/不删已有列）。 */
export function tableCreateSql(tableOrSchema) {
  const schema = schemaOf(tableOrSchema);
  const table = safeIdentifier(schema.table, '表名');
  const pk = schema.primaryKey ?? 'id';
  const pkSpec = schema.columns.find((c) => c.col === pk);
  const head = pkSpec ? `${columnSql(pkSpec)} PRIMARY KEY` : `${pk} TEXT PRIMARY KEY`;
  const rest = schema.columns.filter((c) => c.col !== pk).map(columnSql);
  return `CREATE TABLE IF NOT EXISTS ${table} (${[head, ...rest].join(', ')})`;
}

/** 给已有表补一列的 SQL（只加列；非空列必须带默认值，否则由 E08 拒绝执行）。 */
export function tableAddColumnSql(table, col) {
  const name = safeIdentifier(table, '表名');
  const normalized = normalizeColumn(col);
  return `ALTER TABLE ${name} ADD COLUMN ${columnSql(normalized)}`;
}

/** 是否为 defineTable 产出（带 schema 且已冻结的声明对象）。 */
export function isTableDefinition(value) {
  return value !== null && typeof value === 'object' && typeof value.schema === 'object' && Object.isFrozen(value);
}

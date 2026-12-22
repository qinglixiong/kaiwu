/**
 * E02 查询与 ORM 映射层 · 实体 ↔ 行 映射（零 IO）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E02_查询与ORM映射层层内结构标准.md
 * 约定：
 *  - undefined → NULL；NULL/undefined 解码回 undefined（缺省字段不写进实体）；
 *  - boolFields（或 INTEGER 列里的布尔语义由 boolFields 声明）存 0/1，解回布尔；
 *  - jsonFields 存 JSON 文本，解回原对象；解析失败保留原文；
 *  - INTEGER 列解码统一转数字（兼容 Postgres bigint 返回字符串）；
 *  - version 列若声明，按 INTEGER 语义处理（是否启用比较写由 E04 决定）。
 */
import { MappingError, hasVersionColumn, schemaOf } from './table.mjs';

function createFieldCodec({ boolFields, jsonFields, intFields }) {
  function encode(field, value) {
    if (value === undefined || value === null) return null;
    if (boolFields.has(field)) return value ? 1 : 0;
    if (jsonFields.has(field)) return JSON.stringify(value);
    if (intFields.has(field)) {
      if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : null;
      if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Math.trunc(Number(value));
      return value;
    }
    return value;
  }
  function decode(field, value) {
    if (value === null || value === undefined) return undefined;
    if (boolFields.has(field)) return value === 1 || value === true || value === '1';
    if (jsonFields.has(field)) {
      if (typeof value !== 'string') return value;
      try { return JSON.parse(value); } catch { return value; }
    }
    if (intFields.has(field)) {
      const n = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(n) ? Math.trunc(n) : value;
    }
    return value;
  }
  return { encode, decode };
}

function rowFromColumns(schema, entity, encode) {
  const row = { id: entity.id };
  for (const c of schema.columns) {
    if (c.field === 'id') continue;
    row[c.col] = encode(c.field, entity[c.field]);
  }
  return row;
}

function entityFromColumns(schema, row, decode) {
  if (!row || typeof row !== 'object' || row.id === undefined || row.id === null) return null;
  const entity = { id: row.id };
  for (const c of schema.columns) {
    if (c.field === 'id') continue;
    const value = decode(c.field, row[c.col]);
    if (value !== undefined) entity[c.field] = value;
  }
  return entity;
}

export function createMapper(tableOrSchema) {
  if (tableOrSchema === null || typeof tableOrSchema !== 'object') throw new MappingError('createMapper 需要表声明或 schema');
  const schema = schemaOf(tableOrSchema);
  const jsonFields = new Set(tableOrSchema.jsonFields ?? []);
  const boolFields = new Set(tableOrSchema.boolFields ?? []);
  const intFields = new Set(tableOrSchema.intFields ?? []);
  const colByField = new Map();
  for (const c of schema.columns) {
    colByField.set(c.field, c);
    // INTEGER 列天然按整数处理（版本、时间戳、分数等），不必重复写 intFields
    if (c.type === 'INTEGER') intFields.add(c.field);
  }
  const fields = [...new Set(['id', ...schema.columns.map((c) => c.field)])];
  const { encode, decode } = createFieldCodec({ boolFields, jsonFields, intFields });
  const toRow = (entity) => {
    if (!entity || typeof entity !== 'object') throw new MappingError('toRow 需要实体对象');
    return rowFromColumns(schema, entity, encode);
  };
  const fromRow = (row) => entityFromColumns(schema, row, decode);
  /** 查询字段 → 物理列 + 值编码；未声明字段返回 undefined（编译器会据此抛 QueryError）。 */
  function resolve(field) {
    if (field === 'id' || field === schema.primaryKey) return { col: schema.primaryKey ?? 'id' };
    const c = colByField.get(field);
    if (!c) return undefined;
    return { col: c.col, encode: (value) => encode(field, value) };
  }
  function columnOf(field) {
    return resolve(field)?.col;
  }
  return Object.freeze({
    schema,
    fields: Object.freeze(fields),
    hasVersion: hasVersionColumn(tableOrSchema),
    columnOf,
    encode,
    decode,
    toRow,
    fromRow,
    resolve,
  });
}

/**
 * E02 查询与 ORM 映射层 · 统一出口
 * 层内标准：E_data/E02_orm/docs/层内结构标准.md
 */
export {
  MappingError,
  defineTable,
  hasVersionColumn,
  isTableDefinition,
  safeIdentifier,
  schemaOf,
  tableAddColumnSql,
  tableCreateSql,
  tableNameOf,
} from './table.mjs';
export { createMapper } from './mapper.mjs';
export {
  compileAggregateSelect,
  compileFilterClause,
  compileFilters,
  compileGroupedSelect,
  compileKeySelect,
  compileKeyset,
  compileMatch,
  compileQuerySelect,
  compileSorts,
} from './sql-compiler.mjs';
/**
 * E02 查询与 ORM 映射层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/E02_查询与ORM映射层层内结构标准.md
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

/** table 组件的公开入口：跨包只从这里 import Table 与类型，不 import 内部 src/。 */
export { Table } from './src/table.ts';
export { createReactTableBinding, toReactTableNode } from './src/bindings/react.ts';
export type { ReactTableApi, ReactTableProps } from './src/bindings/react.ts';
export { h, cls, fragment, text, iconVNode, escapeHtml } from '#kaiwu/view-runtime';
export { renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL } from './src/serialize.ts';
export {
  COLUMN_TYPES,
  COLUMN_ALIGNS,
  normalizeColumns,
  columnValue,
  resolveColumns,
  computePinnedOffsets,
  SORT_DIRECTIONS,
  normalizeSorting,
  sortingEqual,
  toggleSort,
  sortRows,
  sortStateOf,
  FILTER_OPERATORS,
  FILTER_OPERATOR_LABELS,
  normalizeColumnFilters,
  matchFilterCondition,
  rowMatchesFilters,
  filterRowsByColumns,
  rowMatchesGlobalFilter,
  filterRowsByGlobal,
  describeFilterCondition,
} from './src/compute-core.ts';
export {
  applyTableQuery,
  formatCellValue,
  rowKeyOf,
  isRowSelectable,
  selectionSummary,
  paginateRows,
  toggleRowSelection,
  toggleAllPageSelection,
} from './src/compute-query.ts';
export type { TableVariant, TableDensity, TableLocaleText, TableProps } from './src/types.d.ts';
export type { VNode, VNodeChild } from '#kaiwu/view-runtime';
export type {
  TableRow,
  TableColumn,
  TableColumnAlign,
  TableColumnType,
  TableColumnPinned,
  NormalizedTableColumn,
  TableSortDirection,
  SortRule,
  FilterOperator,
  PinnedOffset,
} from './src/types.d.ts';

// Table 能力资产 · 内部共享类型声明（纯类型，无运行时代码；实现位于 compute-core/compute-query/runtime/serialize/table）
export type VNodeChild = VNode | string | number | null | undefined | false;

export interface VNode {
  tag: string;
  props: Record<string, unknown>;
  children?: VNodeChild[];
}

export interface IconVNodeExtra {
  className?: string;
  [key: string]: unknown;
}

export interface SerializeOptions {
  eventHandlers?: 'error' | 'omit';
  allowRawText?: boolean;
}

export type TableRow = Record<string, unknown>;

export type TableColumnAlign = 'start' | 'center' | 'end';

export type TableColumnType = 'text' | 'number' | 'boolean' | 'date' | 'tag';

export type TableColumnPinned = 'start' | 'end' | null;

export type TableSortDirection = 'asc' | 'desc';

export interface TableColumn {
  field: string;
  headerName?: string | undefined;
  width?: number | undefined;
  minWidth?: number | undefined;
  maxWidth?: number | undefined;
  sortable?: boolean | undefined;
  filterable?: boolean | undefined;
  hideable?: boolean | undefined;
  resizable?: boolean | undefined;
  pinnable?: boolean | undefined;
  pinned?: TableColumnPinned | undefined;
  align?: TableColumnAlign | undefined;
  cellType?: TableColumnType | undefined;
  valueFormatter?: ((value: unknown, row: TableRow, column: TableColumn) => string) | undefined;
  sortComparator?: ((a: unknown, b: unknown) => number) | undefined;
  accessorFn?: ((row: TableRow) => unknown) | undefined;
  globalFilterable?: boolean | undefined;
  hide?: boolean | undefined;
}

export interface NormalizedTableColumn {
  field: string;
  headerName: string;
  width: number | undefined;
  minWidth: number | undefined;
  maxWidth: number | undefined;
  sortable: boolean;
  filterable: boolean;
  hideable: boolean;
  resizable: boolean;
  pinnable: boolean;
  pinned: TableColumnPinned;
  align: TableColumnAlign;
  cellType: TableColumnType;
  valueFormatter: ((value: unknown, row: TableRow, column: TableColumn) => string) | undefined;
  sortComparator: ((a: unknown, b: unknown) => number) | undefined;
  accessorFn: ((row: TableRow) => unknown) | undefined;
  globalFilterable: boolean;
  hide: boolean;
}

export interface ColumnPinningOptions {
  start?: string[] | undefined;
  end?: string[] | undefined;
}

export interface ResolveColumnsOptions {
  columnOrder?: string[] | undefined;
  columnVisibility?: Record<string, boolean> | undefined;
  columnSizing?: Record<string, number> | undefined;
  columnPinning?: ColumnPinningOptions | undefined;
}

export interface PinnedOffset {
  side: 'start' | 'end';
  inset: number;
  width: number;
}

export interface SortRule {
  field: string;
  dir: TableSortDirection;
}

export interface ToggleSortOptions {
  multi?: boolean;
  initialDir?: TableSortDirection;
}

export interface SortState {
  sorted: boolean;
  dir: TableSortDirection | null;
  ariaSort: 'ascending' | 'descending' | null;
}

export type FilterOperator =
  | 'contains' | 'equals' | 'startsWith' | 'endsWith'
  | 'gt' | 'gte' | 'lt' | 'lte' | 'between'
  | 'isEmpty' | 'isNotEmpty';

export type FilterCondition =
  | { operator: 'isEmpty' }
  | { operator: 'isNotEmpty' }
  | { operator: 'between'; value: [unknown, unknown] }
  | { operator: Exclude<FilterOperator, 'isEmpty' | 'isNotEmpty' | 'between'>; value: unknown };

export type TableDataMode = 'client' | 'server';

export type TableSelectionMode = 'single' | 'multiple';

export type TableRowKey = string | ((row: TableRow, index: number) => unknown);

export interface PaginationInput {
  pageIndex?: number | undefined;
  pageSize?: number | undefined;
}

export interface PaginationState {
  pageIndex: number;
  pageSize: number;
  pageCount: number;
  total: number;
}

export interface PaginationResult<T> extends PaginationState {
  start: number;
  end: number;
  rows: T[];
}

export interface RowSelectionInput {
  mode?: TableSelectionMode | undefined;
  selectedKeys?: readonly unknown[] | undefined;
  anchorKey?: unknown;
}

export interface RowSelectionState {
  mode: TableSelectionMode;
  selectedKeys: string[];
  anchorKey: string | null;
}

export interface ColumnPinningState {
  start: string[];
  end: string[];
}

export interface SelectionSummary {
  pageCount: number;
  selectedOnPage: number;
  allSelected: boolean;
  someSelected: boolean;
}

export interface ToggleRowSelectionOptions {
  mode?: TableSelectionMode | undefined;
  selectableKeys?: readonly unknown[] | undefined;
  checked?: boolean | undefined;
  shiftKey?: boolean | undefined;
  allKeys?: readonly unknown[] | undefined;
}

export interface TableStateDraft {
  sorting: SortRule[];
  columnFilters: Record<string, FilterCondition>;
  globalFilter: string;
  pagination: PaginationInput;
  rowSelection: RowSelectionState;
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  columnSizing: Record<string, number>;
  columnPinning: ColumnPinningState;
}

export interface NormalizedTableState {
  sorting: SortRule[];
  columnFilters: Record<string, FilterCondition>;
  globalFilter: string;
  pagination: PaginationState;
  rowSelection: RowSelectionState;
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  columnSizing: Record<string, number>;
  columnPinning: ColumnPinningState;
}

export interface ApplyTableQueryInput<T extends TableRow = TableRow> {
  rows?: T[] | undefined;
  columns?: readonly TableColumn[] | undefined;
  sorting?: unknown;
  columnFilters?: unknown;
  globalFilter?: unknown;
  pagination?: unknown;
  rowCount?: unknown;
  dataMode?: unknown;
  rowSelection?: unknown;
  selectionMode?: unknown;
  columnVisibility?: Record<string, boolean> | undefined;
  columnOrder?: string[] | undefined;
  columnSizing?: Record<string, number> | undefined;
  columnPinning?: ColumnPinningOptions | undefined;
}

export interface TableQueryResult<T extends TableRow = TableRow> {
  dataMode: TableDataMode;
  columns: NormalizedTableColumn[];
  visibleColumns: NormalizedTableColumn[];
  pinnedOffsets: Record<string, PinnedOffset>;
  allRows: T[];
  filteredRows: T[];
  sortedRows: T[];
  pageRows: T[];
  totalRows: number;
  pagination: PaginationResult<T>;
  sorting: SortRule[];
  columnFilters: Record<string, FilterCondition>;
  globalFilter: string;
  rowSelection: RowSelectionState;
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  columnSizing: Record<string, number>;
  columnPinning: ColumnPinningState;
}

export type TableVariant = 'default' | 'bordered' | 'striped';

export type TableDensity = 'compact' | 'standard' | 'comfortable';

export interface TableLocaleText {
  empty: string;
  loading: string;
  previous: string;
  next: string;
  selectAll: string;
  selectRow: string;
  sortAsc: string;
  sortDesc: string;
  sortNone: string;
  resizeColumn: string;
  [key: string]: string;
}

export interface TableProps {
  columns?: TableColumn[];
  rows?: TableRow[];
  rowKey?: TableRowKey;
  caption?: string;
  variant?: TableVariant;
  density?: TableDensity;
  dataMode?: TableDataMode;
  loading?: boolean;
  error?: string;
  disabled?: boolean;
  emptyText?: string;
  stickyHeader?: boolean;
  maxHeight?: number | string;
  sorting?: SortRule[];
  defaultSorting?: SortRule[];
  columnFilters?: Record<string, unknown>;
  defaultColumnFilters?: Record<string, unknown>;
  globalFilter?: string;
  defaultGlobalFilter?: string;
  pagination?: PaginationInput;
  defaultPagination?: PaginationInput;
  rowCount?: number;
  rowSelection?: RowSelectionInput;
  defaultRowSelection?: RowSelectionInput;
  selectionMode?: TableSelectionMode;
  selectable?: boolean;
  isRowSelectable?: (row: TableRow) => boolean;
  columnVisibility?: Record<string, boolean>;
  defaultColumnVisibility?: Record<string, boolean>;
  columnOrder?: string[];
  defaultColumnOrder?: string[];
  columnSizing?: Record<string, number>;
  defaultColumnSizing?: Record<string, number>;
  columnPinning?: ColumnPinningOptions;
  defaultColumnPinning?: ColumnPinningOptions;
  localeText?: Record<string, string>;
  renderCell?: (row: TableRow, col: NormalizedTableColumn) => VNodeChild;
  slots?: Record<string, unknown>;
  autoResetPageIndex?: boolean;
  resizeStep?: number;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  id?: string;
  className?: string;
}

export interface ResolvedTableOptions {
  variant: TableVariant;
  density: TableDensity;
  dataMode: TableDataMode;
  columns: NormalizedTableColumn[];
  rows: TableRow[];
  rowKey: TableRowKey;
  localeText: TableLocaleText;
  slots: Record<string, unknown>;
}

export interface ResolvedTableSelection {
  rowSelectionInput: RowSelectionInput | undefined;
  selectionMode: TableSelectionMode;
  selectable: boolean;
}

export interface ResolvedTableQueryState {
  sorting: SortRule[] | undefined;
  columnFilters: Record<string, unknown> | undefined;
  globalFilter: string | undefined;
  pagination: PaginationInput | undefined;
  rowSelection: RowSelectionInput | undefined;
  selectionMode: TableSelectionMode;
  columnVisibility: Record<string, boolean> | undefined;
  columnOrder: string[] | undefined;
  columnSizing: Record<string, number> | undefined;
  columnPinning: ColumnPinningOptions | undefined;
}

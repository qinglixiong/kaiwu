export interface VNode {
  tag: string;
  props?: Record<string, unknown>;
  children?: Array<VNode | string | number | null | undefined | false>;
}
export type TableVariant = 'default' | 'bordered' | 'striped';
export type TableDensity = 'compact' | 'standard' | 'comfortable';
export type TableDataMode = 'client' | 'server';
export type TableSelectionMode = 'single' | 'multiple';
export interface TableColumn {
  field: string;
  headerName?: string;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  sortable?: boolean;
  filterable?: boolean;
  hideable?: boolean;
  resizable?: boolean;
  pinnable?: boolean;
  pinned?: 'start' | 'end' | null;
  align?: 'start' | 'center' | 'end';
  cellType?: 'text' | 'number' | 'boolean' | 'date' | 'tag';
  valueFormatter?: (value: unknown, row: Record<string, unknown>, column: TableColumn) => string;
  sortComparator?: (a: unknown, b: unknown) => number;
  accessorFn?: (row: Record<string, unknown>) => unknown;
  globalFilterable?: boolean;
  hide?: boolean;
}
export interface TableState {
  sorting?: Array<{ field: string; dir: 'asc' | 'desc' }>;
  columnFilters?: Record<string, unknown>;
  globalFilter?: string;
  pagination?: { pageIndex: number; pageSize: number };
  rowSelection?: { mode?: TableSelectionMode; selectedKeys?: string[]; anchorKey?: string | null };
  columnVisibility?: Record<string, boolean>;
  columnOrder?: string[];
  columnSizing?: Record<string, number>;
  columnPinning?: { start?: string[]; end?: string[] };
}
export interface TableProps extends TableState {
  rows?: Array<Record<string, unknown>>;
  columns?: TableColumn[];
  rowKey?: string | ((row: Record<string, unknown>, index: number) => string);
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
  rowCount?: number;
  selectionMode?: TableSelectionMode;
  selectable?: boolean;
  isRowSelectable?: (row: Record<string, unknown>) => boolean;
  localeText?: Record<string, string>;
  renderCell?: (row: Record<string, unknown>, col: TableColumn) => VNode | string | number | null | undefined;
  slots?: Record<string, unknown>;
  autoResetPageIndex?: boolean;
  resizeStep?: number;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  id?: string;
  className?: string;
}
export interface SerializeOptions {
  eventHandlers?: 'error' | 'omit';
  allowRawText?: boolean;
}
export declare function Table(props?: TableProps): VNode;
export declare function renderToHtml(node: VNode | string, options?: SerializeOptions): string;
export declare function assertSafeUrl(attr: string, value: unknown): unknown;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare const cls: (...xs: Array<string | false | null | undefined>) => string;
export declare const fragment: (children: unknown) => VNode;
export declare const text: (value: unknown) => string;
export declare const iconVNode: (name: string, size?: string, tone?: string, extra?: Record<string, unknown>) => VNode;
export declare const escapeHtml: (value: unknown) => string;
export declare function normalizeColumns(columns: TableColumn[]): TableColumn[];
export declare function applyTableQuery(input?: Record<string, unknown> & { rows?: Array<Record<string, unknown>>; columns?: TableColumn[] }): Record<string, unknown>;
export declare function formatCellValue(row: Record<string, unknown>, column: TableColumn): string;
export declare function rowKeyOf(row: Record<string, unknown>, index: number, rowKey?: TableProps['rowKey']): string;
export declare function isRowSelectable(row: Record<string, unknown>, selectable?: TableProps['isRowSelectable']): boolean;
export declare function selectionSummary(rows: Array<Record<string, unknown>>, rowKey: TableProps['rowKey'], selectedKeys?: string[]): { pageCount: number; selectedOnPage: number; allSelected: boolean; someSelected: boolean };
export declare function sortStateOf(sorting: TableState['sorting'], field: string): { sorted: boolean; dir: 'asc' | 'desc' | null; ariaSort: 'ascending' | 'descending' | null };
export declare function toggleSort(sorting: TableState['sorting'], field: string, options?: { multi?: boolean; initialDir?: 'asc' | 'desc' }): Array<{ field: string; dir: 'asc' | 'desc' }>;
export declare function sortRows<T>(rows: T[], sorting: TableState['sorting'], columns?: TableColumn[]): T[];
export declare function paginateRows<T>(rows: T[], pagination?: { pageIndex?: number; pageSize?: number }, total?: number): { pageIndex: number; pageSize: number; pageCount: number; total: number; start: number; end: number; rows: T[] };
export declare function toggleRowSelection(selection: TableState['rowSelection'], key: string, options?: Record<string, unknown>): TableState['rowSelection'];
export declare function toggleAllPageSelection(selection: TableState['rowSelection'], allKeys: string[], checked: boolean): TableState['rowSelection'];

export interface ReactTableApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
}
export interface ReactTableProps extends TableProps {
  onSortingChange?: (sorting: NonNullable<TableProps['sorting']>) => void;
  onPaginationChange?: (pagination: NonNullable<TableProps['pagination']>) => void;
  onRowSelectionChange?: (selection: NonNullable<TableProps['rowSelection']>) => void;
}
export declare function toReactTableNode(React: ReactTableApi, node: unknown, key?: string | number): unknown;
export declare function createReactTableBinding(React: ReactTableApi): (props?: ReactTableProps) => unknown;

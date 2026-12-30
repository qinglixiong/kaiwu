import type { VNodeChild, VNode, TableRow, NormalizedTableColumn, PinnedOffset, SelectionSummary, TableQueryResult, TableLocaleText, TableProps, ResolvedTableOptions, ResolvedTableSelection, ResolvedTableQueryState } from './types.d.ts';
export type { TableVariant, TableDensity, TableLocaleText, TableProps } from './types.d.ts';
// Table 能力资产 · 标准声明式入口（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/table.mjs）
// A01 视图层 · Table 标准声明式 API（与 A10 table 清单/外观同源）
//   Table({ columns, rows, rowKey, ... })
// 只产结构 VNode：类名与 data-* 由本入口统一输出，项目/页面不接触底层类名；
// 纯计算在 A05，状态模型在 A03，键盘/拖拽/分页交互在 A02，外观与令牌只在 A10。
import { h } from '#kaiwu/view-runtime';
import { normalizeColumns, sortStateOf } from './compute-core.ts';
import { applyTableQuery, formatCellValue, rowKeyOf, isRowSelectable, selectionSummary } from './compute-query.ts';
const PROPS: readonly string[] = Object.freeze([
  'columns', 'rows', 'rowKey', 'caption', 'variant', 'density', 'dataMode',
  'loading', 'error', 'disabled', 'emptyText', 'stickyHeader', 'maxHeight',
  'sorting', 'defaultSorting', 'columnFilters', 'defaultColumnFilters',
  'globalFilter', 'defaultGlobalFilter', 'pagination', 'defaultPagination', 'rowCount',
  'rowSelection', 'defaultRowSelection', 'selectionMode', 'selectable', 'isRowSelectable',
  'columnVisibility', 'defaultColumnVisibility', 'columnOrder', 'defaultColumnOrder',
  'columnSizing', 'defaultColumnSizing', 'columnPinning', 'defaultColumnPinning',
  'localeText', 'renderCell', 'slots', 'autoResetPageIndex', 'resizeStep',
  'aria-label', 'aria-labelledby', 'id', 'className',
]);

type EnumName = 'variant' | 'density' | 'dataMode' | 'selectionMode';

const ENUMS = {
  variant: ['default', 'bordered', 'striped'],
  density: ['compact', 'standard', 'comfortable'],
  dataMode: ['client', 'server'],
  selectionMode: ['single', 'multiple'],
} as const satisfies Record<EnumName, readonly string[]>;

const DEFAULTS = {
  variant: 'default',
  density: 'standard',
  dataMode: 'client',
  selectionMode: 'multiple',
} as const satisfies Record<EnumName, string>;

const DEFAULT_LOCALE: TableLocaleText = Object.freeze({
  empty: '暂无数据',
  loading: '加载中…',
  previous: '上一页',
  next: '下一页',
  selectAll: '全选当前页',
  selectRow: '选择行',
  sortAsc: '升序',
  sortDesc: '降序',
  sortNone: '未排序',
  resizeColumn: '调整列宽',
});
function pickEnum<K extends EnumName>(name: K, value: unknown): (typeof ENUMS)[K][number] {
  const allowed: readonly string[] = ENUMS[name];
  const v: unknown = value === undefined ? DEFAULTS[name] : value;
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new RangeError(`Table 属性 ${name} 不在标准取值内：${String(v)}（允许：${allowed.join(' / ')}）`);
  }
  return v as (typeof ENUMS)[K][number];
}
function px(value: number | string): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) return `${value}px`;
  return value;
}
function resolveTableOptions(props: TableProps): ResolvedTableOptions {
  if (props === null || typeof props !== 'object' || Array.isArray(props)) throw new TypeError('Table 第一个参数必须是属性对象');
  for (const key of Object.keys(props)) {
    if (!PROPS.includes(key)) throw new TypeError(`Table 未登记属性：${key}`);
  }
  const variant = pickEnum('variant', props.variant);
  const density = pickEnum('density', props.density);
  const dataMode = pickEnum('dataMode', props.dataMode);
  const columns = normalizeColumns(props.columns || [{ field: 'value', headerName: '值' }]);
  const rows = props.rows === undefined ? [] : props.rows;
  if (!Array.isArray(rows)) throw new TypeError('Table 属性 rows 必须是数组');
  const rowKey = props.rowKey ?? 'id';
  if (typeof rowKey !== 'string' && typeof rowKey !== 'function') throw new TypeError('Table 属性 rowKey 必须是字段名或函数');
  const localeText: TableLocaleText = { ...DEFAULT_LOCALE, ...(props.localeText || {}) };
  const slots = props.slots && typeof props.slots === 'object' ? props.slots : {};
  if (props.error !== undefined && typeof props.error !== 'string') throw new TypeError('Table 属性 error 必须是字符串');
  if (props.renderCell !== undefined && typeof props.renderCell !== 'function') throw new TypeError('Table 属性 renderCell 必须是函数');
  if (props.isRowSelectable !== undefined && typeof props.isRowSelectable !== 'function') throw new TypeError('Table 属性 isRowSelectable 必须是函数');
  return { variant, density, dataMode, columns, rows, rowKey, localeText, slots };
}
function resolveTableSelection(props: TableProps): ResolvedTableSelection {
  const rowSelectionInput = props.rowSelection ?? props.defaultRowSelection;
  const selectionMode = props.selectionMode ?? rowSelectionInput?.mode ?? DEFAULTS.selectionMode;
  if (!ENUMS.selectionMode.includes(selectionMode)) throw new RangeError(`Table 属性 selectionMode 不在标准取值内：${String(selectionMode)}`);
  const selectable = Boolean(props.selectable || rowSelectionInput || props.selectionMode);
  return { rowSelectionInput, selectionMode, selectable };
}
function resolveTableQueryState(props: TableProps, selection: ResolvedTableSelection): ResolvedTableQueryState {
  const stateInput = {
    sorting: props.sorting ?? props.defaultSorting,
    columnFilters: props.columnFilters ?? props.defaultColumnFilters,
    globalFilter: props.globalFilter ?? props.defaultGlobalFilter,
    pagination: props.pagination ?? props.defaultPagination,
    rowSelection: selection.rowSelectionInput,
    columnVisibility: props.columnVisibility ?? props.defaultColumnVisibility,
    columnOrder: props.columnOrder ?? props.defaultColumnOrder,
    columnSizing: props.columnSizing ?? props.defaultColumnSizing,
    columnPinning: props.columnPinning ?? props.defaultColumnPinning,
  };
  return {
    sorting: stateInput.sorting,
    columnFilters: stateInput.columnFilters,
    globalFilter: stateInput.globalFilter,
    pagination: stateInput.pagination,
    rowSelection: stateInput.rowSelection,
    selectionMode: selection.selectionMode,
    columnVisibility: stateInput.columnVisibility,
    columnOrder: stateInput.columnOrder,
    columnSizing: stateInput.columnSizing,
    columnPinning: stateInput.columnPinning,
  };
}
function columnStyle(col: NormalizedTableColumn, offset: PinnedOffset | undefined): Record<string, string | number> {
  const style: Record<string, string | number> = {};
  if (col.width) style['width'] = px(col.width);
  if (col.minWidth) style['minWidth'] = px(col.minWidth);
  if (col.maxWidth) style['maxWidth'] = px(col.maxWidth);
  if (offset) {
    if (offset.side === 'start') style['inset-inline-start'] = px(offset.inset);
    else style['inset-inline-end'] = px(offset.inset);
  }
  return style;
}
function buildResizer(col: NormalizedTableColumn, localeText: TableLocaleText): VNode | null {
  if (!col.resizable) return null;
  return h('span', {
    class: 'table__resizer',
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': `${localeText.resizeColumn}：${col.headerName}`,
    // role=separator 必须有数值区间：未声明宽度的列以最小宽度作为当前值。
    'aria-valuemin': col.minWidth ?? 48,
    'aria-valuemax': col.maxWidth ?? 1200,
    'aria-valuenow': col.width ?? col.minWidth ?? 48,
    tabindex: '0',
    'data-resize-field': col.field,
  });
}
function buildHeaderCell(
  props: TableProps,
  col: NormalizedTableColumn,
  query: TableQueryResult<TableRow>,
  localeText: TableLocaleText,
): VNode {
  const sorted = sortStateOf(query.sorting, col.field);
  const pin = col.pinned;
  const style = columnStyle(col, query.pinnedOffsets[col.field]);
  const headerText = String(col.headerName);
  const sortLabel = `${headerText}，${sorted.dir === 'asc' ? localeText.sortAsc : sorted.dir === 'desc' ? localeText.sortDesc : localeText.sortNone}`;
  const content = col.sortable
    ? h('button', {
        type: 'button',
        class: 'table__sort',
        'data-sort-field': col.field,
        'data-sort-dir': sorted.dir || 'none',
        'aria-label': sortLabel,
        title: '点击排序；Shift+点击追加多键排序',
        disabled: props.disabled || undefined,
        onClick: () => undefined,
      }, [
        h('span', { class: 'table__sort-label' }, headerText),
        h('span', { class: 'table__sort-indicator', 'aria-hidden': 'true' }, sorted.dir === 'asc' ? '▲' : sorted.dir === 'desc' ? '▼' : '↕'),
      ])
    : h('span', { class: 'table__sort-label' }, headerText);
  return h(
    'th',
    {
      scope: 'col',
      class: ['table__head-cell', `is-align-${col.align}`, pin ? 'is-pinned' : '', pin ? `is-pinned-${pin}` : ''].filter(Boolean).join(' '),
      'data-col-key': col.field,
      ...(pin ? { 'data-pinned': pin } : {}),
      ...(sorted.ariaSort ? { 'aria-sort': sorted.ariaSort } : {}),
      ...(Object.keys(style).length ? { style } : {}),
    },
    [h('span', { class: 'table__head-inner' }, [content, buildResizer(col, localeText)])],
  );
}

function isCellSlot(value: unknown): value is (row: TableRow, col: NormalizedTableColumn) => VNodeChild {
  return typeof value === 'function';
}

function buildCellContent(
  props: TableProps,
  slots: Record<string, unknown>,
  row: TableRow,
  col: NormalizedTableColumn,
): VNodeChild {
  if (typeof props.renderCell === 'function') {
    const custom = props.renderCell(row, col);
    if (custom !== undefined && custom !== null) return custom;
  }
  const cellSlot = slots['cell'];
  if (isCellSlot(cellSlot)) return cellSlot(row, col);
  const text = formatCellValue(row, col);
  if (col.cellType === 'tag') return h('span', { class: 'table__tag', 'data-tone': 'neutral' }, text);
  if (col.cellType === 'boolean') return h('span', { class: 'table__boolean', 'data-value': String(text === '是') }, text);
  return h('span', { class: 'table__cell-text' }, text);
}

function buildStateRow(colCount: number, stateClass: string, role: string | undefined, content: unknown): VNode {
  const attrs: Record<string, string> = { colspan: String(colCount), class: `table__state ${stateClass}` };
  if (role) attrs['role'] = role;
  return h('tr', { class: 'table__state-row' }, h('td', attrs, content));
}

function buildBodyRows(
  props: TableProps,
  options: ResolvedTableOptions,
  query: TableQueryResult<TableRow>,
  selectedKeys: string[],
  selectable: boolean,
): VNode[] {
  const { localeText, slots, rowKey } = options;
  const hasError = typeof props.error === 'string' && props.error.length > 0;
  const colCount = query.visibleColumns.length + (selectable ? 1 : 0);
  if (hasError) return [buildStateRow(colCount, 'table__error', 'alert', props.error)];
  if (props.loading) return [buildStateRow(colCount, 'table__loading', 'status', localeText.loading)];
  if (query.pageRows.length === 0) return [buildStateRow(colCount, 'table__empty', undefined, slots['empty'] !== undefined ? slots['empty'] : (props.emptyText ?? localeText.empty))];
  return query.pageRows.map((row, index) => {
    const key = rowKeyOf(row, index, rowKey);
    const selected = selectedKeys.includes(key);
    const rowSelectable = selectable && isRowSelectable(row, props.isRowSelectable);
    return h(
      'tr',
      {
        class: 'table__row',
        'data-row-key': key,
        ...(selected ? { 'aria-selected': 'true' } : {}),
        ...(selectable && !rowSelectable ? { 'data-disabled': 'true' } : {}),
      },
      [
        selectable
          ? h('td', { class: 'table__select-cell' }, h('input', {
              type: 'checkbox',
              class: 'table__checkbox',
              'data-row-select': key,
              'aria-label': `${localeText.selectRow} ${key}`,
              checked: selected,
              disabled: props.disabled || !rowSelectable || undefined,
            }))
          : null,
        ...query.visibleColumns.map((col) => {
          const style: Record<string, string | number> = {};
          if (col.width) style['width'] = px(col.width);
          const offset = query.pinnedOffsets[col.field];
          if (offset) {
            if (offset.side === 'start') style['inset-inline-start'] = px(offset.inset);
            else style['inset-inline-end'] = px(offset.inset);
          }
          return h(
            'td',
            {
              class: ['table__cell', `is-align-${col.align}`, col.pinned ? 'is-pinned' : '', col.pinned ? `is-pinned-${col.pinned}` : ''].filter(Boolean).join(' '),
              'data-field': col.field,
              ...(col.pinned ? { 'data-pinned': col.pinned } : {}),
              ...(Object.keys(style).length ? { style } : {}),
            },
            buildCellContent(props, slots, row, col),
          );
        }),
      ].filter(Boolean),
    );
  });
}

function buildTableChildren(
  props: TableProps,
  options: ResolvedTableOptions,
  query: TableQueryResult<TableRow>,
  selectedKeys: string[],
  summary: SelectionSummary,
  pageSelectableKeys: string[],
  selectable: boolean,
): VNodeChild[] {
  const { localeText } = options;
  const colGroup = h('colgroup', {}, [
    selectable ? h('col', { class: 'table__select-col' }) : null,
    ...query.visibleColumns.map((col) => h('col', { 'data-col': col.field, ...(col.width ? { style: { width: px(col.width) } } : {}) })),
  ].filter(Boolean));
  const bodyRows = buildBodyRows(props, options, query, selectedKeys, selectable);
  return [
    props.caption ? h('caption', { class: 'table__caption' }, props.caption) : null,
    colGroup,
    h('thead', { class: 'table__head' }, h('tr', {}, [
      selectable
        ? h('th', { scope: 'col', class: 'table__select-cell' }, h('input', {
            type: 'checkbox',
            class: 'table__checkbox',
            'data-select-all': 'page',
            'aria-label': localeText.selectAll,
            'aria-checked': summary.someSelected ? 'mixed' : summary.allSelected ? 'true' : 'false',
            checked: summary.allSelected,
            disabled: props.disabled || pageSelectableKeys.length === 0 || undefined,
          }))
        : null,
      ...query.visibleColumns.map((col) => buildHeaderCell(props, col, query, localeText)),
    ].filter(Boolean))),
    h('tbody', { class: 'table__body' }, bodyRows),
  ];
}

function buildTableFooter(props: TableProps, options: ResolvedTableOptions, query: TableQueryResult<TableRow>): VNode | null {
  const { localeText } = options;
  const hasPagination = props.pagination !== undefined || options.dataMode === 'server' || query.pagination.pageCount > 1;
  if (!hasPagination) return null;
  return h('div', { class: 'table__pagination', role: 'navigation', 'aria-label': '分页' }, [
    h('span', { class: 'table__pagination-summary', 'data-page-summary': '' }, `共 ${query.pagination.total} 条 · 第 ${query.pagination.pageIndex + 1} / ${query.pagination.pageCount} 页`),
    h('span', { class: 'table__pagination-controls' }, [
      h('button', {
        type: 'button', class: 'table__page-btn', 'data-page-action': 'prev',
        disabled: props.disabled || query.pagination.pageIndex <= 0 || undefined,
      }, localeText.previous),
      h('button', {
        type: 'button', class: 'table__page-btn', 'data-page-action': 'next',
        disabled: props.disabled || query.pagination.pageIndex >= query.pagination.pageCount - 1 || undefined,
      }, localeText.next),
    ]),
  ]);
}

function tableAriaOf(props: TableProps): Record<string, string> {
  if (props['aria-labelledby']) return { 'aria-labelledby': props['aria-labelledby'] };
  if (props.caption) return {};
  return { 'aria-label': props['aria-label'] || '数据表格' };
}

/**
 * 标准 Table 声明式入口。
 * @param {object} props 清单登记属性（未知属性直接拒绝，防止暗参数）
 * @returns VNode
 */
export function Table(props: TableProps = {}): VNode {
  const options = resolveTableOptions(props);
  const selection = resolveTableSelection(props);
  const stateInput = resolveTableQueryState(props, selection);
  const query = applyTableQuery({
    rows: options.rows,
    columns: options.columns,
    sorting: stateInput.sorting,
    columnFilters: stateInput.columnFilters,
    globalFilter: stateInput.globalFilter,
    pagination: stateInput.pagination,
    rowCount: props.rowCount,
    dataMode: options.dataMode,
    rowSelection: stateInput.rowSelection,
    selectionMode: stateInput.selectionMode,
    columnVisibility: stateInput.columnVisibility,
    columnOrder: stateInput.columnOrder,
    columnSizing: stateInput.columnSizing,
    columnPinning: stateInput.columnPinning,
  });
  const selectedKeys = query.rowSelection.selectedKeys;
  const summary = selectionSummary(query.pageRows, options.rowKey, selectedKeys);
  const pageSelectableKeys = query.pageRows
    .map((row, index) => ({ row, key: rowKeyOf(row, index, options.rowKey) }))
    .filter(({ row }) => isRowSelectable(row, props.isRowSelectable))
    .map(({ key }) => key);
  const hasError = typeof props.error === 'string' && props.error.length > 0;
  const state = props.disabled ? 'disabled' : hasError ? 'error' : props.loading ? 'loading' : query.pageRows.length === 0 ? 'empty' : selectedKeys.length > 0 ? 'selected' : 'default';
  const tableChildren = buildTableChildren(props, options, query, selectedKeys, summary, pageSelectableKeys, selection.selectable);
  const footer = buildTableFooter(props, options, query);
  const shellStyle = props.maxHeight !== undefined ? { maxHeight: px(props.maxHeight) } : undefined;
  return h(
    'div',
    {
      class: ['table-shell', props.className].filter(Boolean).join(' '),
      'data-variant': options.variant,
      'data-density': options.density,
      'data-mode': options.dataMode,
      'data-state': state,
      ...(props.stickyHeader ? { 'data-sticky-header': 'true' } : {}),
      ...(props.disabled ? { 'data-disabled': 'true' } : {}),
      ...(shellStyle ? { style: shellStyle } : {}),
    },
    [
      options.slots['toolbar'] !== undefined ? h('div', { class: 'table__toolbar' }, options.slots['toolbar']) : null,
      h('div', { class: 'table__scroll', role: 'region', 'aria-label': props['aria-label'] || props.caption || '表格滚动区域', tabindex: '0' }, [
        h('table', {
          class: 'table',
          id: props.id,
          'data-density': options.density,
          'data-variant': options.variant,
          'data-state': state,
          ...tableAriaOf(props),
          'aria-busy': props.loading ? 'true' : undefined,
          'aria-disabled': props.disabled ? 'true' : undefined,
        }, tableChildren),
      ]),
      footer,
    ].filter(Boolean),
  );
}

// 随包公开面：安装后项目仅从 ./assets/table/src/table.ts 导入，零平台引用。
export { h, cls, fragment, text, iconVNode, escapeHtml } from '#kaiwu/view-runtime';
export { renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL } from './serialize.ts';
export * from './compute-core.ts';
export * from './compute-query.ts';

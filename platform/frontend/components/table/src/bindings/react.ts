/**
 * table 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构、列模型与计算管线仍由 Table() / compute-* 唯一负责；本文件只把 React 事件接到同一套
 * sort / pagination / selection 纯函数，并把节点翻译为 React 元素。
 */
import { Table } from '../table.ts';
import type { TableProps } from '../types.d.ts';
import { toggleSort } from '../compute-core.ts';
import { applyTableQuery, toggleRowSelection, toggleAllPageSelection, rowKeyOf, isRowSelectable } from '../compute-query.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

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

interface DomTarget {
  closest?(selector: string): DomTarget | null;
  getAttribute?(name: string): string | null;
  checked?: boolean;
  value?: string;
  disabled?: boolean;
}

interface DomEvent {
  target?: DomTarget | null;
  currentTarget?: DomTarget | null;
  shiftKey?: boolean;
  nativeEvent?: { target?: DomTarget | null; shiftKey?: boolean };
}

function closestFromEvent(event: DomEvent, selector: string): DomTarget | null {
  const target = event?.target ?? event?.nativeEvent?.target ?? null;
  return target && typeof target.closest === 'function' ? target.closest(selector) : null;
}

function translateNode(
  React: Parameters<typeof toReactTableNode>[0],
  node: unknown,
  key: string | number | undefined,
  merge?: (props: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  return toReact(React as ReactApi, node, {
    ...(key === undefined ? {} : { key }),
    ...(merge ? { rootMerge: merge } : {}),
  });
}

export function toReactTableNode(React: ReactTableApi, node: unknown, key?: string | number): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
}

interface InternalTableState {
  sorting?: TableProps['sorting'];
  pagination?: TableProps['pagination'];
  rowSelection?: TableProps['rowSelection'];
}

const DEFAULTS_PAGINATION = { pageIndex: 0, pageSize: 20 };

/** 创建注入 React 运行时的 Table 组件；排序/分页/行选择复用 compute-* 纯函数并输出变更回调。 */
export function createReactTableBinding(React: ReactTableApi): (props?: ReactTableProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactTableBinding 需要注入 React.createElement');
  }
  if (typeof React.useRef !== 'function' || typeof React.useState !== 'function') {
    throw new TypeError('createReactTableBinding 需要 React.useRef 与 React.useState');
  }
  const useRef = React.useRef.bind(React);
  const useState = React.useState.bind(React);

  return function ReactTable(props: ReactTableProps = {}): unknown {
    const {
      onSortingChange, onPaginationChange, onRowSelectionChange,
      ...rest
    } = props;
    const stateRef = useRef(null) as { current: InternalTableState | null };
    if (stateRef.current === null) {
      stateRef.current = {
        ...(rest.defaultSorting === undefined ? {} : { sorting: rest.defaultSorting }),
        ...(rest.defaultPagination === undefined ? {} : { pagination: rest.defaultPagination }),
        ...(rest.defaultRowSelection === undefined ? {} : { rowSelection: rest.defaultRowSelection }),
      };
    }
    const internal = stateRef.current;
    const [, setTick] = useState(0) as [number, (next: number | ((prev: number) => number)) => void];
    const rerender = (): void => setTick((value) => value + 1);
    const { sorting: _sorting, pagination: _pagination, rowSelection: _rowSelection, ...baseProps } = rest;
    void _sorting; void _pagination; void _rowSelection;
    const effectiveSorting = rest.sorting ?? internal.sorting;
    const effectivePagination = rest.pagination ?? internal.pagination;
    const effectiveSelection = rest.rowSelection ?? internal.rowSelection;
    const viewProps: TableProps = {
      ...baseProps,
      ...(effectiveSorting === undefined ? {} : { sorting: effectiveSorting }),
      ...(effectivePagination === undefined ? {} : { pagination: effectivePagination }),
      ...(effectiveSelection === undefined ? {} : { rowSelection: effectiveSelection }),
    };

    const queryOf = (current: TableProps) => applyTableQuery({
      rows: current.rows ?? [],
      columns: current.columns ?? [],
      sorting: current.sorting,
      columnFilters: current.columnFilters,
      globalFilter: current.globalFilter,
      pagination: current.pagination,
      rowCount: current.rowCount,
      dataMode: current.dataMode,
      rowSelection: current.rowSelection ?? current.defaultRowSelection,
      selectionMode: current.selectionMode,
      columnVisibility: current.columnVisibility,
      columnOrder: current.columnOrder,
      columnSizing: current.columnSizing,
      columnPinning: current.columnPinning,
    });

    const node = Table(viewProps);
    return translateNode(React, node, undefined, (rootProps) => ({
      ...rootProps,
      onClick: (event: DomEvent) => {
        const sortButton = closestFromEvent(event, '[data-sort-field]');
        if (sortButton && !sortButton.disabled) {
          const field = sortButton.getAttribute?.('data-sort-field') ?? '';
          const currentSorting = viewProps.sorting ?? [];
          const next = toggleSort(currentSorting, field, { multi: Boolean(event.shiftKey ?? event.nativeEvent?.shiftKey) });
          if (rest.sorting === undefined) internal.sorting = next;
          onSortingChange?.(next);
          rerender();
          return;
        }
        const pageButton = closestFromEvent(event, '[data-page-action]');
        if (pageButton && !pageButton.disabled) {
          const action = pageButton.getAttribute?.('data-page-action');
          const query = queryOf(viewProps);
          const current = viewProps.pagination ?? DEFAULTS_PAGINATION;
          const pageCount = query.pagination.pageCount;
          const nextIndex = Math.min(Math.max(0, (current.pageIndex ?? 0) + (action === 'next' ? 1 : -1)), Math.max(0, pageCount - 1));
          const next = { ...current, pageIndex: nextIndex };
          if (rest.pagination === undefined) internal.pagination = next;
          onPaginationChange?.(next);
          rerender();
        }
      },
      onChange: (event: DomEvent) => {
        const selectAll = closestFromEvent(event, '[data-select-all]');
        const rowBox = selectAll ? null : closestFromEvent(event, '[data-row-select]');
        if (!selectAll && !rowBox) return;
        const mode = viewProps.selectionMode ?? viewProps.rowSelection?.mode ?? 'multiple';
        const current = viewProps.rowSelection ?? viewProps.defaultRowSelection;
        const checked = Boolean((selectAll ?? rowBox)?.checked);
        if (selectAll) {
          const query = queryOf(viewProps);
          const keys = query.pageRows
            .map((row, index) => ({ row, key: rowKeyOf(row, index, viewProps.rowKey) }))
            .filter(({ row }) => isRowSelectable(row, viewProps.isRowSelectable))
            .map(({ key }) => key);
          const next = toggleAllPageSelection(current, keys, checked);
          if (rest.rowSelection === undefined) internal.rowSelection = next;
          onRowSelectionChange?.(next);
          rerender();
          return;
        }
        const key = rowBox?.getAttribute?.('data-row-select') ?? '';
        const next = toggleRowSelection(current, key, { mode, checked });
        if (rest.rowSelection === undefined) internal.rowSelection = next;
        onRowSelectionChange?.(next);
        rerender();
      },
    }));
  };
}
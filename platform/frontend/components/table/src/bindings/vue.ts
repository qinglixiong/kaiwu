/**
 * table 的 Vue 宿主薄绑定：结构、列模型与计算管线仍由 Table() / compute-* 唯一负责。
 * 排序、分页、行选择的 DOM 事件通过根节点冒泡捕获后回到同一套 compute-* 纯函数。
 */
import { Table } from '../table.ts';
import type { TableProps } from '../types.d.ts';
import { toggleSort } from '../compute-core.ts';
import { applyTableQuery, toggleRowSelection, toggleAllPageSelection, rowKeyOf, isRowSelectable } from '../compute-query.ts';
import { toVue, type VueApi } from '#kaiwu/view-bindings';

export interface VueTableApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
}

export interface VueTableProps extends TableProps {
  onSortingChange?: (sorting: NonNullable<TableProps['sorting']>) => void;
  onPaginationChange?: (pagination: NonNullable<TableProps['pagination']>) => void;
  onRowSelectionChange?: (selection: NonNullable<TableProps['rowSelection']>) => void;
}

interface DomTarget { closest?(s: string): DomTarget | null; getAttribute?(n: string): string | null; checked?: boolean; disabled?: boolean }
interface DomEvent { target?: DomTarget | null; shiftKey?: boolean }

function closestFromEvent(event: DomEvent, selector: string): DomTarget | null {
  const target = event?.target ?? null;
  return target && typeof target.closest === 'function' ? target.closest(selector) : null;
}

export function toVueTableNode(Vue: VueTableApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueTableBinding(Vue: VueTableApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueTableBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueTableBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuTable',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const first = { ...(ctx?.attrs ?? {}), ...props } as VueTableProps;
      const internal: { sorting?: TableProps['sorting']; pagination?: TableProps['pagination']; rowSelection?: TableProps['rowSelection'] } = {
        ...(first.defaultSorting === undefined ? {} : { sorting: first.defaultSorting }),
        ...(first.defaultPagination === undefined ? {} : { pagination: first.defaultPagination }),
        ...(first.defaultRowSelection === undefined ? {} : { rowSelection: first.defaultRowSelection }),
      };
      const tick: { value: unknown } = Vue.shallowRef ? Vue.shallowRef(0) : { value: 0 };
      const rerender = (): void => { tick.value = Number(tick.value) + 1; };
      const DEFAULTS_PAGINATION = { pageIndex: 0, pageSize: 20 };
      return () => {
        const { onSortingChange, onPaginationChange, onRowSelectionChange, ...rest } = { ...(ctx?.attrs ?? {}), ...props } as VueTableProps;
        void tick.value;
        const { sorting: _s, pagination: _p, rowSelection: _r, ...baseProps } = rest;
        void _s; void _p; void _r;
        const effSorting = rest.sorting ?? internal.sorting;
        const effPagination = rest.pagination ?? internal.pagination;
        const effSelection = rest.rowSelection ?? internal.rowSelection;
        const viewProps: TableProps = {
          ...baseProps,
          ...(effSorting === undefined ? {} : { sorting: effSorting }),
          ...(effPagination === undefined ? {} : { pagination: effPagination }),
          ...(effSelection === undefined ? {} : { rowSelection: effSelection }),
        };
        const queryOf = (c: TableProps) => applyTableQuery({
          rows: c.rows ?? [], columns: c.columns ?? [], sorting: c.sorting, columnFilters: c.columnFilters,
          globalFilter: c.globalFilter, pagination: c.pagination, rowCount: c.rowCount, dataMode: c.dataMode,
          rowSelection: c.rowSelection ?? c.defaultRowSelection, selectionMode: c.selectionMode,
          columnVisibility: c.columnVisibility, columnOrder: c.columnOrder, columnSizing: c.columnSizing,
          columnPinning: c.columnPinning,
        });
        const vnode = Table(viewProps) as unknown as Record<string, unknown>;
        const origProps = (vnode['props'] ?? {}) as Record<string, unknown>;
        return toVueTableNode(Vue, {
          ...vnode,
          props: {
            ...origProps,
            onClick: (event: DomEvent) => {
              const sortButton = closestFromEvent(event, '[data-sort-field]');
              if (sortButton && !sortButton.disabled) {
                const field = sortButton.getAttribute?.('data-sort-field') ?? '';
                const next = toggleSort(viewProps.sorting ?? [], field, { multi: Boolean(event.shiftKey) });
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
                const nextIndex = Math.min(Math.max(0, (current.pageIndex ?? 0) + (action === 'next' ? 1 : -1)), Math.max(0, query.pagination.pageCount - 1));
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
          },
        });
      };
    },
  });
}

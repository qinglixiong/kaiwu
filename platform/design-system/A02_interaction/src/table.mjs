// A02 交互层 · Table 无头交互控制器
// 行为只依赖 A05 纯计算与 A03 状态模型，不碰 DOM / 框架。
// 受控/非受控：props 传入的切片（sorting/columnFilters/globalFilter/pagination/rowSelection/
// columnVisibility/columnOrder/columnSizing/columnPinning）视为受控，事件只回调不自行改源；
// 未传入的切片由控制器内部维护，并同时触发对应 onChange 回调。
import {
  normalizeColumns,
  normalizeSorting,
  toggleSort,
  normalizeColumnFilters,
  normalizePagination,
  toggleRowSelection,
  toggleAllPageSelection,
  toggleColumnVisibility,
  moveColumn,
  resizeColumn,
  resizeColumnBy,
  pinColumn,
} from '#a05';
import {
  createTableStateFromProps,
  syncTableStateWithProps,
} from '#a03';
import { defineController } from './headless/core.mjs';

function controlled(props, key) {
  return props[key] !== undefined;
}

function emitFilters(props, state, columnFilters, globalFilter) {
  props.onFilteringChange?.({ columnFilters, globalFilter });
}

function resetPageIfNeeded(state, props, helpers) {
  if (props.autoResetPageIndex === false) return state;
  const next = { ...state.pagination, pageIndex: 0 };
  if (next.pageIndex === state.pagination.pageIndex) return state;
  if (!controlled(props, 'pagination')) {
    helpers.emit('onPaginationChange', next);
    return { ...state, pagination: next };
  }
  return state;
}

export function createTableController(props = {}) {
  const columns = normalizeColumns(props.columns || [{ field: '_' }]);
  const withColumns = { ...props, columns };
  return defineController(
    'table',
    withColumns,
    () => createTableStateFromProps(withColumns),
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const updateUncontrolled = (key, value) => (controlled(p, key) ? null : { [key]: value });
      switch (ev.type) {
        case 'sort.toggle':
        case 'table.sort': {
          const field = String(ev.field ?? ev.key ?? '');
          const column = columns.find((c) => c.field === field);
          if (!column || !column.sortable) return { handled: true };
          const current = controlled(p, 'sorting') ? normalizeSorting(p.sorting) : state.sorting;
          const next = toggleSort(current, field, { multi: Boolean(ev.multi ?? ev.shiftKey), initialDir: ev.initialDir });
          emit('onSortingChange', next);
          if (controlled(p, 'sorting')) return { handled: true };
          let nextState = { ...state, sorting: next };
          if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded({ ...state, sorting: next }, p, helpers) || nextState;
          return { state: nextState, handled: true };
        }
        case 'filter.column.set':
        case 'table.filter': {
          const field = String(ev.field ?? '');
          const column = columns.find((c) => c.field === field);
          if (!column || !column.filterable) return { handled: true };
          const current = controlled(p, 'columnFilters') ? normalizeColumnFilters(p.columnFilters) : state.columnFilters;
          const raw = { ...current };
          if (ev.condition === undefined || ev.condition === null) delete raw[field];
          else raw[field] = ev.condition;
          const columnFilters = normalizeColumnFilters(raw);
          const globalFilter = controlled(p, 'globalFilter') ? String(p.globalFilter ?? '') : state.globalFilter;
          emitFilters(p, state, columnFilters, globalFilter);
          if (controlled(p, 'columnFilters')) return { handled: true };
          let nextState = { ...state, columnFilters };
          if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded(nextState, p, helpers) || nextState;
          return { state: nextState, handled: true };
        }
        case 'filter.global.set': {
          const globalFilter = String(ev.value ?? '');
          const columnFilters = controlled(p, 'columnFilters') ? normalizeColumnFilters(p.columnFilters) : state.columnFilters;
          emitFilters(p, state, columnFilters, globalFilter);
          if (controlled(p, 'globalFilter')) return { handled: true };
          let nextState = { ...state, globalFilter };
          if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded(nextState, p, helpers) || nextState;
          return { state: nextState, handled: true };
        }
        case 'page.change':
        case 'table.page.change': {
          const current = controlled(p, 'pagination') ? normalizePagination(p.pagination, p.rowCount ?? 0) : state.pagination;
          const rowCount = p.rowCount ?? current.total ?? 0;
          let pageIndex = Number.isInteger(ev.pageIndex) ? ev.pageIndex : current.pageIndex;
          if (ev.action === 'first') pageIndex = 0;
          else if (ev.action === 'last') pageIndex = Number.MAX_SAFE_INTEGER;
          else if (ev.action === 'next') pageIndex = current.pageIndex + 1;
          else if (ev.action === 'prev') pageIndex = current.pageIndex - 1;
          const next = normalizePagination({ pageIndex, pageSize: current.pageSize }, rowCount);
          emit('onPaginationChange', next);
          if (controlled(p, 'pagination')) return { handled: true };
          return { state: { ...state, pagination: next }, handled: true };
        }
        case 'page.size': {
          const current = controlled(p, 'pagination') ? normalizePagination(p.pagination, p.rowCount ?? 0) : state.pagination;
          const next = normalizePagination({ pageIndex: 0, pageSize: ev.pageSize }, p.rowCount ?? current.total ?? 0);
          emit('onPaginationChange', next);
          if (controlled(p, 'pagination')) return { handled: true };
          return { state: { ...state, pagination: next }, handled: true };
        }
        case 'row.select':
        case 'table.row.select': {
          const current = controlled(p, 'rowSelection') ? p.rowSelection : state.rowSelection;
          const mode = p.selectionMode ?? current?.mode ?? 'multiple';
          const next = toggleRowSelection(current, ev.rowKey ?? ev.key, {
            mode,
            checked: ev.checked,
            shiftKey: Boolean(ev.shiftKey),
            allKeys: ev.allKeys,
            selectableKeys: ev.selectableKeys,
          });
          emit('onRowSelectionChange', next);
          if (controlled(p, 'rowSelection')) return { handled: true };
          return { state: { ...state, rowSelection: next }, handled: true };
        }
        case 'selection.all': {
          const current = controlled(p, 'rowSelection') ? p.rowSelection : state.rowSelection;
          const next = toggleAllPageSelection(current, ev.allKeys, Boolean(ev.checked));
          emit('onRowSelectionChange', next);
          if (controlled(p, 'rowSelection')) return { handled: true };
          return { state: { ...state, rowSelection: next }, handled: true };
        }
        case 'column.visibility.toggle': {
          const column = columns.find((c) => c.field === ev.field);
          if (!column || !column.hideable) return { handled: true };
          const current = controlled(p, 'columnVisibility') ? p.columnVisibility : state.columnVisibility;
          const next = toggleColumnVisibility(current, ev.field);
          emit('onColumnVisibilityChange', next);
          if (controlled(p, 'columnVisibility')) return { handled: true };
          return { state: { ...state, columnVisibility: next }, handled: true };
        }
        case 'column.order.move': {
          const current = controlled(p, 'columnOrder') ? p.columnOrder : state.columnOrder;
          const allFields = ev.allFields || columns.map((c) => c.field);
          const next = moveColumn(current, allFields, ev.field, ev.toIndex);
          emit('onColumnOrderChange', next);
          if (controlled(p, 'columnOrder')) return { handled: true };
          return { state: { ...state, columnOrder: next }, handled: true };
        }
        case 'column.resize':
        case 'column.resize.by': {
          const column = columns.find((c) => c.field === ev.field);
          if (!column || !column.resizable) return { handled: true };
          const current = controlled(p, 'columnSizing') ? p.columnSizing : state.columnSizing;
          const next = ev.type === 'column.resize'
            ? resizeColumn(current, column, ev.width)
            : resizeColumnBy(current, column, ev.delta);
          emit('onColumnSizingChange', next);
          if (controlled(p, 'columnSizing')) return { handled: true };
          return { state: { ...state, columnSizing: next }, handled: true };
        }
        case 'column.pin': {
          const column = columns.find((c) => c.field === ev.field);
          if (!column || !column.pinnable) return { handled: true };
          const current = controlled(p, 'columnPinning') ? p.columnPinning : state.columnPinning;
          const next = pinColumn(current, ev.field, ev.pinned);
          emit('onColumnPinningChange', next);
          if (controlled(p, 'columnPinning')) return { handled: true };
          return { state: { ...state, columnPinning: next }, handled: true };
        }
        case 'keydown': {
          const key = String(ev.key ?? '');
          if (ev.context === 'column-resize') {
            const column = columns.find((c) => c.field === ev.field);
            if (!column || !column.resizable) return null;
            const step = Number(p.resizeStep ?? 16);
            const delta = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : null;
            if (delta === null) return null;
            const current = controlled(p, 'columnSizing') ? p.columnSizing : state.columnSizing;
            const next = resizeColumnBy(current, column, delta);
            emit('onColumnSizingChange', next);
            if (controlled(p, 'columnSizing')) return { handled: true };
            return { state: { ...state, columnSizing: next }, handled: true };
          }
          if (ev.context === 'sort' && (key === 'Enter' || key === ' ')) {
            const field = String(ev.field ?? '');
            const column = columns.find((c) => c.field === field);
            if (!column || !column.sortable) return { handled: true };
            const current = controlled(p, 'sorting') ? normalizeSorting(p.sorting) : state.sorting;
            const next = toggleSort(current, field, { multi: Boolean(ev.shiftKey) });
            emit('onSortingChange', next);
            if (controlled(p, 'sorting')) return { handled: true };
            let nextState = { ...state, sorting: next };
            if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded(nextState, p, helpers) || nextState;
            return { state: nextState, handled: true };
          }
          return null;
        }
        case 'state.reset': {
          const next = createTableStateFromProps(p);
          return { state: next, handled: true };
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => syncTableStateWithProps(state, { ...p, columns }),
    },
  );
}

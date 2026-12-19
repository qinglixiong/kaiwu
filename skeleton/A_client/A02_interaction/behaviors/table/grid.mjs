// 表格语义：行焦点、行打开、行勾选、列排序、翻页。
// 规则：行焦点到边界停住（不环绕）；排序三态循环；页码永远夹在有效范围内。

const NEXT_DIRECTION = { none: 'asc', asc: 'desc', desc: 'none' };

export function createTable({ rows = [], pageSize = 20, total, dispatcher }) {
  const state = { focused: 0, selected: new Set(), sort: { column: null, direction: 'none' }, page: 1 };
  const totalCount = typeof total === 'number' ? total : rows.length;

  function totalPages() {
    return Math.max(1, Math.ceil(totalCount / pageSize));
  }

  function row() {
    return rows[state.focused] || null;
  }

  function focus(index) {
    if (rows.length === 0) return null;
    const clamped = Math.min(Math.max(index, 0), rows.length - 1);
    state.focused = clamped;
    return dispatcher.dispatch('table.row.focus', { rowId: rows[clamped].id });
  }

  function move(direction) {
    if (rows.length === 0) return null;
    const target = { first: 0, last: rows.length - 1 }[direction];
    if (target !== undefined) state.focused = target;
    else {
      const delta = direction === 'prev' ? -1 : 1;
      state.focused = Math.min(Math.max(state.focused + delta, 0), rows.length - 1);
    }
    return dispatcher.dispatch('table.row.move', { direction });
  }

  function activate({ source = 'keyboard' } = {}) {
    const current = row();
    if (!current) return null;
    return dispatcher.dispatch('table.row.activate', { rowId: current.id, source });
  }

  function select({ additive = false } = {}) {
    const current = row();
    if (!current) return null;
    if (!additive) state.selected.clear();
    if (state.selected.has(current.id) && additive) state.selected.delete(current.id);
    else state.selected.add(current.id);
    return dispatcher.dispatch('table.row.select', { rowId: current.id, additive });
  }

  function sort(column) {
    const same = state.sort.column === column;
    const direction = same ? NEXT_DIRECTION[state.sort.direction] : 'asc';
    state.sort = { column: direction === 'none' ? null : column, direction };
    return dispatcher.dispatch('table.sort', { column, direction });
  }

  function setPage(page) {
    const target = Math.min(Math.max(Math.trunc(page), 1), totalPages());
    state.page = target;
    return dispatcher.dispatch('table.page.change', { page: target });
  }

  function nextPage() {
    return setPage(state.page + 1);
  }

  function prevPage() {
    return setPage(state.page - 1);
  }

  return {
    focus,
    move,
    activate,
    select,
    sort,
    setPage,
    nextPage,
    prevPage,
    focused: () => row(),
    selected: () => [...state.selected],
    sortState: () => ({ ...state.sort }),
    page: () => state.page,
    totalPages,
  };
}

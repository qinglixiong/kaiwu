// A02 无头控制器 · 导航与集合族：tabs / pagination / tree / table
import { defineController } from './core.mjs';

/* ── tabs：APG Tabs（自动/手动激活、循环漫游、跳过禁用项、Home/End） ─────────────── */
export function createTabsController(props = {}) {
  const list = (p) => (p.items ?? []).map((it) => (typeof it === 'string' ? { value: it, label: it } : it));
  const firstEnabled = (items) => items.find((it) => !it.disabled)?.value ?? '';
  const initial = (p) => p.value ?? p.defaultValue ?? firstEnabled(list(p));
  return defineController(
    'tabs',
    props,
    (p) => ({ value: initial(p), focused: initial(p) }),
    (state, ev, p) => {
      const items = list(p);
      const enabled = items.filter((it) => !it.disabled).map((it) => it.value);
      const move = (from, step) => {
        if (!enabled.length) return '';
        const at = enabled.indexOf(from);
        const pos = at < 0 ? 0 : (at + step + enabled.length) % enabled.length;
        return enabled[pos];
      };
      const select = (value) => {
        if (!enabled.includes(value) || value === state.value) return null;
        p.onValueChange?.(value);
        return p.value !== undefined ? { state: { ...state, focused: value }, handled: true } : { state: { ...state, value, focused: value } };
      };
      switch (ev.type) {
        case 'select': return select(ev.value);
        case 'focus': return enabled.includes(ev.value) ? { state: { ...state, focused: ev.value } } : null;
        case 'keydown': {
          const vertical = (p.orientation ?? 'horizontal') === 'vertical';
          const prev = vertical ? 'ArrowUp' : 'ArrowLeft';
          const next = vertical ? 'ArrowDown' : 'ArrowRight';
          let target = null;
          if (ev.key === next) target = move(state.focused ?? state.value, 1);
          else if (ev.key === prev) target = move(state.focused ?? state.value, -1);
          else if (ev.key === 'Home') target = enabled[0];
          else if (ev.key === 'End') target = enabled[enabled.length - 1];
          if (target && target !== state.focused) {
            if ((p.activation ?? 'automatic') === 'automatic') return selectTarget(state, target, p, enabled);
            return { state: { ...state, focused: target } };
          }
          if ((ev.key === 'Enter' || ev.key === ' ') && p.activation === 'manual' && state.focused) return select(state.focused);
          return null;
        }
        default: return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.value !== undefined && p.value !== state.value) return { ...state, value: p.value, focused: p.value };
        return null;
      },
    },
  );
}
function selectTarget(state, value, p, enabled) {
  if (!enabled.includes(value) || value === state.value) return null;
  p.onValueChange?.(value);
  return p.value !== undefined ? { state: { ...state, focused: value }, handled: true } : { state: { ...state, value, focused: value } };
}

/* ── pagination：页码模型（首尾 + 当前邻域 + 省略号），受控/非受控 page ───────────── */
export function paginationItems({ count, pageSize = 10, page = 1, siblingCount = 1 }) {
  const total = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const cur = Math.min(Math.max(1, page), total);
  const pages = new Set([1, total]);
  for (let i = cur - siblingCount; i <= cur + siblingCount; i++) if (i >= 1 && i <= total) pages.add(i);
  const sorted = [...pages].sort((a, b) => a - b);
  const out = [];
  let prev = 0;
  for (const pg of sorted) {
    if (pg - prev > 1) out.push({ type: 'ellipsis', index: out.length });
    out.push({ type: 'page', value: pg });
    prev = pg;
  }
  return { total, pages: out };
}
export function createPaginationController(props = {}) {
  return defineController(
    'pagination',
    props,
    () => ({ page: props.page ?? props.defaultPage ?? 1 }),
    (state, ev, p) => {
      const total = Math.max(1, Math.ceil((p.count ?? 0) / (p.pageSize ?? 10)));
      const go = (raw) => {
        const next = Math.min(Math.max(1, raw), total);
        if (next === state.page) return { handled: true };
        p.onPageChange?.(next);
        return p.page !== undefined ? { handled: true } : { state: { ...state, page: next } };
      };
      switch (ev.type) {
        case 'page.change': return go(ev.page);
        case 'next': return go(state.page + 1);
        case 'prev': return go(state.page - 1);
        case 'keydown': {
          if (ev.key === 'ArrowRight' || ev.key === 'PageDown') return go(state.page + 1);
          if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') return go(state.page - 1);
          if (ev.key === 'Home') return go(1);
          if (ev.key === 'End') return go(total);
          return null;
        }
        default: return null;
      }
    },
    { sync: (state, p) => (p.page !== undefined && p.page !== state.page ? { ...state, page: p.page } : null) },
  );
}

/* ── tree：展开/折叠、选中、可见节点扁平化与方向键漫游（APG Tree View） ─────────── */
export function treeFlat(nodes = [], expanded = [], depth = 0, out = []) {
  for (const n of nodes) {
    const hasChildren = Array.isArray(n.children) && n.children.length > 0;
    const isExpanded = expanded.includes(n.id);
    out.push({ id: n.id, name: n.name ?? n.label ?? n.id, depth, hasChildren, expanded: isExpanded, disabled: Boolean(n.disabled), node: n });
    if (hasChildren && isExpanded) treeFlat(n.children, expanded, depth + 1, out);
  }
  return out;
}
export function createTreeController(props = {}) {
  return defineController(
    'tree',
    props,
    () => ({ selected: [...(props.selected ?? props.defaultSelected ?? [])], expanded: [...(props.expanded ?? props.defaultExpanded ?? [])], focused: null }),
    (state, ev, p) => {
      const visible = treeFlat(p.nodes ?? [], state.expanded);
      const cur = visible[state.focused] ?? visible.find((v) => v.id === state.focused) ?? null;
      const idx = visible.findIndex((v) => v.id === cur?.id);
      const setSel = (ids) => {
        p.onSelectedChange?.(ids);
        return p.selected !== undefined ? { handled: true } : { state: { ...state, selected: ids } };
      };
      const setExp = (ids) => {
        const nextExp = ids;
        p.onExpandedChange?.(nextExp);
        return p.expanded !== undefined ? { handled: true } : { state: { ...state, expanded: nextExp } };
      };
      switch (ev.type) {
        case 'toggle': {
          const isExp = state.expanded.includes(ev.id);
          const nextExp = isExp ? state.expanded.filter((x) => x !== ev.id) : [...state.expanded, ev.id];
          const res = setExp(nextExp);
          return res.state ? { ...res, state: { ...res.state, focused: ev.id } } : res;
        }
        case 'select': {
          const item = visible.find((v) => v.id === ev.id);
          if (!item || item.disabled) return null;
          const multi = p.selectionMode === 'multiple';
          const next = multi ? (state.selected.includes(ev.id) ? state.selected.filter((x) => x !== ev.id) : [...state.selected, ev.id]) : state.selected.includes(ev.id) && ev.keep ? state.selected : [ev.id];
          const res = setSel(next);
          return res.state ? { ...res, state: { ...res.state, focused: ev.id } } : res;
        }
        case 'focus': {
          const i = visible.findIndex((v) => v.id === ev.id);
          return i >= 0 ? { state: { ...state, focused: i } } : null;
        }
        case 'keydown': {
          const k = ev.key;
          if (!visible.length) return null;
          const at = idx < 0 ? 0 : idx;
          if (k === 'ArrowDown') return { state: { ...state, focused: Math.min(visible.length - 1, at + 1) } };
          if (k === 'ArrowUp') return { state: { ...state, focused: Math.max(0, at - 1) } };
          if (k === 'Home') return { state: { ...state, focused: 0 } };
          if (k === 'End') return { state: { ...state, focused: visible.length - 1 } };
          if (!cur) return null;
          if (k === 'ArrowRight') {
            if (cur.hasChildren && !cur.expanded) return setExp([...state.expanded, cur.id]);
            if (cur.hasChildren && cur.expanded && visible[at + 1]) return { state: { ...state, focused: at + 1 } };
            return null;
          }
          if (k === 'ArrowLeft') {
            if (cur.hasChildren && cur.expanded) return setExp(state.expanded.filter((x) => x !== cur.id));
            const parent = [...visible].reverse().find((v) => v.id !== cur.id && v.depth < cur.depth && visible.slice(0, visible.indexOf(v)).length >= 0 && v.depth === cur.depth - 1);
            const pIdx = visible.findIndex((v) => v.depth < cur.depth && v.id !== cur.id && visible.indexOf(v) < at);
            const parentItem = pIdx >= 0 ? visible[pIdx] : null;
            return parentItem ? { state: { ...state, focused: pIdx } } : (parent ? null : null);
          }
          if (k === 'Enter' || k === ' ') {
            const next = p.selectionMode === 'multiple' ? (state.selected.includes(cur.id) ? state.selected.filter((x) => x !== cur.id) : [...state.selected, cur.id]) : [cur.id];
            const res = setSel(next);
            return res.state ? { ...res, state: { ...res.state, focused: at } } : res;
          }
          return null;
        }
        default: return null;
      }
    },
    {
      sync: (state, p) => {
        let next = state;
        if (p.selected !== undefined && JSON.stringify(p.selected) !== JSON.stringify(state.selected)) next = { ...next, selected: [...p.selected] };
        if (p.expanded !== undefined && JSON.stringify(p.expanded) !== JSON.stringify(state.expanded)) next = { ...next, expanded: [...p.expanded] };
        return next === state ? null : next;
      },
    },
  );
}

/* ── table：多键排序（Shift 追加）、行选择（Shift 区间）、分组折叠 ────────────────── */
export function rowKeyOf(row, index, rowKey) {
  if (typeof rowKey === 'function') return String(rowKey(row, index));
  if (typeof rowKey === 'string') return String(row[rowKey]);
  return String(index);
}
function tableSortResult(state, ev, p, sortNow) {
  const cur = sortNow.find((r) => r.key === ev.key);
  const nextDir = !cur ? 'asc' : cur.dir === 'asc' ? 'desc' : null;
  let next;
  if (ev.shiftKey) {
    const rest = sortNow.filter((r) => r.key !== ev.key);
    next = nextDir ? [...rest, { key: ev.key, dir: nextDir }] : rest;
  } else {
    next = nextDir ? [{ key: ev.key, dir: nextDir }] : [];
  }
  p.onSortChange?.(next);
  return p.sort !== undefined ? { handled: true } : { state: { ...state, sort: next } };
}

function tableSelectResult(state, ev, p, selNow) {
  if (ev.type === 'select.all') {
    const keys = (ev.allKeys ?? []).map(String);
    const checked = Boolean(ev.checked);
    const next = checked ? [...new Set([...selNow, ...keys])] : selNow.filter((k) => !keys.includes(k));
    p.onSelectionChange?.(next);
    return p.selectedKeys !== undefined ? { state: { ...state, anchor: null }, handled: true } : { state: { ...state, selectedKeys: next, anchor: null } };
  }
  const key = String(ev.key);
  const checked = ev.checked !== undefined ? Boolean(ev.checked) : !selNow.includes(key);
  let next;
  if (ev.shiftKey && state.anchor && state.anchor !== key) {
    const keys = (ev.allKeys ?? []).map(String);
    const a = keys.indexOf(state.anchor);
    const b = keys.indexOf(key);
    if (a >= 0 && b >= 0) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const range = keys.slice(lo, hi + 1);
      next = checked ? [...new Set([...selNow, ...range])] : selNow.filter((k) => !range.includes(k));
    } else next = checked ? [...new Set([...selNow, key])] : selNow.filter((k) => k !== key);
  } else {
    next = checked ? [...new Set([...selNow, key])] : selNow.filter((k) => k !== key);
  }
  p.onSelectionChange?.(next);
  const anchor = ev.shiftKey ? state.anchor : key;
  return p.selectedKeys !== undefined ? { state: { ...state, anchor }, handled: true } : { state: { ...state, selectedKeys: next, anchor } };
}

function commitTableWidths(state, p, widthsNow, next) {
  const changed = JSON.stringify(next) !== JSON.stringify(widthsNow);
  if (changed) p.onColumnWidthsChange?.(next);
  return p.columnWidths !== undefined ? { handled: true } : { state: { ...state, columnWidths: next } };
}

function tableResizeResult(state, ev, p, { widthsNow, minWidth }) {
  switch (ev.type) {
    case 'col.resize.start': {
      const startWidth = Math.max(minWidth, Number(widthsNow[ev.key] ?? ev.width ?? 120));
      return { state: { ...state, resizing: { key: String(ev.key), startX: Number(ev.clientX ?? 0), startWidth } } };
    }
    case 'col.resize.move': {
      if (!state.resizing) return null;
      const width = Math.max(minWidth, Math.round(state.resizing.startWidth + (Number(ev.clientX ?? 0) - state.resizing.startX)));
      const next = { ...widthsNow, [state.resizing.key]: width };
      if (JSON.stringify(next) === JSON.stringify(widthsNow)) return { handled: true };
      p.onColumnWidthsChange?.(next);
      return p.columnWidths !== undefined ? { state: { ...state, resizing: { ...state.resizing, startWidth: width, startX: Number(ev.clientX ?? 0) }, handled: true } } : { state: { ...state, columnWidths: next } };
    }
    case 'col.resize.end':
      return state.resizing ? { state: { ...state, resizing: null } } : null;
    case 'col.resize.by': {
      const cur = Math.max(minWidth, Number(widthsNow[ev.key] ?? 120));
      const next = { ...widthsNow, [ev.key]: Math.max(minWidth, Math.round(cur + Number(ev.delta ?? 0))) };
      if (next[ev.key] === widthsNow[ev.key]) return { handled: true };
      return commitTableWidths(state, p, widthsNow, next);
    }
    default:
      return null;
  }
}

export function createTableController(props = {}) {
  return defineController(
    'table',
    props,
    () => ({ sort: [...(props.sort ?? props.defaultSort ?? [])], selectedKeys: [...(props.selectedKeys ?? [])], collapsedGroups: [], anchor: null, columnWidths: { ...Object.fromEntries((props.columns ?? []).filter((c) => c && c.width !== undefined).map((c) => [c.key, c.width])), ...(props.columnWidths ?? props.defaultColumnWidths ?? {}) }, scrollTop: 0, resizing: null }),
    (state, ev, p) => {
      const sortNow = p.sort !== undefined ? p.sort : state.sort;
      const selNow = p.selectedKeys !== undefined ? p.selectedKeys : state.selectedKeys;
      const widthsNow = p.columnWidths !== undefined ? p.columnWidths : state.columnWidths;
      const minWidth = Math.max(24, Number(p.minColumnWidth ?? 64));
      const commitWidths = (next) => commitTableWidths(state, p, widthsNow, next);
      switch (ev.type) {
        case 'sort.cycle':
          return tableSortResult(state, ev, p, sortNow);
        case 'select.toggle':
        case 'select.all':
          return tableSelectResult(state, ev, p, selNow);
        case 'group.toggle': {
          const id = String(ev.key);
          const collapsed = state.collapsedGroups.includes(id) ? state.collapsedGroups.filter((x) => x !== id) : [...state.collapsedGroups, id];
          return { state: { ...state, collapsedGroups: collapsed } };
        }
        case 'scroll': {
          const top = Math.max(0, Number(ev.top ?? 0));
          if (top === state.scrollTop) return { handled: true };
          p.onScroll?.(top);
          return { state: { ...state, scrollTop: top } };
        }
        case 'col.resize.start':
        case 'col.resize.move':
        case 'col.resize.end':
        case 'col.resize.by':
          return tableResizeResult(state, ev, p, { widthsNow, minWidth });
        default: return null;
      }
    },
    {
      sync: (state, p) => {
        let next = state;
        if (p.sort !== undefined && JSON.stringify(p.sort) !== JSON.stringify(state.sort)) next = { ...next, sort: [...p.sort] };
        if (p.selectedKeys !== undefined && JSON.stringify(p.selectedKeys) !== JSON.stringify(state.selectedKeys)) next = { ...next, selectedKeys: [...p.selectedKeys] };
        if (p.columnWidths !== undefined && JSON.stringify(p.columnWidths) !== JSON.stringify(state.columnWidths)) next = { ...next, columnWidths: { ...p.columnWidths } };
        return next === state ? null : next;
      },
    },
  );
}

// A05 端侧计算层 · Table 行选择（纯函数）
// 语义：按 rowKey 识别行；跨页按 key 保留；Shift 区间只作用于传入的当前页可见 keys；
// 表头全选只作用于当前页（select all filtered 为后续 planned 能力）。

export function rowKeyOf(row, index, rowKey) {
  if (typeof rowKey === 'function') return String(rowKey(row, index));
  if (typeof rowKey === 'string' && rowKey) return String(row?.[rowKey]);
  if (row && typeof row === 'object' && row.id !== undefined) return String(row.id);
  return String(index);
}

export function normalizeRowSelection(input, mode = 'multiple') {
  const safeMode = mode === 'single' ? 'single' : 'multiple';
  const source = Array.isArray(input) ? { selectedKeys: input } : input && typeof input === 'object' ? input : {};
  const keys = Array.isArray(source.selectedKeys) ? source.selectedKeys.map(String) : [];
  const unique = safeMode === 'single' ? [...new Set(keys)].slice(-1) : [...new Set(keys)];
  return {
    mode: safeMode,
    selectedKeys: unique,
    anchorKey: source.anchorKey === undefined || source.anchorKey === null ? null : String(source.anchorKey),
  };
}

export function isRowSelectable(row, selectable) {
  if (typeof selectable === 'function') return Boolean(selectable(row));
  return true;
}

export function selectableKeysOf(rows, rowKey, selectable) {
  return rows
    .map((row, index) => ({ row, key: rowKeyOf(row, index, rowKey) }))
    .filter(({ row }) => isRowSelectable(row, selectable))
    .map(({ key }) => key);
}

export function toggleRowSelection(selection, key, options = {}) {
  const state = normalizeRowSelection(selection, options.mode ?? selection?.mode);
  const target = String(key);
  const selectable = options.selectableKeys ? new Set(options.selectableKeys.map(String)) : null;
  if (selectable && !selectable.has(target)) return state;
  const checked = options.checked === undefined ? !state.selectedKeys.includes(target) : Boolean(options.checked);
  if (state.mode === 'single') {
    return { mode: 'single', selectedKeys: checked ? [target] : [], anchorKey: checked ? target : null };
  }
  let selected = state.selectedKeys;
  if (options.shiftKey && state.anchorKey && state.anchorKey !== target && Array.isArray(options.allKeys)) {
    const keys = options.allKeys.map(String);
    const a = keys.indexOf(state.anchorKey);
    const b = keys.indexOf(target);
    if (a >= 0 && b >= 0) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const range = keys.slice(lo, hi + 1).filter((k) => !selectable || selectable.has(k));
      selected = checked ? [...new Set([...selected, ...range])] : selected.filter((k) => !range.includes(k));
    } else {
      selected = checked ? [...new Set([...selected, target])] : selected.filter((k) => k !== target);
    }
  } else {
    selected = checked ? [...new Set([...selected, target])] : selected.filter((k) => k !== target);
  }
  return { mode: 'multiple', selectedKeys: selected, anchorKey: options.shiftKey ? target : target };
}

export function toggleAllPageSelection(selection, allKeys, checked) {
  const state = normalizeRowSelection(selection, selection?.mode ?? 'multiple');
  const keys = [...new Set((allKeys || []).map(String))];
  if (state.mode === 'single') {
    return { mode: 'single', selectedKeys: checked && keys.length ? [keys[0]] : [], anchorKey: checked && keys.length ? keys[0] : null };
  }
  const selected = checked ? [...new Set([...state.selectedKeys, ...keys])] : state.selectedKeys.filter((k) => !keys.includes(k));
  return { mode: 'multiple', selectedKeys: selected, anchorKey: null };
}

export function selectionSummary(rows, rowKey, selectedKeys) {
  const keys = rows.map((row, index) => rowKeyOf(row, index, rowKey));
  const set = new Set(selectedKeys || []);
  const selectedOnPage = keys.filter((k) => set.has(k)).length;
  return {
    pageCount: keys.length,
    selectedOnPage,
    allSelected: keys.length > 0 && selectedOnPage === keys.length,
    someSelected: selectedOnPage > 0 && selectedOnPage < keys.length,
  };
}

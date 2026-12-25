// A05 端侧计算层 · Table 列模型（纯函数：零 DOM、零框架、零 IO）
// 行业通行列定义语义（对齐 AG Grid / MUI X / TanStack Table 的公开概念）：
//   field/headerName/width/minWidth/maxWidth/sortable/filterable/hideable/resizable/pinnable/pinned/align/valueFormatter
// 不接收未知列参数，避免暗参数与内部方言。

export const COLUMN_TYPES = Object.freeze(['text', 'number', 'boolean', 'date', 'tag']);
export const COLUMN_ALIGNS = Object.freeze(['start', 'center', 'end']);

const COLUMN_KEYS = new Set([
  'field', 'headerName', 'width', 'minWidth', 'maxWidth',
  'sortable', 'filterable', 'hideable', 'resizable', 'pinnable', 'pinned',
  'align', 'cellType', 'valueFormatter', 'sortComparator', 'accessorFn',
  'globalFilterable', 'hide',
]);

function positiveNumber(value, name, field) {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new TypeError(`Table 列 ${field} 的 ${name} 必须是正数`);
  }
  return value;
}

export function normalizeColumns(columns) {
  if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('Table 必须提供非空 columns 数组');
  const seen = new Set();
  return columns.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`Table columns[${index}] 必须是列定义对象`);
    for (const key of Object.keys(raw)) {
      if (!COLUMN_KEYS.has(key)) throw new TypeError(`Table 列定义含未登记属性：${key}`);
    }
    const field = raw.field;
    if (typeof field !== 'string' || !field.trim()) throw new TypeError(`Table columns[${index}].field 必须是非空字符串`);
    if (seen.has(field)) throw new TypeError(`Table 列 field 重复：${field}`);
    seen.add(field);
    const headerName = raw.headerName === undefined ? field : raw.headerName;
    if (typeof headerName !== 'string' || !headerName.trim()) throw new TypeError(`Table 列 ${field} 的 headerName 必须是非空字符串`);
    const cellType = raw.cellType ?? 'text';
    if (!COLUMN_TYPES.includes(cellType)) throw new RangeError(`Table 列 ${field} 的 cellType 不在标准取值内：${String(cellType)}`);
    const align = raw.align ?? (cellType === 'number' ? 'end' : 'start');
    if (!COLUMN_ALIGNS.includes(align)) throw new RangeError(`Table 列 ${field} 的 align 不在标准取值内：${String(align)}`);
    const pinned = raw.pinned ?? null;
    if (pinned !== null && pinned !== 'start' && pinned !== 'end') throw new RangeError(`Table 列 ${field} 的 pinned 只能是 start / end / null`);
    if (raw.sortComparator !== undefined && typeof raw.sortComparator !== 'function') throw new TypeError(`Table 列 ${field} 的 sortComparator 必须是函数`);
    if (raw.valueFormatter !== undefined && typeof raw.valueFormatter !== 'function') throw new TypeError(`Table 列 ${field} 的 valueFormatter 必须是函数`);
    if (raw.accessorFn !== undefined && typeof raw.accessorFn !== 'function') throw new TypeError(`Table 列 ${field} 的 accessorFn 必须是函数`);
    const minWidth = positiveNumber(raw.minWidth, 'minWidth', field);
    const maxWidth = positiveNumber(raw.maxWidth, 'maxWidth', field);
    const width = positiveNumber(raw.width, 'width', field);
    if (minWidth !== undefined && maxWidth !== undefined && minWidth > maxWidth) {
      throw new RangeError(`Table 列 ${field} 的 minWidth 不能大于 maxWidth`);
    }
    return {
      field,
      headerName,
      width,
      minWidth,
      maxWidth,
      sortable: raw.sortable !== false,
      filterable: raw.filterable !== false,
      hideable: raw.hideable !== false,
      resizable: raw.resizable !== false,
      pinnable: raw.pinnable !== false,
      pinned,
      align,
      cellType,
      valueFormatter: raw.valueFormatter,
      sortComparator: raw.sortComparator,
      accessorFn: raw.accessorFn,
      globalFilterable: raw.globalFilterable !== false,
      hide: raw.hide === true,
    };
  });
}

export function columnValue(row, column) {
  if (typeof column.accessorFn === 'function') return column.accessorFn(row);
  return row?.[column.field];
}

/** 视图呈现列：按 columnOrder → 过滤隐藏 → 套用 columnSizing / columnPinning */
export function resolveColumns(columns, { columnOrder = [], columnVisibility = {}, columnSizing = {}, columnPinning = {} } = {}) {
  const normalized = normalizeColumns(columns);
  const byField = new Map(normalized.map((c) => [c.field, c]));
  const ordered = [];
  for (const field of columnOrder || []) {
    const col = byField.get(field);
    if (!col) continue;
    ordered.push(col);
    byField.delete(field);
  }
  for (const col of normalized) if (byField.has(col.field)) ordered.push(col);
  const pinnedStart = new Set(columnPinning.start || []);
  const pinnedEnd = new Set(columnPinning.end || []);
  const visible = [];
  for (const col of ordered) {
    if (columnVisibility[col.field] === false || (columnVisibility[col.field] === undefined && col.hide)) continue;
    const sized = columnSizing[col.field];
    const width = typeof sized === 'number' && sized > 0 ? sized : col.width;
    const pinned = pinnedStart.has(col.field) ? 'start' : pinnedEnd.has(col.field) ? 'end' : col.pinned;
    visible.push({ ...col, width, pinned });
  }
  return visible;
}

/** 固定列偏移计算：按可见列顺序返回字段 → 逻辑定位，供 A01 输出 CSS 逻辑属性 */
export function computePinnedOffsets(columns, fallbackWidth = 120) {
  const offsets = {};
  let start = 0;
  for (const col of columns) {
    if (col.pinned !== 'start') continue;
    const width = col.width ?? fallbackWidth;
    offsets[col.field] = { side: 'start', inset: start, width };
    start += width;
  }
  let end = 0;
  for (let i = columns.length - 1; i >= 0; i--) {
    const col = columns[i];
    if (col.pinned !== 'end') continue;
    const width = col.width ?? fallbackWidth;
    offsets[col.field] = { side: 'end', inset: end, width };
    end += width;
  }
  return offsets;
}

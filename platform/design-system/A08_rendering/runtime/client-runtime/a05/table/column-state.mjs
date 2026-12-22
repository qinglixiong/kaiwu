// A05 端侧计算层 · Table 列状态（显隐 / 顺序 / 宽度 / 固定，纯函数）

export const DEFAULT_COLUMN_WIDTH = 120;
export const MIN_COLUMN_WIDTH = 48;
export const MAX_COLUMN_WIDTH = 1200;

export function normalizeColumnVisibility(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [field, visible] of Object.entries(input)) {
    if (typeof visible === 'boolean') out[field] = visible;
  }
  return out;
}

export function normalizeColumnOrder(input) {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((v) => typeof v === 'string' && v))];
}

export function normalizeColumnSizing(input, columns = []) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  const byField = new Map(columns.map((c) => [c.field, c]));
  for (const [field, raw] of Object.entries(input)) {
    const value = typeof raw === 'object' && raw !== null ? raw.width : raw;
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) continue;
    const col = byField.get(field);
    const min = Math.max(MIN_COLUMN_WIDTH, Number(col?.minWidth) || 0);
    const max = Math.min(MAX_COLUMN_WIDTH, Number(col?.maxWidth) || MAX_COLUMN_WIDTH);
    out[field] = Math.round(Math.min(Math.max(n, min), Math.max(min, max)));
  }
  return out;
}

export function normalizeColumnPinning(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const pick = (list) => (Array.isArray(list) ? [...new Set(list.filter((v) => typeof v === 'string' && v))] : []);
  return { start: pick(source.start), end: pick(source.end) };
}

export function toggleColumnVisibility(visibility, field) {
  const next = { ...normalizeColumnVisibility(visibility) };
  next[field] = next[field] === false;
  return next;
}

export function setColumnVisibility(visibility, field, visible) {
  return { ...normalizeColumnVisibility(visibility), [field]: Boolean(visible) };
}

export function moveColumn(order, allFields, field, toIndex) {
  const base = normalizeColumnOrder(order);
  const rest = base.filter((f) => allFields.includes(f));
  for (const f of allFields) if (!rest.includes(f)) rest.push(f);
  const from = rest.indexOf(field);
  if (from < 0) return base;
  const [item] = rest.splice(from, 1);
  const target = Math.min(Math.max(0, Number.isInteger(toIndex) ? toIndex : from), rest.length);
  rest.splice(target, 0, item);
  return rest;
}

export function resizeColumn(sizing, column, width) {
  const key = typeof column === 'string' ? column : column.field;
  const min = Math.max(MIN_COLUMN_WIDTH, Number(column?.minWidth) || 0);
  const max = Math.min(MAX_COLUMN_WIDTH, Number(column?.maxWidth) || MAX_COLUMN_WIDTH);
  const nextWidth = Math.round(Math.min(Math.max(Number(width) || 0, min), Math.max(min, max)));
  return { ...normalizeColumnSizing(sizing, [column]), [key]: nextWidth };
}

export function resizeColumnBy(sizing, column, delta, fallbackWidth = DEFAULT_COLUMN_WIDTH) {
  const field = typeof column === 'string' ? column : column.field;
  const current = Number(sizing?.[field] ?? column?.width) || fallbackWidth;
  return resizeColumn(sizing, column || field, current + Number(delta || 0));
}

export function pinColumn(pinning, field, pinned) {
  const next = normalizeColumnPinning(pinning);
  const start = next.start.filter((f) => f !== field);
  const end = next.end.filter((f) => f !== field);
  if (pinned === 'start') start.push(field);
  else if (pinned === 'end') end.push(field);
  return { start, end };
}

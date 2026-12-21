/**
 * D01 领域服务 · 资源 CSV 编解码（S27，纯函数、零 IO）。
 * 口径：RFC 4180 引号/逗号/换行/双引号转义 + UTF-8 BOM 容忍 + 公式注入防护（OWASP CSV Injection）。
 */
export class CsvError extends Error {
  constructor(message, code = 'CSV_INVALID') {
    super(message);
    this.name = 'CsvError';
    this.code = code;
    this.status = 400;
  }
}

const FORMULA_LEAD = new Set(['=', '+', '-', '@', '\t', '\r']);

/** 导出单元格：对象/数组转 JSON；字符串若以公式触发字符开头则加单引号前缀。 */
export function guardCsvCell(value, { formulaGuard = true } = {}) {
  if (value === undefined || value === null) return '';
  let text;
  if (typeof value === 'object') text = JSON.stringify(value);
  else text = String(value);
  if (formulaGuard && typeof value === 'string' && text.length > 0 && FORMULA_LEAD.has(text[0])) {
    return `'${text}`;
  }
  return text;
}

function escapeCell(text) {
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** 对象数组 → CSV 文本。columns 可为字段名数组或 [{name,label}]；表头默认字段名（便于往返导入）。 */
export function objectsToCsv(columns, rows, { formulaGuard = true, bom = false, header = true } = {}) {
  if (!Array.isArray(columns) || columns.length === 0) throw new CsvError('columns 必须是非空数组');
  if (!Array.isArray(rows)) throw new CsvError('rows 必须是数组');
  const names = columns.map((c) => (typeof c === 'string' ? c : c?.name));
  if (names.some((n) => typeof n !== 'string' || !n)) throw new CsvError('columns 每项必须有 name');
  const lines = [];
  if (header) lines.push(names.map(escapeCell).join(','));
  for (const row of rows) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) throw new CsvError('rows 每项必须是对象');
    lines.push(names.map((n) => escapeCell(guardCsvCell(row[n], { formulaGuard }))).join(','));
  }
  const text = lines.join('\r\n');
  return bom ? `\uFEFF${text}` : text;
}

/** CSV 文本 → 二维数组（保留空行中的空单元格；容忍 BOM 与 CRLF）。 */
export function parseCsv(text) {
  if (typeof text !== 'string') throw new CsvError('CSV 输入必须是字符串');
  const src = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  if (src === '') return [];
  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      cell += ch; i += 1; continue;
    }
    if (ch === '"') {
      if (cell !== '') throw new CsvError('双引号只能出现在单元格开头或转义位置');
      inQuotes = true; i += 1; continue;
    }
    if (ch === ',') { row.push(cell); cell = ''; i += 1; continue; }
    if (ch === '\r' || ch === '\n') {
      row.push(cell); cell = '';
      matrix.push(row); row = [];
      if (ch === '\r' && src[i + 1] === '\n') i += 2; else i += 1;
      continue;
    }
    cell += ch; i += 1;
  }
  if (inQuotes) throw new CsvError('CSV 含未闭合的引号', 'CSV_QUOTE_UNCLOSED');
  if (cell !== '' || row.length > 0 || matrix.length === 0) {
    row.push(cell);
    matrix.push(row);
  }
  return matrix;
}

function unguardCell(raw) {
  if (typeof raw === 'string' && raw.length >= 2 && raw[0] === "'" && FORMULA_LEAD.has(raw[1])) return raw.slice(1);
  return raw;
}

/** CSV 文本 → { headers, rows: [{header: value}] }；空行忽略；重复表头报错。 */
export function csvToObjects(text, { formulaGuard = true } = {}) {
  const matrix = parseCsv(text);
  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0].map((h) => h.trim());
  if (headers.some((h) => !h)) throw new CsvError('CSV 表头不能为空');
  if (new Set(headers).size !== headers.length) throw new CsvError('CSV 表头不能重复');
  const rows = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r];
    if (cells.length === 1 && cells[0] === '') continue;
    if (cells.length !== headers.length) throw new CsvError(`CSV 第 ${r + 1} 行列数（${cells.length}）与表头（${headers.length}）不一致`, 'CSV_COLUMN_MISMATCH');
    const obj = {};
    for (let c = 0; c < headers.length; c += 1) {
      const value = formulaGuard ? unguardCell(cells[c]) : cells[c];
      obj[headers[c]] = value === '' ? undefined : value;
    }
    rows.push(obj);
  }
  return { headers, rows };
}

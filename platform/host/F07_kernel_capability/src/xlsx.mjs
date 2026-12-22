/**
 * F07 内核能力 · 最小 XLSX 读写（S30，纯 .mjs + Node 内置 zlib，零第三方依赖）。
 * 能力：ZIP 打包/解包（store/deflate + CRC32 校验）、OOXML 最小工作簿读写、
 * 文件/行/列/单元格上限、公式注入防护（= + - @ 开头文本加单引号）、坏 zip/畸形表拒绝。
 * 说明：XLSX 是文件格式（IO 能力），放 F07 而不是纯内核 D01；上层经 C05 注入。
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';

export class XlsxError extends Error {
  constructor(message, code = 'XLSX_INVALID', status = 400) {
    super(message);
    this.name = 'XlsxError';
    this.code = code;
    this.status = status;
  }
}

const LIMITS = Object.freeze({
  maxFileBytes: 20 * 1024 * 1024,
  maxUncompressedBytes: 100 * 1024 * 1024,
  maxRows: 50000,
  maxColumns: 200,
  maxCellLength: 32000,
});

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const u16 = (n) => [n & 0xff, (n >>> 8) & 0xff];
const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const utf8 = (s) => new TextEncoder().encode(String(s));
const utf8Decode = (bytes) => new TextDecoder().decode(bytes);
const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const xmlUnescape = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const FORMULA_LEAD = new Set(['=', '+', '-', '@', '\t', '\r']);

function formulaGuard(value) {
  if (typeof value !== 'string' || !value) return value;
  return FORMULA_LEAD.has(value[0]) ? `'${value}` : value;
}

/** 组装 ZIP（deflate）并写出中央目录；entries: [{name, data:Uint8Array|string}] */
export function buildZip(entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new XlsxError('ZIP 至少需要一个条目');
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = utf8(entry.name);
    const raw = typeof entry.data === 'string' ? utf8(entry.data) : entry.data;
    if (!(raw instanceof Uint8Array)) throw new XlsxError('ZIP 条目数据必须是字符串或 Uint8Array');
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Uint8Array.from([
      ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(8), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(compressed.length), ...u32(raw.length), ...u16(name.length), ...u16(0),
      ...name,
    ]);
    chunks.push(local, compressed);
    central.push({ name: entry.name, crc, compressedSize: compressed.length, size: raw.length, offset });
    offset += local.length + compressed.length;
  }
  const centralStart = offset;
  for (const c of central) {
    const name = utf8(c.name);
    const rec = Uint8Array.from([
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(8), ...u16(0), ...u16(0),
      ...u32(c.crc), ...u32(c.compressedSize), ...u32(c.size), ...u16(name.length), ...u16(0), ...u16(0),
      ...u16(0), ...u16(0), ...u32(0), ...u32(c.offset), ...name,
    ]);
    chunks.push(rec);
    offset += rec.length;
  }
  const centralSize = offset - centralStart;
  chunks.push(Uint8Array.from([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(central.length), ...u16(central.length),
    ...u32(centralSize), ...u32(centralStart), ...u16(0),
  ]));
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

/** 解包 ZIP；校验签名、中央目录、CRC 与解压后总大小上限。 */
export function parseZip(input, { maxFileBytes = LIMITS.maxFileBytes, maxUncompressedBytes = LIMITS.maxUncompressedBytes } = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) throw new XlsxError('空文件不是合法 ZIP', 'XLSX_BAD_ZIP');
  if (bytes.length > maxFileBytes) throw new XlsxError(`文件超过大小上限 ${maxFileBytes} 字节`, 'XLSX_TOO_LARGE', 413);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const min = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= min; i -= 1) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new XlsxError('找不到 ZIP 结束目录（坏 zip）', 'XLSX_BAD_ZIP');
  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > bytes.length) throw new XlsxError('ZIP 中央目录越界（坏 zip）', 'XLSX_BAD_ZIP');
  const entries = new Map();
  let totalOut = 0;
  let p = cdOffset;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) throw new XlsxError('ZIP 中央目录损坏', 'XLSX_BAD_ZIP');
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const compressedSize = dv.getUint32(p + 20, true);
    const size = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = utf8Decode(bytes.slice(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (localOffset + 30 > bytes.length || dv.getUint32(localOffset, true) !== 0x04034b50) throw new XlsxError(`ZIP 条目头损坏：${name}`, 'XLSX_BAD_ZIP');
    const lNameLen = dv.getUint16(localOffset + 26, true);
    const lExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compressedSize > bytes.length) throw new XlsxError(`ZIP 条目数据越界：${name}`, 'XLSX_BAD_ZIP');
    const compressed = bytes.slice(dataStart, dataStart + compressedSize);
    let raw;
    if (method === 0) raw = compressed;
    else if (method === 8) {
      try { raw = new Uint8Array(inflateRawSync(compressed)); }
      catch { throw new XlsxError(`ZIP 条目解压失败：${name}`, 'XLSX_BAD_ZIP'); }
    } else throw new XlsxError(`不支持的 ZIP 压缩方式 ${method}`, 'XLSX_BAD_ZIP');
    if (raw.length !== size || crc32(raw) !== crc) throw new XlsxError(`ZIP 条目校验失败：${name}`, 'XLSX_BAD_ZIP');
    totalOut += raw.length;
    if (totalOut > maxUncompressedBytes) throw new XlsxError('解压后体积超过上限（疑似 zip 炸弹）', 'XLSX_TOO_LARGE', 413);
    entries.set(name, raw);
  }
  return entries;
}

function colName(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function colIndex(ref) {
  const m = /^([A-Z]+)\d+$/.exec(String(ref || ''));
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** 写出最小 XLSX：columns [{name,label?}] 或由首行对象键推导；rows 为对象数组。 */
export function writeXlsx({ sheetName = 'Sheet1', columns, rows = [], limits = {} } = {}) {
  const lim = { ...LIMITS, ...limits };
  if (!Array.isArray(rows)) throw new XlsxError('rows 必须是数组');
  if (rows.length + 1 > lim.maxRows) throw new XlsxError(`行数超过上限 ${lim.maxRows}`, 'XLSX_TOO_LARGE', 413);
  const cols = Array.isArray(columns) && columns.length
    ? columns.map((c) => (typeof c === 'string' ? { name: c, label: c } : { name: c.name, label: c.label ?? c.name }))
    : Object.keys(rows[0] ?? {}).map((name) => ({ name, label: name }));
  if (cols.length === 0) throw new XlsxError('没有可导出的列');
  if (cols.length > lim.maxColumns) throw new XlsxError(`列数超过上限 ${lim.maxColumns}`, 'XLSX_TOO_LARGE', 413);
  for (const c of cols) if (typeof c.name !== 'string' || !c.name) throw new XlsxError('columns 每项必须有 name');
  const allRows = [cols.map((c) => c.label), ...rows.map((row) => cols.map((c) => formulaGuard(row?.[c.name])))];
  const sheetRows = allRows.map((cells, r) => {
    const cXml = cells.map((value, c) => {
      const ref = `${colName(c)}${r + 1}`;
      if (value === undefined || value === null || value === '') return `<c r="${ref}" t="inlineStr"><is><t></t></is></c>`;
      if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
      if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
      const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
      if (text.length > lim.maxCellLength) throw new XlsxError(`第 ${r + 1} 行单元格超长`, 'XLSX_TOO_LARGE', 413);
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(text)}</t></is></c>`;
    }).join('');
    return `<row r="${r + 1}">${cXml}</row>`;
  }).join('');
  const safeName = String(sheetName || 'Sheet1').replace(/[\\/?*\[\]:]/g, '_').slice(0, 31) || 'Sheet1';
  const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = [
    {
      name: '[Content_Types].xml',
      data: `${xmlHead}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      data: `${xmlHead}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(safeName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: `${xmlHead}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`,
    },
  ];
  const zip = buildZip(files);
  if (zip.length > lim.maxFileBytes) throw new XlsxError(`导出文件超过大小上限 ${lim.maxFileBytes} 字节`, 'XLSX_TOO_LARGE', 413);
  return Buffer.from(zip);
}

function readSharedStrings(xml) {
  const out = [];
  for (const m of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const texts = [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => xmlUnescape(x[1]));
    out.push(texts.join(''));
  }
  return out;
}

/** 读取 XLSX 首个工作表：返回 { sheetName, headers, rows:[{header:value}] }。 */
export function readXlsx(input, options = {}) {
  const lim = { ...LIMITS, ...options };
  const entries = parseZip(input, lim);
  const workbook = entries.get('xl/workbook.xml');
  const sheet = entries.get('xl/worksheets/sheet1.xml');
  if (!workbook || !sheet) throw new XlsxError('XLSX 缺少 workbook 或工作表（畸形表）', 'XLSX_MALFORMED');
  const workbookXml = utf8Decode(workbook);
  const sheetName = xmlUnescape(/<sheet\b[^>]*name="([^"]*)"/.exec(workbookXml)?.[1] ?? 'Sheet1');
  const sharedXml = entries.get('xl/sharedStrings.xml');
  const shared = sharedXml ? readSharedStrings(utf8Decode(sharedXml)) : [];
  const sheetXml = utf8Decode(sheet);
  const matrix = [];
  let maxCol = 0;
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (matrix.length + 1 > lim.maxRows) throw new XlsxError(`行数超过上限 ${lim.maxRows}`, 'XLSX_TOO_LARGE', 413);
    const cells = [];
    let auto = 0;
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2] ?? '';
      const ref = /\br="([^"]+)"/.exec(attrs)?.[1];
      const idx = ref ? colIndex(ref) : auto;
      auto = idx + 1;
      if (idx < 0) throw new XlsxError('XLSX 单元格引用非法', 'XLSX_MALFORMED');
      if (idx >= lim.maxColumns) throw new XlsxError(`列数超过上限 ${lim.maxColumns}`, 'XLSX_TOO_LARGE', 413);
      maxCol = Math.max(maxCol, idx + 1);
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      let value;
      if (type === 'inlineStr') {
        value = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => xmlUnescape(x[1])).join('');
      } else {
        const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
        if (type === 's') value = shared[Number(raw)] ?? '';
        else if (type === 'b') value = raw === '1';
        else if (type === 'str' || type === 'e') value = xmlUnescape(raw);
        else if (raw === '') value = '';
        else {
          const num = Number(raw);
          value = Number.isFinite(num) ? num : xmlUnescape(raw);
        }
      }
      if (typeof value === 'string' && value.length > lim.maxCellLength) throw new XlsxError(`单元格超长（上限 ${lim.maxCellLength}）`, 'XLSX_TOO_LARGE', 413);
      cells[idx] = value;
    }
    if (cells.some((c) => c !== undefined)) matrix.push(cells);
  }
  if (matrix.length === 0) return { sheetName, headers: [], rows: [] };
  const headers = Array.from({ length: maxCol }, (_, i) => String(matrix[0][i] ?? '').trim());
  if (headers.some((h) => !h)) throw new XlsxError('XLSX 表头不能为空', 'XLSX_HEADER_INVALID');
  if (new Set(headers).size !== headers.length) throw new XlsxError('XLSX 表头不能重复', 'XLSX_HEADER_INVALID');
  const rows = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r];
    if (!cells || cells.every((c) => c === undefined || c === '')) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c += 1) {
      const v = cells[c];
      obj[headers[c]] = v === '' ? undefined : v;
    }
    rows.push(obj);
  }
  if (rows.length + 1 > lim.maxRows) throw new XlsxError(`行数超过上限 ${lim.maxRows}`, 'XLSX_TOO_LARGE', 413);
  return { sheetName, headers, rows };
}

export { LIMITS as XLSX_LIMITS, FORMULA_LEAD as XLSX_FORMULA_LEAD };

/**
 * D01 领域服务层 · 声明式报表/看板/打印纯规则（S30）
 * 纯函数：报表规格校验、聚合/分组/时间桶、CSV/XLSX 导出数据、纯 SVG 图表与安全打印 HTML。
 * 不 eval、不碰 IO；时间桶用纯整数历法计算（不依赖 Date）。
 */
import { assertCondition, evaluateCondition, escapeHtmlText, readPath, renderTemplateString } from './automation-rules.mjs';
import { objectsToCsv } from './crud-csv.mjs';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const METRIC_KINDS = new Set(['count', 'sum', 'avg', 'min', 'max', 'countDistinct']);
const BUCKETS = new Set(['day', 'week', 'month']);

export function assertReportSpec(spec) {
  if (!isPlainObject(spec)) throw new Error('报表规格必须是对象');
  if (typeof spec.name !== 'string' || !spec.name.trim()) throw new Error('报表 name 必填');
  if (typeof spec.resource !== 'string' || !spec.resource.trim()) throw new Error('报表 resource 必填');
  if (spec.filter !== undefined && spec.filter !== null) assertCondition(spec.filter, 'report.filter');
  const groupBy = spec.groupBy ?? [];
  if (!Array.isArray(groupBy) || groupBy.length > 4) throw new Error('report.groupBy 最多 4 项');
  for (const g of groupBy) {
    if (typeof g === 'string') continue;
    if (!isPlainObject(g) || typeof g.field !== 'string' || !g.field) throw new Error('groupBy 项必须是字段名或 {field,bucket?,as?}');
    if (g.bucket !== undefined && !BUCKETS.has(g.bucket)) throw new Error(`不支持的时间桶：${String(g.bucket)}`);
  }
  if (!Array.isArray(spec.metrics) || spec.metrics.length === 0) throw new Error('report.metrics 至少一项');
  for (const m of spec.metrics) {
    if (!isPlainObject(m) || !METRIC_KINDS.has(m.kind)) throw new Error(`不支持的聚合：${String(m?.kind)}`);
    if (m.kind !== 'count' && (typeof m.field !== 'string' || !m.field)) throw new Error(`${m.kind} 聚合必须提供 field`);
  }
  if (spec.sort !== undefined) {
    if (!isPlainObject(spec.sort) || typeof spec.sort.key !== 'string' || !spec.sort.key) throw new Error('report.sort 必须是 {key,direction}');
  }
  if (spec.limit !== undefined && (!Number.isInteger(spec.limit) || spec.limit <= 0)) throw new Error('report.limit 必须是正整数');
  return spec;
}

function daysFromCivil(y, m, d) {
  const yy = y - (m <= 2 ? 1 : 0);
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  let zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return { y: y + (m <= 2 ? 1 : 0), m, d };
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

function daysOfValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value / 86400000);
  if (typeof value !== 'string' || !value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return daysFromCivil(y, m, d);
}

export function timeBucketOf(value, unit) {
  const days = daysOfValue(value);
  if (days === null) return '';
  if (unit === 'day') {
    const { y, m, d } = civilFromDays(days);
    return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  }
  if (unit === 'week') {
    const monday = days - ((days + 3) % 7);
    const { y, m, d } = civilFromDays(monday);
    return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  }
  const { y, m } = civilFromDays(days);
  return `${pad(y, 4)}-${pad(m)}`;
}

function groupDef(item) {
  if (typeof item === 'string') return { field: item, bucket: null, key: item, label: item };
  return { field: item.field, bucket: item.bucket ?? null, key: item.as ?? (item.bucket ? `${item.field}_${item.bucket}` : item.field), label: item.label ?? item.as ?? (item.bucket ? `${item.field}(${item.bucket})` : item.field) };
}

function metricDef(m, index) {
  return {
    kind: m.kind,
    field: m.field,
    as: m.as ?? (m.kind === 'count' && !m.field ? 'count' : `${m.kind}_${m.field}`),
    label: m.label ?? m.as ?? (m.kind === 'count' && !m.field ? '条数' : `${m.kind}(${m.field})`),
    index,
  };
}

function aggregateValues(values, kind) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (kind === 'count') return values.length;
  if (kind === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (kind === 'avg') return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
  if (kind === 'min') return nums.length ? Math.min(...nums) : null;
  if (kind === 'max') return nums.length ? Math.max(...nums) : null;
  if (kind === 'countDistinct') return new Set(values.filter((v) => v !== undefined && v !== null).map((v) => JSON.stringify(v))).size;
  return null;
}

/** 运行报表：分组/聚合/时间桶/过滤/排序/限量；口径纯函数可单测。 */
export function runReport(rows, rawSpec) {
  const spec = assertReportSpec(rawSpec);
  if (!Array.isArray(rows)) throw new TypeError('rows 必须是数组');
  const groups = spec.groupBy ?? [];
  const defs = groups.map(groupDef);
  const metrics = spec.metrics.map(metricDef);
  const filtered = spec.filter ? rows.filter((row) => evaluateCondition(spec.filter, row)) : rows;
  const buckets = new Map();
  for (const row of filtered) {
    const keys = defs.map((d) => {
      const raw = readPath(row, d.field);
      return d.bucket ? timeBucketOf(raw, d.bucket) : raw;
    });
    const groupKey = JSON.stringify(keys);
    if (!buckets.has(groupKey)) buckets.set(groupKey, { keys, rows: [] });
    buckets.get(groupKey).rows.push(row);
  }
  let outRows = [...buckets.values()].map(({ keys, rows: groupRows }) => {
    const out = {};
    defs.forEach((d, i) => { out[d.key] = keys[i] ?? null; });
    for (const m of metrics) {
      const values = m.kind === 'count' && !m.field ? groupRows.map(() => 1) : groupRows.map((r) => readPath(r, m.field));
      out[m.as] = aggregateValues(values, m.kind);
    }
    return out;
  });
  if (spec.sort) {
    const dir = spec.sort.direction === 'desc' ? -1 : 1;
    outRows.sort((a, b) => {
      const x = a[spec.sort.key];
      const y = b[spec.sort.key];
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return x > y ? dir : -dir;
    });
  }
  if (spec.limit) outRows = outRows.slice(0, spec.limit);
  const columns = [
    ...defs.map((d) => ({ key: d.key, name: d.key, label: d.label })),
    ...metrics.map((m) => ({ key: m.as, name: m.as, label: m.label })),
  ];
  return { name: spec.name, resource: spec.resource, columns, rows: outRows, sourceRows: filtered.length };
}

export function reportToCsv(report) {
  return objectsToCsv(report.columns, report.rows, { formulaGuard: true, bom: true });
}

const svgEscape = (v) => escapeHtmlText(v);
const fmt = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);

export function renderKpiSvg({ label = '', value = '', unit = '' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="110" role="img" aria-label="${svgEscape(label)}"><rect width="220" height="110" rx="10" fill="#f5f7fb"/><text x="16" y="30" font-size="13" fill="#667085">${svgEscape(label)}</text><text x="16" y="74" font-size="30" font-weight="700" fill="#1d2939">${svgEscape(value)}${svgEscape(unit)}</text></svg>`;
}

export function renderBarChartSvg({ title = '', items = [], width = 520, height = 260 } = {}) {
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  const pad = { l: 40, r: 16, t: 36, b: 42 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const step = items.length ? plotW / items.length : plotW;
  const bars = items.map((item, i) => {
    const h = (Math.max(0, Number(item.value) || 0) / max) * plotH;
    const x = pad.l + i * step + 4;
    const y = pad.t + plotH - h;
    return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(Math.max(1, step - 8))}" height="${fmt(h)}" fill="#4f7cff"/><text x="${fmt(x + Math.max(1, step - 8) / 2)}" y="${fmt(y - 4)}" text-anchor="middle" font-size="10" fill="#344054">${svgEscape(fmt(item.value))}</text><text x="${fmt(x + Math.max(1, step - 8) / 2)}" y="${height - 16}" text-anchor="middle" font-size="10" fill="#667085">${svgEscape(item.label)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img" aria-label="${svgEscape(title)}"><text x="${pad.l}" y="22" font-size="14" font-weight="700" fill="#1d2939">${svgEscape(title)}</text><line x1="${pad.l}" y1="${pad.t + plotH}" x2="${width - pad.r}" y2="${pad.t + plotH}" stroke="#d0d5dd"/>${bars}</svg>`;
}

export function renderLineChartSvg({ title = '', items = [], width = 520, height = 260 } = {}) {
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  const pad = { l: 40, r: 16, t: 36, b: 42 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const pts = items.map((item, i) => {
    const x = pad.l + (items.length <= 1 ? plotW / 2 : (plotW * i) / (items.length - 1));
    const y = pad.t + plotH - ((Math.max(0, Number(item.value) || 0) / max) * plotH);
    return [x, y];
  });
  const polyline = pts.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(' ');
  const dots = pts.map(([x, y], i) => `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="3" fill="#12b76a"/><text x="${fmt(x)}" y="${height - 16}" text-anchor="middle" font-size="10" fill="#667085">${svgEscape(items[i].label)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img" aria-label="${svgEscape(title)}"><text x="${pad.l}" y="22" font-size="14" font-weight="700" fill="#1d2939">${svgEscape(title)}</text><line x1="${pad.l}" y1="${pad.t + plotH}" x2="${width - pad.r}" y2="${pad.t + plotH}" stroke="#d0d5dd"/><polyline fill="none" stroke="#12b76a" stroke-width="2" points="${polyline}"/>${dots}</svg>`;
}

export function renderPieChartSvg({ title = '', items = [], size = 260 } = {}) {
  const total = items.reduce((n, i) => n + Math.max(0, Number(i.value) || 0), 0);
  const colors = ['#4f7cff', '#12b76a', '#f79009', '#f04438', '#7a5af8', '#06aed4'];
  const cx = size / 2;
  const cy = size / 2 + 12;
  const r = size * 0.3;
  let angle = -Math.PI / 2;
  const slices = items.map((item, i) => {
    const value = Math.max(0, Number(item.value) || 0);
    const frac = total > 0 ? value / total : 0;
    const a2 = angle + frac * Math.PI * 2;
    const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    const large = frac > 0.5 ? 1 : 0;
    const path = frac >= 1 ? `M ${fmt(cx)} ${fmt(cy - r)} A ${r} ${r} 0 1 1 ${fmt(cx - 0.01)} ${fmt(cy - r)} Z` : `M ${fmt(cx)} ${fmt(cy)} L ${fmt(x1)} ${fmt(y1)} A ${r} ${r} 0 ${large} 1 ${fmt(x2)} ${fmt(y2)} Z`;
    angle = a2;
    return `<path d="${path}" fill="${colors[i % colors.length]}"/><title>${svgEscape(item.label)}: ${svgEscape(fmt(value))}</title>`;
  }).join('');
  const legend = items.map((item, i) => `<text x="8" y="${size - 14 + (i % 2) * 0 - 0}" font-size="9" fill="${colors[i % colors.length]}" transform="translate(${i * 64}, 0)">● ${svgEscape(item.label)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size + 18}" role="img" aria-label="${svgEscape(title)}"><text x="12" y="20" font-size="14" font-weight="700" fill="#1d2939">${svgEscape(title)}</text>${slices}<g transform="translate(8, ${size + 4})">${legend}</g></svg>`;
}

export function renderTableSvg({ title = '', columns = [], rows = [], width = 640 } = {}) {
  const rowH = 24;
  const colW = columns.length ? width / columns.length : width;
  const height = 46 + (rows.length + 1) * rowH;
  const head = columns.map((c, i) => `<text x="${fmt(8 + i * colW)}" y="40" font-size="11" font-weight="700" fill="#344054">${svgEscape(c.label ?? c.name ?? c.key)}</text>`).join('');
  const body = rows.map((row, ri) => columns.map((c, ci) => `<text x="${fmt(8 + ci * colW)}" y="${fmt(40 + (ri + 1) * rowH)}" font-size="11" fill="#475467">${svgEscape(row[c.key ?? c.name] ?? '')}</text>`).join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img" aria-label="${svgEscape(title)}"><rect width="${width}" height="${height}" fill="#fff"/><text x="8" y="20" font-size="14" font-weight="700" fill="#1d2939">${svgEscape(title)}</text><line x1="0" y1="48" x2="${width}" y2="48" stroke="#d0d5dd"/>${head}${body}</svg>`;
}

export function assertDashboardSpec(spec) {
  if (!isPlainObject(spec) || typeof spec.name !== 'string' || !spec.name) throw new Error('看板规格必须有 name');
  if (!Array.isArray(spec.widgets) || spec.widgets.length === 0) throw new Error('看板 widgets 必须非空');
  for (const w of spec.widgets) {
    if (!isPlainObject(w) || !['report', 'kpi', 'chart'].includes(w.type)) throw new Error('看板 widget.type 只支持 report/kpi/chart');
  }
  return spec;
}

export function renderDashboardHtml(spec, rendered = {}) {
  assertDashboardSpec(spec);
  const widgets = spec.widgets.map((w, i) => {
    const content = rendered[w.id] ?? rendered[String(i)] ?? '';
    const span = Number.isInteger(w.span) && w.span >= 1 && w.span <= 12 ? w.span : 6;
    return `<section class="kw-widget" style="grid-column:span ${span}">${w.title ? `<h3>${escapeHtmlText(w.title)}</h3>` : ''}${content}</section>`;
  }).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtmlText(spec.title ?? spec.name)}</title><style>body{font-family:system-ui,sans-serif;padding:16px}.kw-grid{display:grid;grid-template-columns:repeat(12,1fr);gap:12px}.kw-widget{border:1px solid #eaecf0;border-radius:10px;padding:10px;background:#fff}svg{max-width:100%;height:auto}</style></head><body><h1>${escapeHtmlText(spec.title ?? spec.name)}</h1><div class="kw-grid">${widgets}</div></body></html>`;
}

/** 打印模板渲染：占位符默认 HTML 转义；页眉/页脚/水印全部转义；含分页与打印样式。 */
export function renderPrintHtml({ title = '', template = '', data = {}, header = '', footer = '', watermark = '', pageNumber = true } = {}) {
  if (typeof template !== 'string' || !template) throw new Error('打印模板不能为空');
  let body = renderTemplateString(template, data, { escapeHtml: true });
  if (watermark) body += `<div class="kw-watermark" aria-hidden="true">${escapeHtmlText(watermark)}</div>`;
  const pageCss = pageNumber ? '@page{@bottom-center{content:counter(page)}}' : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtmlText(title)}</title><style>@page{margin:16mm}${pageCss}body{font-family:system-ui,sans-serif;color:#1d2939;margin:0;padding:16mm}.kw-print-header{font-size:12px;color:#667085;border-bottom:1px solid #d0d5dd;padding-bottom:6px;margin-bottom:12px}.kw-print-footer{font-size:12px;color:#667085;border-top:1px solid #d0d5dd;padding-top:6px;margin-top:16px}.kw-page{position:relative;overflow:hidden}.kw-watermark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:64px;color:rgba(0,0,0,.06);transform:rotate(-24deg);pointer-events:none}@media print{.kw-toolbar{display:none}.kw-page{page-break-after:always}}</style></head><body><div class="kw-toolbar"><button type="button" onclick="window.print()">打印 / 导出 PDF</button></div><article class="kw-page">${header ? `<header class="kw-print-header">${escapeHtmlText(header)}</header>` : ''}${body}${footer ? `<footer class="kw-print-footer">${escapeHtmlText(footer)}</footer>` : ''}</article></body></html>`;
}

export function renderBatchPrintHtml({ title = '批量打印', template, rows = [], header = '', footer = '', watermark = '', pageNumber = true } = {}) {
  if (!Array.isArray(rows)) throw new TypeError('批量打印 rows 必须是数组');
  const pages = rows.map((row, i) => {
    const html = renderPrintHtml({ title: `${title}-${i + 1}`, template, data: row, header, footer, watermark, pageNumber });
    return html.match(/<article class="kw-page">([\s\S]*)<\/article>/)?.[1] ?? '';
  });
  const pageCss = pageNumber ? '@page{@bottom-center{content:counter(page)}}' : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtmlText(title)}</title><style>@page{margin:16mm}${pageCss}body{font-family:system-ui,sans-serif;color:#1d2939;margin:0;padding:16mm}.kw-print-header{font-size:12px;color:#667085;border-bottom:1px solid #d0d5dd;padding-bottom:6px;margin-bottom:12px}.kw-print-footer{font-size:12px;color:#667085;border-top:1px solid #d0d5dd;padding-top:6px;margin-top:16px}.kw-page{position:relative;overflow:hidden}.kw-watermark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:64px;color:rgba(0,0,0,.06);transform:rotate(-24deg);pointer-events:none}@media print{.kw-toolbar{display:none}.kw-page{page-break-after:always}}</style></head><body>${pages.map((p) => `<article class="kw-page">${p}</article>`).join('')}</body></html>`;
}

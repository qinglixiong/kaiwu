/**
 * A01 视图层 · 数据运营页面投影（S30）
 * 报表/看板/打印预览/导入向导只做安全 HTML 投影；业务权限与口径均由服务端 C01/C05 权威裁决。
 */
import { escapeHtml } from './crud-view.mjs';

export function buildReportView(spec, report) {
  if (!spec || !report) throw new TypeError('buildReportView 需要报表规格与结果');
  return {
    name: report.name,
    title: spec.title ?? report.name,
    resource: report.resource,
    columns: (report.columns ?? []).map((c) => ({ key: c.key, name: c.name ?? c.key, label: c.label ?? c.name ?? c.key })),
    rows: report.rows ?? [],
    sourceRows: report.sourceRows ?? 0,
  };
}

export function renderReportPage({ report, dashboardHtml = '', printHtml = '', canExport = true, canPrint = true } = {}) {
  const view = report?.columns ? report : buildReportView({ name: report?.name, title: report?.title }, report);
  const head = view.columns.map((c) => `<th data-column="${escapeHtml(c.key)}">${escapeHtml(c.label)}</th>`).join('');
  const body = view.rows.map((row) => `<tr>${view.columns.map((c) => `<td>${escapeHtml(row[c.key] ?? '')}</td>`).join('')}</tr>`).join('');
  const toolbar = [
    canExport ? '<button type="button" data-action="report-export" data-format="csv">导出 CSV</button><button type="button" data-action="report-export" data-format="xlsx">导出 XLSX</button>' : '',
    canPrint ? '<button type="button" data-action="print-preview">打印预览</button>' : '',
  ].join('');
  return `<section class="kw-data-ops kw-report" data-resource="${escapeHtml(view.resource ?? '')}" data-report="${escapeHtml(view.name ?? '')}"><header><h2>${escapeHtml(view.title ?? view.name ?? '报表')}</h2><div class="kw-toolbar">${toolbar}</div></header><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${dashboardHtml ? `<div class="kw-dashboard">${dashboardHtml}</div>` : ''}${printHtml ? `<div class="kw-print-preview">${printHtml}</div>` : ''}</section>`;
}

export function renderImportWizard({ resource, columns = [], jobs = [], canImport = true } = {}) {
  const fieldRows = columns.map((c) => `<option value="${escapeHtml(c.name ?? c)}">${escapeHtml(c.label ?? c.name ?? c)}</option>`).join('');
  const jobRows = jobs.map((j) => `<tr><td>${escapeHtml(j.id)}</td><td>${escapeHtml(j.type)}</td><td>${escapeHtml(j.status)}</td><td>${escapeHtml(j.progress)}%</td><td>${escapeHtml(j.errorCount ?? 0)}</td></tr>`).join('');
  return `<section class="kw-data-ops kw-import-wizard" data-resource="${escapeHtml(resource ?? '')}"><header><h2>导入向导</h2></header>${canImport ? '<input type="file" accept=".csv,.xlsx" data-action="import-file"><div data-action="import-mapping">' + fieldRows + '</div><button type="button" data-action="import-dry-run">预检</button><button type="button" data-action="import-submit">开始导入</button>' : '<p>当前账号无导入权限</p>'}<table class="kw-jobs"><thead><tr><th>任务</th><th>类型</th><th>状态</th><th>进度</th><th>错误数</th></tr></thead><tbody>${jobRows}</tbody></table><button type="button" data-action="import-error-report">下载错误报告</button></section>`;
}

export function renderPrintPreview({ title = '打印预览', html = '' } = {}) {
  return `<section class="kw-data-ops kw-print-preview-shell"><header><h2>${escapeHtml(title)}</h2><button type="button" data-action="print">浏览器打印 / PDF</button></header><div class="kw-print-preview" data-action="print-content">${html}</div></section>`;
}

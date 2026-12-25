/**
 * C01 应用服务层 · 报表/看板/打印用例（S30）
 * 报表、看板、打印与导出全部复用 dataOps 的可见行集合（权限/行级条件/共享/脱敏同口径）。
 */
import { readPermissionOf, permissionsOf } from '#b07';
import {
  assertReportSpec, runReport, reportToCsv, renderTableSvg, renderKpiSvg,
  renderBarChartSvg, renderLineChartSvg, renderPieChartSvg, renderDashboardHtml,
  renderPrintHtml, renderBatchPrintHtml, compileRowCondition,
} from '#d01';
import { ForbiddenError, ValidationError, NotFoundError } from './errors.mjs';

function configError(message) {
  const error = new Error(`报表装配配置错误：${message}`);
  error.status = 500;
  error.code = 'REPORT_CONFIG_INVALID';
  return error;
}

async function assertFieldPermissionsImpl(__ctx, spec, user) {
  const { dataOps, collectFilterFields } = __ctx;

    const contract = dataOps.contract(spec.resource);
    const fields = new Set();
    for (const g of spec.groupBy ?? []) fields.add(typeof g === 'string' ? g : g.field);
    for (const m of spec.metrics ?? []) if (m.field) fields.add(m.field);
    if (spec.filter) collectFilterFields(spec.filter, fields);
    for (const name of fields) {
      const field = (contract.fields ?? []).find((f) => f.name === name);
      if (!field) continue;
      const need = readPermissionOf(contract, field);
      if (need && !(await dataOps.can(user, need))) throw new ForbiddenError(`无权在报表中使用字段「${field.label || name}」`);
    }

}

function collectFilterFieldsImpl(__ctx, cond, out) {
  const { collectFilterFields } = __ctx;

    if (!cond || typeof cond !== 'object') return;
    if ('all' in cond) return cond.all.forEach((c) => collectFilterFields(c, out));
    if ('any' in cond) return cond.any.forEach((c) => collectFilterFields(c, out));
    if ('not' in cond) return collectFilterFields(cond.not, out);
    if (cond.field) out.add(String(cond.field).split('.')[0]);

}

function specOfImpl(__ctx, name) {
  const { reportMap } = __ctx;

    const spec = reportMap.get(name);
    if (!spec) throw new NotFoundError('报表', String(name));
    return spec;

}

async function runImpl(__ctx, { name, user, tenant, filter } = {}) {
  const { dataOps, readModel, assertFieldPermissions, specOf } = __ctx;

    const base = specOf(name);
    const contract = dataOps.contract(base.resource);
    if (!(await dataOps.can(user, permissionsOf(contract).list))) throw new ForbiddenError('没有报表查询权限');
    await assertFieldPermissions(base, user);
    const spec = filter ? { ...base, filter: base.filter ? { all: [base.filter, filter] } : filter } : base;
    assertReportSpec(spec);
    const rows = base.readModel === true && readModel && typeof readModel.rows === 'function'
      ? await dataOps.secureRows({ resource: spec.resource, user, tenant, rows: await readModel.rows({ resource: spec.resource, tenant }) })
      : await dataOps.allRows({ resource: spec.resource, user, tenant });
    const report = runReport(rows, spec);
    return report;

}

async function exportReportImpl(__ctx, { name, format = 'csv', user, tenant, filter } = {}) {
  const { xlsx, run } = __ctx;

    const report = await run({ name, user, tenant, filter });
    if (format === 'csv') return { format, contentType: 'text/csv;charset=utf-8', body: reportToCsv(report), report };
    if (format === 'xlsx') {
      if (!xlsx || typeof xlsx.writeXlsx !== 'function') throw configError('导出 XLSX 需要注入 writeXlsx');
      const body = xlsx.writeXlsx({ sheetName: report.name, columns: report.columns, rows: report.rows });
      return { format, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body, report };
    }
    throw new ValidationError(`不支持的报表导出格式：${format}`);

}

async function dashboardImpl(__ctx, { name, user, tenant } = {}) {
  const { dashboardMap, run } = __ctx;

    const spec = dashboardMap.get(name);
    if (!spec) throw new NotFoundError('看板', String(name));
    const rendered = {};
    const results = {};
    for (const [i, w] of spec.widgets.entries()) {
      const key = w.id ?? String(i);
      if (w.type === 'kpi') {
        if (w.report) {
          const r = await run({ name: w.report, user, tenant });
          const metric = w.metric ?? r.columns[r.columns.length - 1]?.key;
          const value = r.rows.reduce((n, row) => n + Number(row[metric] ?? 0), 0);
          results[key] = { value, metric };
          rendered[key] = renderKpiSvg({ label: w.title ?? w.report, value, unit: w.unit ?? '' });
        } else {
          results[key] = { value: w.value ?? 0 };
          rendered[key] = renderKpiSvg({ label: w.title ?? '', value: w.value ?? 0, unit: w.unit ?? '' });
        }
      } else if (w.type === 'report') {
        const r = await run({ name: w.report, user, tenant });
        results[key] = r;
        const chart = w.chart ?? 'table';
        if (chart === 'table' || chart === 'svg-table') {
          rendered[key] = renderTableSvg({ title: w.title ?? r.name, columns: r.columns, rows: r.rows });
        } else {
          const dim = r.columns[0]?.key;
          const metric = w.metric ?? r.columns[r.columns.length - 1]?.key;
          const items = r.rows.map((row) => ({ label: String(row[dim] ?? ''), value: Number(row[metric] ?? 0) }));
          const fn = chart === 'line' ? renderLineChartSvg : chart === 'pie' ? renderPieChartSvg : renderBarChartSvg;
          rendered[key] = fn({ title: w.title ?? r.name, items });
        }
      } else if (w.type === 'chart') {
        const r = await run({ name: w.report, user, tenant });
        results[key] = r;
        const dim = w.dimension ?? r.columns[0]?.key;
        const metric = w.metric ?? r.columns[r.columns.length - 1]?.key;
        const items = r.rows.map((row) => ({ label: String(row[dim] ?? ''), value: Number(row[metric] ?? 0) }));
        const fn = w.chart === 'line' ? renderLineChartSvg : w.chart === 'pie' ? renderPieChartSvg : w.chart === 'kpi' ? null : renderBarChartSvg;
        rendered[key] = fn ? fn({ title: w.title ?? r.name, items }) : renderKpiSvg({ label: w.title ?? '', value: items.reduce((n, i) => n + i.value, 0) });
      }
    }
    return { spec, html: renderDashboardHtml(spec, rendered), rendered, results };

}

async function printImpl(__ctx, { resource, user, tenant, template, header, footer, watermark, title, filter, batch = false } = {}) {
  const { dataOps } = __ctx;

    if (!resource && !template) throw new ValidationError('打印需要 resource 或 template');
    const rows = resource ? await dataOps.allRows({ resource, user, tenant, filter }) : [];
    const options = { title: title ?? '打印', template, header, footer, watermark };
    if (batch) return { html: renderBatchPrintHtml({ ...options, rows }), count: rows.length };
    return { html: renderPrintHtml({ ...options, data: rows[0] ?? {}, header, footer, watermark }), count: rows.length };

}

export function createReportService({ dataOps, reports = {}, dashboards = {}, xlsx = null, readModel = null } = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'dataOps': { get: () => dataOps, enumerable: true }, 'reports': { get: () => reports, enumerable: true }, 'dashboards': { get: () => dashboards, enumerable: true }, 'xlsx': { get: () => xlsx, enumerable: true }, 'readModel': { get: () => readModel, enumerable: true }, 'reportMap': { get: () => reportMap, enumerable: true }, 'dashboardMap': { get: () => dashboardMap, enumerable: true }, 'assertFieldPermissions': { get: () => assertFieldPermissions, enumerable: true }, 'collectFilterFields': { get: () => collectFilterFields, enumerable: true }, 'specOf': { get: () => specOf, enumerable: true }, 'run': { get: () => run, enumerable: true }, 'exportReport': { get: () => exportReport, enumerable: true }, 'dashboard': { get: () => dashboard, enumerable: true }, 'print': { get: () => print, enumerable: true } });
  if (!dataOps || typeof dataOps.allRows !== 'function' || typeof dataOps.can !== 'function') throw configError('需要 dataOps');
  const reportMap = new Map();
  for (const spec of Object.values(reports)) {
    assertReportSpec(spec);
    reportMap.set(spec.name, spec);
  }
  const dashboardMap = new Map();
  for (const spec of Object.values(dashboards)) {
    if (!spec || typeof spec.name !== 'string' || !Array.isArray(spec.widgets)) throw configError('dashboard 规格非法');
    dashboardMap.set(spec.name, spec);
  }

  const assertFieldPermissions = (...args) => assertFieldPermissionsImpl(__ctx, ...args);
  const collectFilterFields = (...args) => collectFilterFieldsImpl(__ctx, ...args);
  const specOf = (...args) => specOfImpl(__ctx, ...args);

  const run = (...args) => runImpl(__ctx, ...args);

  const exportReport = (...args) => exportReportImpl(__ctx, ...args);

  const dashboard = (...args) => dashboardImpl(__ctx, ...args);

  const print = (...args) => printImpl(__ctx, ...args);

  return Object.freeze({
    run, exportReport, dashboard, print,
    registerReport(spec) { assertReportSpec(spec); reportMap.set(spec.name, spec); },
    registerDashboard(spec) { if (!spec || !spec.name) throw configError('dashboard 需要 name'); dashboardMap.set(spec.name, spec); },
    listReports: () => [...reportMap.values()],
  });
}

/** A06 数据访问层 · 数据运营客户端（S30）：报表/看板/导出/异步任务/打印，统一同源 fetch。 */
export class DataOpsClient {
  constructor({ baseUrl = '', fetchImpl = globalThis.fetch, headers = {} } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('需要 fetchImpl');
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
    this.headers = { ...headers };
  }
  async request(path, { method = 'GET', body } = {}) {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...this.headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const contentType = res.headers?.get?.('content-type') ?? '';
    if (!res.ok) {
      let detail;
      try { detail = await res.json(); } catch { detail = {}; }
      const error = new Error(detail.message ?? `请求失败：${res.status}`);
      error.status = res.status; error.code = detail.code ?? 'REQUEST_FAILED'; throw error;
    }
    if (contentType.includes('application/json')) return res.json();
    return res.text();
  }
  runReport(name, filter) { return this.request('/data-ops/reports/run', { method: 'POST', body: { name, filter } }); }
  dashboard(name) { return this.request('/data-ops/dashboards/run', { method: 'POST', body: { name } }); }
  exportReport(name, format = 'csv', filter) { return this.request('/data-ops/reports/export', { method: 'POST', body: { name, format, filter } }); }
  submitImport(payload) { return this.request('/data-ops/imports', { method: 'POST', body: payload }); }
  submitExport(payload) { return this.request('/data-ops/exports', { method: 'POST', body: payload }); }
  getJob(id) { return this.request(`/data-ops/jobs/${encodeURIComponent(id)}`); }
  errorReport(id) { return this.request(`/data-ops/jobs/${encodeURIComponent(id)}/errors`); }
  print(resource, payload = {}) { return this.request('/data-ops/print', { method: 'POST', body: { resource, ...payload } }); }
}
export function createDataOpsClient(options) { return new DataOpsClient(options); }

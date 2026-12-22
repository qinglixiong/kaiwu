/** A03 状态层 · 数据运营导入向导与报表筛选状态（S30，纯 reducer）。 */
export function createImportWizardState() {
  return { step: 'select', fileName: '', format: '', mapping: {}, dryRun: null, jobId: null, error: null };
}
export function reduceImportWizard(state, event = {}) {
  const next = { ...state };
  if (event.type === 'file-selected') {
    next.fileName = String(event.name ?? '');
    next.format = String(event.name ?? '').toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
    next.step = 'map';
    next.error = null;
  } else if (event.type === 'mapping-changed') {
    next.mapping = { ...next.mapping, [event.source]: event.target };
  } else if (event.type === 'dry-run-finished') {
    next.dryRun = event.result ?? null;
    next.step = 'preview';
  } else if (event.type === 'import-submitted') {
    next.jobId = event.jobId ?? null;
    next.step = 'running';
  } else if (event.type === 'job-progress') {
    next.job = event.job ?? next.job;
    if (event.job?.status === 'done') next.step = 'done';
    if (event.job?.status === 'failed') { next.step = 'error'; next.error = event.job.lastError ?? '导入失败'; }
  } else if (event.type === 'error') {
    next.error = String(event.message ?? '操作失败');
  }
  return next;
}
export function createReportFilterState(spec = {}) {
  return { report: spec.name ?? '', filter: null, sort: null, page: 1, pageSize: 20 };
}

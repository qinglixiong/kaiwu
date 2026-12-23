/**
 * A01 通用资源页交互运行时（S28，浏览器原生 ES 模块，零第三方依赖）。
 * 只做 DOM 绑定与视图重绘：行为键位走 A02、页状态/写用例走 A03、动作协议走 A06，
 * 业务校验与权限仍由服务端 C01/C05 权威裁决；本文件不写业务规则。
 */
import { renderCrudTable, renderCrudForm, escapeHtml } from './crud-view.mjs';
import { createCrudClient } from '#a06';
import {
  createAppStore, resourceActions, formActions, selectionActions,
  loadCrudPage, createCrudRecord, updateCrudRecord, deleteCrudRecord,
  restoreCrudRecord, purgeCrudRecord, batchUpdateCrudRecords, batchRemoveCrudRecords,
  importCrudRecords, exportCrudRecords, runCrudAction, resourceEntry,
} from '#a03';
import { bindCrudRuntimeWrappers, mountCrudRuntimeShell, createCrudRuntimeA02 } from './crud-runtime.client-helpers-3.mjs';
import { bindCrudRuntimeEvents } from './crud-runtime.client-events.mjs';
import { resolveShellTopology } from './topology.mjs';

const EMPTY = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** 纯函数：合并筛选表单值（供单测与运行时共用）。 */
export function filtersFromValues(filtersDef, rawValues = {}) {
  const out = {};
  for (const f of filtersDef ?? []) {
    if (f.query === 'range') {
      const lo = rawValues[`filter-${f.name}-min`];
      const hi = rawValues[`filter-${f.name}-max`];
      if (!EMPTY(lo) || !EMPTY(hi)) out[f.name] = [EMPTY(lo) ? null : lo, EMPTY(hi) ? null : hi];
    } else {
      const value = rawValues[`filter-${f.name}`];
      if (!EMPTY(value)) out[f.name] = value;
    }
  }
  return out;
}

/** 纯函数：分页/筛选/排序/回收站 → C01 page 查询体。 */
export function buildQuery(ui = {}) {
  const query = { page: ui.page ?? 1, pageSize: ui.pageSize ?? 20 };
  if (ui.filters && Object.keys(ui.filters).length) query.filters = ui.filters;
  if (!EMPTY(ui.keyword)) query.keyword = ui.keyword;
  if (ui.sort?.field) query.sort = { field: ui.sort.field, direction: ui.sort.direction === 'desc' ? 'desc' : 'asc' };
  if (ui.deleted === true) query.deleted = true;
  return query;
}

/** 纯函数：点击列头切换排序（同列循环 asc→desc，换列默认 asc）。 */
export function nextSort(current, field) {
  if (!current || current.field !== field) return { field, direction: 'asc' };
  return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' };
}

/** 纯函数：按契约字段类型把表单原始值收敛为发送值；不在前端复制业务规则。 */
export function coerceFormValue(field, raw, { checked = false, fileKey = '' } = {}) {
  if (field.type === 'boolean') return checked === true;
  if (field.type === 'file') return EMPTY(fileKey) ? null : String(fileKey);
  if (field.type === 'number' || field.type === 'integer') {
    if (EMPTY(raw)) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
  if (field.type === 'json' || field.type === 'text') return EMPTY(raw) ? null : String(raw);
  return EMPTY(raw) ? null : raw;
}

/** 纯函数：必填字段的界面级预检（最终仍以服务端校验为准）。 */
export function validateFormValues(view, values) {
  const errors = {};
  for (const field of view.formFields ?? []) {
    if (field.readonly === true) continue;
    if (field.required && EMPTY(values[field.name])) errors[field.name] = `${field.label || field.name}必填`;
  }
  return errors;
}

function omitEmpty(values) {
  const out = {};
  for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined) out[k] = v;
  return out;
}

function rowLabel(row) {
  if (!row || typeof row !== 'object') return '';
  return String(row.name ?? row.label ?? row.title ?? row.account ?? row.code ?? row.username ?? row.id ?? '');
}

function downloadCsv(filename, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bootFromDom() {
  const el = document.getElementById('crud-runtime-boot');
  if (!el) return null;
  try { return JSON.parse(el.textContent || '{}'); } catch { return null; }
}

function makeCrudClientFactory({ shellTopology, fetchImpl, authHeaders }) {
  return (resourceName) => createCrudClient({
    resource: resourceName,
    baseUrl: shellTopology.apiBase,
    credentials: shellTopology.credentialsPolicy,
    fetchImpl,
    getAuthHeaders: authHeaders,
  });
}

function createRuntimeUi(boot, view, initialRows) {
  return {
    status: 'success',
    rows: initialRows,
    total: boot.state?.total ?? initialRows.length,
    page: boot.state?.page ?? 1,
    pageSize: boot.state?.pageSize ?? view.pageSize ?? 20,
    keyword: '',
    filters: {},
    sort: null,
    deleted: false,
    selectedIds: [],
    error: null,
    live: '',
  };
}

/**
 * 挂载通用资源页运行时；依赖全部可注入，Node 单测可只测纯函数。
 */
export function mountCrudRuntime(options = {}) {
  const __ctx = {};
  const doc = options.document ?? globalThis.document;
  const win = options.window ?? globalThis.window;
  const boot = options.boot ?? bootFromDom();
  if (!doc || !boot || !boot.view || !boot.resource) return null;
  const fetchImpl = options.fetchImpl ?? (win?.fetch?.bind(win) ?? globalThis.fetch);
  const XHR = options.XMLHttpRequestImpl ?? win?.XMLHttpRequest ?? globalThis.XMLHttpRequest;
  const view = boot.view;
  const resource = boot.resource;
  const relatedViews = boot.relatedViews ?? {};
  const maxUploadBytes = Number(boot.uploadMaxBytes ?? 10 * 1024 * 1024);
  const authHeaders = () => {
    const headers = {};
    if (boot.tenant) headers['x-tenant'] = boot.tenant;
    if (boot.allScope === true) headers['x-all-scope'] = '1';
    return headers;
  };
  const shellTopology = resolveShellTopology(boot);
  const apiBase = shellTopology.apiBase;
  const makeClient = makeCrudClientFactory({ shellTopology, fetchImpl, authHeaders });
  const client = makeClient(resource);
  const store = createAppStore();
  const initialRows = Array.isArray(boot.state?.rows) ? boot.state.rows : [];
  store.dispatch(resourceActions.success(resource, {
    rows: initialRows,
    total: boot.state?.total ?? initialRows.length,
    page: boot.state?.page ?? 1,
    pageSize: boot.state?.pageSize ?? view.pageSize ?? 20,
  }));

  const ui = createRuntimeUi(boot, view, initialRows);

  const shell = mountCrudRuntimeShell(doc);
  if (!shell) return null;
  const { main, tableHost, relatedHost, dialogEl, subDialogEl, confirmEl, liveEl } = shell;

  const dialogStack = [];
  const pendingFiles = new Map();
  let formState = null;
  let subFormState = null;
  let lastTrigger = null;

  const { a02, focusDoc, focusPolicy, dispatcher, keyboardRouter, dialogA02 } = createCrudRuntimeA02(boot, doc, dialogStack);

  const {
    live, topDialog, pushDialog, popDialog, renderTable, syncTableOnlySelection,
    loadPage, showFormErrors, renderFormDialog, hydrateReferenceSelects, loadRelatedSections,
    openForm, closeFormDialog, askConfirm, openSimpleDialog, rowById, selectedIds, runAction,
    refreshAfterWrite, openBatchDialog, openImportDialog, exportCsv, replaceDialogWithMessage,
    openEditDialog, submitMainForm, uploadFile, submitSubForm, handleSubEdit,
  } = bindCrudRuntimeWrappers(__ctx);

  bindCrudRuntimeEvents(__ctx, { main, doc, dialogEl, subDialogEl, confirmEl, formState });

  Object.assign(__ctx, { options, doc, win, boot, fetchImpl, XHR, view, resource, relatedViews, maxUploadBytes, authHeaders, shellTopology, apiBase, makeClient, client, store, initialRows, ui, main, tableHost, relatedHost, dialogEl, subDialogEl, confirmEl, liveEl, dialogStack, pendingFiles, formState, subFormState, lastTrigger, a02, focusDoc, focusPolicy, dispatcher, keyboardRouter, dialogA02, live, topDialog, pushDialog, popDialog, renderTable, syncTableOnlySelection, loadPage, showFormErrors, renderFormDialog, hydrateReferenceSelects, loadRelatedSections, openForm, closeFormDialog, askConfirm, openSimpleDialog, rowById, selectedIds, runAction, refreshAfterWrite, openBatchDialog, openImportDialog, exportCsv, replaceDialogWithMessage, openEditDialog, submitMainForm, uploadFile, submitSubForm, handleSubEdit , batchUpdateCrudRecords, buildQuery, coerceFormValue, createCrudRecord, downloadCsv, escapeHtml, exportCrudRecords, formActions, importCrudRecords, loadCrudPage, omitEmpty, renderCrudForm, renderCrudTable, resourceEntry, rowLabel, selectionActions, updateCrudRecord, validateFormValues });
  renderTable();
  return {
    ui,
    store,
    client,
    reload: loadPage,
    openForm,
    closeFormDialog,
    askConfirm,
  };
}

if (typeof document !== 'undefined' && document.getElementById && document.getElementById('crud-runtime-boot')) {
  mountCrudRuntime();
}

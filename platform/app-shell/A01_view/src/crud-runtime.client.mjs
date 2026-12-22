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
import {
  createDispatcher, createKeyboardRouter, createFocusPolicy, createDialog,
} from '../../../design-system/A02_interaction/behaviors/index.mjs';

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

/**
 * 挂载通用资源页运行时；依赖全部可注入，Node 单测可只测纯函数。
 */
export function mountCrudRuntime(options = {}) {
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
  const apiBase = typeof boot.apiBase === 'string' && boot.apiBase ? boot.apiBase : '/api';
  const makeClient = (resourceName) => createCrudClient({ resource: resourceName, baseUrl: apiBase, fetchImpl, getAuthHeaders: authHeaders });
  const client = makeClient(resource);
  const store = createAppStore();
  const initialRows = Array.isArray(boot.state?.rows) ? boot.state.rows : [];
  store.dispatch(resourceActions.success(resource, {
    rows: initialRows,
    total: boot.state?.total ?? initialRows.length,
    page: boot.state?.page ?? 1,
    pageSize: boot.state?.pageSize ?? view.pageSize ?? 20,
  }));

  const ui = {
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

  const main = doc.getElementById('main');
  if (!main) return null;
  main.innerHTML = [
    '<div data-role="table-host"></div>',
    '<div data-role="related-host"></div>',
    '<dialog class="crud-dialog" data-role="crud-dialog" aria-labelledby="crud-dialog-title"></dialog>',
    '<dialog class="crud-dialog crud-dialog--sub" data-role="sub-dialog" aria-labelledby="sub-dialog-title"></dialog>',
    '<dialog class="crud-dialog crud-dialog--confirm" data-role="confirm-dialog" aria-labelledby="confirm-dialog-title"></dialog>',
    '<div class="crud-live" data-role="live" role="status" aria-live="polite"></div>',
  ].join('');
  const tableHost = main.querySelector('[data-role="table-host"]');
  const relatedHost = main.querySelector('[data-role="related-host"]');
  const dialogEl = main.querySelector('[data-role="crud-dialog"]');
  const subDialogEl = main.querySelector('[data-role="sub-dialog"]');
  const confirmEl = main.querySelector('[data-role="confirm-dialog"]');
  const liveEl = main.querySelector('[data-role="live"]');

  const dialogStack = [];
  const pendingFiles = new Map();
  let formState = null;
  let subFormState = null;
  let lastTrigger = null;

  // A02 行为接线：意图校验 + 焦点策略 + 键盘路由（Esc 关最上层对话框）+ 对话框状态机。
  const a02 = boot.a02 ?? {};
  const focusDoc = a02.focus ?? { surfaces: [{ id: 'dialog', order: 'managed', initial: 'first-focusable-unless-destructive', trap: 'cycle', restore: 'trigger', visible: 'always', inertBackground: true, closeKeys: ['escape'] }] };
  const focusPolicy = createFocusPolicy(focusDoc);
  const dispatcher = createDispatcher(a02.intents ?? { intents: [] }, null);
  const keyboardRouter = createKeyboardRouter({
    keys: a02.keys ?? { scopes: [] },
    conditions: {
      dialogOpen: () => dialogStack.length > 0,
      focusPrimary: () => Boolean(doc.activeElement && doc.activeElement.matches && doc.activeElement.matches('form .crud-form__actions button[type="submit"]')),
      focusNotInInput: () => !(doc.activeElement && doc.activeElement.matches && doc.activeElement.matches('input,textarea,select')),
    },
  });
  const dialogA02 = createDialog({ id: 'crud-dialog', dispatcher, focusPolicy, dismissible: true });

  function live(message) {
    ui.live = message;
    if (liveEl) liveEl.textContent = message;
  }

  function topDialog() {
    return dialogStack.length ? dialogStack[dialogStack.length - 1] : null;
  }

  function pushDialog(entry) {
    dialogStack.push(entry);
    if (entry.el === dialogEl) dialogA02.open({ trigger: lastTrigger || 'program' });
  }

  function popDialog(entry) {
    const idx = dialogStack.indexOf(entry);
    if (idx >= 0) dialogStack.splice(idx, 1);
    if (entry.el === dialogEl) dialogA02.requestClose(entry.reason || 'button');
    if (entry.el.open) entry.el.close();
    const restore = entry.returnFocus;
    if (restore && restore.isConnected) restore.focus();
    else if (entry.el === dialogEl) {
      const fallback = main.querySelector('[data-action="create"], [data-action="edit"], .crud-resource__head button');
      if (fallback) fallback.focus();
    }
  }

  function renderTable() {
    tableHost.innerHTML = renderCrudTable(view, {
      ...ui,
      runtime: true,
      selectedIds: ui.selectedIds,
    });
  }

  function syncTableOnlySelection() {
    const boxes = [...tableHost.querySelectorAll('[data-role="row-select"]')];
    const ids = boxes.filter((b) => b.checked).map((b) => b.value);
    ui.selectedIds = ids;
    store.dispatch(selectionActions.set(ids));
    const count = tableHost.querySelector('[data-role="selected-count"]');
    if (count) count.textContent = `已选 ${ids.length} 条`;
    const all = tableHost.querySelector('[data-role="select-all"]');
    if (all) all.checked = boxes.length > 0 && boxes.every((b) => b.checked);
  }

  async function loadPage() {
    ui.status = 'loading';
    ui.error = null;
    renderTable();
    try {
      await store.dispatch(loadCrudPage({ key: resource, client, query: buildQuery(ui) }));
      const entry = resourceEntry(store.getState().resources, resource);
      ui.status = entry.status;
      ui.rows = Array.isArray(entry.rows) ? entry.rows : [];
      ui.total = entry.total ?? ui.rows.length;
      ui.page = entry.page ?? ui.page;
      ui.pageSize = entry.pageSize ?? ui.pageSize;
      ui.error = entry.error ?? null;
      ui.selectedIds = [];
      store.dispatch(selectionActions.clear());
    } catch (error) {
      ui.status = 'error';
      ui.error = error?.message || '加载失败';
    }
    renderTable();
  }

  function showFormErrors(errors, message) {
    if (!formState) return;
    formState.errors = errors && typeof errors === 'object' ? errors : {};
    formState.submitError = message || null;
    renderFormDialog();
    const summary = dialogEl.querySelector('[data-role="form-errors"]');
    if (summary) summary.focus();
  }

  function renderFormDialog() {
    if (!formState) { dialogEl.innerHTML = ''; return; }
    const formHtml = renderCrudForm(view, {
      mode: formState.mode,
      id: formState.id,
      version: formState.version,
      values: formState.values,
      errors: formState.errors,
    });
    dialogEl.innerHTML = `<div class="crud-dialog__body">${formHtml}${formState.submitError ? `<p role="alert" class="crud-form__failure" data-role="form-failure">${escapeHtml(formState.submitError)}</p>` : ''}<div data-role="related-sections"></div></div>`;
    hydrateReferenceSelects(dialogEl);
    if (formState.mode === 'edit' && formState.id) loadRelatedSections();
  }

  async function hydrateReferenceSelects(root) {
    const inputs = [...root.querySelectorAll('input[data-relation]')];
    for (const input of inputs) {
      const target = input.dataset.target;
      const relName = input.dataset.relation;
      try {
        const targetClient = makeClient(target);
        const page = await targetClient.page({ page: 1, pageSize: 200 });
        const rows = Array.isArray(page?.rows) ? page.rows : [];
        if (!rows.length) continue;
        const select = doc.createElement('select');
        select.id = input.id;
        select.name = input.name;
        select.dataset.relation = relName;
        select.dataset.target = target;
        if (input.required) { select.required = true; select.setAttribute('aria-required', 'true'); }
        if (input.disabled) select.disabled = true;
        const current = input.value;
        const empty = doc.createElement('option');
        empty.value = '';
        empty.textContent = '请选择';
        select.appendChild(empty);
        let found = false;
        for (const row of rows) {
          const opt = doc.createElement('option');
          opt.value = row.id;
          opt.textContent = `${rowLabel(row)}（${row.id}）`;
          if (String(row.id) === String(current)) { opt.selected = true; found = true; }
          select.appendChild(opt);
        }
        if (current && !found) {
          const opt = doc.createElement('option');
          opt.value = current;
          opt.textContent = current;
          opt.selected = true;
          select.appendChild(opt);
        }
        input.replaceWith(select);
      } catch { /* 目标资源不可读时保留文本输入，不阻断主表单 */ }
    }
  }

  async function loadRelatedSections() {
    const host = dialogEl.querySelector('[data-role="related-sections"]');
    if (!host || !formState?.id) return;
    const rels = (view.relations ?? []).filter((r) => r.type === 'hasMany');
    if (!rels.length) return;
    host.innerHTML = '';
    for (const rel of rels) {
      const section = doc.createElement('section');
      section.className = 'crud-subtable';
      section.dataset.relation = rel.name;
      section.innerHTML = `<h4>${escapeHtml(rel.label || rel.name)}</h4><p data-role="sub-loading">加载中…</p>`;
      host.appendChild(section);
      try {
        const targetClient = makeClient(rel.target);
        const page = await targetClient.page({ page: 1, pageSize: 100, filters: { [rel.foreignKey]: formState.id } });
        const rows = Array.isArray(page?.rows) ? page.rows : [];
        const items = rows.map((row) => `<li data-id="${escapeHtml(row.id)}"><span>${escapeHtml(rowLabel(row))}（${escapeHtml(row.id)}）</span> <button type="button" data-sub-action="delete" data-target="${escapeHtml(rel.target)}" data-id="${escapeHtml(row.id)}" data-version="${escapeHtml(row.version ?? '')}" data-relation="${escapeHtml(rel.name)}">移除</button></li>`).join('');
        section.innerHTML = `<h4>${escapeHtml(rel.label || rel.name)}</h4>${rows.length ? `<ul class="crud-subtable__rows">${items}</ul>` : '<p>暂无子项</p>'}<button type="button" data-sub-action="add" data-target="${escapeHtml(rel.target)}" data-foreign-key="${escapeHtml(rel.foreignKey)}" data-relation="${escapeHtml(rel.name)}" data-parent-id="${escapeHtml(formState.id)}">新增${escapeHtml(rel.label || rel.name)}</button>`;
      } catch (error) {
        section.innerHTML = `<h4>${escapeHtml(rel.label || rel.name)}</h4><p role="alert">子项加载失败：${escapeHtml(error?.message || '未知错误')}</p>`;
      }
    }
  }

  function openForm({ mode, row = null, trigger = null }) {
    lastTrigger = trigger || doc.activeElement;
    const values = {};
    if (mode === 'edit' && row) {
      for (const f of view.formFields) if (!f.readonly && row[f.name] !== undefined) values[f.name] = row[f.name];
    } else {
      for (const f of view.formFields) if (f.default !== undefined) values[f.name] = f.default;
    }
    formState = {
      mode,
      id: mode === 'edit' ? row?.id : null,
      version: mode === 'edit' ? row?.version : undefined,
      values,
      errors: {},
      submitError: null,
    };
    renderFormDialog();
    pushDialog({ el: dialogEl, close: (reason = 'button') => closeFormDialog(reason) });
    dialogEl.showModal();
    const initial = focusPolicy.initialTarget('dialog', { destructive: false });
    const first = dialogEl.querySelector('.crud-form__summary, input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])');
    if (first) first.focus();
  }

  function closeFormDialog(reason = 'button') {
    const entry = dialogStack.find((d) => d.el === dialogEl);
    formState = null;
    if (entry) { entry.reason = reason; popDialog(entry); }
    else if (dialogEl.open) dialogEl.close();
  }

  function askConfirm({ title, message, confirmLabel = '确认', destructive = false }) {
    return new Promise((resolve) => {
      const prevFocus = doc.activeElement;
      let settled = false;
      const entry = {
        el: confirmEl,
        returnFocus: prevFocus,
        close: (reason = 'cancel') => finish(reason === 'ok'),
      };
      function finish(result) {
        if (settled) return;
        settled = true;
        popDialog(entry);
        resolve(result);
      }
      confirmEl.innerHTML = `<form method="dialog" class="crud-confirm" data-role="confirm-form"><h3 id="confirm-dialog-title">${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p><div class="crud-form__actions"><button type="button" data-confirm="cancel">取消</button><button type="submit" data-confirm="ok">${escapeHtml(confirmLabel)}</button></div></form>`;
      confirmEl.querySelector('[data-confirm="cancel"]').addEventListener('click', () => finish(false));
      confirmEl.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); finish(true); });
      confirmEl.oncancel = (e) => { e.preventDefault(); finish(false); };
      confirmEl.querySelector('[data-confirm="ok"]').className = destructive ? 'crud-button--danger' : '';
      pushDialog(entry);
      confirmEl.showModal();
      const initial = destructive ? confirmEl.querySelector('[data-confirm="cancel"]') : confirmEl.querySelector('[data-confirm="ok"]');
      initial?.focus();
    });
  }

  function openSimpleDialog({ el, html, onClose }) {
    const prevFocus = doc.activeElement;
    let settled = false;
    const entry = {
      el,
      returnFocus: prevFocus,
      close: () => { if (settled) return; settled = true; popDialog(entry); if (onClose) onClose(); },
    };
    el.innerHTML = html;
    el.oncancel = (e) => { e.preventDefault(); entry.close(); };
    pushDialog(entry);
    el.showModal();
    const first = el.querySelector('input:not([type="hidden"]), select, textarea, button');
    if (first) first.focus();
    return entry;
  }

  function rowById(id) {
    return ui.rows.find((r) => r.id === id) ?? null;
  }

  function selectedIds() {
    return store.getState().selection?.ids?.length ? [...store.getState().selection.ids] : [...ui.selectedIds];
  }

  async function runAction(actionPromise, okMessage) {
    try {
      const result = await actionPromise();
      live(okMessage || '操作成功');
      return { ok: true, result };
    } catch (error) {
      const fields = error?.fields && typeof error.fields === 'object' ? error.fields : {};
      if (Object.keys(fields).length && formState) showFormErrors(fields, error.message);
      else live(error?.message || '操作失败');
      return { ok: false, error };
    }
  }

  async function refreshAfterWrite() {
    if (formState) closeFormDialog('saved');
    await loadPage();
  }

  function openBatchDialog() {
    const ids = selectedIds();
    if (!ids.length) { live('请先勾选要批量修改的记录'); return; }
    const fields = view.formFields.filter((f) => !f.readonly && f.type !== 'file');
    const opts = fields.map((f) => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.label)}</option>`).join('');
    const entry = openSimpleDialog({
      el: subDialogEl,
      html: `<form class="crud-form crud-batch" data-role="batch-form"><h3 id="sub-dialog-title">批量修改（${ids.length} 条）</h3><div class="crud-form__field"><label for="batch-field">字段</label><select id="batch-field" name="field">${opts}</select></div><div class="crud-form__field"><label for="batch-value">新值</label><input id="batch-value" name="value" type="text"></div><div class="crud-form__actions"><button type="submit">应用</button><button type="button" data-action="cancel-simple">取消</button></div></form>`,
    });
    entry.el.querySelector('[data-action="cancel-simple"]').addEventListener('click', () => entry.close());
    entry.el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fieldName = entry.el.querySelector('[name="field"]').value;
      const field = view.formFields.find((f) => f.name === fieldName);
      const raw = entry.el.querySelector('[name="value"]').value;
      const value = coerceFormValue(field, raw, {});
      if (value === null || value === '') { live('请填写批量修改的新值'); return; }
      entry.close();
      const res = await runAction(() => store.dispatch(batchUpdateCrudRecords({ client, ids, values: { [fieldName]: value }, key: resource })), `已批量修改 ${ids.length} 条`);
      if (res.ok) await loadPage();
    });
  }

  function openImportDialog() {
    const entry = openSimpleDialog({
      el: subDialogEl,
      html: '<form class="crud-form crud-import" data-role="import-form"><h3 id="sub-dialog-title">导入 CSV</h3><div class="crud-form__field"><label for="import-file">选择 CSV 文件</label><input id="import-file" name="file" type="file" accept=".csv,text/csv"></div><div class="crud-form__field"><label for="import-text">或直接粘贴 CSV</label><textarea id="import-text" name="csv" rows="6"></textarea></div><div class="crud-form__actions"><button type="submit">开始导入</button><button type="button" data-action="cancel-simple">取消</button></div></form>',
    });
    entry.el.querySelector('[data-action="cancel-simple"]').addEventListener('click', () => entry.close());
    entry.el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      let csv = entry.el.querySelector('[name="csv"]').value;
      const file = entry.el.querySelector('[name="file"]').files?.[0];
      if (file) csv = await file.text();
      if (!csv.trim()) { live('请选择文件或粘贴 CSV 内容'); return; }
      const res = await runAction(() => store.dispatch(importCrudRecords({ client, payload: { csv }, key: resource })), '导入完成');
      if (res.ok) {
        entry.close();
        const body = res.result;
        live(`导入完成：成功 ${body.created ?? 0} 条，失败 ${body.failed ?? 0} 条`);
        await loadPage();
      } else if (formState) showFormErrors({}, res.error?.message);
    });
  }

  async function exportCsv() {
    try {
      const result = await store.dispatch(exportCrudRecords({ client, query: buildQuery(ui), key: resource }));
      downloadCsv(`${resource}-${Date.now()}.csv`, result.csv || '');
      live(`已导出 ${result.rows?.length ?? 0} 条`);
    } catch (error) {
      live(error?.message || '导出失败');
    }
  }

  function replaceDialogWithMessage(title, message) {
    dialogEl.innerHTML = `<div class="crud-dialog__body"><h3 id="crud-dialog-title">${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p><button type="button" data-action="cancel">关闭</button></div>`;
  }

  async function openEditDialog(id, trigger) {
    try {
      const row = await client.info(id);
      openForm({ mode: 'edit', row, trigger });
    } catch (error) {
      live(error?.message || '读取记录失败');
    }
  }

  async function submitMainForm(form) {
    if (!formState) return;
    const values = {};
    for (const field of view.formFields) {
      if (field.readonly) continue;
      const el = form.querySelector(`[name="${field.name}"]`);
      if (!el) continue;
      if (field.type === 'boolean') values[field.name] = el.checked;
      else if (field.type === 'file') values[field.name] = coerceFormValue(field, null, { fileKey: form.querySelector(`[name="${field.name}Key"]`)?.value ?? '' });
      else values[field.name] = coerceFormValue(field, el.value, {});
    }
    formState.values = { ...formState.values, ...values };
    const errors = validateFormValues(view, values);
    if (Object.keys(errors).length) { showFormErrors(errors); return; }
    const payloadValues = formState.mode === 'add' ? omitEmpty(values) : values;
    store.dispatch(formActions.setValues(payloadValues));
    const res = await runAction(() => {
      if (formState.mode === 'add') {
        return store.dispatch(createCrudRecord({ client, values: payloadValues, key: resource }));
      }
      return store.dispatch(updateCrudRecord({
        client,
        id: formState.id,
        values: payloadValues,
        version: formState.version,
        key: resource,
      }));
    }, formState.mode === 'add' ? '已新增' : '已保存');
    if (res.ok) await refreshAfterWrite();
  }

  async function uploadFile(input) {
    const file = input.files?.[0];
    if (!file) return;
    const fieldWrap = input.closest('.crud-form__field');
    const fieldName = input.name;
    const progress = fieldWrap?.querySelector('[data-role="upload-progress"]');
    const status = fieldWrap?.querySelector('[data-role="upload-status"]');
    const retry = fieldWrap?.querySelector('[data-action="retry-upload"]');
    const setStatus = (text) => { if (status) status.textContent = text; };
    if (file.size > maxUploadBytes) {
      setStatus(`文件超过 ${Math.round(maxUploadBytes / 1024 / 1024)}MB 上限`);
      return;
    }
    pendingFiles.set(fieldName, file);
    if (retry) retry.hidden = true;
    if (progress) { progress.hidden = false; progress.value = 0; }
    setStatus('上传中…');
    const form = new FormData();
    form.append('file', file, file.name);
    try {
      const uploaded = await new Promise((resolve, reject) => {
        if (typeof XHR !== 'function') { reject(new Error('浏览器不支持上传进度')); return; }
        const xhr = new XHR();
        xhr.open('POST', '/files/upload');
        xhr.withCredentials = true;
        xhr.upload.onprogress = (e) => { if (e.lengthComputable && progress) progress.value = Math.round((e.loaded / e.total) * 100); };
        xhr.onload = () => {
          let data = null;
          try { data = JSON.parse(xhr.responseText || '{}'); } catch { data = null; }
          if (xhr.status >= 200 && xhr.status < 300 && data?.key) resolve(data);
          else reject(new Error(data?.error || `上传失败（HTTP ${xhr.status}）`));
        };
        xhr.onerror = () => reject(new Error('网络错误，上传失败'));
        xhr.send(form);
      });
      const hidden = fieldWrap?.querySelector(`input[name="${fieldName}Key"]`);
      if (hidden) hidden.value = uploaded.key;
      if (progress) { progress.value = 100; progress.hidden = true; }
      setStatus(`已上传：${uploaded.name || file.name}`);
      pendingFiles.delete(fieldName);
      const oldLink = fieldWrap?.querySelector('[data-action="download-file"]');
      if (oldLink) oldLink.remove();
    } catch (error) {
      if (progress) progress.hidden = true;
      if (retry) retry.hidden = false;
      setStatus(error?.message || '上传失败，可重试');
    }
  }

  async function submitSubForm(form) {
    if (!subFormState) return;
    const targetView = subFormState.view;
    const values = {};
    for (const field of targetView.formFields) {
      if (field.readonly) continue;
      const el = form.querySelector(`[name="${field.name}"]`);
      if (!el) continue;
      if (field.type === 'boolean') values[field.name] = el.checked;
      else if (field.type === 'file') values[field.name] = coerceFormValue(field, null, { fileKey: form.querySelector(`[name="${field.name}Key"]`)?.value ?? '' });
      else values[field.name] = coerceFormValue(field, el.value, {});
    }
    for (const [k, v] of Object.entries(subFormState.extraValues)) if (values[k] === undefined || values[k] === null) values[k] = v;
    const errors = validateFormValues(targetView, values);
    const summary = subDialogEl.querySelector('[data-role="sub-errors"]');
    if (Object.keys(errors).length) {
      if (summary) { summary.hidden = false; summary.textContent = `请填写：${Object.values(errors).join('；')}`; }
      return;
    }
    try {
      const targetClient = makeClient(subFormState.target);
      await targetClient.add(omitEmpty(values));
      const entry = dialogStack.find((d) => d.el === subDialogEl);
      if (entry) popDialog(entry);
      live(`已新增${targetView.title || subFormState.target}`);
      await loadRelatedSections();
    } catch (error) {
      if (summary) { summary.hidden = false; summary.textContent = error?.message || '保存失败'; }
    }
  }

  async function handleSubEdit(actionEl) {
    const action = actionEl.dataset.subAction;
    const target = actionEl.dataset.target;
    const targetView = relatedViews[target];
    if (action === 'add') {
      if (!targetView) { live('缺少子表契约视图'); return; }
      const foreignKey = actionEl.dataset.foreignKey;
      const parentId = actionEl.dataset.parentId;
      subFormState = { target, view: targetView, extraValues: { [foreignKey]: parentId }, parentId, relation: actionEl.dataset.relation };
      const formHtml = renderCrudForm(targetView, { mode: 'add', values: { [foreignKey]: parentId } });
      const entry = openSimpleDialog({
        el: subDialogEl,
        html: `<div class="crud-dialog__body"><p role="alert" data-role="sub-errors" hidden></p>${formHtml.replace('<h3 id="crud-dialog-title">', '<h3 id="sub-dialog-title">')}</div>`,
        onClose: () => { subFormState = null; },
      });
      hydrateReferenceSelects(entry.el);
    } else if (action === 'delete') {
      const ok = await askConfirm({ title: '移除子项', message: `确认移除该${targetView?.title || '子项'}？`, confirmLabel: '移除', destructive: true });
      if (!ok) return;
      try {
        const targetClient = makeClient(target);
        const version = actionEl.dataset.version ? Number(actionEl.dataset.version) : undefined;
        await targetClient.remove(actionEl.dataset.id, version ? { version } : {});
        live('已移除子项');
        await loadRelatedSections();
      } catch (error) {
        live(error?.message || '移除失败');
      }
    }
  }

  // ---- 事件委托 ----
  main.addEventListener('click', async (e) => {
    const subAction = e.target.closest?.('[data-sub-action]');
    if (subAction) { e.preventDefault(); await handleSubEdit(subAction); return; }
    const el = e.target.closest?.('[data-action]');
    if (!el || !main.contains(el)) return;
    const action = el.dataset.action;
    if (action === 'download-file') return; // 让浏览器走受会话保护的下载地址
    if (action === 'create') { e.preventDefault(); openForm({ mode: 'add', trigger: el }); return; }
    if (action === 'edit') { e.preventDefault(); await openEditDialog(el.dataset.id, el); return; }
    if (action === 'delete') {
      e.preventDefault();
      const row = rowById(el.dataset.id);
      const ok = await askConfirm({ title: '删除记录', message: `确认删除这条${view.title}？`, confirmLabel: '删除', destructive: true });
      if (!ok) return;
      const res = await runAction(() => store.dispatch(deleteCrudRecord({ client, id: el.dataset.id, version: row?.version, key: resource })), '已删除');
      if (res.ok) await loadPage();
      return;
    }
    if (action === 'purge') {
      e.preventDefault();
      const row = rowById(el.dataset.id);
      const ok = await askConfirm({ title: '彻底删除', message: '彻底删除后不可恢复，确认继续？', confirmLabel: '彻底删除', destructive: true });
      if (!ok) return;
      const res = await runAction(() => store.dispatch(purgeCrudRecord({ client, id: el.dataset.id, version: row?.version, key: resource })), '已彻底删除');
      if (res.ok) await loadPage();
      return;
    }
    if (action === 'restore') {
      e.preventDefault();
      const row = rowById(el.dataset.id);
      const res = await runAction(() => store.dispatch(restoreCrudRecord({ client, id: el.dataset.id, version: row?.version, key: resource })), '已恢复');
      if (res.ok) await loadPage();
      return;
    }
    if (action === 'workflow') {
      e.preventDefault();
      const verb = el.dataset.verb;
      const id = el.dataset.id;
      const run = async () => {
        const row = rowById(id);
        const res = await runAction(() => store.dispatch(runCrudAction({ client, action: verb, payload: { id, ...(row?.version !== undefined ? { version: row.version } : {}) }, key: resource })), `已执行「${el.textContent.trim()}」`);
        if (res.ok) await loadPage();
      };
      if (el.dataset.confirm === 'true') {
        const ok = await askConfirm({ title: '确认操作', message: `确认执行「${el.textContent.trim()}」？`, confirmLabel: '确认', destructive: true });
        if (ok) await run();
      } else await run();
      return;
    }
    if (action === 'batch-update') { e.preventDefault(); openBatchDialog(); return; }
    if (action === 'batch-delete') {
      e.preventDefault();
      const ids = selectedIds();
      if (!ids.length) { live('请先勾选要删除的记录'); return; }
      const ok = await askConfirm({ title: '批量删除', message: `确认删除选中的 ${ids.length} 条记录？`, confirmLabel: '删除', destructive: true });
      if (!ok) return;
      const versions = {};
      for (const id of ids) { const row = rowById(id); if (row?.version !== undefined) versions[id] = row.version; }
      const res = await runAction(() => store.dispatch(batchRemoveCrudRecords({ client, ids, versions: Object.keys(versions).length ? versions : undefined, key: resource })), `已删除 ${ids.length} 条`);
      if (res.ok) await loadPage();
      return;
    }
    if (action === 'export') { e.preventDefault(); await exportCsv(); return; }
    if (action === 'import') { e.preventDefault(); openImportDialog(); return; }
    if (action === 'page-prev') { e.preventDefault(); if (ui.page > 1) { ui.page -= 1; await loadPage(); } return; }
    if (action === 'page-next') {
      e.preventDefault();
      const pages = Math.max(1, Math.ceil((ui.total || 0) / (ui.pageSize || view.pageSize || 20)));
      if (ui.page < pages) { ui.page += 1; await loadPage(); }
      return;
    }
    if (action === 'sort') { e.preventDefault(); ui.sort = nextSort(ui.sort, el.dataset.field); ui.page = 1; await loadPage(); return; }
    if (action === 'clear-filters') {
      e.preventDefault();
      ui.filters = {};
      ui.keyword = '';
      ui.page = 1;
      await loadPage();
      return;
    }
    if (action === 'cancel') {
      e.preventDefault();
      const top = topDialog();
      if (top) top.close('button');
      return;
    }
    if (action === 'retry-upload') {
      e.preventDefault();
      const fieldWrap = el.closest('.crud-form__field');
      const input = fieldWrap?.querySelector('input[type="file"]');
      if (input) {
        const pending = pendingFiles.get(input.name);
        if (pending) {
          const dt = new DataTransfer();
          dt.items.add(pending);
          input.files = dt.files;
          await uploadFile(input);
        }
      }
      return;
    }
  });

  main.addEventListener('change', async (e) => {
    const target = e.target;
    if (target.matches?.('[data-role="row-select"]')) { syncTableOnlySelection(); return; }
    if (target.matches?.('[data-role="select-all"]')) {
      for (const box of tableHost.querySelectorAll('[data-role="row-select"]')) box.checked = target.checked;
      syncTableOnlySelection();
      return;
    }
    if (target.matches?.('[data-role="show-deleted"]')) {
      ui.deleted = target.checked;
      ui.page = 1;
      await loadPage();
      return;
    }
    if (target.matches?.('input[data-role="file"]')) { await uploadFile(target); return; }
    if (target.form?.matches?.('.crud-form')) {
      const name = target.name;
      if (name) store.dispatch(formActions.change(name, target.type === 'checkbox' ? String(target.checked) : target.value));
    }
  });

  main.addEventListener('submit', async (e) => {
    const form = e.target;
    if (form.matches('[data-role="filters"]')) {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      ui.filters = filtersFromValues(view.filters, values);
      const search = tableHost.querySelector('input[name="keyword"]');
      ui.keyword = search ? search.value.trim() : '';
      ui.page = 1;
      await loadPage();
      return;
    }
    if (form.matches('.crud-form')) {
      e.preventDefault();
      if (form.closest('[data-role="sub-dialog"]')) await submitSubForm(form);
      else await submitMainForm(form);
      return;
    }
    if (form.matches('[data-role="search-form"]')) {
      e.preventDefault();
    }
  });

  // 顶部搜索框回车触发查询（不刷新整页）。
  main.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('.crud-resource__search input[name="keyword"]')) {
      e.preventDefault();
      ui.keyword = e.target.value.trim();
      ui.page = 1;
      loadPage();
    }
  });

  // A02 键盘路由：Esc 关闭最上层对话框（确认框由原生 cancel 事件处理）。
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const top = topDialog();
    if (!top) return;
    if (top.el === confirmEl) return;
    const hit = keyboardRouter.handle({ key: e.key, mod: e.metaKey || e.ctrlKey, alt: e.altKey, shift: e.shiftKey, isComposing: e.isComposing, keyCode: e.keyCode });
    if (hit && hit.scope === 'dialog' && hit.intent === 'dialog.close') {
      e.preventDefault();
      if (top.el === dialogEl && formState) closeFormDialog('escape');
      else top.close('escape');
    }
  });

  dialogEl.addEventListener('cancel', (e) => { e.preventDefault(); if (formState) closeFormDialog('escape'); });
  subDialogEl.addEventListener('cancel', (e) => { e.preventDefault(); const top = topDialog(); if (top?.el === subDialogEl) top.close('escape'); });
  confirmEl.addEventListener('cancel', (e) => { e.preventDefault(); const top = topDialog(); if (top?.el === confirmEl) top.close('cancel'); });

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

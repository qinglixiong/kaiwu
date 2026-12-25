import { renderTextareaHtml } from './textarea.mjs';

// 由 crud-runtime.client.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export function liveImpl(__ctx, message) {
  const { ui, liveEl, live } = __ctx;

    ui.live = message;
    if (liveEl) liveEl.textContent = message;

}
export function topDialogImpl(__ctx) {
  const { dialogStack } = __ctx;

    return dialogStack.length ? dialogStack[dialogStack.length - 1] : null;

}
export function pushDialogImpl(__ctx, entry) {
  const { dialogEl, dialogStack, dialogA02 } = __ctx;

    dialogStack.push(entry);
    if (entry.el === dialogEl) dialogA02.open({ trigger: __ctx.lastTrigger || 'program' });

}
export function popDialogImpl(__ctx, entry) {
  const { main, dialogEl, dialogStack, dialogA02 } = __ctx;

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
export function renderTableImpl(__ctx) {
  const { renderCrudTable, selectedIds, tableHost, ui, view } = __ctx;

    tableHost.innerHTML = renderCrudTable(view, {
      ...ui,
      runtime: true,
      selectedIds: ui.selectedIds,
    });

}
export function syncTableOnlySelectionImpl(__ctx) {
  const { selectedIds, selectionActions, store, tableHost, ui } = __ctx;

    const boxes = [...tableHost.querySelectorAll('[data-role="row-select"]')];
    const ids = boxes.filter((b) => b.checked).map((b) => b.value);
    ui.selectedIds = ids;
    store.dispatch(selectionActions.set(ids));
    const count = tableHost.querySelector('[data-role="selected-count"]');
    if (count) count.textContent = `已选 ${ids.length} 条`;
    const all = tableHost.querySelector('[data-role="select-all"]');
    if (all) all.checked = boxes.length > 0 && boxes.every((b) => b.checked);

}
export async function loadPageImpl(__ctx) {
  const { buildQuery, client, loadCrudPage, renderTable, resource, resourceEntry, selectedIds, selectionActions, store, ui } = __ctx;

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
export function showFormErrorsImpl(__ctx, errors, message) {
  const { dialogEl, renderFormDialog } = __ctx;

    if (!__ctx.formState) return;
    __ctx.formState.errors = errors && typeof errors === 'object' ? errors : {};
    __ctx.formState.submitError = message || null;
    renderFormDialog();
    const summary = dialogEl.querySelector('[data-role="form-errors"]');
    if (summary) summary.focus();

}
export function renderFormDialogImpl(__ctx) {
  const { dialogEl, escapeHtml, hydrateReferenceSelects, loadRelatedSections, renderCrudForm, view } = __ctx;

    if (!__ctx.formState) { dialogEl.innerHTML = ''; return; }
    const formHtml = renderCrudForm(view, {
      mode: __ctx.formState.mode,
      id: __ctx.formState.id,
      version: __ctx.formState.version,
      values: __ctx.formState.values,
      errors: __ctx.formState.errors,
    });
    dialogEl.innerHTML = `<div class="crud-dialog__body">${formHtml}${__ctx.formState.submitError ? `<p role="alert" class="crud-form__failure" data-role="form-failure">${escapeHtml(__ctx.formState.submitError)}</p>` : ''}<div data-role="related-sections"></div></div>`;
    hydrateReferenceSelects(dialogEl);
    if (__ctx.formState.mode === 'edit' && __ctx.formState.id) loadRelatedSections();

}
export async function hydrateReferenceSelectsImpl(__ctx, root) {
  const { doc, makeClient, rowLabel } = __ctx;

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
export async function loadRelatedSectionsImpl(__ctx) {
  const { dialogEl, doc, escapeHtml, makeClient, rowLabel, view } = __ctx;

    const host = dialogEl.querySelector('[data-role="related-sections"]');
    if (!host || !__ctx.formState?.id) return;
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
        const page = await targetClient.page({ page: 1, pageSize: 100, filters: { [rel.foreignKey]: __ctx.formState.id } });
        const rows = Array.isArray(page?.rows) ? page.rows : [];
        const items = rows.map((row) => `<li data-id="${escapeHtml(row.id)}"><span>${escapeHtml(rowLabel(row))}（${escapeHtml(row.id)}）</span> <button type="button" data-sub-action="delete" data-target="${escapeHtml(rel.target)}" data-id="${escapeHtml(row.id)}" data-version="${escapeHtml(row.version ?? '')}" data-relation="${escapeHtml(rel.name)}">移除</button></li>`).join('');
        section.innerHTML = `<h4>${escapeHtml(rel.label || rel.name)}</h4>${rows.length ? `<ul class="crud-subtable__rows">${items}</ul>` : '<p>暂无子项</p>'}<button type="button" data-sub-action="add" data-target="${escapeHtml(rel.target)}" data-foreign-key="${escapeHtml(rel.foreignKey)}" data-relation="${escapeHtml(rel.name)}" data-parent-id="${escapeHtml(__ctx.formState.id)}">新增${escapeHtml(rel.label || rel.name)}</button>`;
      } catch (error) {
        section.innerHTML = `<h4>${escapeHtml(rel.label || rel.name)}</h4><p role="alert">子项加载失败：${escapeHtml(error?.message || '未知错误')}</p>`;
      }
    }

}
export function openFormImpl(__ctx, { mode, row = null, trigger = null }) {
  const { doc, view, dialogEl, focusPolicy, pushDialog, renderFormDialog, closeFormDialog } = __ctx;

    __ctx.lastTrigger = trigger || doc.activeElement;
    const values = {};
    if (mode === 'edit' && row) {
      for (const f of view.formFields) if (!f.readonly && row[f.name] !== undefined) values[f.name] = row[f.name];
    } else {
      for (const f of view.formFields) if (f.default !== undefined) values[f.name] = f.default;
    }
    __ctx.formState = {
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
export function closeFormDialogImpl(__ctx, reason = 'button') {
  const { dialogEl, dialogStack, popDialog } = __ctx;

    const entry = dialogStack.find((d) => d.el === dialogEl);
    __ctx.formState = null;
    if (entry) { entry.reason = reason; popDialog(entry); }
    else if (dialogEl.open) dialogEl.close();

}
export function askConfirmImpl(__ctx, { title, message, confirmLabel = '确认', destructive = false }) {
  const { confirmEl, doc, escapeHtml, popDialog, pushDialog } = __ctx;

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
export function openSimpleDialogImpl(__ctx, { el, html, onClose }) {
  const { doc, pushDialog, popDialog } = __ctx;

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
export function rowByIdImpl(__ctx, id) {
  const { ui } = __ctx;

    return ui.rows.find((r) => r.id === id) ?? null;

}
export function selectedIdsImpl(__ctx) {
  const { store, ui, selectedIds } = __ctx;

    return store.getState().selection?.ids?.length ? [...store.getState().selection.ids] : [...ui.selectedIds];

}
export async function runActionImpl(__ctx, actionPromise, okMessage) {
  const { live, showFormErrors } = __ctx;

    try {
      const result = await actionPromise();
      live(okMessage || '操作成功');
      return { ok: true, result };
    } catch (error) {
      const fields = error?.fields && typeof error.fields === 'object' ? error.fields : {};
      if (Object.keys(fields).length && __ctx.formState) showFormErrors(fields, error.message);
      else live(error?.message || '操作失败');
      return { ok: false, error };
    }

}
export async function refreshAfterWriteImpl(__ctx) {
  const { loadPage, closeFormDialog } = __ctx;

    if (__ctx.formState) closeFormDialog('saved');
    await loadPage();

}
export function openBatchDialogImpl(__ctx) {
  const { batchUpdateCrudRecords, client, coerceFormValue, escapeHtml, live, loadPage, openSimpleDialog, resource, runAction, selectedIds, store, subDialogEl, view } = __ctx;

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
export function openImportDialogImpl(__ctx) {
  const { client, importCrudRecords, live, loadPage, openSimpleDialog, resource, runAction, showFormErrors, store, subDialogEl } = __ctx;

    const entry = openSimpleDialog({
      el: subDialogEl,
      html: `<form class="crud-form crud-import" data-role="import-form"><h3 id="sub-dialog-title">导入 CSV</h3><div class="crud-form__field"><label for="import-file">选择 CSV 文件</label><input id="import-file" name="file" type="file" accept=".csv,text/csv"></div><div class="crud-form__field"><label for="import-text">或直接粘贴 CSV</label>${renderTextareaHtml({ id: 'import-text', name: 'csv', rows: 6 })}</div><div class="crud-form__actions"><button type="submit">开始导入</button><button type="button" data-action="cancel-simple">取消</button></div></form>`,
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
      } else if (__ctx.formState) showFormErrors({}, res.error?.message);
    });

}
export async function exportCsvImpl(__ctx) {
  const { buildQuery, client, downloadCsv, exportCrudRecords, live, resource, store, ui } = __ctx;

    try {
      const result = await store.dispatch(exportCrudRecords({ client, query: buildQuery(ui), key: resource }));
      downloadCsv(`${resource}-${Date.now()}.csv`, result.csv || '');
      live(`已导出 ${result.rows?.length ?? 0} 条`);
    } catch (error) {
      live(error?.message || '导出失败');
    }

}
export function replaceDialogWithMessageImpl(__ctx, title, message) {
  const { dialogEl, escapeHtml } = __ctx;

    dialogEl.innerHTML = `<div class="crud-dialog__body"><h3 id="crud-dialog-title">${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p><button type="button" data-action="cancel">关闭</button></div>`;

}
export async function openEditDialogImpl(__ctx, id, trigger) {
  const { client, live, openForm } = __ctx;

    try {
      const row = await client.info(id);
      openForm({ mode: 'edit', row, trigger });
    } catch (error) {
      live(error?.message || '读取记录失败');
    }

}

// 由 crud-runtime.client.mjs 拆分出的事件委托层：
// 主区 click/change/submit/keydown、文档级 Esc 键盘路由、三个 dialog 的 cancel 处理。
// 所有运行时依赖经 __ctx 注入（mount 完成后齐备）；deps 仅承载注册期即可确定的元素与
// mount 作用域内永不重新赋值的局部绑定（如 formState 保持挂载时的 null 语义）。
import {
  deleteCrudRecord, purgeCrudRecord, restoreCrudRecord, runCrudAction,
  batchRemoveCrudRecords, formActions,
} from '#a03';

/* ---------------- click：记录级动作（删除/彻底删除/恢复/工作流） ---------------- */

async function handleDelete(ctx, el) {
  const row = ctx.rowById(el.dataset.id);
  const ok = await ctx.askConfirm({ title: '删除记录', message: `确认删除这条${ctx.view.title}？`, confirmLabel: '删除', destructive: true });
  if (!ok) return;
  const res = await ctx.runAction(
    () => ctx.store.dispatch(deleteCrudRecord({ client: ctx.client, id: el.dataset.id, version: row?.version, key: ctx.resource })),
    '已删除',
  );
  if (res.ok) await ctx.loadPage();
}

async function handlePurge(ctx, el) {
  const row = ctx.rowById(el.dataset.id);
  const ok = await ctx.askConfirm({ title: '彻底删除', message: '彻底删除后不可恢复，确认继续？', confirmLabel: '彻底删除', destructive: true });
  if (!ok) return;
  const res = await ctx.runAction(
    () => ctx.store.dispatch(purgeCrudRecord({ client: ctx.client, id: el.dataset.id, version: row?.version, key: ctx.resource })),
    '已彻底删除',
  );
  if (res.ok) await ctx.loadPage();
}

async function handleRestore(ctx, el) {
  const row = ctx.rowById(el.dataset.id);
  const res = await ctx.runAction(
    () => ctx.store.dispatch(restoreCrudRecord({ client: ctx.client, id: el.dataset.id, version: row?.version, key: ctx.resource })),
    '已恢复',
  );
  if (res.ok) await ctx.loadPage();
}

async function handleWorkflow(ctx, el) {
  const verb = el.dataset.verb;
  const id = el.dataset.id;
  const run = async () => {
    const row = ctx.rowById(id);
    const res = await ctx.runAction(
      () => ctx.store.dispatch(runCrudAction({
        client: ctx.client,
        action: verb,
        payload: { id, ...(row?.version !== undefined ? { version: row.version } : {}) },
        key: ctx.resource,
      })),
      `已执行「${el.textContent.trim()}」`,
    );
    if (res.ok) await ctx.loadPage();
  };
  if (el.dataset.confirm === 'true') {
    const ok = await ctx.askConfirm({ title: '确认操作', message: `确认执行「${el.textContent.trim()}」？`, confirmLabel: '确认', destructive: true });
    if (ok) await run();
  } else {
    await run();
  }
}

/* ---------------- click：批量 / 分页排序 / 对话框杂项 ---------------- */

async function handleBatchDelete(ctx) {
  const ids = ctx.selectedIds();
  if (!ids.length) { ctx.live('请先勾选要删除的记录'); return; }
  const ok = await ctx.askConfirm({ title: '批量删除', message: `确认删除选中的 ${ids.length} 条记录？`, confirmLabel: '删除', destructive: true });
  if (!ok) return;
  const versions = {};
  for (const id of ids) {
    const row = ctx.rowById(id);
    if (row?.version !== undefined) versions[id] = row.version;
  }
  const res = await ctx.runAction(
    () => ctx.store.dispatch(batchRemoveCrudRecords({
      client: ctx.client,
      ids,
      versions: Object.keys(versions).length ? versions : undefined,
      key: ctx.resource,
    })),
    `已删除 ${ids.length} 条`,
  );
  if (res.ok) await ctx.loadPage();
}

async function handlePageNext(ctx) {
  const pages = Math.max(1, Math.ceil((ctx.ui.total || 0) / (ctx.ui.pageSize || ctx.view.pageSize || 20)));
  if (ctx.ui.page < pages) { ctx.ui.page += 1; await ctx.loadPage(); }
}

async function handleClearFilters(ctx) {
  ctx.ui.filters = {};
  ctx.ui.keyword = '';
  ctx.ui.page = 1;
  await ctx.loadPage();
}

function handleCancel(ctx) {
  const top = ctx.topDialog();
  if (top) top.close('button');
}

async function handleRetryUpload(ctx, el) {
  const fieldWrap = el.closest('.crud-form__field');
  const input = fieldWrap?.querySelector('input[type="file"]');
  if (!input) return;
  const pending = ctx.pendingFiles.get(input.name);
  if (!pending) return;
  const dt = new DataTransfer();
  dt.items.add(pending);
  input.files = dt.files;
  await ctx.uploadFile(input);
}

/** 主区 click 事件分发：保持原 if 链顺序与各分支 preventDefault 时机。 */
async function onCrudMainClick(ctx, deps, e) {
  const subAction = e.target.closest?.('[data-sub-action]');
  if (subAction) { e.preventDefault(); await ctx.handleSubEdit(subAction); return; }
  const el = e.target.closest?.('[data-action]');
  if (!el || !deps.main.contains(el)) return;
  const action = el.dataset.action;
  if (action === 'download-file') return; // 让浏览器走受会话保护的下载地址
  if (action === 'create') { e.preventDefault(); ctx.openForm({ mode: 'add', trigger: el }); return; }
  if (action === 'edit') { e.preventDefault(); await ctx.openEditDialog(el.dataset.id, el); return; }
  if (action === 'delete') { e.preventDefault(); await handleDelete(ctx, el); return; }
  if (action === 'purge') { e.preventDefault(); await handlePurge(ctx, el); return; }
  if (action === 'restore') { e.preventDefault(); await handleRestore(ctx, el); return; }
  if (action === 'workflow') { e.preventDefault(); await handleWorkflow(ctx, el); return; }
  if (action === 'batch-update') { e.preventDefault(); ctx.openBatchDialog(); return; }
  if (action === 'batch-delete') { e.preventDefault(); await handleBatchDelete(ctx); return; }
  if (action === 'export') { e.preventDefault(); await ctx.exportCsv(); return; }
  if (action === 'import') { e.preventDefault(); ctx.openImportDialog(); return; }
  if (action === 'page-prev') { e.preventDefault(); if (ctx.ui.page > 1) { ctx.ui.page -= 1; await ctx.loadPage(); } return; }
  if (action === 'page-next') { e.preventDefault(); await handlePageNext(ctx); return; }
  if (action === 'sort') { e.preventDefault(); ctx.ui.sort = ctx.nextSort(ctx.ui.sort, el.dataset.field); ctx.ui.page = 1; await ctx.loadPage(); return; }
  if (action === 'clear-filters') { e.preventDefault(); await handleClearFilters(ctx); return; }
  if (action === 'cancel') { e.preventDefault(); handleCancel(ctx); return; }
  if (action === 'retry-upload') { e.preventDefault(); await handleRetryUpload(ctx, el); return; }
}

/* ---------------- change / submit / keydown ---------------- */

async function onCrudMainChange(ctx, e) {
  const target = e.target;
  if (target.matches?.('[data-role="row-select"]')) { ctx.syncTableOnlySelection(); return; }
  if (target.matches?.('[data-role="select-all"]')) {
    for (const box of ctx.tableHost.querySelectorAll('[data-role="row-select"]')) box.checked = target.checked;
    ctx.syncTableOnlySelection();
    return;
  }
  if (target.matches?.('[data-role="show-deleted"]')) {
    ctx.ui.deleted = target.checked;
    ctx.ui.page = 1;
    await ctx.loadPage();
    return;
  }
  if (target.matches?.('input[data-role="file"]')) { await ctx.uploadFile(target); return; }
  if (target.form?.matches?.('.crud-form')) {
    const name = target.name;
    if (name) ctx.store.dispatch(formActions.change(name, target.type === 'checkbox' ? String(target.checked) : target.value));
  }
}

async function onCrudMainSubmit(ctx, e) {
  const form = e.target;
  if (form.matches('[data-role="filters"]')) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    ctx.ui.filters = ctx.filtersFromValues(ctx.view.filters, values);
    const search = ctx.tableHost.querySelector('input[name="keyword"]');
    ctx.ui.keyword = search ? search.value.trim() : '';
    ctx.ui.page = 1;
    await ctx.loadPage();
    return;
  }
  if (form.matches('.crud-form')) {
    e.preventDefault();
    if (form.closest('[data-role="sub-dialog"]')) await ctx.submitSubForm(form);
    else await ctx.submitMainForm(form);
    return;
  }
  if (form.matches('[data-role="search-form"]')) { e.preventDefault(); }
}

function onCrudMainKeydown(ctx, e) {
  if (e.key === 'Enter' && e.target.matches?.('.crud-resource__search input[name="keyword"]')) {
    e.preventDefault();
    ctx.ui.keyword = e.target.value.trim();
    ctx.ui.page = 1;
    ctx.loadPage();
  }
}

/** 文档级 Esc：仅最上层对话框响应；确认框由原生 cancel 事件处理。 */
function onCrudDocKeydown(ctx, deps, e) {
  if (e.key !== 'Escape') return;
  const top = ctx.topDialog();
  if (!top) return;
  if (top.el === ctx.confirmEl) return;
  const hit = ctx.keyboardRouter.handle({ key: e.key, mod: e.metaKey || e.ctrlKey, alt: e.altKey, shift: e.shiftKey, isComposing: e.isComposing, keyCode: e.keyCode });
  if (hit && hit.scope === 'dialog' && hit.intent === 'dialog.close') {
    e.preventDefault();
    if (top.el === ctx.dialogEl && deps.formState) ctx.closeFormDialog('escape');
    else top.close('escape');
  }
}

/* ---------------- 注册入口 ---------------- */

export function bindCrudRuntimeEvents(ctx, deps) {
  deps.main.addEventListener('click', (e) => { void onCrudMainClick(ctx, deps, e); });
  deps.main.addEventListener('change', (e) => { void onCrudMainChange(ctx, e); });
  deps.main.addEventListener('submit', (e) => { void onCrudMainSubmit(ctx, e); });
  deps.main.addEventListener('keydown', (e) => onCrudMainKeydown(ctx, e));
  deps.doc.addEventListener('keydown', (e) => onCrudDocKeydown(ctx, deps, e));
  deps.dialogEl.addEventListener('cancel', (e) => { e.preventDefault(); if (deps.formState) ctx.closeFormDialog('escape'); });
  deps.subDialogEl.addEventListener('cancel', (e) => { e.preventDefault(); const top = ctx.topDialog(); if (top?.el === deps.subDialogEl) top.close('escape'); });
  deps.confirmEl.addEventListener('cancel', (e) => { e.preventDefault(); const top = ctx.topDialog(); if (top?.el === deps.confirmEl) top.close('cancel'); });
}

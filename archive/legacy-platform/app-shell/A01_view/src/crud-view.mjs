/**
 * A01 视图层 · 通用资源页投影（S26）。
 * 只把资源契约翻译成界面结构（列/筛选/表单/按钮/三态），并输出纯语义 HTML；
 * 不写业务规则、不直接访问存储、不含内联脚本/样式，交互由调用方通过 data-action 绑定。
 */
import { permissionsOf, readPermissionOf, writePermissionOf } from '#b07';

// 标准标记助手与 escapeHtml 抽到 crud-view-markup.mjs（浏览器运行时共用，零构建 ESM）；
// 这里重新导出 escapeHtml 以保持既有公开面（data-ops-view / index.mjs 仍从本模块引用）。
import { escapeHtml, standardCheckboxMarkup } from './crud-view-markup.mjs';
import { renderTextareaHtml } from './textarea.mjs';
export { escapeHtml };

function publicField(f) {
  return {
    name: f.name,
    label: f.label,
    type: f.type,
    required: f.required === true,
    readonly: f.readonly === true,
    ...(f.sensitive === true ? { sensitive: true } : {}),
    ...(f.persist === false ? { persist: false } : {}),
    ...(f.sortable === false ? { sortable: false } : {}),
    ...(f.query !== false && f.query !== undefined ? { query: f.query } : {}),
    ...(f.enum ? { enum: [...f.enum] } : {}),
    ...(Array.isArray(f.dict) ? { dict: [...f.dict] } : {}),
    ...(f.default !== undefined ? { default: f.default } : {}),
    ...(f.placeholder ? { placeholder: f.placeholder } : {}),
    ...(typeof f.minLength === 'number' ? { minLength: f.minLength } : {}),
    ...(typeof f.maxLength === 'number' ? { maxLength: f.maxLength } : {}),
    ...(typeof f.min === 'number' ? { min: f.min } : {}),
    ...(typeof f.max === 'number' ? { max: f.max } : {}),
  };
}

/**
 * 契约 → 页面视图模型。
 * @param {object} contract B07 资源契约
 * @param {{ can?: (permission: string) => boolean, dictionaries?: Record<string, Array<{value:string,label:string}>> }} [options]
 */
function buildCrudColumns(contract, dicts) {
  return contract.fields
    .filter((f) => f.list !== false)
    .map((f) => {
      const base = publicField(f);
      const dict = dicts[f.name];
      return dict ? { ...base, dict } : base;
    });
}

function buildCrudFilters(contract, dicts) {
  return contract.fields
    .filter((f) => f.query !== false && f.query !== undefined)
    .map((f) => ({ ...(dicts[f.name] ? { ...publicField(f), dict: dicts[f.name] } : publicField(f)), query: f.query }));
}

function buildCrudFormFields(contract, dicts, can) {
  return contract.fields
    .filter((f) => f.form !== false && !f.readonly)
    .map((f) => {
      const base = publicField(f);
      const writeNeed = writePermissionOf(contract, f);
      if (writeNeed && !can(writeNeed)) return { ...base, readonly: true, writeRestricted: true };
      return base;
    });
}

function buildCrudCapabilities(contract, permissions, can) {
  const readOnly = contract.readOnly === true;
  const actions = Object.freeze({
    create: !readOnly && can(permissions.add),
    edit: !readOnly && can(permissions.update),
    remove: !readOnly && can(permissions.remove),
  });
  const capabilities = Object.freeze({
    create: actions.create,
    edit: actions.edit,
    remove: actions.remove,
    batchUpdate: !readOnly && can(permissions.update),
    batchRemove: !readOnly && can(permissions.remove),
    import: !readOnly && can(permissions.add),
    export: can(permissions.list),
    restore: Boolean(contract.softDelete) && !readOnly && can(permissions.restore ?? `${contract.permissionPrefix}:restore`),
    purge: Boolean(contract.softDelete) && !readOnly && can(permissions.remove),
    readOnly,
    include: Array.isArray(contract.relations) ? contract.relations.map((r) => r.name) : [],
  });
  return { readOnly, actions, capabilities };
}

function buildCrudWorkflow(contract, can) {
  if (!contract.workflow) return null;
  return Object.freeze({
    stateField: contract.workflow.stateField,
    actions: Object.freeze(Object.values(contract.workflow.actions).map((a) => Object.freeze({
      name: a.name,
      title: a.title,
      from: [...a.from],
      to: a.to,
      confirm: a.confirm === true,
      allowed: can(a.permission),
    }))),
  });
}

function buildCrudRelations(contract) {
  return Object.freeze((contract.relations ?? []).map((r) => Object.freeze({
    name: r.name,
    label: r.label ?? r.name,
    type: r.type,
    target: r.target,
    ...(r.foreignKey ? { foreignKey: r.foreignKey } : {}),
    ...(r.type === 'belongsTo' ? { field: r.foreignKey } : {}),
  })));
}

/**
 * 契约 → 页面视图模型。
 * @param {object} contract B07 资源契约
 * @param {{ can?: (permission: string) => boolean, dictionaries?: Record<string, Array<{value:string,label:string}>> }} [options]
 */
export function buildCrudView(contract, options = {}) {
  if (!contract || typeof contract !== 'object' || !Array.isArray(contract.fields)) throw new TypeError('buildCrudView 需要资源契约');
  const can = typeof options.can === 'function' ? options.can : () => true;
  const dicts = options.dictionaries ?? {};
  const permissions = permissionsOf(contract);
  const columns = buildCrudColumns(contract, dicts);
  const filters = buildCrudFilters(contract, dicts);
  const formFields = buildCrudFormFields(contract, dicts, can);
  const searchFields = contract.fields
    .filter((f) => (f.searchable || f.query === 'like') && !f.sensitive && !f.readPermission)
    .map((f) => f.name);
  const { readOnly, actions, capabilities } = buildCrudCapabilities(contract, permissions, can);
  return Object.freeze({
    resource: contract.name,
    title: contract.title,
    columns: Object.freeze(columns),
    filters: Object.freeze(filters),
    formFields: Object.freeze(formFields),
    searchable: searchFields.length > 0,
    searchFields: Object.freeze(searchFields),
    defaultSort: contract.defaultSort,
    pageSize: contract.pageSize,
    permissions,
    actions,
    capabilities,
    relations: buildCrudRelations(contract),
    workflow: buildCrudWorkflow(contract, can),
    readOnly,
    softDelete: contract.softDelete ? Object.freeze({ ...contract.softDelete }) : null,
  });
}

function displayValue(field, value, dictionaries) {
  if (value === null || value === undefined) return '';
  const dict = dictionaries?.[field.name];
  if (dict) {
    const hit = dict.find((item) => String(item.value) === String(value));
    if (hit) return hit.label;
  }
  if (field.type === 'boolean') return value ? '是' : '否';
  if (field.type === 'file' && typeof value === 'object') return String(value.name ?? value.url ?? value.key ?? '');
  if (field.type === 'enum' && Array.isArray(field.enum) && !field.enum.includes(String(value))) return String(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * 渲染列表区（纯语义 HTML，不含脚本/样式）。
 * @param {ReturnType<typeof buildCrudView>} view
 * @param {{ status?: string, rows?: Array<object>, total?: number|null, error?: string|null, page?: number, pageSize?: number, rowActions?: boolean }} [state]
 */
function pushCrudFilterFields(parts, view, runtime, filters) {
  if (!runtime || !view.filters?.length) return;
  parts.push('<form class="crud-resource__filters" data-role="filters" aria-label="筛选">');
  for (const f of view.filters) {
    const raw = filters[f.name];
    const value = raw === undefined || raw === null ? '' : (Array.isArray(raw) ? raw : String(raw));
    const id = `crud-filter-${f.name}`;
    if (f.query === 'range') {
      const lo = Array.isArray(value) ? value[0] ?? '' : '';
      const hi = Array.isArray(value) ? value[1] ?? '' : '';
      parts.push(`<label for="${id}-min">${escapeHtml(f.label)}从</label><input id="${id}-min" type="text" name="filter-${escapeHtml(f.name)}-min" value="${escapeHtml(lo)}" inputmode="decimal">`);
      parts.push(`<label for="${id}-max">${escapeHtml(f.label)}到</label><input id="${id}-max" type="text" name="filter-${escapeHtml(f.name)}-max" value="${escapeHtml(hi)}" inputmode="decimal">`);
    } else if (f.type === 'enum' && Array.isArray(f.enum)) {
      const opts = ['<option value="">全部</option>', ...f.enum.map((item) => `<option value="${escapeHtml(item)}"${String(value) === String(item) ? ' selected' : ''}>${escapeHtml(f.dict?.find((d) => String(d.value) === String(item))?.label ?? item)}</option>`)];
      parts.push(`<label for="${id}">${escapeHtml(f.label)}</label><select id="${id}" name="filter-${escapeHtml(f.name)}">${opts.join('')}</select>`);
    } else if (f.type === 'boolean') {
      const val = value === true || value === 'true' ? 'true' : value === false || value === 'false' ? 'false' : '';
      parts.push(`<label for="${id}">${escapeHtml(f.label)}</label><select id="${id}" name="filter-${escapeHtml(f.name)}"><option value="">全部</option><option value="true"${val === 'true' ? ' selected' : ''}>是</option><option value="false"${val === 'false' ? ' selected' : ''}>否</option></select>`);
    } else {
      const type = f.type === 'date' ? 'date' : f.type === 'number' || f.type === 'integer' ? 'number' : 'text';
      parts.push(`<label for="${id}">${escapeHtml(f.label)}</label><div class="input" data-size="md" data-state="default" data-invalid="false"><input class="input__field" id="${id}" type="${type}" name="filter-${escapeHtml(f.name)}" value="${escapeHtml(value)}"></div>`);
    }
  }
  parts.push('<button type="submit">筛选</button><button type="button" data-action="clear-filters">清空</button></form>');
}

function renderCrudTableHeader(view, runtime, keyword, filters) {
  const parts = [];
  parts.push(`<section class="crud-resource" data-resource="${escapeHtml(view.resource)}" aria-label="${escapeHtml(view.title)}">`);
  parts.push(`<header class="crud-resource__head"><h2>${escapeHtml(view.title)}</h2>`);
  if (view.searchable) {
    parts.push(`<label class="crud-resource__search">搜索<input type="search" name="keyword" data-role="search" aria-label="搜索${escapeHtml(view.title)}"${runtime && keyword ? ` value="${escapeHtml(keyword)}"` : ''}></label>`);
  }
  pushCrudFilterFields(parts, view, runtime, filters);
  if (view.capabilities?.export) parts.push('<button type="button" data-action="export">导出 CSV</button>');
  if (view.capabilities?.import) parts.push('<button type="button" data-action="import">导入 CSV</button>');
  if (view.actions.create) parts.push(`<button type="button" data-action="create">新增${escapeHtml(view.title)}</button>`);
  parts.push('</header>');
  return parts.join('');
}

function renderCrudToolbar(view, runtime, selectedIds, showDeleted) {
  const parts = [];
  if (runtime && (view.capabilities?.batchUpdate || view.capabilities?.batchRemove || (view.softDelete && view.capabilities?.restore))) {
    parts.push('<div class="crud-resource__toolbar" data-role="toolbar">');
    if (view.capabilities.batchRemove) parts.push('<button type="button" data-action="batch-delete">批量删除</button>');
    if (view.capabilities.batchUpdate) parts.push('<button type="button" data-action="batch-update">批量修改</button>');
    parts.push(`<span data-role="selected-count">已选 ${selectedIds.length} 条</span>`);
    if (view.softDelete && view.capabilities?.restore) parts.push(standardCheckboxMarkup({ dataRole: 'show-deleted', checked: showDeleted === true, label: '回收站' }));
    parts.push('</div>');
  } else if (view.capabilities?.batchUpdate || view.capabilities?.batchRemove) {
    parts.push('<div class="crud-resource__toolbar" data-role="toolbar">');
    if (view.capabilities.batchRemove) parts.push('<button type="button" data-action="batch-delete">批量删除</button>');
    if (view.capabilities.batchUpdate) parts.push('<button type="button" data-action="batch-update">批量修改</button>');
    parts.push('</div>');
  }
  return parts.join('');
}

function renderCrudHeaderCells(view, runtime, sort) {
  const parts = ['<table class="crud-resource__table"><thead><tr>'];
  const selectable = view.capabilities?.batchUpdate || view.capabilities?.batchRemove;
  const hasRowActions = view.actions.edit || view.actions.remove || (view.capabilities?.restore) || view.workflow?.actions?.length;
  if (selectable) parts.push(runtime ? `<th scope="col">${standardCheckboxMarkup({ dataRole: 'select-all', ariaLabel: '全选本页' })}</th>` : '<th scope="col"><span class="visually-hidden">选择</span></th>');
  for (const col of view.columns) {
    if (runtime) {
      const active = sort && sort.field === col.name;
      const ariaSort = active ? (sort.direction === 'desc' ? 'descending' : 'ascending') : 'none';
      if (col.sortable !== false) {
        const mark = active ? (sort.direction === 'desc' ? ' ▼' : ' ▲') : '';
        parts.push(`<th scope="col" aria-sort="${ariaSort}"><button type="button" class="crud-sort" data-action="sort" data-field="${escapeHtml(col.name)}">${escapeHtml(col.label)}${mark}</button></th>`);
      } else {
        parts.push(`<th scope="col">${escapeHtml(col.label)}</th>`);
      }
    } else {
      parts.push(`<th scope="col">${escapeHtml(col.label)}</th>`);
    }
  }
  if (hasRowActions) parts.push('<th scope="col">操作</th>');
  parts.push('</tr></thead><tbody>');
  return { parts, selectable, hasRowActions };
}

function renderCrudRowActions(view, runtime, row, id, deleted) {
  const parts = ['<td class="crud-resource__actions">'];
  if (view.actions.edit && !deleted) parts.push(`<button type="button" data-action="edit" data-id="${id}">编辑</button>`);
  if (view.workflow?.actions?.length && !deleted) {
    const stateValue = row[view.workflow.stateField];
    for (const act of view.workflow.actions) {
      if (!act.allowed || !act.from.includes(stateValue)) continue;
      parts.push(`<button type="button" data-action="workflow" data-verb="${escapeHtml(act.name)}" data-id="${id}" data-confirm="${act.confirm ? 'true' : 'false'}">${escapeHtml(act.title)}</button>`);
    }
  }
  if (view.capabilities?.restore && deleted) parts.push(`<button type="button" data-action="restore" data-id="${id}">恢复</button>`);
  if (runtime && view.capabilities?.purge && deleted) parts.push(`<button type="button" data-action="purge" data-id="${id}">彻底删除</button>`);
  if (view.actions.remove && !deleted) parts.push(`<button type="button" data-action="delete" data-id="${id}">删除</button>`);
  parts.push('</td>');
  return parts.join('');
}

function renderCrudTableBody(view, runtime, rows, selectedIds, sort) {
  if (rows.length === 0) return '';
  const { parts, selectable, hasRowActions } = renderCrudHeaderCells(view, runtime, sort);
  for (const row of rows) {
    const id = escapeHtml(row.id ?? '');
    const deleted = view.softDelete ? row[view.softDelete.deletedField] === true : false;
    parts.push(`<tr data-id="${id}"${runtime && deleted ? ' data-deleted="true"' : ''}>`);
    if (selectable) parts.push(`<td>${standardCheckboxMarkup({ dataRole: 'row-select', value: row.id ?? '', checked: selectedIds.includes(row.id), ariaLabel: `选择 ${id}` })}</td>`);
    for (const col of view.columns) parts.push(`<td>${escapeHtml(displayValue(col, row[col.name], col.dict ? { [col.name]: col.dict } : null))}</td>`);
    if (hasRowActions) parts.push(renderCrudRowActions(view, runtime, row, id, deleted));
    parts.push('</tr>');
  }
  parts.push('</tbody></table>');
  return parts.join('');
}

function renderCrudPager(view, state) {
  if (state.total === undefined || state.total === null) return '';
  const total = Number(state.total) || 0;
  const pageNo = Number(state.page ?? 1) || 1;
  const pageSize = Number(state.pageSize ?? view.pageSize ?? 20) || 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return [
    '<nav class="crud-resource__pager" data-role="pager" aria-label="分页">',
    `<button type="button" data-action="page-prev"${pageNo <= 1 ? ' disabled' : ''}>上一页</button>`,
    `<span data-role="summary">共 ${total} 条 · 第 ${pageNo} 页</span>`,
    `<button type="button" data-action="page-next"${pageNo >= pages ? ' disabled' : ''}>下一页</button>`,
    '</nav>',
  ].join('');
}

/**
 * 渲染列表区（纯语义 HTML，不含脚本/样式）。
 * @param {ReturnType<typeof buildCrudView>} view
 * @param {{ status?: string, rows?: Array<object>, total?: number|null, error?: string|null, page?: number, pageSize?: number, rowActions?: boolean }} [state]
 */
export function renderCrudTable(view, state = {}) {
  const status = state.status ?? 'idle';
  const rows = Array.isArray(state.rows) ? state.rows : [];
  const runtime = state.runtime === true;
  const keyword = state.keyword ?? '';
  const filters = state.filters && typeof state.filters === 'object' ? state.filters : {};
  const selectedIds = Array.isArray(state.selectedIds) ? state.selectedIds : [];
  const sort = state.sort && typeof state.sort === 'object' ? state.sort : null;
  const showDeleted = state.deleted === true;
  const parts = [renderCrudTableHeader(view, runtime, keyword, filters)];
  const toolbar = renderCrudToolbar(view, runtime, selectedIds, showDeleted);
  if (toolbar) parts.push(toolbar);
  if (status === 'loading') parts.push('<p role="status" data-state="loading">加载中…</p>');
  if (status === 'error') parts.push(`<p role="alert" data-state="error">${escapeHtml(state.error ?? '加载失败')}</p>`);
  if (status !== 'loading' && rows.length === 0) parts.push('<p role="status" data-state="empty">暂无数据</p>');
  const body = renderCrudTableBody(view, runtime, rows, selectedIds, sort);
  if (body) parts.push(body);
  const pager = renderCrudPager(view, state);
  if (pager) parts.push(pager);
  parts.push('</section>');
  return parts.join('');
}

function fieldControl(field, value, error, relation = null) {
  const id = `crud-field-${field.name}`;
  const name = escapeHtml(field.name);
  const label = `<label for="${id}">${escapeHtml(field.label)}${field.required ? ' *' : ''}</label>`;
  const describedBy = error ? ` aria-describedby="${id}-error" aria-invalid="true"` : '';
  const required = field.required && !field.readonly ? ' required aria-required="true"' : '';
  let control;
  if (field.type === 'file') {
    const current = typeof value === 'object' && value ? (value.key ?? '') : (value ?? '');
    const fileName = typeof value === 'object' && value ? (value.name ?? value.key ?? '') : '';
    const download = current ? `<a href="/files/${encodeURIComponent(current)}" data-action="download-file" target="_blank" rel="noopener">下载当前文件${fileName ? `（${escapeHtml(fileName)}）` : ''}</a>` : '';
    control = `<input id="${id}" name="${name}" type="file" data-role="file"${describedBy}${field.readonly ? ' disabled' : ''}><input type="hidden" name="${name}Key" value="${escapeHtml(current)}"${field.readonly ? ' disabled' : ''}><progress data-role="upload-progress" max="100" value="0" hidden></progress><span data-role="upload-status" aria-live="polite"></span><button type="button" data-action="retry-upload" hidden>重试上传</button>${download}`;
  } else if (field.type === 'enum' && Array.isArray(field.enum)) {
    const opts = ['<option value="">请选择</option>', ...field.enum.map((item) => {
      const labelText = field.dict?.find((d) => String(d.value) === String(item))?.label ?? item;
      return `<option value="${escapeHtml(item)}"${String(value ?? '') === String(item) ? ' selected' : ''}>${escapeHtml(labelText)}</option>`;
    })];
    control = `<select id="${id}" name="${name}"${describedBy}${required}${field.readonly ? ' disabled' : ''}>${opts.join('')}</select>`;
  } else if (field.type === 'boolean') {
    control = standardCheckboxMarkup({ id, name: field.name, checked: value === true, disabled: field.readonly === true, withLabelWrap: false });
  } else if (field.type === 'text' || field.type === 'json') {
    const text = value === null || value === undefined ? '' : (typeof value === 'object' ? JSON.stringify(value) : String(value));
    control = renderTextareaHtml({ id, name, rows: 4, value: text, placeholder: field.placeholder || '', readonly: field.readonly === true, required: Boolean(required), describedBy, invalid: Boolean(error) });
  } else {
    const isPassword = field.persist === false && field.name === 'password';
    const type = isPassword ? 'password'
      : field.type === 'number' || field.type === 'integer' ? 'number'
        : field.type === 'date' ? 'date'
          : field.type === 'datetime' ? 'datetime-local' : 'text';
    const extra = [
      field.type === 'integer' ? 'step="1"' : '',
      field.min !== undefined ? `min="${escapeHtml(field.min)}"` : '',
      field.max !== undefined ? `max="${escapeHtml(field.max)}"` : '',
      field.maxLength !== undefined ? `maxlength="${escapeHtml(field.maxLength)}"` : '',
      field.minLength !== undefined ? `minlength="${escapeHtml(field.minLength)}"` : '',
      field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : '',
      isPassword ? 'autocomplete="new-password"' : '',
      relation ? `data-relation="${escapeHtml(relation.name)}" data-target="${escapeHtml(relation.target)}"` : '',
    ].filter(Boolean).join(' ');
    control = `<div class="input" data-size="md" data-state="${field.readonly ? 'disabled' : error ? 'invalid' : 'default'}" data-invalid="${error ? 'true' : 'false'}"><input class="input__field" id="${id}" name="${name}" type="${type}"${extra ? ` ${extra}` : ''}${describedBy}${required}${field.readonly ? ' disabled' : ''} value="${isPassword ? '' : escapeHtml(value ?? '')}"></div>`;
  }
  return `<div class="crud-form__field" data-field="${escapeHtml(field.name)}">${label}${control}${error ? `<p id="${id}-error" role="alert">${escapeHtml(error)}</p>` : ''}</div>`;
}

/** 渲染新增/编辑表单（纯结构，按钮由调用方绑定 data-action） */
export function renderCrudForm(view, options = {}) {
  const values = options.values ?? {};
  const errors = options.errors ?? {};
  const mode = options.mode === 'edit' ? 'edit' : 'add';
  const id = options.id ? ` data-id="${escapeHtml(options.id)}"` : '';
  const version = options.version !== undefined ? ` data-version="${escapeHtml(options.version)}"` : '';
  const errorList = Object.entries(errors).filter(([, msg]) => msg);
  const parts = [
    `<form class="crud-form" data-resource="${escapeHtml(view.resource)}" data-mode="${mode}"${id}${version} novalidate>`,
    `<h3 id="crud-dialog-title">${mode === 'edit' ? '编辑' : '新增'}${escapeHtml(view.title)}</h3>`,
  ];
  if (errorList.length) {
    parts.push(`<div class="crud-form__summary" role="alert" tabindex="-1" data-role="form-errors"><p>请修正以下 ${errorList.length} 项：</p><ul>${errorList.map(([name, msg]) => `<li>${escapeHtml(msg)}</li>`).join('')}</ul></div>`);
  }
  for (const field of view.formFields) {
    const relation = (view.relations ?? []).find((r) => r.type === 'belongsTo' && (r.field === field.name || r.foreignKey === field.name)) ?? null;
    parts.push(fieldControl(field, values[field.name] ?? field.default, errors[field.name], relation));
  }
  parts.push(`<div class="crud-form__actions"><button type="submit">保存</button><button type="button" data-action="cancel">取消</button></div>`);
  parts.push('</form>');
  return parts.join('');
}

/** 整页片段：工具条 + 三态列表 + 可选新增表单 */
export function renderCrudPage(view, state = {}) {
  const parts = [
    renderCrudTable(view, state),
    state.form ? renderCrudForm(view, state.form) : '',
  ];
  return parts.join('');
}

/**
 * 通用应用外壳（S27）：跳过链接 + 顶栏 + 侧栏菜单 + 主内容区。
 * menu = [{ key, label, href, permission? }]；纯语义 HTML，不含脚本/样式。
 */
export function renderAppShell({ title = '业务后台', brand = title, menu = [], current = null, content = '' } = {}) {
  const nav = [];
  for (const item of menu) {
    if (!item || typeof item !== 'object' || !item.href) continue;
    const active = current !== null && item.key === current;
    nav.push(`<li><a href="${escapeHtml(item.href)}"${active ? ' aria-current="page"' : ''}>${escapeHtml(item.label ?? item.key ?? item.href)}</a></li>`);
  }
  return [
    '<div class="app-shell" data-app-shell>',
    '<a class="skip-link" href="#main">跳到主内容</a>',
    `<header class="app-shell__top"><strong class="app-shell__brand">${escapeHtml(brand)}</strong><span class="app-shell__title">${escapeHtml(title)}</span></header>`,
    '<div class="app-shell__body">',
    `<nav class="app-shell__nav" aria-label="主导航"><ul>${nav.join('')}</ul></nav>`,
    `<main id="main" class="app-shell__main" tabindex="-1">${content}</main>`,
    '</div>',
    '</div>',
  ].join('');
}

function safeJsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** 通用运行时整页：应用外壳 + 资源页（表格/表单/分页/流程/批量按钮）。 */
export function renderCrudRuntimePage({ app = {}, menu = [], current = null, view, state = {}, runtime = null } = {}) {
  if (!view) throw new Error('renderCrudRuntimePage 需要 view');
  if (runtime && typeof runtime === 'object') {
    const content = [
      state.runtime === false ? renderCrudTable(view, state) : renderCrudTable(view, { ...state, runtime: true }),
      '<dialog class="crud-dialog" data-role="crud-dialog" aria-labelledby="crud-dialog-title"></dialog>',
      '<div class="crud-live" data-role="live" role="status" aria-live="polite"></div>',
    ].join('');
    const shell = renderAppShell({
      title: app.title ?? view.title,
      brand: app.brand ?? app.title ?? view.title,
      menu,
      current: current ?? view.resource,
      content,
    });
    const boot = runtime.boot ?? {};
    const importMap = runtime.importMap ?? {
      imports: {
        '#a03': '/runtime/client-runtime/A03_state/src/index.mjs',
        '#a06': '/runtime/client-runtime/A06_data_access/src/index.mjs',
        '#b07': '/runtime/contracts/B07_contract/src/index.mjs',
      },
    };
    const mapTag = runtime.importMap === null ? '' : `<script type="importmap">${safeJsonForScript(importMap)}</script>`;
    return `${shell}<script type="application/json" id="crud-runtime-boot">${safeJsonForScript(boot)}</script>${mapTag}<script type="module" src="${escapeHtml(runtime.scriptUrl ?? '/crud-runtime.js')}"></script>`;
  }
  return renderAppShell({
    title: app.title ?? view.title,
    brand: app.brand ?? app.title ?? view.title,
    menu,
    current: current ?? view.resource,
    content: renderCrudPage(view, state),
  });
}

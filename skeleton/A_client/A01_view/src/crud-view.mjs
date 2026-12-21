/**
 * A01 视图层 · 通用资源页投影（S26）。
 * 只把资源契约翻译成界面结构（列/筛选/表单/按钮/三态），并输出纯语义 HTML；
 * 不写业务规则、不直接访问存储、不含内联脚本/样式，交互由调用方通过 data-action 绑定。
 */
import { permissionsOf } from '#b07';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function publicField(f) {
  return {
    name: f.name,
    label: f.label,
    type: f.type,
    required: f.required === true,
    readonly: f.readonly === true,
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
export function buildCrudView(contract, options = {}) {
  if (!contract || typeof contract !== 'object' || !Array.isArray(contract.fields)) throw new TypeError('buildCrudView 需要资源契约');
  const can = typeof options.can === 'function' ? options.can : () => true;
  const dicts = options.dictionaries ?? {};
  const permissions = permissionsOf(contract);
  const withDict = (f) => (dicts[f.name] ? { ...f, dict: dicts[f.name] } : f);

  const columns = contract.fields
    .filter((f) => f.list !== false)
    .map((f) => {
      const base = publicField(f);
      const dict = dicts[f.name];
      return dict ? { ...base, dict } : base;
    });
  const filters = contract.fields
    .filter((f) => f.query !== false && f.query !== undefined && f.query !== false)
    .map((f) => ({ ...withDict(publicField(f)), query: f.query }));
  const formFields = contract.fields
    .filter((f) => f.form !== false && !f.readonly)
    .map((f) => publicField(f));
  const searchFields = contract.fields.filter((f) => f.searchable || f.query === 'like').map((f) => f.name);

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
    actions: Object.freeze({
      create: can(permissions.add),
      edit: can(permissions.update),
      remove: can(permissions.remove),
    }),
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
  if (field.type === 'enum' && Array.isArray(field.enum) && !field.enum.includes(String(value))) return String(value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * 渲染列表区（纯语义 HTML，不含脚本/样式）。
 * @param {ReturnType<typeof buildCrudView>} view
 * @param {{ status?: string, rows?: Array<object>, total?: number|null, error?: string|null, page?: number, pageSize?: number, rowActions?: boolean }} [state]
 */
export function renderCrudTable(view, state = {}) {
  const status = state.status ?? 'idle';
  const rows = Array.isArray(state.rows) ? state.rows : [];
  const parts = [];
  parts.push(`<section class="crud-resource" data-resource="${escapeHtml(view.resource)}" aria-label="${escapeHtml(view.title)}">`);
  parts.push(`<header class="crud-resource__head"><h2>${escapeHtml(view.title)}</h2>`);
  if (view.searchable) {
    parts.push(`<label class="crud-resource__search">搜索<input type="search" name="keyword" data-role="search" aria-label="搜索${escapeHtml(view.title)}"></label>`);
  }
  if (view.actions.create) parts.push(`<button type="button" data-action="create">新增${escapeHtml(view.title)}</button>`);
  parts.push('</header>');
  if (status === 'loading') parts.push('<p role="status" data-state="loading">加载中…</p>');
  if (status === 'error') parts.push(`<p role="alert" data-state="error">${escapeHtml(state.error ?? '加载失败')}</p>`);
  if (status !== 'loading' && rows.length === 0) parts.push('<p role="status" data-state="empty">暂无数据</p>');
  if (rows.length > 0) {
    parts.push('<table class="crud-resource__table"><thead><tr>');
    for (const col of view.columns) parts.push(`<th scope="col">${escapeHtml(col.label)}</th>`);
    if (view.actions.edit || view.actions.remove) parts.push('<th scope="col">操作</th>');
    parts.push('</tr></thead><tbody>');
    for (const row of rows) {
      const id = escapeHtml(row.id ?? '');
      parts.push(`<tr data-id="${id}">`);
      for (const col of view.columns) parts.push(`<td>${escapeHtml(displayValue(col, row[col.name], col.dict ? { [col.name]: col.dict } : null))}</td>`);
      if (view.actions.edit || view.actions.remove) {
        parts.push('<td class="crud-resource__actions">');
        if (view.actions.edit) parts.push(`<button type="button" data-action="edit" data-id="${id}">编辑</button>`);
        if (view.actions.remove) parts.push(`<button type="button" data-action="delete" data-id="${id}">删除</button>`);
        parts.push('</td>');
      }
      parts.push('</tr>');
    }
    parts.push('</tbody></table>');
  }
  if (state.total !== undefined && state.total !== null) {
    parts.push(`<p class="crud-resource__summary" data-role="summary">共 ${Number(state.total) || 0} 条 · 第 ${Number(state.page ?? 1) || 1} 页</p>`);
  }
  parts.push('</section>');
  return parts.join('');
}

function fieldControl(field, value, error) {
  const id = `crud-field-${field.name}`;
  const name = escapeHtml(field.name);
  const label = `<label for="${id}">${escapeHtml(field.label)}${field.required ? ' *' : ''}</label>`;
  const describedBy = error ? ` aria-describedby="${id}-error" aria-invalid="true"` : '';
  let control;
  if (field.type === 'enum' && Array.isArray(field.enum)) {
    const opts = ['<option value="">请选择</option>', ...field.enum.map((item) => {
      const labelText = field.dict?.find((d) => String(d.value) === String(item))?.label ?? item;
      return `<option value="${escapeHtml(item)}"${String(value ?? '') === String(item) ? ' selected' : ''}>${escapeHtml(labelText)}</option>`;
    })];
    control = `<select id="${id}" name="${name}"${describedBy}>${opts.join('')}</select>`;
  } else if (field.type === 'boolean') {
    control = `<input id="${id}" name="${name}" type="checkbox"${value === true ? ' checked' : ''}>`;
  } else if (field.type === 'text' || field.type === 'json') {
    const text = value === null || value === undefined ? '' : (typeof value === 'object' ? JSON.stringify(value) : String(value));
    control = `<textarea id="${id}" name="${name}"${describedBy}>${escapeHtml(text)}</textarea>`;
  } else {
    const type = field.type === 'number' || field.type === 'integer' ? 'number'
      : field.type === 'date' ? 'date'
        : field.type === 'datetime' ? 'datetime-local' : 'text';
    const extra = [
      field.type === 'integer' ? 'step="1"' : '',
      field.min !== undefined ? `min="${escapeHtml(field.min)}"` : '',
      field.max !== undefined ? `max="${escapeHtml(field.max)}"` : '',
      field.maxLength !== undefined ? `maxlength="${escapeHtml(field.maxLength)}"` : '',
      field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : '',
    ].filter(Boolean).join(' ');
    control = `<input id="${id}" name="${name}" type="${type}"${extra ? ` ${extra}` : ''}${describedBy} value="${escapeHtml(value ?? '')}">`;
  }
  return `<div class="crud-form__field">${label}${control}${error ? `<p id="${id}-error" role="alert">${escapeHtml(error)}</p>` : ''}</div>`;
}

/** 渲染新增/编辑表单（纯结构，按钮由调用方绑定 data-action） */
export function renderCrudForm(view, options = {}) {
  const values = options.values ?? {};
  const errors = options.errors ?? {};
  const mode = options.mode === 'edit' ? 'edit' : 'add';
  const id = options.id ? ` data-id="${escapeHtml(options.id)}"` : '';
  const parts = [
    `<form class="crud-form" data-resource="${escapeHtml(view.resource)}" data-mode="${mode}"${id} novalidate>`,
    `<h3>${mode === 'edit' ? '编辑' : '新增'}${escapeHtml(view.title)}</h3>`,
  ];
  for (const field of view.formFields) parts.push(fieldControl(field, values[field.name] ?? field.default, errors[field.name]));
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
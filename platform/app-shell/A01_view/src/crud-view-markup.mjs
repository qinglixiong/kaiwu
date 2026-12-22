/**
 * A01 视图层 · CRUD 生成器标准标记助手（字符串输出）。
 * 与 A01 声明式组件（checkbox.mjs / textarea.mjs）的 VNode 输出同构，供 crud-view.mjs
 * 这类同时被浏览器运行时引用的纯字符串生成器复用；不引入 #a08 序列化，保持零构建 ESM。
 * 内部原生控件保留 name/data-role/checked/value 等水合钩子，客户端事件委托与表单收集语义不变。
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

/**
 * 标准 Checkbox 标记（与 A01 Checkbox VNode 输出同构：
 * div.checkbox > label.checkbox__label > input.checkbox__input + span.checkbox__box + span.checkbox__text）。
 * withLabelWrap=false 用于外层已有 <label for> 的表单字段，避免嵌套 label。
 */
export function standardCheckboxMarkup({
  id, name, value, checked = false, disabled = false, required = false,
  ariaLabel = '', dataRole = '', label = '', withLabelWrap = true,
} = {}) {
  const inputAttrs = [
    'class="checkbox__input"',
    'type="checkbox"',
    checked ? 'checked' : '',
    id ? `id="${escapeHtml(id)}"` : '',
    name ? `name="${escapeHtml(name)}"` : '',
    dataRole ? `data-role="${escapeHtml(dataRole)}"` : '',
    value !== undefined && value !== null && value !== '' ? `value="${escapeHtml(String(value))}"` : '',
    disabled ? 'disabled' : '',
    required ? 'required' : '',
    ariaLabel ? `aria-label="${escapeHtml(ariaLabel)}"` : '',
  ].filter(Boolean).join(' ');
  const state = disabled ? 'disabled' : checked ? 'checked' : 'default';
  const text = label ? `<span class="checkbox__text">${escapeHtml(label)}</span>` : '';
  const inner = `<input ${inputAttrs}><span class="checkbox__box" aria-hidden="true"></span>${text}`;
  const root = `<div class="checkbox" data-size="md" data-state="${state}" data-checked="${checked ? 'true' : 'false'}" data-invalid="false">`;
  if (!withLabelWrap) return `${root}${inner}</div>`;
  return `${root}<label class="checkbox__label"${id ? ` for="${escapeHtml(id)}"` : ''}>${inner}</label></div>`;
}

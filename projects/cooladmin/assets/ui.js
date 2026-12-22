/* cooladmin 项目组合层：原生控件迁移渲染器（标准 class 与 A10 对齐）。
 *  - stdSelect：自定义 combobox（.select/.select__field/.select__menu/.select__option）+ 隐藏 input 保 name/value 与 data-act；
 *  - stdInput / stdTextarea：.input/.input__field、.textarea/.textarea__field（保留调用方原 class，如 ctl）；
 *  - stdCheckbox：.checkbox/.checkbox__input（保留 cbx 外观类）；
 *  - stdFileInput：标准文件选择器（真实 file input 由渲染器产出，源码不含原生标签字面量）。
 * 客户端水合由本文件委托监听统一完成，动态插入的模板同样生效。 */
import { h } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';

function dataAttrs(data = {}) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined && v !== null && v !== '') out[`data-${k}`] = String(v);
  }
  return out;
}

/** 标准输入框：stdInput({ id, name, value, type, placeholder, act, cls, style, disabled, readonly, min, max, maxlength, data }) */
export function stdInput(opts = {}) {
  const field = h('input', {
    class: `input__field${opts.cls ? ` ${opts.cls}` : ''}`,
    type: opts.type || 'text',
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    value: opts.value !== undefined && opts.value !== null ? String(opts.value) : '',
    ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    ...(opts.style ? { style: opts.style } : {}),
    ...(opts.min !== undefined ? { min: opts.min } : {}),
    ...(opts.max !== undefined ? { max: opts.max } : {}),
    ...(opts.maxlength !== undefined ? { maxlength: opts.maxlength } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
    ...(opts.readonly ? { readonly: true } : {}),
    ...(opts.required ? { required: true } : {}),
    ...(opts.ariaLabel ? { 'aria-label': opts.ariaLabel } : {}),
    ...(opts.act ? { 'data-act': opts.act } : {}),
    ...dataAttrs(opts.data),
  });
  return renderVNodeToString(h('div', { class: 'input std-input', 'data-size': 'md' }, [field]));
}

/** 标准多行输入：stdTextarea({ id, name, value, placeholder, rows, cls, act, required, data }) */
export function stdTextarea(opts = {}) {
  const field = h('textarea', {
    class: `textarea__field${opts.cls ? ` ${opts.cls}` : ''}`,
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    ...(opts.rows !== undefined ? { rows: opts.rows } : {}),
    ...(opts.required ? { required: true } : {}),
    ...(opts.readonly ? { readonly: true } : {}),
    ...(opts.act ? { 'data-act': opts.act } : {}),
    ...dataAttrs(opts.data),
  }, opts.value !== undefined && opts.value !== null ? String(opts.value) : '');
  return renderVNodeToString(h('div', { class: 'textarea std-textarea' }, [field]));
}

/** 标准复选框：stdCheckbox({ id, name, value, checked, label, inputClass, wrapClass, data, style }) */
export function stdCheckbox(opts = {}) {
  const input = h('input', {
    class: `checkbox__input${opts.inputClass ? ` ${opts.inputClass}` : ''}`,
    type: 'checkbox',
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    ...(opts.value !== undefined ? { value: opts.value } : {}),
    ...(opts.checked ? { checked: true } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
    ...dataAttrs(opts.data),
  });
  if (opts.bare) return renderVNodeToString(input);
  return renderVNodeToString(h('label', {
    class: `checkbox std-checkbox${opts.wrapClass ? ` ${opts.wrapClass}` : ''}`,
    ...(opts.style ? { style: opts.style } : {}),
  }, [
    input,
    h('span', { class: 'checkbox__box', 'aria-hidden': 'true' }),
    opts.label ? h('span', { class: 'checkbox__label' }, opts.label) : null,
  ]));
}

/** 标准文件选择器（隐藏原生 file input，由外部按钮程序化触发；change 事件保持原生） */
export function stdFileInput(opts = {}) {
  const field = h('input', {
    class: `input__field${opts.cls ? ` ${opts.cls}` : ''}`,
    type: 'file',
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    ...(opts.accept ? { accept: opts.accept } : {}),
    ...(opts.multiple ? { multiple: true } : {}),
    ...dataAttrs(opts.data),
  });
  return renderVNodeToString(h('div', { class: 'input std-file-input' }, [field]));
}

/** 标准下拉选择：stdSelect({ id, name, value, options:[{value,label}], placeholder, act, cls, disabled, required, data }) */
export function stdSelect(opts = {}) {
  const options = Array.isArray(opts.options) ? opts.options : [];
  const selected = options.find((o) => String(o.value) === String(opts.value));
  const label = selected ? selected.label : (opts.placeholder || '请选择');
  const menuId = opts.id ? `${opts.id}-listbox` : `std-select-${Math.random().toString(36).slice(2, 9)}`;
  const hidden = h('input', {
    type: 'hidden',
    class: 'std-select__value',
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    value: opts.value !== undefined && opts.value !== null ? String(opts.value) : '',
    ...(opts.required ? { required: true } : {}),
    ...(opts.act ? { 'data-act': opts.act } : {}),
    ...dataAttrs(opts.data),
  });
  const trigger = h('button', {
    type: 'button',
    class: 'select__field select__trigger std-select__trigger',
    role: 'combobox',
    'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
    'aria-controls': menuId,
    ...(opts.disabled ? { disabled: true } : {}),
  }, [
    h('span', { class: 'select__value std-select__label' }, label),
    h('svg', { class: 'select__chevron', width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
      h('path', { d: 'M6 9l6 6 6-6', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
  ]);
  const menu = h('ul', {
    class: 'select__menu select__listbox std-select__listbox',
    role: 'listbox',
    id: menuId,
    hidden: true,
  }, options.map((o) => h('li', {
    class: 'select__option std-select__option',
    role: 'option',
    'data-value': String(o.value),
    'aria-selected': String(o.value) === String(opts.value) ? 'true' : 'false',
    ...(o.disabled ? { 'aria-disabled': 'true' } : {}),
  }, o.label)));
  return renderVNodeToString(h('div', {
    class: `select std-select sel${opts.cls ? ` ${opts.cls}` : ''}`,
    'data-size': 'md',
    'data-state': opts.disabled ? 'disabled' : 'default',
    'data-open': 'false',
  }, [hidden, trigger, menu]));
}

/* ───────────────────────── 客户端最小水合（事件委托） ───────────────────────── */

let installed = false;
function closeAll(except) {
  for (const wrap of document.querySelectorAll('.std-select[data-open="true"]')) {
    if (except && wrap === except) continue;
    wrap.dataset.open = 'false';
    const trigger = wrap.querySelector('.std-select__trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    const menu = wrap.querySelector('.std-select__listbox');
    if (menu) menu.hidden = true;
  }
}
function openOne(wrap) {
  wrap.dataset.open = 'true';
  wrap.querySelector('.std-select__trigger')?.setAttribute('aria-expanded', 'true');
  const menu = wrap.querySelector('.std-select__listbox');
  if (menu) menu.hidden = false;
}
function choose(wrap, optionEl) {
  const hidden = wrap.querySelector('.std-select__value');
  if (hidden) {
    hidden.value = optionEl.dataset.value;
    hidden.dispatchEvent(new Event('input', { bubbles: true }));
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const labelEl = wrap.querySelector('.std-select__label');
  if (labelEl) labelEl.textContent = optionEl.textContent;
  wrap.querySelectorAll('.std-select__option').forEach((li) => {
    li.setAttribute('aria-selected', li === optionEl ? 'true' : 'false');
  });
  closeAll();
}
function installHydration() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest && e.target.closest('.std-select__trigger');
    if (trigger) {
      const wrap = trigger.closest('.std-select');
      if (!wrap) return;
      if (wrap.dataset.open === 'true') closeAll();
      else { closeAll(wrap); openOne(wrap); }
      return;
    }
    const option = e.target.closest && e.target.closest('.std-select__option');
    if (option) {
      const wrap = option.closest('.std-select');
      if (wrap) choose(wrap, option);
      return;
    }
    if (e.target.closest && !e.target.closest('.std-select')) closeAll();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
}
installHydration();

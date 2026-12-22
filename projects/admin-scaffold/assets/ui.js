/* 项目组合层：把标准 A01 Button 声明式 API 序列化为 HTML 字符串，供壳脚本与页面模板复用（不自建按钮样式/类名）。
 * 另提供项目级原生控件迁移渲染器：stdInput / stdSelect / stdCheckbox / stdTextarea / confirmDialog。
 * 渲染器只产出与 A10 对齐的标准 class 结构（.input/.input__field、.select/.select__field/.select__menu/.select__option、
 * .textarea/.textarea__field、.checkbox/.checkbox__input），客户端水合由本文件底部的委托监听统一完成。 */
import { Button, Dialog, h } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';

/** 普通按钮：btn('保存', { id, variant, tone, size, type, title, data }) */
export function btn(label, opts = {}) {
  const props = {
    variant: opts.variant || 'solid',
    tone: opts.tone || 'brand',
    size: opts.size || 'md',
    type: opts.type || 'button',
    disabled: Boolean(opts.disabled),
  };
  if (opts.id) props.id = opts.id;
  if (opts.title) props.title = opts.title;
  for (const [k, v] of Object.entries(opts.data || {})) {
    if (v !== undefined && v !== null && v !== '') props[`data-${k}`] = String(v);
  }
  return renderVNodeToString(Button(props, label));
}

/** 图标/符号按钮（必须有可读名称）：iconBtn('✎', { title: '编辑', tone: 'brand', data: {...} }) */
export function iconBtn(symbol, opts = {}) {
  const props = {
    variant: 'text',
    tone: opts.tone || 'brand',
    size: 'sm',
    title: opts.title,
    'aria-label': opts['aria-label'] || opts.title || symbol,
  };
  if (opts.id) props.id = opts.id;
  for (const [k, v] of Object.entries(opts.data || {})) {
    if (v !== undefined && v !== null && v !== '') props[`data-${k}`] = String(v);
  }
  return renderVNodeToString(Button(props, symbol));
}

/* ───────────────────────── 标准表单控件渲染器 ───────────────────────── */

function dataAttrs(data = {}) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined && v !== null && v !== '') out[`data-${k}`] = String(v);
  }
  return out;
}

/** 标准输入框：stdInput({ id, name, value, type, placeholder, disabled, readonly, required, autocomplete, size, className, inline, data }) */
export function stdInput(opts = {}) {
  const type = opts.type || 'text';
  const field = h('input', {
    class: `input__field${opts.className ? ` ${opts.className}` : ''}`,
    type,
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    value: opts.value !== undefined && opts.value !== null ? String(opts.value) : '',
    ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    ...(opts.autocomplete ? { autocomplete: opts.autocomplete } : {}),
    ...(opts.min !== undefined ? { min: opts.min } : {}),
    ...(opts.max !== undefined ? { max: opts.max } : {}),
    ...(opts.maxlength !== undefined ? { maxlength: opts.maxlength } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
    ...(opts.readonly ? { readonly: true } : {}),
    ...(opts.required ? { required: true } : {}),
    ...(opts['aria-label'] ? { 'aria-label': opts['aria-label'] } : {}),
    ...dataAttrs(opts.data),
  });
  return renderVNodeToString(h('div', {
    class: `input std-input${opts.inline ? ' std-input--inline' : ''}`,
    'data-size': opts.size || 'md',
    'data-state': opts.disabled ? 'disabled' : opts.readonly ? 'readonly' : 'default',
  }, [field]));
}

/** 标准多行输入：stdTextarea({ id, name, value, placeholder, rows, disabled, readonly, required, className, data }) */
export function stdTextarea(opts = {}) {
  const field = h('textarea', {
    class: `textarea__field${opts.className ? ` ${opts.className}` : ''}`,
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    ...(opts.rows !== undefined ? { rows: opts.rows } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
    ...(opts.readonly ? { readonly: true } : {}),
    ...(opts.required ? { required: true } : {}),
    ...dataAttrs(opts.data),
  }, opts.value !== undefined && opts.value !== null ? String(opts.value) : '');
  return renderVNodeToString(h('div', {
    class: `textarea std-textarea${opts.inline ? ' std-input--inline' : ''}`,
    'data-size': opts.size || 'md',
    'data-state': opts.disabled ? 'disabled' : opts.readonly ? 'readonly' : 'default',
  }, [field]));
}

/** 标准复选框：stdCheckbox({ id, name, checked, label, disabled, className, style, data }) */
export function stdCheckbox(opts = {}) {
  const input = h('input', {
    class: 'checkbox__input',
    type: 'checkbox',
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    ...(opts.checked ? { checked: true } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
    ...dataAttrs(opts.data),
  });
  return renderVNodeToString(h('label', {
    class: `checkbox std-checkbox${opts.className ? ` ${opts.className}` : ''}`,
    ...(opts.style ? { style: opts.style } : {}),
  }, [
    input,
    h('span', { class: 'checkbox__box', 'aria-hidden': 'true' }),
    opts.label ? h('span', { class: 'checkbox__label' }, opts.label) : null,
  ]));
}

/** 标准下拉选择（自定义 combobox + 隐藏 input 保表单字段名/提交值）：
 *  stdSelect({ id, name, value, options:[{value,label,disabled?}], placeholder, disabled, required, size, className, data }) */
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
    ...(opts['aria-label'] ? { 'aria-label': opts['aria-label'] } : {}),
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
    class: `select std-select${opts.className ? ` ${opts.className}` : ''}`,
    'data-size': opts.size || 'md',
    'data-state': opts.disabled ? 'disabled' : 'default',
    'data-open': 'false',
    'data-invalid': 'false',
  }, [hidden, trigger, menu]));
}

/* ───────────────────────── 客户端最小水合（事件委托，动态插入亦生效） ───────────────────────── */

let hydrationInstalled = false;
function closeAllSelects(except) {
  for (const wrap of document.querySelectorAll('.std-select[data-open="true"]')) {
    if (except && wrap === except) continue;
    wrap.dataset.open = 'false';
    const trigger = wrap.querySelector('.std-select__trigger');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    const menu = wrap.querySelector('.std-select__listbox');
    if (menu) menu.hidden = true;
  }
}
function openSelect(wrap) {
  wrap.dataset.open = 'true';
  const trigger = wrap.querySelector('.std-select__trigger');
  if (trigger) trigger.setAttribute('aria-expanded', 'true');
  const menu = wrap.querySelector('.std-select__listbox');
  if (menu) menu.hidden = false;
}
function chooseOption(wrap, optionEl) {
  const hidden = wrap.querySelector('.std-select__value');
  const value = optionEl.dataset.value;
  if (hidden) {
    hidden.value = value;
    hidden.dispatchEvent(new Event('input', { bubbles: true }));
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const labelEl = wrap.querySelector('.std-select__label');
  if (labelEl) labelEl.textContent = optionEl.textContent;
  wrap.querySelectorAll('.std-select__option').forEach((li) => {
    li.setAttribute('aria-selected', li === optionEl ? 'true' : 'false');
  });
  closeAllSelects();
}
function installHydration() {
  if (hydrationInstalled || typeof document === 'undefined') return;
  hydrationInstalled = true;
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest && e.target.closest('.std-select__trigger');
    if (trigger) {
      const wrap = trigger.closest('.std-select');
      if (!wrap) return;
      if (wrap.dataset.open === 'true') closeAllSelects();
      else { closeAllSelects(wrap); openSelect(wrap); }
      return;
    }
    const option = e.target.closest && e.target.closest('.std-select__option');
    if (option) {
      const wrap = option.closest('.std-select');
      if (wrap) chooseOption(wrap, option);
      return;
    }
    if (e.target.closest && !e.target.closest('.std-select')) closeAllSelects();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllSelects();
  });
}
installHydration();

/* ───────────────────────── 标准确认对话框（A01 Dialog，Promise） ───────────────────────── */

/** confirmDialog({ title, message, confirmText, cancelText, danger, size }) → Promise<boolean> */
export function confirmDialog(opts = {}) {
  return new Promise((resolve) => {
    const host = document.getElementById('modal') || document.body;
    const footer = h('#raw', {
      html: btn(opts.cancelText || '取消', { variant: 'plain', id: 'cfCancel' })
        + btn(opts.confirmText || '确认', { tone: opts.danger ? 'danger' : 'brand', id: 'cfOk' }),
    });
    const node = Dialog({
      open: true,
      title: opts.title || '确认操作',
      size: opts.size || 'sm',
      closable: false,
      footer,
      id: 'cfDialog',
    }, opts.message || '');
    host.innerHTML = `<div class="std-modal-host">${renderVNodeToString(node)}</div>`;
    const close = (v) => { host.innerHTML = ''; resolve(v); };
    host.querySelector('#cfCancel')?.addEventListener('click', () => close(false));
    host.querySelector('#cfOk')?.addEventListener('click', () => close(true));
    host.querySelector('.std-modal-host')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) close(false);
    });
    const onKey = (e) => {
      if (e.key === 'Escape') { close(false); document.removeEventListener('keydown', onKey); }
    };
    document.addEventListener('keydown', onKey);
    setTimeout(() => host.querySelector('#cfOk')?.focus(), 0);
  });
}

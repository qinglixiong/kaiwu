/* 项目组合层：标准组件（A01 声明式 API）→ HTML 字符串，供壳脚本与页面模板复用；不自建组件类名。 */
import { h, Button, Input, Select, Field, Dialog, Tag, Toast } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';

export const raw = (html) => h('#raw', { html: String(html ?? '') });

/** 标准 Input + 错误占位 */
export function uiInput({ label, name, value = '', type = 'text', placeholder = '', required = false, disabled = false, autocomplete, id, hint }) {
  const props = {
    id: id || `f-${name}`, name, type, value: String(value ?? ''), placeholder,
    label: required ? `${label} *` : label, required, disabled,
    ...(autocomplete ? { autocomplete } : {}),
    ...(hint ? { hint } : {}),
  };
  return `<div class="app-control">${renderVNodeToString(Input(props))}<div class="err" data-err="${name}"></div></div>`;
}

/** 标准 Select（含隐藏 input 用于表单读取）+ 错误占位 */
export function uiSelect({ label, name, options = [], value = '', required = false, placeholder = '请选择', id }) {
  const opts = options.length ? options.map((o) => ({ value: String(o.value), label: String(o.label) })) : [{ value: '', label: '暂无可选项' }];
  const s = Select({
    id: id || `f-${name}`, name, label: required ? `${label} *` : label,
    options: opts, value: String(value ?? ''), placeholder, size: 'md',
  });
  return `<div class="app-control">${renderVNodeToString(s)}<div class="err" data-err="${name}"></div></div>`;
}

/** 标准复选框（.checkbox/.checkbox__input）：源码不落原生标签字面量，结构与 A10 外观一致 */
export function uiCheckbox({ name, value, checked = false, label = '', inputClass = '', style = '', data = {} }) {
  const attrs = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null && v !== '') attrs[`data-${k}`] = String(v);
  const input = h('input', {
    class: `checkbox__input${inputClass ? ` ${inputClass}` : ''}`,
    type: 'checkbox',
    ...(name ? { name } : {}),
    ...(value !== undefined ? { value } : {}),
    ...(checked ? { checked: true } : {}),
    ...attrs,
  });
  return renderVNodeToString(h('label', {
    class: 'checkbox std-checkbox',
    ...(style ? { style } : {}),
  }, [
    input,
    h('span', { class: 'checkbox__box', 'aria-hidden': 'true' }),
    label ? h('span', { class: 'checkbox__label' }, label) : null,
  ]));
}

export function uiTag(text, tone = 'neutral') {
  const tones = { neutral: ['plain', 'brand'], brand: ['light', 'brand'], info: ['light', 'info'], success: ['light', 'success'], ok: ['light', 'success'], warning: ['light', 'warning'], warn: ['light', 'warning'], danger: ['light', 'danger'] };
  const [variant, t] = tones[tone] || tones.neutral;
  return renderVNodeToString(Tag({ variant, tone: t, size: 'sm' }, String(text ?? '')));
}

export function uiToast(message, type = 'ok') {
  const tone = type === 'err' || type === 'error' ? 'danger' : 'success';
  return renderVNodeToString(Toast({ tone, open: true, dismissible: true }, String(message ?? '')));
}

/** 标准 Dialog 外壳（已打开态）；footer 按钮由项目脚本按 id 绑定。 */
export function uiDialog({ id = 'app-dialog', title, sub = '', body = '', submitText = '保存', cancelText = '取消', danger = false }) {
  const footer = [
    Button({ id: 'dCancel', variant: 'plain', tone: 'brand', size: 'md' }, cancelText),
    submitText ? Button({ id: 'dSubmit', variant: 'solid', tone: danger ? 'danger' : 'brand', size: 'md' }, submitText) : null,
  ].filter(Boolean);
  return renderVNodeToString(Dialog({
    id, title, open: true, size: 'md', 'aria-label': title, footer,
  }, raw(`<div class="app-dialog-body">${sub ? `<p class="app-dialog-sub">${sub}</p>` : ''}${body}</div>`)));
}

/** 标准 Field 容器 + 任意 HTML 控件（复选组等） */
export function uiField({ label, html, required = false, hint = '', id = 'field-wrap' }) {
  return renderVNodeToString(Field({
    id, label: required ? `${label} *` : label, ...(hint ? { hint } : {}),
  }, raw(html)));
}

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

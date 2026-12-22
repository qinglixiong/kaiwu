// A01 视图层 · Textarea 标准声明式 API（与 A10 textarea 清单/外观同源）
//   Textarea({ size, value, placeholder, name, id, label, hint, error, disabled, readonly, invalid, required, rows, maxlength, aria-label, onChange, onBlur, onKeydown }, content?)
// 只产结构 VNode：类名与 data-* 由本入口统一输出；外观在 A10 look.css，交互行为由 A02 控制器负责。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickBool, pickFn } from './standard-props.mjs';

const PROPS = [
  'size', 'value', 'placeholder', 'name', 'id', 'label', 'hint', 'error',
  'disabled', 'readonly', 'invalid', 'required', 'rows', 'maxlength', 'aria-label',
  'onChange', 'onBlur', 'onKeydown',
];
const SIZES = Object.freeze(['sm', 'md', 'lg']);

export function Textarea(props = {}, content) {
  assertProps('Textarea', props, PROPS);
  const size = pickEnum('Textarea', 'size', props.size, SIZES, 'md');
  const disabled = pickBool('Textarea', 'disabled', props.disabled);
  const readonly = pickBool('Textarea', 'readonly', props.readonly);
  const required = pickBool('Textarea', 'required', props.required);
  const invalid = Boolean(props.invalid) || Boolean(props.error);
  const onChange = pickFn('Textarea', 'onChange', props.onChange);
  const onBlur = pickFn('Textarea', 'onBlur', props.onBlur);
  const onKeydown = pickFn('Textarea', 'onKeydown', props.onKeydown);
  if (props.hint !== undefined && typeof props.hint !== 'string') throw new TypeError('Textarea 属性 hint 必须是字符串');
  if (props.error !== undefined && typeof props.error !== 'string') throw new TypeError('Textarea 属性 error 必须是字符串');
  if (props.label !== undefined && typeof props.label !== 'string') throw new TypeError('Textarea 属性 label 必须是字符串');
  if (props.rows !== undefined && (typeof props.rows !== 'number' || !Number.isInteger(props.rows) || props.rows < 1)) {
    throw new TypeError('Textarea 属性 rows 必须是正整数');
  }
  if (props.maxlength !== undefined && (typeof props.maxlength !== 'number' || !Number.isInteger(props.maxlength) || props.maxlength < 1)) {
    throw new TypeError('Textarea 属性 maxlength 必须是正整数');
  }
  const state = disabled ? 'disabled' : readonly ? 'readonly' : invalid ? 'invalid' : 'default';
  const id = props.id;
  const hintId = id && props.hint ? `${id}-hint` : undefined;
  const errorId = id && props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const value = props.value !== undefined ? props.value : content !== undefined && content !== null ? String(content) : '';

  const field = h('textarea', {
    class: 'textarea__field',
    id,
    name: props.name,
    rows: props.rows ?? 4,
    maxlength: props.maxlength,
    placeholder: props.placeholder,
    required: required || undefined,
    disabled: disabled || undefined,
    readonly: readonly || undefined,
    'aria-invalid': invalid ? 'true' : undefined,
    'aria-describedby': describedBy,
    'aria-label': props.label ? undefined : props['aria-label'],
    onChange,
    onBlur,
    onKeydown,
  }, value);

  return h(
    'div',
    { class: 'textarea', 'data-size': size, 'data-state': state, 'data-invalid': invalid ? 'true' : 'false' },
    [
      props.label ? h('label', { class: 'textarea__label', for: id }, props.label) : null,
      field,
      props.hint ? h('p', { class: 'textarea__hint', id: hintId }, props.hint) : null,
      props.error ? h('p', { class: 'textarea__error', id: errorId, role: 'alert' }, props.error) : null,
    ],
  );
}

const TEXTAREA_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escAttr(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => TEXTAREA_ESCAPES[ch]);
}

/** SSR 字符串输出：与 Textarea VNode 同构，供纯字符串生成器复用（标准组件自身实现）。 */
export function renderTextareaHtml({
  id = '', name = '', rows = 4, value = '', placeholder = '', readonly = false,
  required = false, describedBy = '', invalid = false,
} = {}) {
  const state = readonly ? 'readonly' : invalid ? 'invalid' : 'default';
  const attrs = [
    `class="textarea__field"`,
    id ? `id="${escAttr(id)}"` : '',
    name ? `name="${escAttr(name)}"` : '',
    `rows="${Number(rows) || 4}"`,
    describedBy ? `aria-describedby="${escAttr(describedBy)}"` : '',
    required ? 'required' : '',
    readonly ? 'disabled' : '',
    placeholder ? `placeholder="${escAttr(placeholder)}"` : '',
  ].filter(Boolean).join(' ');
  return `<div class="textarea" data-size="md" data-state="${state}" data-invalid="${invalid ? 'true' : 'false'}"><textarea ${attrs}>${escAttr(value)}</textarea></div>`;
}

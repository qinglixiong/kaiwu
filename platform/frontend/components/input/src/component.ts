// input 能力资产 · 声明式结构入口（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/input.mjs）
// A01 视图层 · Input 标准声明式 API（与 A10 input 清单/外观同源）
//   Input({ size, type, value, placeholder, label, hint, error, disabled, readonly, invalid }, content?)
// 只产结构 VNode：类名与 data-* 由本入口统一输出；外观在 A10 look.css，交互行为由 A02 控制器负责。
import { h } from './runtime.ts';
import { assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from './runtime.ts';

const PROPS = [
  'type', 'size', 'value', 'placeholder', 'name', 'id', 'label', 'hint', 'error',
  'disabled', 'readonly', 'invalid', 'required', 'autocomplete', 'aria-label', 'min', 'max', 'step',
  'onChange', 'onBlur', 'onKeydown',
];
const TYPES = Object.freeze(['text', 'email', 'password', 'search', 'number', 'tel', 'url', 'date']);
const SIZES = Object.freeze(['sm', 'md', 'lg']);

export function Input(props = {}, content) {
  assertProps('Input', props, PROPS, { allowDataAria: true });
  const dataAria = pickDataAriaProps(props, ['aria-label']);
  const type = pickEnum('Input', 'type', props.type, TYPES, 'text');
  const size = pickEnum('Input', 'size', props.size, SIZES, 'md');
  const disabled = pickBool('Input', 'disabled', props.disabled);
  const readonly = pickBool('Input', 'readonly', props.readonly);
  const required = pickBool('Input', 'required', props.required);
  const invalid = Boolean(props.invalid) || Boolean(props.error);
  const onChange = pickFn('Input', 'onChange', props.onChange);
  const onBlur = pickFn('Input', 'onBlur', props.onBlur);
  const onKeydown = pickFn('Input', 'onKeydown', props.onKeydown);
  if (props.hint !== undefined && typeof props.hint !== 'string') throw new TypeError('Input 属性 hint 必须是字符串');
  if (props.error !== undefined && typeof props.error !== 'string') throw new TypeError('Input 属性 error 必须是字符串');
  if (props.label !== undefined && typeof props.label !== 'string') throw new TypeError('Input 属性 label 必须是字符串');
  const state = disabled ? 'disabled' : readonly ? 'readonly' : invalid ? 'invalid' : 'default';
  const id = props.id;
  const hintId = id && props.hint ? `${id}-hint` : undefined;
  const errorId = id && props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const value = props.value !== undefined ? props.value : content !== undefined && content !== null ? String(content) : '';

  const field = h('input', {
    class: 'input__field',
    type,
    id,
    name: props.name,
    value,
    placeholder: props.placeholder,
    autocomplete: props.autocomplete,
    min: props.min,
    max: props.max,
    step: props.step,
    required: required || undefined,
    disabled: disabled || undefined,
    readonly: readonly || undefined,
    'aria-invalid': invalid ? 'true' : undefined,
    'aria-describedby': describedBy,
    'aria-label': props.label ? undefined : props['aria-label'],
    ...dataAria,
    onChange,
    onBlur,
    onKeydown,
  });

  return h(
    'div',
    { class: 'input', 'data-size': size, 'data-state': state, 'data-invalid': invalid ? 'true' : 'false' },
    [
      props.label ? h('label', { class: 'input__label', for: id }, props.label) : null,
      field,
      props.hint ? h('p', { class: 'input__hint', id: hintId }, props.hint) : null,
      props.error ? h('p', { class: 'input__error', id: errorId, role: 'alert' }, props.error) : null,
    ],
  );
}
export { h, cls, fragment, text, escapeHtml, renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from './runtime.ts';

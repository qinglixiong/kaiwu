// input 能力资产 · 声明式结构入口（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/input.mjs）
// A01 视图层 · Input 标准声明式 API（与 A10 input 清单/外观同源）
//   Input({ size, type, value, placeholder, label, hint, error, disabled, readonly, invalid, multiline }, content?)
//   multiline=true 输出多行文本域（textarea），其余属性与单行输入一致。
// 只产结构 VNode：类名与 data-* 由本入口统一输出；外观在 A10 look.css，交互行为由 A02 控制器负责。
import { h } from '#kaiwu/view-runtime';
import type { VNode } from '#kaiwu/view-runtime';
import { assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';

export type InputType = 'text' | 'email' | 'password' | 'search' | 'number' | 'tel' | 'url' | 'date';
export type InputSize = 'sm' | 'md' | 'lg';

export interface InputChangeInfo {
  value: string;
  source?: string | undefined;
}

export interface InputBlurInfo {
  value: string;
  error: string | null;
}

export interface InputProps {
  type?: InputType | undefined;
  size?: InputSize | undefined;
  value?: string | number | undefined;
  placeholder?: string | undefined;
  name?: string | undefined;
  id?: string | undefined;
  label?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  disabled?: boolean | undefined;
  readonly?: boolean | undefined;
  invalid?: boolean | undefined;
  required?: boolean | undefined;
  multiline?: boolean | undefined;
  autocomplete?: string | undefined;
  'aria-label'?: string | undefined;
  min?: number | string | undefined;
  max?: number | string | undefined;
  step?: number | string | undefined;
  validate?: ((value: string) => string | null) | undefined;
  onChange?: ((info: InputChangeInfo) => void) | undefined;
  onBlur?: ((info: InputBlurInfo) => void) | undefined;
  onCommit?: ((info: InputChangeInfo) => void) | undefined;
  onClear?: (() => void) | undefined;
  onKeydown?: ((event: { key?: string }) => void) | undefined;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}

export interface InputBehaviorState {
  value: string;
  touched: boolean;
  error: string | null;
  focused: boolean;
}

const PROPS: readonly string[] = [
  'type', 'size', 'value', 'placeholder', 'name', 'id', 'label', 'hint', 'error',
  'disabled', 'readonly', 'invalid', 'required', 'multiline', 'autocomplete', 'aria-label', 'min', 'max', 'step',
  'onChange', 'onBlur', 'onKeydown',
];
const TYPES: readonly InputType[] = Object.freeze(['text', 'email', 'password', 'search', 'number', 'tel', 'url', 'date']);
const SIZES: readonly InputSize[] = Object.freeze(['sm', 'md', 'lg']);

let instanceCount = 0;
function nextInstanceId(): number { instanceCount += 1; return instanceCount; }

export function Input(props: InputProps = {}, content?: string | number): VNode {
  assertProps('Input', props, PROPS, { allowDataAria: true });
  const dataAria = pickDataAriaProps(props, ['aria-label']);
  const type = pickEnum('Input', 'type', props.type, TYPES, 'text');
  const size = pickEnum('Input', 'size', props.size, SIZES, 'md');
  const disabled = pickBool('Input', 'disabled', props.disabled);
  const readonly = pickBool('Input', 'readonly', props.readonly);
  const required = pickBool('Input', 'required', props.required);
  const multiline = pickBool('Input', 'multiline', props.multiline);
  const invalid = Boolean(props.invalid) || Boolean(props.error);
  const onChange = pickFn<NonNullable<InputProps['onChange']>>('Input', 'onChange', props.onChange);
  const onBlur = pickFn<NonNullable<InputProps['onBlur']>>('Input', 'onBlur', props.onBlur);
  const onKeydown = pickFn<NonNullable<InputProps['onKeydown']>>('Input', 'onKeydown', props.onKeydown);
  if (props.hint !== undefined && typeof props.hint !== 'string') throw new TypeError('Input 属性 hint 必须是字符串');
  if (props.error !== undefined && typeof props.error !== 'string') throw new TypeError('Input 属性 error 必须是字符串');
  if (props.label !== undefined && typeof props.label !== 'string') throw new TypeError('Input 属性 label 必须是字符串');
  const state = disabled ? 'disabled' : readonly ? 'readonly' : invalid ? 'invalid' : 'default';
  // 有可读标签就必须建立 label→field 关联：没传 id 时生成一个，否则读屏念不出字段名。
  const id = props.id ?? (props.label ? `input-${nextInstanceId()}` : undefined);
  const hintId = id && props.hint ? `${id}-hint` : undefined;
  const errorId = id && props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const value = props.value !== undefined ? props.value : content !== undefined && content !== null ? String(content) : '';

  const common = {
    class: 'input__field',
    id,
    name: props.name,
    placeholder: props.placeholder,
    autocomplete: props.autocomplete,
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
  };
  // 多行文本域用 textarea 承载同一份值与校验语义；单行保持 input + type。
  const field = multiline
    ? h('textarea', { ...common, value })
    : h('input', { ...common, type, value, min: props.min, max: props.max, step: props.step });

  return h(
    'div',
    { class: 'input', 'data-size': size, 'data-state': state, 'data-invalid': invalid ? 'true' : 'false', ...(multiline ? { 'data-multiline': 'true' } : {}) },
    [
      props.label ? h('label', { class: 'input__label', for: id }, props.label) : null,
      field,
      props.hint ? h('p', { class: 'input__hint', id: hintId }, props.hint) : null,
      props.error ? h('p', { class: 'input__error', id: errorId, role: 'alert' }, props.error) : null,
    ],
  );
}
export { h, cls, fragment, text, escapeHtml, renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';

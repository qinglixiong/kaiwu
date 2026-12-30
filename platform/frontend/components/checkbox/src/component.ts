// checkbox 能力资产 · 声明式结构入口：只产结构 VNode；外观在 appearance/look.css。
// 原生 input[type=checkbox] 承担勾选状态、Space 切换与表单提交；可见勾选框由相邻 .checkbox__box 绘制，
// 组件不自建状态机、不引入运行时。
import { h, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';
import type { VNode } from '#kaiwu/view-runtime';

export type CheckboxSize = 'sm' | 'md' | 'lg';
export type CheckboxContent = VNode | string | number | ReadonlyArray<VNode | string | number>;

export interface CheckboxChangeInfo {
  checked: boolean;
  value?: string | undefined;
}

export interface CheckboxProps {
  name?: string | undefined;
  value?: string | undefined;
  checked?: boolean | undefined;
  disabled?: boolean | undefined;
  invalid?: boolean | undefined;
  required?: boolean | undefined;
  id?: string | undefined;
  size?: CheckboxSize | undefined;
  label?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  'aria-label'?: string | undefined;
  onChange?: ((info: CheckboxChangeInfo) => void) | undefined;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}

const PROPS: readonly string[] = [
  'name', 'value', 'checked', 'disabled', 'invalid', 'required', 'id', 'size', 'label', 'hint', 'error', 'aria-label', 'onChange',
];
const SIZES: readonly CheckboxSize[] = Object.freeze(['sm', 'md', 'lg']);

let instanceCount = 0;
function nextInstanceId(): number { instanceCount += 1; return instanceCount; }

/** 勾选框：label 或 content 提供可见文案（content 用于带徽标等富文本）；hint/error 与输入框同一套描述语义。 */
export function Checkbox(props: CheckboxProps = {}, content?: CheckboxContent): VNode {
  assertProps('Checkbox', props, PROPS, { allowDataAria: true });
  const dataAria = pickDataAriaProps(props, ['aria-label']);
  const size = pickEnum('Checkbox', 'size', props.size, SIZES, 'md');
  const disabled = pickBool('Checkbox', 'disabled', props.disabled);
  const required = pickBool('Checkbox', 'required', props.required);
  const invalid = Boolean(props.invalid) || Boolean(props.error);
  const onChange = pickFn<NonNullable<CheckboxProps['onChange']>>('Checkbox', 'onChange', props.onChange);
  if (props.label !== undefined && typeof props.label !== 'string') throw new TypeError('Checkbox 属性 label 必须是字符串');
  if (props.hint !== undefined && typeof props.hint !== 'string') throw new TypeError('Checkbox 属性 hint 必须是字符串');
  if (props.error !== undefined && typeof props.error !== 'string') throw new TypeError('Checkbox 属性 error 必须是字符串');
  const state = disabled ? 'disabled' : invalid ? 'invalid' : 'default';
  const labelContent: CheckboxContent | undefined = content !== undefined ? content : props.label;
  const hasVisibleLabel = labelContent !== undefined && labelContent !== '';
  const id = props.id ?? (hasVisibleLabel || props.hint || props.error ? `checkbox-${nextInstanceId()}` : undefined);
  const hintId = id && props.hint ? `${id}-hint` : undefined;
  const errorId = id && props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return h(
    'div',
    { class: 'checkbox', 'data-size': size, 'data-state': state, 'data-invalid': invalid ? 'true' : 'false' },
    [
      h('label', { class: 'checkbox__control', ...(id === undefined ? {} : { for: id }) }, [
        h('input', {
          class: 'checkbox__field',
          type: 'checkbox',
          id,
          name: props.name,
          value: props.value,
          checked: props.checked ? true : undefined,
          disabled: disabled || undefined,
          required: required || undefined,
          'aria-invalid': invalid ? 'true' : undefined,
          'aria-describedby': describedBy,
          'aria-label': hasVisibleLabel ? undefined : props['aria-label'],
          ...dataAria,
          onChange,
        }),
        h('span', { class: 'checkbox__box', 'aria-hidden': 'true' }),
        hasVisibleLabel ? h('span', { class: 'checkbox__label' }, labelContent) : null,
      ]),
      props.hint ? h('p', { class: 'checkbox__hint', id: hintId }, props.hint) : null,
      props.error ? h('p', { class: 'checkbox__error', id: errorId, role: 'alert' }, props.error) : null,
    ],
  );
}
export { h, cls, fragment, text, escapeHtml, renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';

// switch 能力资产 · 声明式结构入口：只产结构 VNode；外观在 appearance/look.css。
// 原生 input[type=checkbox][role=switch] 承担开关状态、Space 切换与表单提交；轨道与滑块由相邻 .switch__track 绘制，
// 组件不自建状态机、不引入运行时。
import { h, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';
import type { VNode } from '#kaiwu/view-runtime';

export type SwitchSize = 'sm' | 'md' | 'lg';
export type SwitchContent = VNode | string | number | ReadonlyArray<VNode | string | number>;

export interface SwitchChangeInfo {
  checked: boolean;
  value?: string | undefined;
}

export interface SwitchProps {
  name?: string | undefined;
  value?: string | undefined;
  checked?: boolean | undefined;
  disabled?: boolean | undefined;
  invalid?: boolean | undefined;
  required?: boolean | undefined;
  id?: string | undefined;
  size?: SwitchSize | undefined;
  label?: string | undefined;
  checkedLabel?: string | undefined;
  uncheckedLabel?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  'aria-label'?: string | undefined;
  onChange?: ((info: SwitchChangeInfo) => void) | undefined;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}

const PROPS: readonly string[] = [
  'name', 'value', 'checked', 'disabled', 'invalid', 'required', 'id', 'size', 'label', 'checkedLabel', 'uncheckedLabel', 'hint', 'error', 'aria-label', 'onChange',
];
const SIZES: readonly SwitchSize[] = Object.freeze(['sm', 'md', 'lg']);

let instanceCount = 0;
function nextInstanceId(): number { instanceCount += 1; return instanceCount; }

/** 开关：原生 checkbox 加 role=switch 语义；checkedLabel/uncheckedLabel 提供随状态切换的文案（可选）。 */
export function Switch(props: SwitchProps = {}, content?: SwitchContent): VNode {
  assertProps('Switch', props, PROPS, { allowDataAria: true });
  const dataAria = pickDataAriaProps(props, ['aria-label']);
  const size = pickEnum('Switch', 'size', props.size, SIZES, 'md');
  const disabled = pickBool('Switch', 'disabled', props.disabled);
  const required = pickBool('Switch', 'required', props.required);
  const invalid = Boolean(props.invalid) || Boolean(props.error);
  const onChange = pickFn<NonNullable<SwitchProps['onChange']>>('Switch', 'onChange', props.onChange);
  for (const [key, value] of [['label', props.label], ['checkedLabel', props.checkedLabel], ['uncheckedLabel', props.uncheckedLabel], ['hint', props.hint], ['error', props.error]] as const) {
    if (value !== undefined && typeof value !== 'string') throw new TypeError(`Switch 属性 ${key} 必须是字符串`);
  }
  const state = disabled ? 'disabled' : invalid ? 'invalid' : 'default';
  const labelContent: SwitchContent | undefined = content !== undefined ? content : props.label;
  const hasVisibleLabel = labelContent !== undefined && labelContent !== '';
  const id = props.id ?? (hasVisibleLabel || props.hint || props.error ? `switch-${nextInstanceId()}` : undefined);
  const hintId = id && props.hint ? `${id}-hint` : undefined;
  const errorId = id && props.error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const stateLabel = props.checkedLabel !== undefined || props.uncheckedLabel !== undefined
    ? h('span', { class: 'switch__state' }, [
        props.uncheckedLabel === undefined ? null : h('span', { 'data-switch-when': 'unchecked' }, props.uncheckedLabel),
        props.checkedLabel === undefined ? null : h('span', { 'data-switch-when': 'checked' }, props.checkedLabel),
      ])
    : null;

  return h(
    'div',
    { class: 'switch', 'data-size': size, 'data-state': state, 'data-invalid': invalid ? 'true' : 'false' },
    [
      h('label', { class: 'switch__control', ...(id === undefined ? {} : { for: id }) }, [
        h('input', {
          class: 'switch__field',
          type: 'checkbox',
          role: 'switch',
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
        h('span', { class: 'switch__track', 'aria-hidden': 'true' }, h('span', { class: 'switch__thumb' })),
        hasVisibleLabel ? h('span', { class: 'switch__label' }, [labelContent, stateLabel]) : null,
      ]),
      props.hint ? h('p', { class: 'switch__hint', id: hintId }, props.hint) : null,
      props.error ? h('p', { class: 'switch__error', id: errorId, role: 'alert' }, props.error) : null,
    ],
  );
}
export { h, cls, fragment, text, escapeHtml, renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';

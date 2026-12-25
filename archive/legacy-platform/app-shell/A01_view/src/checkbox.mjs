// A01 视图层 · Checkbox 标准声明式 API（与 A10 checkbox 清单/外观同源）
//   Checkbox({ checked, defaultChecked, size, disabled, invalid, required, name, id, value, label, aria-label, onChange, onCheckedChange, onBlur })
// 只产结构 VNode：类名与 data-* 由本入口统一输出；外观在 A10 look.css，键盘/表单语义由原生 input 与 A02 控制器负责。
import { h } from './headless/vnode.mjs';
import { assertProps, pickEnum, pickBool, pickFn } from './standard-props.mjs';

const PROPS = [
  'checked', 'defaultChecked', 'size', 'disabled', 'invalid', 'required',
  'name', 'id', 'value', 'label', 'aria-label',
  'onChange', 'onCheckedChange', 'onBlur',
];
const SIZES = Object.freeze(['sm', 'md', 'lg']);

export function Checkbox(props = {}) {
  assertProps('Checkbox', props, PROPS);
  const size = pickEnum('Checkbox', 'size', props.size, SIZES, 'md');
  const checked = pickBool('Checkbox', 'checked', props.checked);
  const disabled = pickBool('Checkbox', 'disabled', props.disabled);
  const invalid = pickBool('Checkbox', 'invalid', props.invalid);
  const required = pickBool('Checkbox', 'required', props.required);
  const onChange = pickFn('Checkbox', 'onChange', props.onChange);
  const onCheckedChange = pickFn('Checkbox', 'onCheckedChange', props.onCheckedChange);
  const onBlur = pickFn('Checkbox', 'onBlur', props.onBlur);
  if (props.label !== undefined && typeof props.label !== 'string') throw new TypeError('Checkbox 属性 label 必须是字符串');
  const state = disabled ? 'disabled' : invalid ? 'invalid' : checked ? 'checked' : 'default';
  const id = props.id;

  const input = h('input', {
    class: 'checkbox__input',
    type: 'checkbox',
    id,
    name: props.name,
    value: props.value,
    checked: checked || undefined,
    defaultChecked: props.defaultChecked || undefined,
    disabled: disabled || undefined,
    required: required || undefined,
    'aria-invalid': invalid ? 'true' : undefined,
    'aria-label': props.label ? undefined : props['aria-label'],
    onChange: (event) => {
      onChange?.(event);
      onCheckedChange?.(event?.target?.checked);
    },
    onBlur,
  });

  return h(
    'div',
    { class: 'checkbox', 'data-size': size, 'data-state': state, 'data-checked': checked ? 'true' : 'false', 'data-invalid': invalid ? 'true' : 'false' },
    [
      h('label', { class: 'checkbox__label', for: id }, [
        input,
        h('span', { class: 'checkbox__box', 'aria-hidden': 'true' }),
        props.label ? h('span', { class: 'checkbox__text' }, props.label) : null,
      ]),
    ],
  );
}

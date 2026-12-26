// select 能力资产 · 声明式结构入口（拷源码来自 archive/legacy-platform/app-shell/A01_view/src/select.mjs）
// A01 视图层 · Select 标准声明式 API（与 A10 select 清单/外观同源）
//   Select({ options: [{ value, label, disabled? }], value, size, open, disabled, invalid, label, placeholder })
// 结构对齐 WAI-ARIA APG Combobox：触发器 role=combobox + aria-expanded，弹层 role=listbox，选项 aria-selected。
import { h } from './runtime.ts';
import type { VNode } from './runtime.ts';
import { assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from './runtime.ts';

export type SelectSize = 'sm' | 'md' | 'lg';

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean | undefined;
}

export interface SelectProps {
  options?: SelectOption[] | undefined;
  value?: string | number | undefined;
  placeholder?: string | undefined;
  size?: SelectSize | undefined;
  open?: boolean | undefined;
  disabled?: boolean | undefined;
  invalid?: boolean | undefined;
  name?: string | undefined;
  id?: string | undefined;
  label?: string | undefined;
  'aria-label'?: string | undefined;
  onChange?: ((value: string | number) => void) | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}

export interface SelectBehaviorState {
  value: string | number | undefined;
  open: boolean;
  activeIndex: number;
}

const PROPS: readonly string[] = [
  'options', 'value', 'placeholder', 'size', 'open', 'disabled', 'invalid', 'name', 'id', 'label',
  'onChange', 'onOpenChange', 'aria-label',
];
const SIZES: readonly SelectSize[] = Object.freeze(['sm', 'md', 'lg']);

function validateOptions(options: unknown): SelectOption[] {
  if (!Array.isArray(options) || options.length === 0) throw new TypeError('Select 属性 options 必须是非空数组');
  const list: unknown[] = options;
  for (const o of list) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError('Select 选项必须是 { value, label, disabled? }');
    const record = o as Record<string, unknown>;
    if (record['value'] === undefined || typeof record['label'] !== 'string') {
      throw new TypeError('Select 选项必须是 { value, label, disabled? }');
    }
  }
  return list as SelectOption[];
}

interface TriggerState {
  id: string | undefined;
  menuId: string | undefined;
  open: boolean;
  disabled: boolean;
  invalid: boolean;
  selected: SelectOption | undefined;
  onOpenChange: ((open: boolean) => void) | undefined;
}

function buildSelectTrigger(props: SelectProps, { id, menuId, open, disabled, invalid, selected, onOpenChange }: TriggerState): VNode {
  return h(
    'button',
    {
      type: 'button',
      class: 'select__field',
      id,
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': open ? 'true' : 'false',
      'aria-controls': menuId,
      'aria-invalid': invalid ? 'true' : undefined,
      'aria-label': props.label ? undefined : props['aria-label'],
      disabled: disabled || undefined,
      onClick: disabled ? undefined : () => onOpenChange?.(!open),
      onKeydown: disabled ? undefined : (ev: { key?: string }) => {
        if (ev && (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ')) onOpenChange?.(true);
        if (ev && ev.key === 'Escape') onOpenChange?.(false);
      },
    },
    [
      h('span', { class: 'select__value' }, selected ? selected.label : props.placeholder || '请选择'),
      h('svg', { class: 'select__chevron', width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, h('use', { href: '#icon-chevron-down' })),
    ],
  );
}

interface MenuState {
  menuId: string | undefined;
  open: boolean;
  options: SelectOption[];
  selected: SelectOption | undefined;
  onChange: ((value: string | number) => void) | undefined;
}

function buildSelectMenu({ menuId, open, options, selected, onChange }: MenuState): VNode {
  return h(
    'ul',
    { class: 'select__menu', id: menuId, role: 'listbox', hidden: open ? undefined : true },
    options.map((o) =>
      h(
        'li',
        {
          class: 'select__option',
          role: 'option',
          'data-value': String(o.value),
          'aria-selected': selected && String(selected.value) === String(o.value) ? 'true' : 'false',
          'aria-disabled': o.disabled ? 'true' : undefined,
          onClick: o.disabled ? undefined : () => onChange?.(o.value),
        },
        o.label,
      ),
    ),
  );
}

export function Select(props: SelectProps = {}, content?: unknown): VNode {
  assertProps('Select', props, PROPS, { allowDataAria: true });
  const dataAria = pickDataAriaProps(props, ['aria-label']);
  const size = pickEnum('Select', 'size', props.size, SIZES, 'md');
  const open = pickBool('Select', 'open', props.open);
  const disabled = pickBool('Select', 'disabled', props.disabled);
  const invalid = pickBool('Select', 'invalid', props.invalid);
  const onChange = pickFn<NonNullable<SelectProps['onChange']>>('Select', 'onChange', props.onChange);
  const onOpenChange = pickFn<NonNullable<SelectProps['onOpenChange']>>('Select', 'onOpenChange', props.onOpenChange);
  const options = validateOptions(props.options);
  const selected = options.find((o) => String(o.value) === String(props.value));
  const state = disabled ? 'disabled' : invalid ? 'invalid' : open ? 'open' : 'default';
  const id = props.id;
  const menuId = id ? `${id}-listbox` : undefined;
  const trigger = buildSelectTrigger(props, { id, menuId, open, disabled, invalid, selected, onOpenChange });
  const menu = buildSelectMenu({ menuId, open, options, selected, onChange });
  void content;
  return h(
    'div',
    {
      class: 'select',
      'data-size': size,
      'data-state': state,
      'data-open': open ? 'true' : 'false',
      'data-invalid': invalid ? 'true' : 'false',
    },
    [
      props.label ? h('label', { class: 'select__label', for: id }, props.label) : null,
      trigger,
      menu,
      props.name ? h('input', { type: 'hidden', name: props.name, value: selected ? String(selected.value) : '', 'data-select-value': 'true', ...dataAria }) : null,
    ],
  );
}
export { h, cls, fragment, text, escapeHtml, renderToHtml, assertSafeUrl, SERIALIZE_PROTOCOL, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from './runtime.ts';

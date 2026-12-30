// Select 的声明式 VNode 结构（S07 界面语义），输入是 S05 规范状态 + dispatch；不持有状态、不依赖宿主。
import { h, pickBool, pickEnum } from '#kaiwu/view-runtime';
import type { VNode } from '#kaiwu/view-runtime';
import type { SelectAction, SelectModel, SelectOption, SelectState, SelectValue } from './core.ts';

export type { VNode };

export type SelectSize = 'sm' | 'md' | 'lg';

const SIZES: readonly SelectSize[] = Object.freeze(['sm', 'md', 'lg']);

export type SelectDispatch = (action: SelectAction) => unknown;

function dataAriaProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (key === 'aria-label') continue;
    if (/^(data|aria)-[a-z][a-z0-9-]*$/.test(key)) out[key] = value;
  }
  return out;
}

function selectedOption(options: readonly SelectOption[], value: SelectValue | undefined): SelectOption | undefined {
  if (value === undefined) return undefined;
  return options.find((option) => option.value === value);
}

function optionElementId(baseId: string | undefined, index: number): string | undefined {
  return baseId ? `${baseId}-option-${index}` : undefined;
}

function menuIdFor(baseId: string | undefined): string | undefined {
  return baseId ? `${baseId}-listbox` : undefined;
}

export function renderSelectView(
  model: SelectModel,
  state: SelectState,
  props: Record<string, unknown> = {},
  dispatch: SelectDispatch,
): VNode {
  const disabled = model.disabled;
  const invalid = pickBool('Select', 'invalid', props['invalid']);
  const size = pickEnum('Select', 'size', props['size'], SIZES, 'md');
  const id = typeof props['id'] === 'string' && props['id'] ? props['id'] : undefined;
  const label = typeof props['label'] === 'string' && props['label'] ? props['label'] : undefined;
  const explicitAriaLabel = typeof props['aria-label'] === 'string' && props['aria-label'] ? props['aria-label'] : undefined;
  const accessibleName = explicitAriaLabel ?? label;
  const placeholder = typeof props['placeholder'] === 'string' && props['placeholder'] ? props['placeholder'] : undefined;
  const name = typeof props['name'] === 'string' && props['name'] ? props['name'] : undefined;
  const dataAria = dataAriaProps(props);
  const menuId = menuIdFor(id);
  const selected = selectedOption(model.options, state.value);
  const activeOptionId = state.open && state.activeIndex >= 0 ? optionElementId(id, state.activeIndex) : undefined;
  const visualState = disabled ? 'disabled' : invalid ? 'invalid' : state.open ? 'open' : 'default';

  const trigger = h(
    'button',
    {
      type: 'button',
      class: 'select__field',
      id,
      role: 'combobox',
      'aria-haspopup': 'listbox',
      'aria-expanded': state.open ? 'true' : 'false',
      'aria-controls': menuId,
      'aria-activedescendant': activeOptionId,
      'aria-invalid': invalid ? 'true' : undefined,
      'aria-label': accessibleName,
      disabled: disabled || undefined,
      onClick: disabled ? undefined : () => dispatch({ type: 'toggle' }),
      onKeydown: disabled
        ? undefined
        : (event: { key?: string; preventDefault?: () => void } | undefined) => {
            const key = String(event?.key ?? '');
            // 阻止按钮对 Enter/Space/方向键的原生默认行为（否则 Enter 会在 keydown 选择关闭后又触发一次 click 重新打开）。
            if (key === 'Enter' || key === ' ' || key === 'Space' || key === 'ArrowDown' || key === 'ArrowUp' || key === 'Escape') {
              event?.preventDefault?.();
            }
            dispatch({ type: 'keydown', key });
          },
    },
    [
      h('span', { class: 'select__value' }, selected ? selected.label : placeholder || '请选择'),
      h(
        'svg',
        { class: 'select__chevron', width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
        h('use', { href: '#icon-chevron-down' }),
      ),
    ],
  );

  const menu = h(
    'ul',
    { class: 'select__menu', id: menuId, role: 'listbox', hidden: state.open ? undefined : true },
    model.options.map((option, index) =>
      h(
        'li',
        {
          class: 'select__option',
          id: optionElementId(id, index),
          role: 'option',
          'data-value': String(option.value),
          'data-active': state.activeIndex === index ? 'true' : 'false',
          'aria-selected': selected && String(selected.value) === String(option.value) ? 'true' : 'false',
          'aria-disabled': option.disabled ? 'true' : undefined,
          onClick: option.disabled ? undefined : () => dispatch({ type: 'select', index }),
        },
        option.label,
      ),
    ),
  );

  return h(
    'div',
    {
      class: 'select',
      'data-size': size,
      'data-state': visualState,
      'data-open': state.open ? 'true' : 'false',
      'data-invalid': invalid ? 'true' : 'false',
      'data-value': state.value === undefined ? undefined : String(state.value),
      'data-active-index': String(state.activeIndex),
    },
    [
      label ? h('label', { class: 'select__label', for: id }, label) : null,
      trigger,
      menu,
      name
        ? h('input', {
            type: 'hidden',
            name,
            value: selected ? String(selected.value) : '',
            'data-select-value': 'true',
            ...dataAria,
          })
        : null,
    ],
  );
}
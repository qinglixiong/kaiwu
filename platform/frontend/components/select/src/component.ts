// select 能力资产 · 声明式结构入口与兼容包装
// 结构对齐 WAI-ARIA APG Combobox：触发器 role=combobox + aria-expanded，弹层 role=listbox，选项 aria-selected。
// 核心转移在 ./core.ts（S05），VNode 结构在 ./view.ts（S07）；本文件只做既有 Select(props) 兼容包装。
import { assertProps, pickBool, pickEnum, pickFn } from '#kaiwu/view-runtime';
import {
  alignActiveIndexForOpen,
  createSelectModel,
  initialSelectState,
  normalizeOptions,
  transition,
} from './core.ts';
import type { SelectAction, SelectOption, SelectState } from './core.ts';
import { renderSelectView } from './view.ts';
import type { SelectSize, VNode } from './view.ts';
import type { VNode as RuntimeVNode } from '#kaiwu/view-runtime';

export type { SelectOption, SelectState as SelectBehaviorState };
export type { SelectSize, VNode };

export interface SelectProps {
  options?: SelectOption[] | undefined;
  value?: string | number | undefined;
  placeholder?: string | undefined;
  searchable?: boolean | undefined;
  searchPlaceholder?: string | undefined;
  onSearch?: ((query: string) => void) | undefined;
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

const PROPS: readonly string[] = [
  'options', 'value', 'placeholder', 'size', 'open', 'disabled', 'invalid', 'name', 'id', 'label',
  'onChange', 'onOpenChange', 'aria-label', 'searchable', 'searchPlaceholder', 'onSearch',
];
const SIZES: readonly SelectSize[] = Object.freeze(['sm', 'md', 'lg']);

/** 兼容旧契约：声明式 Select 仍要求非空合法 options；core 允许空数组供宿主绑定向量使用。 */
function validateDeclarativeOptions(options: unknown): readonly SelectOption[] {
  if (!Array.isArray(options) || options.length === 0) throw new TypeError('Select 属性 options 必须是非空数组');
  return normalizeOptions(options);
}

export function Select(props: SelectProps = {}, content?: unknown): VNode {
  assertProps('Select', props, PROPS, { allowDataAria: true });
  pickEnum('Select', 'size', props.size, SIZES, 'md');
  const disabled = pickBool('Select', 'disabled', props.disabled);
  pickBool('Select', 'open', props.open);
  pickBool('Select', 'invalid', props.invalid);
  const onChange = pickFn<NonNullable<SelectProps['onChange']>>('Select', 'onChange', props.onChange);
  const onOpenChange = pickFn<NonNullable<SelectProps['onOpenChange']>>('Select', 'onOpenChange', props.onOpenChange);
  pickBool('Select', 'searchable', props.searchable);
  pickFn<NonNullable<SelectProps['onSearch']>>('Select', 'onSearch', props.onSearch);
  const options = validateDeclarativeOptions(props.options);
  const model = createSelectModel({ options, disabled });
  let state: SelectState = initialSelectState(model, props.value);
  if (props.open === true) {
    if (disabled) state = { ...state, open: true, activeIndex: alignActiveIndexForOpen(model.options, props.value) };
    else state = transition(state, model, { type: 'open' }).state;
  }
  const dispatch = (action: SelectAction): boolean => {
    const result = transition(state, model, action);
    state = result.state;
    for (const effect of result.effects) {
      if (effect.type === 'value-changed') onChange?.(effect.value);
      else onOpenChange?.(effect.open);
    }
    return result.handled;
  };
  void content;
  return renderSelectView(model, state, props as unknown as Record<string, unknown>, dispatch);
}

export { h, cls, fragment, text, assertProps, pickEnum, pickBool, pickFn, pickDataAriaProps } from '#kaiwu/view-runtime';
export { renderSelectView } from './view.ts';
export type { SelectAction, SelectEffect, SelectModel } from './core.ts';
export type { SelectDispatch } from './view.ts';
// 兼容旧类型导出：component.ts 历史上导出过 VNode 类型别名
export type SelectVNode = RuntimeVNode;
// 兼容旧 API 的轻量行为适配器；状态转移委托给可移植核心 ./core.ts。
import { createSelectModel, initialSelectState, transition } from './core.ts';
import type { SelectAction, SelectState } from './core.ts';
import type { SelectOption, SelectProps } from './component.ts';

export type SelectBehaviorState = SelectState;

export interface SelectDispatchEvent {
  type?: string | undefined;
  key?: string | undefined;
  delta?: number | undefined;
  index?: number | undefined;
  value?: unknown;
}

export interface SelectBehavior {
  getState(): SelectBehaviorState;
  setProps(patch?: SelectProps): SelectBehaviorState;
  toProps(): SelectProps;
  dispatch(event?: SelectDispatchEvent): boolean;
}

export function createSelectBehavior(props: SelectProps = {}, options: unknown = {}): SelectBehavior {
  let current: SelectProps = { ...props };
  let model = createSelectModel({
    options: Array.isArray(current.options) ? current.options : [],
    disabled: Boolean(current.disabled),
  });
  let state: SelectState = initialSelectState(model, current.value);
  if (current.open === true) state = { ...state, open: true };

  const deliver = (effects: readonly { type: string; value?: unknown; open?: boolean }[]): void => {
    for (const effect of effects) {
      if (effect.type === 'value-changed') current.onChange?.(effect.value as string | number);
      else current.onOpenChange?.(Boolean(effect.open));
    }
  };
  const apply = (action: SelectAction): boolean => {
    const result = transition(state, model, action);
    state = result.state;
    deliver(result.effects);
    return result.handled;
  };
  const optionIndexForValue = (value: unknown): number => {
    return model.options.findIndex((o: SelectOption) => String(o.value) === String(value));
  };

  const dispatch = (event: SelectDispatchEvent = {}): boolean => {
    switch (event.type) {
      case 'open': return apply({ type: 'open' });
      case 'close': return apply({ type: 'close' });
      case 'toggle': return apply({ type: 'toggle' });
      case 'move': return apply({ type: 'move', delta: event.delta ?? 1 });
      case 'select':
        return apply({
          type: 'select',
          index: event.index !== undefined ? event.index : optionIndexForValue(event.value),
        });
      case 'keydown':
        return apply({ type: 'keydown', key: String(event.key ?? '') });
      default: return false;
    }
  };

  return {
    getState: () => ({ ...state }),
    setProps: (patch: SelectProps = {}) => {
      current = { ...current, ...patch };
      const optionsChanged = 'options' in patch;
      const disabledChanged = 'disabled' in patch;
      if (optionsChanged || disabledChanged) {
        model = createSelectModel({
          options: Array.isArray(current.options) ? current.options : [],
          disabled: Boolean(current.disabled),
        });
      }
      if (optionsChanged) apply({ type: 'replace-options', options: model.options });
      if ('value' in patch) apply({ type: 'set-value', value: patch.value });
      return { ...state };
    },
    toProps: () => ({
      ...current,
      value: state.value,
      open: state.open,
      'data-select-value': state.value,
      'data-select-open': String(state.open),
    }),
    dispatch,
  };
  void options;
}
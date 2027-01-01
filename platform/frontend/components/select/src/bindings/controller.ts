/**
 * S06 宿主无关绑定控制器：把核心 transition 变成有生命周期的组件实例状态。
 * React / Vue 适配器只做框架生命周期包装；事件映射、props 投影、effect 顺序与清理都在这里。
 */
import { createSelectModel, initialSelectState, transition } from '../core.ts';
import type {
  SelectAction,
  SelectEffect,
  SelectModel,
  SelectOption,
  SelectState,
  SelectValue,
} from '../core.ts';

export interface SelectBindingProps {
  options?: readonly SelectOption[] | undefined;
  value?: SelectValue | undefined;
  disabled?: boolean | undefined;
  open?: boolean | undefined;
  searchable?: boolean | undefined;
  searchPlaceholder?: string | undefined;
  onSearch?: ((query: string) => void) | undefined;
  onChange?: ((value: SelectValue) => void) | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  [key: string]: unknown;
}

export interface SelectController {
  getState(): SelectState;
  getModel(): SelectModel;
  getProps(): SelectBindingProps;
  /** 受控 props 更新：只做 set-value / replace-options，不冒充用户选择事件，不触发 effects。 */
  syncProps(next: SelectBindingProps): void;
  dispatch(action: SelectAction): boolean;
  subscribe(listener: () => void): () => void;
  destroy(): void;
  isDestroyed(): boolean;
}

function modelFromProps(props: SelectBindingProps): SelectModel {
  return createSelectModel({
    options: props.options ?? [],
    disabled: props.disabled === true,
  });
}

function initialStateFromProps(model: SelectModel, props: SelectBindingProps): SelectState {
  const base = initialSelectState(model, props.value);
  if (props.open === true && !model.disabled) {
    return transition(base, model, { type: 'open' }).state;
  }
  return base;
}

export function createSelectController(initialProps: SelectBindingProps = {}): SelectController {
  let props: SelectBindingProps = { ...initialProps };
  let model = modelFromProps(props);
  let state = initialStateFromProps(model, props);
  let destroyed = false;
  const listeners = new Set<() => void>();

  const notify = (): void => {
    if (destroyed) return;
    for (const listener of [...listeners]) listener();
  };

  const deliverEffects = (effects: readonly SelectEffect[]): void => {
    for (const effect of effects) {
      if (destroyed) return;
      if (effect.type === 'value-changed') props.onChange?.(effect.value);
      else props.onOpenChange?.(effect.open);
    }
  };

  return {
    getState: () => state,
    getModel: () => model,
    getProps: () => props,
    syncProps(next: SelectBindingProps): void {
      if (destroyed) return;
      const previous = props;
      const optionsChanged = next.options !== previous.options;
      const disabledChanged = (next.disabled === true) !== (previous.disabled === true);
      const valueChanged = 'value' in next && next.value !== previous.value;
      if (optionsChanged || disabledChanged) {
        model = modelFromProps(next);
      }
      props = { ...next };
      if (optionsChanged) {
        state = transition(state, model, { type: 'replace-options', options: model.options }).state;
      }
      if (valueChanged) {
        state = transition(state, model, { type: 'set-value', value: next.value }).state;
      }
    },
    dispatch(action: SelectAction): boolean {
      if (destroyed) return false;
      const result = transition(state, model, action);
      // options 属于 model（宿主 props）；replace-options 动作成功后调用方使用新 options。
      if (action.type === 'replace-options') {
        model = createSelectModel({ options: action.options, disabled: model.disabled });
      }
      const changed = result.state !== state;
      state = result.state;
      if (changed) notify();
      deliverEffects(result.effects);
      return result.handled;
    },
    subscribe(listener: () => void): () => void {
      if (destroyed) return () => {};
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      listeners.clear();
    },
    isDestroyed: () => destroyed,
  };
}
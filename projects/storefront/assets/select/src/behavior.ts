// 可选轻量客户端行为适配器（WAI-ARIA APG Combobox：展开/关闭/方向键/Escape/选择，纯状态机）
import type { SelectBehaviorState, SelectOption, SelectProps } from './component.ts';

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
  const opts = (): SelectOption[] => (Array.isArray(current.options) ? current.options : []);
  const activeOf = (value: unknown): number => Math.max(0, opts().findIndex((o) => String(o.value) === String(value)));
  let state: SelectBehaviorState = { value: current.value, open: Boolean(current.open), activeIndex: activeOf(current.value) };
  function setOpen(open: boolean): boolean {
    if (open === state.open) return true;
    state = { ...state, open, activeIndex: open ? activeOf(state.value) : state.activeIndex };
    if (typeof current.onOpenChange === 'function') current.onOpenChange(open);
    return true;
  }
  function move(delta: number): boolean {
    const list = opts();
    if (!list.length) return true;
    if (!state.open) { setOpen(true); return true; }
    let idx = state.activeIndex;
    for (let step = 0; step < list.length; step++) {
      idx = (idx + delta + list.length) % list.length;
      const opt = list[idx];
      if (opt !== undefined && !opt.disabled) { state = { ...state, activeIndex: idx }; return true; }
    }
    return true;
  }
  function choose(index: number): boolean {
    const opt = opts()[index];
    if (!opt || opt.disabled) return true;
    state = { ...state, value: opt.value, activeIndex: index, open: false };
    if (typeof current.onChange === 'function') current.onChange(opt.value);
    if (typeof current.onOpenChange === 'function') current.onOpenChange(false);
    return true;
  }
  const dispatch = (event: SelectDispatchEvent = {}): boolean => {
    switch (event.type) {
      case 'open': return setOpen(true);
      case 'close': return setOpen(false);
      case 'toggle': return setOpen(!state.open);
      case 'move': return move(event.delta ?? 1);
      case 'select': return choose(event.index !== undefined ? event.index : opts().findIndex((o) => String(o.value) === String(event.value)));
      case 'keydown': {
        const key = String(event.key ?? '');
        if (key === 'Escape') return setOpen(false);
        if (key === 'ArrowDown') return move(1);
        if (key === 'ArrowUp') return move(-1);
        if (key === 'Enter' || key === ' ') return state.open ? (state.activeIndex >= 0 ? choose(state.activeIndex) : true) : setOpen(true);
        return false;
      }
      default: return false;
    }
  };
  return {
    getState: () => ({ ...state }),
    setProps: (patch: SelectProps = {}) => { current = { ...current, ...patch }; if (patch.value !== undefined) state = { ...state, value: patch.value }; return { ...state }; },
    toProps: () => ({ ...current, value: state.value, open: state.open, 'data-select-value': state.value, 'data-select-open': String(state.open) }),
    dispatch,
  };
  void options;
}

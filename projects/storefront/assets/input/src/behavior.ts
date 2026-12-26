// 可选轻量客户端行为适配器（纯状态机，零 DOM；由项目事件委托接线，不进入静态序列化器）
import type { InputBehaviorState, InputProps } from './component.ts';

export interface InputBehaviorOptions {
  validate?: ((value: string) => string | null) | undefined;
}

export interface InputDispatchEvent {
  type?: string | undefined;
  value?: unknown;
  key?: string | undefined;
  source?: string | undefined;
}

export interface InputBehavior {
  getState(): InputBehaviorState;
  setProps(patch?: InputProps): InputBehaviorState;
  toProps(): InputProps;
  dispatch(event?: InputDispatchEvent): boolean;
}

export function createInputBehavior(props: InputProps = {}, options: InputBehaviorOptions = {}): InputBehavior {
  let current: InputProps = { ...props };
  let state: InputBehaviorState = { value: String(current.value ?? ''), touched: false, error: current.error ?? null, focused: false };
  const validate = typeof options.validate === 'function' ? options.validate : (typeof current.validate === 'function' ? current.validate : null);
  function check(value: unknown): string | null {
    if (current.required && !String(value).trim()) return '必填项';
    if (current.type === 'email' && String(value).trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value))) return '邮箱格式不正确';
    if (current.type === 'number' && String(value).trim() && !Number.isFinite(Number(value))) return '必须是数字';
    return validate ? validate(value as string) : null;
  }
  const dispatch = (event: InputDispatchEvent = {}): boolean => {
    switch (event.type) {
      case 'input':
      case 'input.change': {
        state = { ...state, value: String(event.value ?? ''), error: state.touched ? check(event.value) : null };
        if (typeof current.onChange === 'function') current.onChange({ value: state.value, source: event.source ?? 'input' });
        break;
      }
      case 'focus': state = { ...state, focused: true }; break;
      case 'blur': {
        state = { ...state, focused: false, touched: true, error: check(state.value) };
        if (typeof current.onBlur === 'function') current.onBlur({ value: state.value, error: state.error });
        break;
      }
      case 'keydown': {
        if (event.key === 'Enter' && typeof current.onCommit === 'function') {
          current.onCommit({ value: state.value, source: 'keyboard' });
        }
        if (event.key === 'Escape') return dispatch({ type: 'input.clear' });
        break;
      }
      case 'input.clear': {
        state = { ...state, value: '', touched: true, error: check('') };
        if (typeof current.onClear === 'function') current.onClear();
        if (typeof current.onChange === 'function') current.onChange({ value: '', source: 'clear' });
        break;
      }
      case 'validate': state = { ...state, touched: true, error: check(state.value) }; break;
      default: return false;
    }
    return true;
  };
  return {
    getState: () => ({ ...state }),
    setProps: (patch: InputProps = {}) => { current = { ...current, ...patch }; if (patch.value !== undefined) state.value = String(patch.value); return { ...state }; },
    toProps: () => {
      const { validate: _validate, onCommit: _onCommit, onClear: _onClear, ...view } = current;
      void _validate; void _onCommit; void _onClear;
      return {
        ...view,
        value: state.value,
        invalid: Boolean(state.error || current.invalid),
        error: state.error ?? current.error,
        'data-input-value': state.value,
        'data-input-state': state.error ? 'invalid' : state.focused ? 'focused' : 'default',
      };
    },
    dispatch,
  };
}

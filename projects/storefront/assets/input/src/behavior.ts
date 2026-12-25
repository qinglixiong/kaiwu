// 可选轻量客户端行为适配器（纯状态机，零 DOM；由项目事件委托接线，不进入静态序列化器）
export function createInputBehavior(props = {}, options = {}) {
  let current = { ...props };
  let state = { value: String(current.value ?? ''), touched: false, error: current.error ?? null, focused: false };
  const validate = typeof options.validate === 'function' ? options.validate : (typeof current.validate === 'function' ? current.validate : null);
  function check(value) {
    if (current.required && !String(value).trim()) return '必填项';
    if (current.type === 'email' && String(value).trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value))) return '邮箱格式不正确';
    if (current.type === 'number' && String(value).trim() && !Number.isFinite(Number(value))) return '必须是数字';
    return validate ? validate(value) : null;
  }
  return {
    getState: () => ({ ...state }),
    setProps: (patch = {}) => { current = { ...current, ...patch }; if (patch.value !== undefined) state.value = String(patch.value); return { ...state }; },
    toProps: () => ({
      ...(() => { const { validate: _v, onCommit: _c, onClear: _l, ...view } = current; return view; })(),
      value: state.value, invalid: Boolean(state.error || current.invalid), error: state.error ?? current.error,
      'data-input-value': state.value, 'data-input-state': state.error ? 'invalid' : state.focused ? 'focused' : 'default',
    }),
    dispatch(event = {}) {
      const emit = (name, payload) => { const fn = current[name]; if (typeof fn === 'function') fn(payload); };
      switch (event.type) {
        case 'input':
        case 'input.change': {
          state = { ...state, value: String(event.value ?? ''), error: state.touched ? check(event.value) : null };
          emit('onChange', { value: state.value, source: event.source ?? 'input' });
          break;
        }
        case 'focus': state = { ...state, focused: true }; break;
        case 'blur': {
          state = { ...state, focused: false, touched: true, error: check(state.value) };
          emit('onBlur', { value: state.value, error: state.error });
          break;
        }
        case 'keydown': {
          if (event.key === 'Enter') emit('onCommit', { value: state.value, source: 'keyboard' });
          if (event.key === 'Escape') return this.dispatch({ type: 'input.clear' });
          break;
        }
        case 'input.clear': {
          state = { ...state, value: '', touched: true, error: check('') };
          emit('onClear'); emit('onChange', { value: '', source: 'clear' });
          break;
        }
        case 'validate': state = { ...state, touched: true, error: check(state.value) }; break;
        default: return false;
      }
      return true;
    },
  };
}

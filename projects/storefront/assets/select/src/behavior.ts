// 可选轻量客户端行为适配器（WAI-ARIA APG Combobox：展开/关闭/方向键/Escape/选择，纯状态机）
export function createSelectBehavior(props = {}, options = {}) {
  let current = { ...props };
  const opts = () => (Array.isArray(current.options) ? current.options : []);
  const activeOf = (value) => Math.max(0, opts().findIndex((o) => String(o.value) === String(value)));
  let state = { value: current.value, open: Boolean(current.open), activeIndex: activeOf(current.value) };
  const emit = (name, payload) => { const fn = current[name]; if (typeof fn === 'function') fn(payload); };
  function setOpen(open) {
    if (open === state.open) return true;
    state = { ...state, open, activeIndex: open ? activeOf(state.value) : state.activeIndex };
    emit('onOpenChange', open);
    return true;
  }
  function move(delta) {
    const list = opts();
    if (!list.length) return true;
    if (!state.open) { setOpen(true); return true; }
    let idx = state.activeIndex;
    for (let step = 0; step < list.length; step++) {
      idx = (idx + delta + list.length) % list.length;
      if (!list[idx].disabled) { state = { ...state, activeIndex: idx }; return true; }
    }
    return true;
  }
  function choose(index) {
    const opt = opts()[index];
    if (!opt || opt.disabled) return true;
    state = { ...state, value: opt.value, activeIndex: index, open: false };
    emit('onChange', opt.value);
    emit('onOpenChange', false);
    return true;
  }
  return {
    getState: () => ({ ...state }),
    setProps: (patch = {}) => { current = { ...current, ...patch }; if (patch.value !== undefined) state = { ...state, value: patch.value }; return { ...state }; },
    toProps: () => ({ ...current, value: state.value, open: state.open, 'data-select-value': state.value, 'data-select-open': String(state.open) }),
    dispatch(event = {}) {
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
    },
  };
  void options;
}

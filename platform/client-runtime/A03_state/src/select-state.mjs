// A03 状态层 · Select 内部状态模型（纯 reducer / 无 DOM / 无 IO）
// 受控字段（open/value）以 props 为准，A02 控制器通过 setProps 同步；本模型承载非受控展开/高亮瞬时状态。
export const initialSelectState = Object.freeze({ open: false, activeIndex: -1 });

export function selectReducer(state = initialSelectState, action = {}) {
  switch (action?.type) {
    case 'select/open':
      return state.open ? state : { ...state, open: true };
    case 'select/close':
      return !state.open && state.activeIndex === -1 ? state : { ...state, open: false, activeIndex: -1 };
    case 'select/toggle':
      return state.open ? { ...state, open: false, activeIndex: -1 } : { ...state, open: true };
    case 'select/active': {
      const index = Number.isInteger(action.index) ? action.index : -1;
      return state.activeIndex === index ? state : { ...state, activeIndex: index };
    }
    case 'select/opened': {
      const open = Boolean(action.open);
      return state.open === open ? state : { ...state, open, activeIndex: open ? state.activeIndex : -1 };
    }
    default:
      return state;
  }
}

export const selectActions = Object.freeze({
  open: () => ({ type: 'select/open' }),
  close: () => ({ type: 'select/close' }),
  toggle: () => ({ type: 'select/toggle' }),
  active: (index) => ({ type: 'select/active', index }),
  opened: (open) => ({ type: 'select/opened', open: Boolean(open) }),
});

/** 在可用选项中按方向移动高亮项（循环）；返回下一个索引，无可用项返回 -1 */
export function moveSelectActive(options, currentIndex, delta) {
  const enabled = (options || []).map((o, i) => (o && !o.disabled ? i : -1)).filter((i) => i >= 0);
  if (!enabled.length) return -1;
  const pos = enabled.indexOf(currentIndex);
  const nextPos = pos === -1 ? (delta > 0 ? 0 : enabled.length - 1) : (pos + delta + enabled.length) % enabled.length;
  return enabled[nextPos];
}

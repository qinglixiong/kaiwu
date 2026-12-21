// A03 状态层 · Toast 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export const initialToastState = Object.freeze({ open: true });

export function toastReducer(state = initialToastState, action = {}) {
  switch (action?.type) {
    case 'toast/close':
      return state.open ? { open: false } : state;
    case 'toast/open':
      return state.open ? state : { open: true };
    case 'toast/sync': {
      const open = Boolean(action.open);
      return state.open === open ? state : { open };
    }
    default:
      return state;
  }
}

export const toastActions = Object.freeze({
  close: () => ({ type: 'toast/close' }),
  open: () => ({ type: 'toast/open' }),
  sync: (open) => ({ type: 'toast/sync', open: Boolean(open) }),
});

// A03 状态层 · Dialog 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export const initialDialogState = Object.freeze({ open: false });

export function dialogReducer(state = initialDialogState, action = {}) {
  switch (action?.type) {
    case 'dialog/open':
      return state.open ? state : { open: true };
    case 'dialog/close':
      return state.open ? { open: false } : state;
    case 'dialog/sync': {
      const open = Boolean(action.open);
      return state.open === open ? state : { open };
    }
    default:
      return state;
  }
}

export const dialogActions = Object.freeze({
  open: () => ({ type: 'dialog/open' }),
  close: () => ({ type: 'dialog/close' }),
  sync: (open) => ({ type: 'dialog/sync', open: Boolean(open) }),
});

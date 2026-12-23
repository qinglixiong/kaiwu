// A03 状态层 · Popover 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export const initialPopoverState = Object.freeze({ open: false });

export function popoverReducer(state = initialPopoverState, action = {}) {
  switch (action?.type) {
    case 'popover/open':
      return state.open ? state : { open: true };
    case 'popover/close':
      return state.open ? { open: false } : state;
    case 'popover/toggle':
      return { open: !state.open };
    case 'popover/sync': {
      const open = Boolean(action.open);
      return state.open === open ? state : { open };
    }
    default:
      return state;
  }
}

export const popoverActions = Object.freeze({
  open: () => ({ type: 'popover/open' }),
  close: () => ({ type: 'popover/close' }),
  toggle: () => ({ type: 'popover/toggle' }),
  sync: (open) => ({ type: 'popover/sync', open: Boolean(open) }),
});

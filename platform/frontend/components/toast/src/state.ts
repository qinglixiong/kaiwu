// A03 状态层 · Toast 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export interface ToastState { readonly open: boolean; }
export interface ToastAction { type?: string; open?: boolean; }
export const initialToastState: ToastState = Object.freeze({ open: true });

export function toastReducer(state: ToastState = initialToastState, action: ToastAction = {}): ToastState {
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
  close: (): ToastAction => ({ type: 'toast/close' }),
  open: (): ToastAction => ({ type: 'toast/open' }),
  sync: (open: boolean): ToastAction => ({ type: 'toast/sync', open: Boolean(open) }),
});

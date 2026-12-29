// A03 状态层 · Button 内部状态模型（纯 reducer / 无 DOM / 无 IO）
// 按钮的可见状态由受控 props（disabled/loading）决定，本模型只承载交互过程中的瞬时按压与加载同步；
// 受控字段以 props 为准，A02 控制器通过 setProps 同步，页面不直接读写这里的字段。

export interface ButtonState { readonly pressed: boolean; readonly loading: boolean; }
export interface ButtonAction { type?: string; loading?: boolean; }
export const initialButtonState: ButtonState = Object.freeze({ pressed: false, loading: false });

export function buttonReducer(state: ButtonState = initialButtonState, action: ButtonAction = {}): ButtonState {
  switch (action?.type) {
    case 'button/press':
      return state.pressed ? state : { ...state, pressed: true };
    case 'button/release':
      return state.pressed ? { ...state, pressed: false } : state;
    case 'button/loading': {
      const loading = Boolean(action.loading);
      return state.loading === loading ? state : { ...state, loading };
    }
    default:
      return state;
  }
}

export const buttonActions = Object.freeze({
  press: (): ButtonAction => ({ type: 'button/press' }),
  release: (): ButtonAction => ({ type: 'button/release' }),
  loading: (loading: boolean): ButtonAction => ({ type: 'button/loading', loading: Boolean(loading) }),
});

/** 按钮是否处于不可激活状态（禁用或加载中） */
export function selectButtonBusy(state: ButtonState, props: Record<string, unknown> = {}): boolean {
  return Boolean(props.disabled || props.loading || state?.loading);
}

// A03 状态层 · Tooltip 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export const initialTooltipState = Object.freeze({ visible: false });

export function tooltipReducer(state = initialTooltipState, action = {}) {
  switch (action?.type) {
    case 'tooltip/show':
      return state.visible ? state : { visible: true };
    case 'tooltip/hide':
      return state.visible ? { visible: false } : state;
    case 'tooltip/sync': {
      const visible = Boolean(action.visible);
      return state.visible === visible ? state : { visible };
    }
    default:
      return state;
  }
}

export const tooltipActions = Object.freeze({
  show: () => ({ type: 'tooltip/show' }),
  hide: () => ({ type: 'tooltip/hide' }),
  sync: (visible) => ({ type: 'tooltip/sync', visible: Boolean(visible) }),
});

// A03 状态层 · Menu 内部状态模型（open + 高亮项 + 首字母缓冲；纯 reducer / 无 DOM / 无 IO）
export const initialMenuState = Object.freeze({ open: false, highlighted: -1, typeahead: '' });

export function menuReducer(state = initialMenuState, action = {}) {
  switch (action?.type) {
    case 'menu/open':
      return state.open ? state : { ...state, open: true, highlighted: action.highlighted ?? -1 };
    case 'menu/close':
      return state.open ? { ...state, open: false, highlighted: -1, typeahead: '' } : state;
    case 'menu/toggle':
      return state.open ? { open: false, highlighted: -1, typeahead: '' } : { ...state, open: true, highlighted: action.highlighted ?? -1 };
    case 'menu/highlight':
      return state.open ? { ...state, highlighted: action.highlighted ?? -1, typeahead: action.typeahead ?? state.typeahead } : state;
    case 'menu/sync': {
      const open = Boolean(action.open);
      if (state.open === open) return state;
      return open ? { ...state, open: true } : { open: false, highlighted: -1, typeahead: '' };
    }
    default:
      return state;
  }
}

export const menuActions = Object.freeze({
  open: (highlighted = -1) => ({ type: 'menu/open', highlighted }),
  close: () => ({ type: 'menu/close' }),
  toggle: (highlighted = -1) => ({ type: 'menu/toggle', highlighted }),
  highlight: (highlighted, typeahead) => ({ type: 'menu/highlight', highlighted, typeahead }),
  sync: (open) => ({ type: 'menu/sync', open: Boolean(open) }),
});

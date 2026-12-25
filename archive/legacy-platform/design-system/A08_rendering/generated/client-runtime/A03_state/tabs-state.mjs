// A03 状态层 · Tabs 内部状态模型（纯 reducer / 无 DOM / 无 IO）
export function initialTabsState(selectedId = null) {
  return Object.freeze({ selectedId: selectedId ?? null });
}

export function tabsReducer(state = { selectedId: null }, action = {}) {
  switch (action?.type) {
    case 'tabs/select': {
      const id = action.id ?? null;
      return state.selectedId === id ? state : { selectedId: id };
    }
    case 'tabs/sync': {
      const id = action.id ?? null;
      return state.selectedId === id ? state : { selectedId: id };
    }
    default:
      return state;
  }
}

export const tabsActions = Object.freeze({
  select: (id) => ({ type: 'tabs/select', id }),
  sync: (id) => ({ type: 'tabs/sync', id }),
});

/** 在可用页签中取目标下标（循环）；dir: next | prev | first | last */
export function resolveTabsTarget(tabs, currentId, dir) {
  const list = Array.isArray(tabs) ? tabs : [];
  const enabled = list.filter((t) => t && !t.disabled);
  if (!enabled.length) return null;
  const idx = enabled.findIndex((t) => t.id === currentId);
  if (dir === 'first') return enabled[0].id;
  if (dir === 'last') return enabled[enabled.length - 1].id;
  const step = dir === 'prev' ? -1 : 1;
  const base = idx === -1 ? (step > 0 ? -1 : 0) : idx;
  return enabled[(base + step + enabled.length) % enabled.length].id;
}

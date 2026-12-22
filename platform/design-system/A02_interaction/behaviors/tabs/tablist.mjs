// 页签语义（WAI-ARIA APG Tabs）：漫游焦点 + 单一选中 + 面板一一对应。
// 规则：选中（active）与焦点（focus）分开；方向键只移动焦点，Enter/Space 或点击才切换;
//       首尾循环，Home/End 直达；禁用的页签跳过。
export function createTabs({ id, items = [], activeId = null, dispatcher }) {
  const enabled = () => items.map((t, i) => (t.disabled ? -1 : i)).filter((i) => i >= 0);
  const first = items.find((t) => !t.disabled)?.id ?? null;
  const state = {
    activeId: activeId ?? first,
    focusId: activeId ?? first,
  };

  const indexOf = (tabId) => items.findIndex((t) => t.id === tabId);

  function change(tabId, source = 'pointer') {
    const at = indexOf(tabId);
    if (at < 0 || items[at].disabled) return null;
    state.activeId = tabId;
    state.focusId = tabId;
    return dispatcher.dispatch('tabs.change', { id, value: tabId, source });
  }

  function move(direction, source = 'keyboard') {
    const list = enabled();
    if (list.length === 0) return null;
    const at = list.indexOf(indexOf(state.focusId));
    let next;
    if (direction === 'first') next = 0;
    else if (direction === 'last') next = list.length - 1;
    else {
      const delta = direction === 'prev' ? -1 : 1;
      next = (at + delta + list.length) % list.length;
    }
    state.focusId = items[list[next]].id;
    return dispatcher.dispatch('tabs.move', { id, direction, source });
  }

  /* 键位：方向键/Home/End 移动焦点；Enter/Space 把焦点变成选中（自动激活） */
  function handleKey(event = {}) {
    const key = String(event.key || '').toLowerCase();
    if (key === 'arrowright' || key === 'arrowdown') return move('next');
    if (key === 'arrowleft' || key === 'arrowup') return move('prev');
    if (key === 'home') return move('first');
    if (key === 'end') return move('last');
    if (key === 'enter' || key === ' ') return change(state.focusId, 'keyboard');
    return null;
  }

  return {
    get activeId() { return state.activeId; },
    get focusId() { return state.focusId; },
    change,
    move,
    handleKey,
    /* 渲染用：每个页签的 ARIA 事实，不在本层拼 HTML */
    tabs() {
      return items.map((t) => ({
        id: t.id,
        panelId: `${t.id}-panel`,
        selected: t.id === state.activeId,
        tabIndex: t.id === state.focusId ? 0 : -1,
        disabled: Boolean(t.disabled),
      }));
    },
  };
}

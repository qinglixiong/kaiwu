// 下拉语义：展开、收起、高亮移动、确认选择。
// 规则：高亮（highlight）与已选值（value）分开；高亮只在可选项之间移动；收起必须带原因。

export function createSelect({ field, options = [], value = null, dispatcher }) {
  const state = { open: false, value, highlight: -1 };

  function enabledIndexes() {
    return options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  }

  function indexOfValue(v) {
    return enabledIndexes().find((i) => options[i].value === v) ?? -1;
  }

  function firstEnabled() {
    return enabledIndexes()[0] ?? -1;
  }

  function initialHighlight() {
    const selected = indexOfValue(state.value);
    return selected >= 0 ? selected : firstEnabled();
  }

  function open() {
    if (state.open) return null;
    state.open = true;
    state.highlight = initialHighlight();
    return dispatcher.dispatch('select.open', { field });
  }

  function close(reason = 'escape') {
    if (!state.open) return null;
    state.open = false;
    return dispatcher.dispatch('select.close', { field, reason });
  }

  function move(direction) {
    if (enabledIndexes().length === 0) return null;
    // 未展开时，方向键先展开并把高亮放到当前值/首项，不额外跳一格
    if (!state.open) {
      open();
      return dispatcher.dispatch('select.move', { field, direction });
    }
    const list = enabledIndexes();
    const at = list.indexOf(state.highlight);
    let nextAt;
    if (direction === 'first') nextAt = 0;
    else if (direction === 'last') nextAt = list.length - 1;
    else {
      const delta = direction === 'prev' ? -1 : 1;
      nextAt = (at + delta + list.length) % list.length;
    }
    state.highlight = list[nextAt];
    return dispatcher.dispatch('select.move', { field, direction });
  }

  function choose(option = options[state.highlight]) {
    if (!option || option.disabled) return null;
    state.value = option.value;
    const record = dispatcher.dispatch('select.change', { field, value: option.value });
    close('choose');
    return record;
  }

  // Enter：确认当前高亮
  function confirm() {
    if (!state.open) return null;
    return choose(options[state.highlight]);
  }

  return {
    open,
    close,
    move,
    choose,
    confirm,
    escape: () => close('escape'),
    blur: () => close('blur'),
    isOpen: () => state.open,
    value: () => state.value,
    highlighted: () => options[state.highlight] || null,
  };
}

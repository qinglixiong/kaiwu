// 菜单语义（WAI-ARIA APG Menu Button）：open/close/toggle + 选中项派发，键盘漫游由 A02 控制器提供。
// 规则：禁用项与分隔线不可选中；受控关闭由调用方决定，行为层只记录自身展开态并派发标准意图。
export function createMenu({ id, dispatcher, items = [] } = {}) {
  let open = false;
  const itemOf = (itemId) => items.find((it) => it && it.id === itemId && !it.disabled && !it.separator) || null;

  function show(trigger = 'program') {
    if (open) return null;
    open = true;
    return dispatcher.dispatch('menu.open', { menuId: id, trigger });
  }

  function close(reason = 'escape') {
    if (!open) return null;
    open = false;
    return dispatcher.dispatch('menu.close', { menuId: id, reason });
  }

  /* toggle 只是 open/close 的便捷组合，意图仍走受控动词 open/close */
  function toggle(trigger = 'pointer') {
    return open ? close('trigger') : show(trigger);
  }

  function select(itemId) {
    const item = itemOf(itemId);
    if (!item) return null;
    const result = dispatcher.dispatch('menu.select', { menuId: id, itemId });
    if (open) {
      open = false;
      dispatcher.dispatch('menu.close', { menuId: id, reason: 'select' });
    }
    return result;
  }

  function handleKey(event = {}) {
    const key = String(event.key || '');
    if (key === 'Escape') return close('escape');
    if (key === 'Enter' || key === ' ') return open ? close('select') : show('keyboard');
    return null;
  }

  return { get open() { return open; }, show, close, toggle, select, handleKey };
}

// 气泡浮层语义（WAI-ARIA APG Dialog Non-Modal）：触发即开合、外部指针/Escape 关闭，无滚动锁与焦点陷阱。
// 规则：同一时刻只保持一个打开态；关闭原因透传，门户定位与层级由 A08 统一浮层引擎负责。
export function createPopover({ id, dispatcher } = {}) {
  let open = false;

  function show(trigger = 'program') {
    if (open) return null;
    open = true;
    return dispatcher.dispatch('popover.open', { popoverId: id, trigger });
  }

  function close(reason = 'escape') {
    if (!open) return null;
    open = false;
    return dispatcher.dispatch('popover.close', { popoverId: id, reason });
  }

  /* toggle 只是 open/close 的便捷组合，意图仍走受控动词 open/close */
  function toggle(trigger = 'pointer') {
    return open ? close('trigger') : show(trigger);
  }

  function handleKey(event = {}) {
    return String(event.key || '').toLowerCase() === 'escape' ? close('escape') : null;
  }

  return { get open() { return open; }, show, close, toggle, handleKey };
}

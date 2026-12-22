// 工具提示语义（WAI-ARIA APG Tooltip）：悬停或聚焦出现、Escape 或失焦消失。
// 规则：只放短文本；出现有延迟、消失要即时；显示中不抢焦点；同一时刻只挂一个。
export function createTooltip({ id, dispatcher, delay = 300 } = {}) {
  let open = false;
  let timer = null;

  function show(source = 'pointer') {
    if (open) return null;
    open = true;
    if (timer) { clearTimeout(timer); timer = null; }
    return dispatcher.dispatch('tooltip.open', { id, source });
  }

  /* 悬停延迟出现：指针扫过不弹；键盘聚焦立即出现（readers 不等人） */
  function intentOpen(source = 'pointer') {
    if (open) return null;
    if (source !== 'pointer' || delay === 0) return show(source);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; show(source); }, delay);
    return null;
  }

  function close(reason = 'escape') {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!open) return null;
    open = false;
    return dispatcher.dispatch('tooltip.close', { id, source: reason === 'escape' ? 'keyboard' : 'pointer' });
  }

  function handleKey(event = {}) {
    return String(event.key || '').toLowerCase() === 'escape' ? close('escape') : null;
  }

  return { get open() { return open; }, intentOpen, show, close, handleKey };
}

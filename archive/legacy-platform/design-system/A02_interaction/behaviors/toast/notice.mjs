// 提示消息语义（WAI-ARIA APG Alert）：出现即播报、可手动关闭、不堆叠。
// 规则：成功/信息用 polite，错误才用 assertive（交给渲染方按 tone 选 role）；
//       同一时刻只保留一条；自动消失前若用户聚焦其中则不消失（交给调用方用 paused 控制）。
export function createToast({ id, dispatcher, tone = 'success' } = {}) {
  let visible = true;

  function close(source = 'pointer') {
    if (!visible) return null;
    visible = false;
    return dispatcher.dispatch('toast.close', { id, source });
  }

  function handleKey(event = {}) {
    return String(event.key || '').toLowerCase() === 'escape' ? close('keyboard') : null;
  }

  return {
    get visible() { return visible; },
    get live() { return tone === 'danger' ? 'assertive' : 'polite'; },
    get role() { return tone === 'danger' ? 'alert' : 'status'; },
    close,
    handleKey,
  };
}

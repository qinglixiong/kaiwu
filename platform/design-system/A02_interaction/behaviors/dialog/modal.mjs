// 对话框语义：打开、关闭（带原因）、确认、取消、焦点陷阱与归还。
// 规则：不可关闭的对话框吞掉 Esc；破坏性操作的初始焦点不落在确认上。

export function createDialog({ id, dispatcher, dismissible = true, destructive = false, focusPolicy = null, layers = null }) {
  const state = { open: false, trigger: null };

  function open({ trigger = 'program' } = {}) {
    if (state.open) return null;
    state.open = true;
    state.trigger = trigger;
    if (layers) layers.push(id, { scope: 'dialog' });
    return dispatcher.dispatch('dialog.open', { dialogId: id, trigger });
  }

  function requestClose(reason = 'button') {
    if (!state.open) return null;
    if (reason === 'escape' && !dismissible) return null;
    // Esc 只归最上层：嵌套对话框时不能一次关掉两层
    if (reason === 'escape' && layers && !layers.isTop(id)) return null;
    state.open = false;
    if (layers) layers.pop(id);
    return dispatcher.dispatch('dialog.close', { dialogId: id, reason });
  }

  function confirm() {
    if (!state.open) return null;
    return dispatcher.dispatch('dialog.confirm', { dialogId: id });
  }

  function cancel() {
    if (!state.open) return null;
    state.open = false;
    if (layers) layers.pop(id);
    return dispatcher.dispatch('dialog.cancel', { dialogId: id, reason: 'button' });
  }

  // 初始焦点：破坏性对话框先给“取消”
  function initialFocus() {
    if (focusPolicy) return focusPolicy.initialTarget('dialog', { destructive });
    return destructive ? 'cancel' : 'first-focusable';
  }

  function trapStep(index, length, { shift = false } = {}) {
    if (focusPolicy) return focusPolicy.trapStep('dialog', index, length, { shift });
    const next = index + (shift ? -1 : 1);
    if (next >= 0 && next < length) return next;
    return (next + length) % length;
  }

  function restoreFocus() {
    if (focusPolicy) return focusPolicy.restoreTarget('dialog', { trigger: state.trigger });
    return state.trigger;
  }

  return { open, requestClose, confirm, cancel, initialFocus, trapStep, restoreFocus, isOpen: () => state.open, isDismissible: () => dismissible };
}

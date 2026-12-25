// 可选轻量客户端行为适配器（APG Dialog Modal：open/close 生命周期、Escape、焦点进入/归还元数据，零 DOM）
export function createDialogBehavior(props = {}, options = {}) {
  let current = { ...props };
  let state = { open: Boolean(current.open), reason: null, openCount: 0, closeCount: 0 };
  const emit = (name, payload) => { const fn = current[name]; if (typeof fn === 'function') fn(payload); };
  const focusSelector = options.focusSelector ?? '[data-dialog-focus], [autofocus], button, input, select, textarea, [href]';
  return {
    getState: () => ({ ...state }),
    setProps: (patch = {}) => { current = { ...current, ...patch }; return { ...state }; },
    focusDirective: () => (state.open ? { action: 'focus-first', selector: focusSelector, container: current.id } : { action: 'restore-focus', selector: current.focusReturnTo ?? null }),
    toProps: () => ({ ...current, open: state.open, 'data-dialog-lifecycle': state.open ? 'open' : 'closed' }),
    dispatch(event = {}) {
      switch (event.type) {
        case 'open': {
          if (state.open) return true;
          state = { ...state, open: true, reason: 'open', openCount: state.openCount + 1 };
          emit('onOpenChange', true);
          if (typeof options.onOpen === 'function') options.onOpen(state);
          return true;
        }
        case 'close':
        case 'dialog.close': {
          const reason = event.reason ?? 'api';
          if (!state.open) return true;
          if (reason === 'escape' && current.dismissible === false) return true;
          if (reason === 'overlay' && current.dismissible === false) return true;
          state = { ...state, open: false, reason, closeCount: state.closeCount + 1 };
          emit('onOpenChange', false);
          emit('onClose', { reason });
          if (typeof options.onClose === 'function') options.onClose(state);
          return true;
        }
        case 'keydown': return String(event.key ?? '') === 'Escape' ? this.dispatch({ type: 'close', reason: 'escape' }) : false;
        case 'overlay.click': return this.dispatch({ type: 'close', reason: 'overlay' });
        default: return false;
      }
    },
  };
}

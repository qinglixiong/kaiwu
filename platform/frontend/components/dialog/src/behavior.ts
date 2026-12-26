// 可选轻量客户端行为适配器（APG Dialog Modal：open/close 生命周期、Escape、焦点进入/归还元数据，零 DOM）
import type { DialogBehaviorState, DialogProps } from './component.ts';

export interface DialogBehaviorOptions {
  focusSelector?: string | undefined;
  onOpen?: ((state: DialogBehaviorState) => void) | undefined;
  onClose?: ((state: DialogBehaviorState) => void) | undefined;
}

export interface DialogDispatchEvent {
  type?: string | undefined;
  key?: string | undefined;
  reason?: string | undefined;
}

export interface DialogFocusDirective {
  action: 'focus-first' | 'restore-focus';
  selector: string | null;
  container?: string | undefined;
}

export interface DialogBehavior {
  getState(): DialogBehaviorState;
  setProps(patch?: DialogProps): DialogBehaviorState;
  focusDirective(): DialogFocusDirective;
  toProps(): DialogProps;
  dispatch(event?: DialogDispatchEvent): boolean;
}

export function createDialogBehavior(props: DialogProps = {}, options: DialogBehaviorOptions = {}): DialogBehavior {
  let current: DialogProps = { ...props };
  let state: DialogBehaviorState = { open: Boolean(current.open), reason: null, openCount: 0, closeCount: 0 };
  const focusSelector = options.focusSelector ?? '[data-dialog-focus], [autofocus], button, input, select, textarea, [href]';
  const dispatch = (event: DialogDispatchEvent = {}): boolean => {
    switch (event.type) {
      case 'open': {
        if (state.open) return true;
        state = { ...state, open: true, reason: 'open', openCount: state.openCount + 1 };
        if (typeof current.onOpenChange === 'function') current.onOpenChange(true);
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
        if (typeof current.onOpenChange === 'function') current.onOpenChange(false);
        if (typeof current.onClose === 'function') current.onClose({ reason });
        if (typeof options.onClose === 'function') options.onClose(state);
        return true;
      }
      case 'keydown': return String(event.key ?? '') === 'Escape' ? dispatch({ type: 'close', reason: 'escape' }) : false;
      case 'overlay.click': return dispatch({ type: 'close', reason: 'overlay' });
      default: return false;
    }
  };
  return {
    getState: () => ({ ...state }),
    setProps: (patch: DialogProps = {}) => { current = { ...current, ...patch }; return { ...state }; },
    focusDirective: () => (state.open
      ? { action: 'focus-first', selector: focusSelector, container: current.id }
      : { action: 'restore-focus', selector: current.focusReturnTo ?? null }),
    toProps: () => ({ ...current, open: state.open, 'data-dialog-lifecycle': state.open ? 'open' : 'closed' }),
    dispatch,
  };
}

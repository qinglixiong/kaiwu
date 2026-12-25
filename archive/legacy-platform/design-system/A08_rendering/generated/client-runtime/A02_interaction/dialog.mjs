// A02 交互层 · Dialog 无头交互控制器（APG Dialog Modal：open/close、Escape 关闭、遮罩点击关闭）
// 受控字段：open（给出即受控，只回调不自行改源）；焦点进入/归还由宿主适配层接入。
import { dialogActions, dialogReducer, initialDialogState } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createDialogController(props = {}) {
  const initial = (p) => dialogReducer(initialDialogState, dialogActions.sync(Boolean(p.open)));
  return defineController(
    'dialog',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const controlled = p.open !== undefined;
      const isOpen = () => (controlled ? Boolean(p.open) : state.open);
      const close = (reason) => {
        if (!isOpen()) return { handled: true };
        if (reason === 'escape' && p.dismissible === false) return { handled: true };
        emit('onOpenChange', false);
        emit('onClose', { reason });
        if (controlled) return { handled: true };
        return { state: dialogReducer(state, dialogActions.close()), handled: true };
      };
      switch (ev.type) {
        case 'dialog.open':
        case 'open':
          if (isOpen()) return { handled: true };
          emit('onOpenChange', true);
          if (controlled) return { handled: true };
          return { state: dialogReducer(state, dialogActions.open()), handled: true };
        case 'dialog.close':
        case 'close':
          return close(ev.reason ?? 'api');
        case 'keydown': {
          if (String(ev.key ?? '') === 'Escape') return close('escape');
          return null;
        }
        case 'overlay.click': {
          if (p.dismissible === false) return { handled: true };
          return close('overlay');
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.open === undefined) return null;
        const next = dialogReducer(state, dialogActions.sync(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}

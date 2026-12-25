// A02 交互层 · Toast 无头交互控制器（关闭/受控 open；自动消失策略由宿主计时器调用 dismiss 实现）
import { initialToastState, toastActions, toastReducer } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createToastController(props = {}) {
  const initial = (p) => toastReducer(initialToastState, toastActions.sync(p.open === undefined ? true : Boolean(p.open)));
  return defineController(
    'toast',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const controlled = p.open !== undefined;
      const isOpen = () => (controlled ? Boolean(p.open) : state.open);
      const close = (reason) => {
        if (!isOpen()) return { handled: true };
        emit('onOpenChange', false);
        emit('onClose', { reason: reason ?? 'dismiss' });
        if (controlled) return { handled: true };
        return { state: toastReducer(state, toastActions.close()), handled: true };
      };
      switch (ev.type) {
        case 'toast.close':
        case 'dismiss':
        case 'close':
          return close(ev.reason ?? 'dismiss');
        case 'toast.open':
          if (isOpen()) return { handled: true };
          emit('onOpenChange', true);
          if (controlled) return { handled: true };
          return { state: toastReducer(state, toastActions.open()), handled: true };
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.open === undefined) return null;
        const next = toastReducer(state, toastActions.sync(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}

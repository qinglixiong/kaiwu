// A02 交互层 · Popover 无头交互控制器（非模态：open/toggle/close(escape/outside/trigger)）
// 受控字段：open（给出即受控，只回调不自行改源）；焦点进入/归还由 A08 统一浮层引擎接线。
import { popoverActions, popoverReducer, initialPopoverState } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createPopoverController(props = {}) {
  const initial = (p) => popoverReducer(initialPopoverState, popoverActions.sync(Boolean(p.open)));
  return defineController(
    'popover',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const controlled = p.open !== undefined;
      const isOpen = () => (controlled ? Boolean(p.open) : state.open);
      const set = (next, reason) => {
        if (next === isOpen()) return { handled: true };
        emit('onOpenChange', next, { reason });
        if (!next) emit('onClose', { reason });
        if (controlled) return { handled: true };
        return { state: popoverReducer(state, next ? popoverActions.open() : popoverActions.close()), handled: true };
      };
      switch (ev.type) {
        case 'popover.open':
        case 'open':
          return set(true, ev.reason ?? 'api');
        case 'popover.close':
        case 'close':
          return set(false, ev.reason ?? 'api');
        case 'popover.toggle':
        case 'toggle':
          return set(!isOpen(), ev.reason ?? 'trigger');
        case 'keydown':
          if (String(ev.key ?? '') === 'Escape' && isOpen() && p.dismissible !== false) return set(false, 'escape');
          return null;
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.open === undefined) return null;
        const next = popoverReducer(state, popoverActions.sync(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}

// A02 交互层 · Select 无头交互控制器（WAI-ARIA APG Combobox：展开/关闭/方向键高亮/Escape）
// 受控字段：open、value（给出即受控，只回调不自行改源）；未给出由 A03 select-state 维护。
import { selectActions, selectReducer, initialSelectState, moveSelectActive } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createSelectController(props = {}) {
  const initial = (p) => selectReducer(initialSelectState, selectActions.opened(Boolean(p.open)));
  return defineController(
    'select',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const controlledOpen = p.open !== undefined;
      const controlledValue = p.value !== undefined;
      const options = Array.isArray(p.options) ? p.options : [];
      const isOpen = () => (controlledOpen ? Boolean(p.open) : state.open);
      const setOpen = (open) => {
        if (open === isOpen()) return { handled: true };
        emit('onOpenChange', open);
        if (controlledOpen) return { handled: true };
        return { state: selectReducer(state, selectActions.opened(open)), handled: true };
      };
      const choose = (index) => {
        const opt = options[index];
        if (!opt || opt.disabled) return { handled: true };
        if (!controlledValue) emit('onChange', opt.value);
        else emit('onChange', opt.value);
        const closed = controlledOpen ? null : { state: selectReducer(state, selectActions.close()) };
        emit('onOpenChange', false);
        return closed ? { ...closed, handled: true } : { handled: true };
      };
      switch (ev.type) {
        case 'select.open':
        case 'open':
          return setOpen(true);
        case 'select.close':
        case 'close':
          return setOpen(false);
        case 'select.toggle':
        case 'toggle':
          return setOpen(!isOpen());
        case 'select.move': {
          if (!isOpen()) return setOpen(true);
          const next = moveSelectActive(options, state.activeIndex, ev.delta ?? 1);
          if (controlledOpen) return { handled: true };
          return { state: selectReducer(state, selectActions.active(next)), handled: true };
        }
        case 'select.select':
        case 'option.select': {
          const idx = ev.index !== undefined ? ev.index : options.findIndex((o) => String(o.value) === String(ev.value));
          return choose(idx);
        }
        case 'keydown': {
          const key = String(ev.key ?? '');
          if (key === 'Escape') return setOpen(false);
          if (key === 'ArrowDown' || key === 'ArrowUp') {
            if (!isOpen()) return setOpen(true);
            const next = moveSelectActive(options, state.activeIndex, key === 'ArrowDown' ? 1 : -1);
            if (controlledOpen) return { handled: true };
            return { state: selectReducer(state, selectActions.active(next)), handled: true };
          }
          if (key === 'Enter' || key === ' ') {
            if (!isOpen()) return setOpen(true);
            if (state.activeIndex >= 0) return choose(state.activeIndex);
            return { handled: true };
          }
          return null;
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        let next = state;
        if (p.open !== undefined) next = selectReducer(next, selectActions.opened(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}

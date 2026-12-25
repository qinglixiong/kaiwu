// A02 交互层 · Tooltip 无头交互控制器（APG Tooltip：hover/focus 显示、blur/pointerleave/Escape 隐藏）
// 受控字段：open（给出即受控，只回调不自行改源）；未给出由 A03 tooltip-state 维护。
import { initialTooltipState, tooltipActions, tooltipReducer } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createTooltipController(props = {}) {
  const initial = (p) => tooltipReducer(initialTooltipState, tooltipActions.sync(p.open === undefined ? true : Boolean(p.open)));
  return defineController(
    'tooltip',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const controlled = p.open !== undefined;
      const visible = () => (controlled ? Boolean(p.open) : state.visible);
      const set = (next) => {
        if (next === visible()) return { handled: true };
        emit('onOpenChange', next);
        if (controlled) return { handled: true };
        return { state: tooltipReducer(state, next ? tooltipActions.show() : tooltipActions.hide()), handled: true };
      };
      switch (ev.type) {
        case 'tooltip.open':
        case 'show':
        case 'pointerenter':
        case 'focus':
          return set(true);
        case 'tooltip.close':
        case 'hide':
        case 'pointerleave':
        case 'blur':
          return set(false);
        case 'keydown':
          if (String(ev.key ?? '') === 'Escape') return set(false);
          return null;
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.open === undefined) return null;
        const next = tooltipReducer(state, tooltipActions.sync(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}

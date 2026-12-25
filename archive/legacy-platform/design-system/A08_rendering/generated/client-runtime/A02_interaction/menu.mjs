// A02 交互层 · Menu 无头交互控制器（APG Menu Button：open/close + 高亮漫游 + 首字母跳转 + 选中）
// 受控字段：open（给出即受控，只回调不自行改源）；门户/定位/焦点由 A08 统一浮层引擎接线。
import { initialMenuState, menuActions, menuReducer } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

const enabledItemsOf = (items) => items.map((it, i) => (it && !it.separator && !it.disabled ? i : -1)).filter((i) => i >= 0);

function selectByIndex(ctx, idx) {
  const { items, emit, controlled, state } = ctx;
  const item = items[idx];
  if (!item || item.disabled || item.separator) return null;
  emit('onSelect', item.id);
  emit('onOpenChange', false);
  emit('onClose', { reason: 'select' });
  if (controlled) return { handled: true };
  return { state: menuReducer(state, menuActions.close()), handled: true };
}

function highlightStep(ctx, step) {
  const { state, enabled } = ctx;
  const at = enabled.indexOf(state.highlighted);
  const pos = at < 0 ? (step > 0 ? 0 : enabled.length - 1) : (at + step + enabled.length) % enabled.length;
  return { state: menuReducer(state, menuActions.highlight(enabled[pos])), handled: true };
}

function typeaheadIndex(items, state, key) {
  const buf = (state.typeahead + key.toLowerCase()).slice(-20);
  let hit = items.findIndex((it) => it && !it.disabled && !it.separator && String(it.label ?? it.id).toLowerCase().startsWith(buf));
  if (hit < 0) hit = items.findIndex((it) => it && !it.disabled && !it.separator && String(it.label ?? it.id).toLowerCase().startsWith(key.toLowerCase()));
  return hit >= 0 ? { hit, buf } : null;
}

function menuKeydown(ctx, ev) {
  const { state, p, items, enabled, openWith } = ctx;
  const k = ev.key;
  if (!state.open) return k === 'ArrowDown' || k === 'Enter' || k === ' ' ? openWith(true) : null;
  if (k === 'Escape') return p.dismissible === false ? { handled: true } : openWith(false);
  if (k === 'ArrowDown' || k === 'ArrowUp') return highlightStep(ctx, k === 'ArrowDown' ? 1 : -1);
  if (k === 'Home' || k === 'End') {
    const idx = k === 'Home' ? enabled[0] ?? -1 : enabled[enabled.length - 1] ?? -1;
    return { state: menuReducer(state, menuActions.highlight(idx)), handled: true };
  }
  if (k === 'Enter' || k === ' ') {
    if (state.highlighted < 0) return null;
    return selectByIndex(ctx, state.highlighted);
  }
  if (typeof k === 'string' && k.length === 1) {
    const found = typeaheadIndex(items, state, k);
    return found ? { state: menuReducer(state, menuActions.highlight(found.hit, found.buf)), handled: true } : null;
  }
  return null;
}

export function createMenuController(props = {}) {
  const initial = (p) => menuReducer(initialMenuState, menuActions.sync(Boolean(p.open)));
  return defineController(
    'menu',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (...args) => helpers.emit(...args);
      const items = Array.isArray(p.items) ? p.items : [];
      const enabled = enabledItemsOf(items);
      const controlled = p.open !== undefined;
      const openWith = (open, highlighted) => {
        if (open !== state.open) {
          emit('onOpenChange', open);
          if (!open) emit('onClose', { reason: ev?.reason ?? 'trigger' });
        }
        const nextHighlight = open ? (highlighted ?? enabled[0] ?? -1) : -1;
        if (controlled) return { handled: true, state: menuReducer(state, menuActions.highlight(nextHighlight)) };
        return { handled: true, state: menuReducer(state, open ? menuActions.open(nextHighlight) : menuActions.close()) };
      };
      const ctx = { state, p, items, enabled, controlled, emit, openWith };
      switch (ev.type) {
        case 'menu.open':
        case 'open':
          return state.open ? null : openWith(true);
        case 'menu.close':
        case 'close':
          return state.open ? openWith(false) : null;
        case 'menu.toggle':
        case 'toggle':
          return openWith(!state.open);
        case 'menu.highlight':
        case 'highlight': {
          if (!state.open || !enabled.length) return null;
          if (ev.index !== undefined) {
            const target = items[ev.index] && !items[ev.index].disabled && !items[ev.index].separator ? ev.index : state.highlighted;
            return { state: menuReducer(state, menuActions.highlight(target)), handled: true };
          }
          return highlightStep(ctx, ev.delta ?? 0);
        }
        case 'menu.select':
        case 'select': {
          const idx = ev.id !== undefined ? items.findIndex((it) => it && it.id === ev.id) : state.highlighted;
          return selectByIndex(ctx, idx);
        }
        case 'keydown':
          return menuKeydown(ctx, ev);
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.open === undefined) return null;
        const next = menuReducer(state, menuActions.sync(Boolean(p.open)));
        return next === state ? null : next;
      },
    },
  );
}

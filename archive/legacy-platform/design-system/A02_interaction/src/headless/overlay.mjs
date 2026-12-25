// A02 无头控制器 · 浮层族：dialog / sheet / menu / popover / tooltip / toast
// 层叠（z-index 栈）、焦点陷阱/归还、portal 挂载、进出场延迟与定位 → 宿主绑定（A08）负责，控制器只给可判定状态与原因。
import { defineController } from './core.mjs';

/* ── dialog：open 受控/非受控、dismissible、关闭原因、破坏性初始焦点提示 ────────── */
export function createDialogController(props = {}) {
  return defineController(
    'dialog',
    props,
    () => ({ open: Boolean(props.open ?? props.defaultOpen ?? false), lastReason: null }),
    (state, ev, p) => {
      switch (ev.type) {
        case 'open':
          if (state.open) return null;
          p.onOpenChange?.(true);
          return p.open !== undefined ? { handled: true } : { state: { ...state, open: true, lastReason: null } };
        case 'close': {
          const reason = ev.reason ?? 'program';
          if (!state.open) return null;
          if (reason === 'escape' && p.dismissible === false) return { handled: true };
          if (ev.top === false) return { handled: true };
          p.onOpenChange?.(false);
          p.onClose?.({ reason });
          return p.open !== undefined ? { state: { ...state, lastReason: reason }, handled: true } : { state: { ...state, open: false, lastReason: reason } };
        }
        case 'toggle': {
          if (state.open) {
            const reason = 'program';
            p.onOpenChange?.(false);
            p.onClose?.({ reason });
            return p.open !== undefined ? { state: { ...state, lastReason: reason }, handled: true } : { state: { ...state, open: false, lastReason: reason } };
          }
          if (p.open !== undefined) { p.onOpenChange?.(true); return { handled: true }; }
          p.onOpenChange?.(true);
          return { state: { ...state, open: true, lastReason: null } };
        }
        case 'keydown': {
          if (!state.open) return null;
          if (ev.key === 'Escape') {
            if (p.dismissible === false) return { handled: true };
            p.onOpenChange?.(false);
            p.onClose?.({ reason: 'escape' });
            return p.open !== undefined ? { state: { ...state, lastReason: 'escape' }, handled: true } : { state: { ...state, open: false, lastReason: 'escape' } };
          }
          return null;
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => (p.open !== undefined && Boolean(p.open) !== state.open ? { ...state, open: Boolean(p.open) } : null),
    },
  );
}
export function createSheetController(props = {}) {
  const ctrl = createDialogController({ ...props });
  return { ...ctrl, name: 'sheet' };
}

/* ── popover：open 受控/非受控 + close(reason=escape/outside/trigger) ─────────── */
export function createPopoverController(props = {}) {
  return defineController(
    'popover',
    props,
    () => ({ open: Boolean(props.open ?? props.defaultOpen ?? false) }),
    (state, ev, p) => {
      const set = (open) => {
        if (open === state.open) return { handled: true };
        p.onOpenChange?.(open);
        return p.open !== undefined ? { handled: true } : { state: { ...state, open } };
      };
      switch (ev.type) {
        case 'open': return set(true);
        case 'close': return set(false);
        case 'toggle': return set(!state.open);
        case 'keydown': return state.open && ev.key === 'Escape' ? set(false) : null;
        default: return null;
      }
    },
    { sync: (state, p) => (p.open !== undefined && Boolean(p.open) !== state.open ? { ...state, open: Boolean(p.open) } : null) },
  );
}

/* ── menu：open + 高亮项漫游 + 首字母跳转 + 选中（APG Menu Button） ─────────────── */
export function createMenuController(props = {}) {
  const itemsOf = (p) => p.items ?? [];
  return defineController(
    'menu',
    props,
    () => ({ open: Boolean(props.open ?? props.defaultOpen ?? false), highlighted: -1, typeahead: '' }),
    (state, ev, p) => {
      const items = itemsOf(p);
      const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
      const openWith = (open, hi) => {
        if (open !== state.open) p.onOpenChange?.(open);
        if (p.open !== undefined) return { handled: true, state: { ...state, highlighted: hi } };
        return { state: { ...state, open, highlighted: hi } };
      };
      switch (ev.type) {
        case 'open': return state.open ? null : openWith(true, enabled[0] ?? -1);
        case 'close':
          if (!state.open) return null;
          p.onOpenChange?.(false);
          if (ev.reason === 'escape' || ev.reason === 'select') p.onClose?.(ev.reason);
          return p.open !== undefined ? { handled: true, state: { ...state, open: false, highlighted: -1 } } : { state: { ...state, open: false, highlighted: -1 } };
        case 'toggle': return state.open ? openWith(false, -1) : openWith(true, enabled[0] ?? -1);
        case 'highlight': {
          if (!state.open || !enabled.length) return null;
          const at = enabled.indexOf(state.highlighted);
          const step = ev.delta ?? 0;
          const pos = at < 0 ? (step >= 0 ? 0 : enabled.length - 1) : (at + step + enabled.length) % enabled.length;
          return { state: { ...state, highlighted: ev.index !== undefined ? ev.index : enabled[pos] } };
        }
        case 'select': {
          const idx = ev.id !== undefined ? items.findIndex((it) => it.id === ev.id) : state.highlighted;
          const item = items[idx];
          if (!item || item.disabled) return null;
          p.onSelect?.(item.id);
          p.onOpenChange?.(false);
          return p.open !== undefined ? { handled: true, state: { ...state, open: false, highlighted: -1 } } : { state: { ...state, open: false, highlighted: -1 } };
        }
        case 'keydown': {
          const k = ev.key;
          if (!state.open) {
            if (k === 'ArrowDown' || k === 'Enter' || k === ' ') return openWith(true, enabled[0] ?? -1);
            return null;
          }
          if (k === 'Escape') { p.onOpenChange?.(false); return { state: { ...state, open: false, highlighted: -1 } }; }
          if (k === 'ArrowDown' || k === 'ArrowUp') {
            const at = enabled.indexOf(state.highlighted);
            const pos = at < 0 ? (k === 'ArrowDown' ? 0 : enabled.length - 1) : (at + (k === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
            return { state: { ...state, highlighted: enabled[pos] ?? -1 } };
          }
          if (k === 'Home') return { state: { ...state, highlighted: enabled[0] ?? -1 } };
          if (k === 'End') return { state: { ...state, highlighted: enabled[enabled.length - 1] ?? -1 } };
          if (k === 'Enter' || k === ' ') {
            if (state.highlighted < 0) return null;
            const item = items[state.highlighted];
            if (!item || item.disabled) return null;
            p.onSelect?.(item.id);
            p.onOpenChange?.(false);
            return { state: { ...state, open: false, highlighted: -1 } };
          }
          if (typeof k === 'string' && k.length === 1) {
            const buf = (state.typeahead + k.toLowerCase()).slice(-20);
            let hit = items.findIndex((it) => !it.disabled && String(it.label ?? it.id).toLowerCase().startsWith(buf));
            if (hit < 0) hit = items.findIndex((it) => !it.disabled && String(it.label ?? it.id).toLowerCase().startsWith(k.toLowerCase()));
            if (hit >= 0) return { state: { ...state, highlighted: hit, typeahead: hit === -2 ? buf : buf } };
          }
          return null;
        }
        default:
          return null;
      }
    },
    { sync: (state, p) => (p.open !== undefined && Boolean(p.open) !== state.open ? { ...state, open: Boolean(p.open) } : null) },
  );
}

/* ── tooltip：hover/focus 触发与 Esc 关闭；延迟时间由宿主按 delays 调度 ──────────── */
export function createTooltipController(props = {}) {
  return defineController(
    'tooltip',
    props,
    () => ({ open: Boolean(props.open ?? false), source: null }),
    (state, ev, p) => {
      const set = (open, source) => {
        if (open === state.open) return { handled: true };
        if (p.disabled || p.open !== undefined && open !== Boolean(p.open)) return { handled: true };
        p.onOpenChange?.(open);
        return p.open !== undefined ? { handled: true } : { state: { ...state, open, source } };
      };
      switch (ev.type) {
        case 'pointer.enter': return set(true, 'pointer');
        case 'pointer.leave': return set(false, null);
        case 'focus': return set(true, 'focus');
        case 'blur': return set(false, null);
        case 'dismiss': return set(false, null);
        case 'keydown': return state.open && ev.key === 'Escape' ? set(false, null) : null;
        default: return null;
      }
    },
    {
      sync: (state, p) => (p.open !== undefined && Boolean(p.open) !== state.open ? { ...state, open: Boolean(p.open) } : null),
    },
  );
}

/* ── toast：队列（max 上限、自动按 duration 标记待关，计时由宿主调度） ───────────── */
export function createToastController(props = {}) {
  let seq = 0;
  return defineController(
    'toast',
    props,
    () => ({ toasts: [] }),
    (state, ev, p) => {
      switch (ev.type) {
        case 'show': {
          const id = ev.id ?? `toast-${++seq}`;
          const item = { id, title: ev.title ?? '', description: ev.description ?? '', type: ev.type ?? 'info', duration: ev.duration ?? p.duration ?? 4000 };
          const max = p.max ?? 5;
          const merged = [...state.toasts.filter((t) => t.id !== id), item];
          const overflow = merged.slice(0, Math.max(0, merged.length - max));
          const toasts = merged.slice(-max);
          for (const dropped of overflow) p.onDismiss?.(dropped);
          return { state: { ...state, toasts } };
        }
        case 'dismiss': {
          const hit = state.toasts.find((t) => t.id === ev.id);
          if (!hit) return null;
          p.onDismiss?.(hit);
          return { state: { ...state, toasts: state.toasts.filter((t) => t.id !== ev.id) } };
        }
        case 'dismiss.all':
          return state.toasts.length ? { state: { ...state, toasts: [] } } : null;
        default:
          return null;
      }
    },
  );
}

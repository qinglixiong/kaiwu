// A02 无头控制器 · 表单族：input / checkbox / switch / select / codeview
import { defineController } from './core.mjs';

/* ── input：内部值、清除、密码显隐（受控 value 时不改源，只回调 onChange） ───────── */
export function createInputController(props = {}) {
  return defineController(
    'input',
    props,
    () => ({ value: props.value ?? props.defaultValue ?? '', revealed: false, focused: false }),
    (state, ev, p) => {
      switch (ev.type) {
        case 'input.change': {
          const v = ev.value ?? '';
          p.onChange?.(v);
          return p.value !== undefined ? { handled: true } : { state: { ...state, value: v } };
        }
        case 'input.clear': {
          p.onClear?.();
          if (p.value !== undefined) { p.onChange?.(''); return { handled: true }; }
          return { state: { ...state, value: '' } };
        }
        case 'reveal.change':
          return { state: { ...state, revealed: ev.revealed ?? !state.revealed } };
        case 'focus.change':
          return { state: { ...state, focused: Boolean(ev.focused) } };
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.value !== undefined && p.value !== state.value) return { ...state, value: p.value ?? '' };
        return null;
      },
    },
  );
}

/* ── checkbox / switch：checked 受控或非受控，toggle / checked.change ───────────── */
export function createToggleController(name, props = {}) {
  const field = 'checked';
  const initial = props.checked ?? props.defaultChecked ?? false;
  return defineController(
    name,
    props,
    () => ({ [field]: Boolean(initial) }),
    (state, ev, p) => {
      if (ev.type !== 'toggle' && ev.type !== 'checked.change') return null;
      const next = ev.type === 'toggle' ? !state.checked : Boolean(ev.checked);
      if (next === state.checked) return { handled: true };
      p.onCheckedChange?.(next);
      if (p.checked !== undefined) return { handled: true };
      return { state: { ...state, checked: next } };
    },
    {
      sync: (state, p) => (p.checked !== undefined && Boolean(p.checked) !== state.checked ? { ...state, checked: Boolean(p.checked) } : null),
    },
  );
}
export const createCheckboxController = (props = {}) => createToggleController('checkbox', props);
export const createSwitchController = (props = {}) => createToggleController('switch', props);

/* ── select：listbox 键盘漫游 + 选中 + 打字机定位（APG Combobox/Listbox 模式） ────── */
export function selectItemsOf(props) {
  return (props.items ?? []).map((it) => (typeof it === 'string' ? { label: it, value: it } : it));
}
function selectOpenWith(state, p, open, highlight) {
  if (open !== state.open) p.onOpenChange?.(open);
  return { state: { ...state, open, highlighted: highlight } };
}

function selectKeydownResult(state, ev, p, { items, enabled, cur }) {
  const openWith = (open, highlight) => selectOpenWith(state, p, open, highlight);
  const k = ev.key;
  if (!state.open && (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ')) {
    if (p.disabled) return null;
    return openWith(true, cur >= 0 ? cur : enabled[0] ?? -1);
  }
  if (k === 'Escape' && state.open) return openWith(false, -1);
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    const at = enabled.indexOf(state.highlighted);
    const step = k === 'ArrowDown' ? 1 : -1;
    const pos = at < 0 ? (step > 0 ? 0 : enabled.length - 1) : (at + step + enabled.length) % enabled.length;
    return { state: { ...state, highlighted: enabled[pos] ?? -1 } };
  }
  if (k === 'Home') return { state: { ...state, highlighted: enabled[0] ?? -1 } };
  if (k === 'End') return { state: { ...state, highlighted: enabled[enabled.length - 1] ?? -1 } };
  if (k === 'Enter' || k === ' ') return k === ' ' && !state.open ? null : (state.highlighted >= 0 ? { handled: true, state: selectCommit(state, state.highlighted, items, p) } : null);
  if (k === 'Tab') return state.open ? openWith(false, -1) : null;
  if (typeof k === 'string' && k.length === 1) {
    const key = k.toLowerCase();
    const buf = (state.typeahead + key).slice(-20);
    const hit = items.findIndex((it) => !it.disabled && String(it.label ?? it.value).toLowerCase().startsWith(buf));
    const fallback = hit >= 0 ? hit : items.findIndex((it) => !it.disabled && String(it.label ?? it.value).toLowerCase().startsWith(key));
    if (fallback >= 0) {
      if (p.onTypeahead) p.onTypeahead(buf);
      return { state: { ...state, highlighted: fallback, typeahead: fallback === hit ? buf : key } };
    }
    return { state: { ...state, typeahead: key } };
  }
  return null;
}

export function createSelectController(props = {}) {
  return defineController(
    'select',
    props,
    () => ({ value: props.value ?? props.defaultValue ?? '', open: Boolean(props.defaultOpen), highlighted: -1, typeahead: '', typeaheadAt: 0 }),
    (state, ev, p, { emit }) => {
      const items = selectItemsOf(p);
      const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
      const cur = items.findIndex((it) => it.value === state.value);
      const openWith = (open, highlight) => selectOpenWith(state, p, open, highlight);
      switch (ev.type) {
        case 'open':
          if (p.disabled || state.open) return null;
          return openWith(true, cur >= 0 ? cur : enabled[0] ?? -1);
        case 'close':
          if (!state.open) return null;
          if (ev.reason === 'escape' && p.disabled) return null;
          return openWith(false, -1);
        case 'toggle':
          return state.open ? openWith(false, -1) : state.open || p.disabled ? null : openWith(true, cur >= 0 ? cur : enabled[0] ?? -1);
        case 'highlight': {
          if (!state.open || !enabled.length) return null;
          const at = enabled.indexOf(state.highlighted);
          const pos = at < 0 ? 0 : (at + (ev.delta ?? 0) + enabled.length) % enabled.length;
          return { state: { ...state, highlighted: enabled[ev.index !== undefined ? ev.index : pos] ?? -1 } };
        }
        case 'select': {
          const idx = ev.value !== undefined ? items.findIndex((it) => it.value === ev.value) : state.highlighted;
          const item = items[idx];
          if (!item || item.disabled) return null;
          if (item.value !== state.value) p.onValueChange?.(item.value);
          if (p.value !== undefined) return { state: { ...state, open: false, highlighted: -1 }, handled: true };
          return { state: { ...state, value: item.value, open: false, highlighted: -1 } };
        }
        case 'keydown':
          return selectKeydownResult(state, ev, p, { items, enabled, cur });
        case 'typeahead.timeout':
          return state.typeahead ? { state: { ...state, typeahead: '' } } : null;
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.value !== undefined && p.value !== state.value) return { ...state, value: p.value ?? '' };
        if (p.open !== undefined && p.open !== state.open) return { ...state, open: Boolean(p.open) };
        return null;
      },
    },
  );
}
function selectCommit(state, idx, items, p) {
  const item = items[idx];
  if (!item || item.disabled) return { state };
  if (item.value !== state.value) p.onValueChange?.(item.value);
  if (p.value !== undefined) return { ...state, open: false, highlighted: -1 };
  return { ...state, value: item.value, open: false, highlighted: -1 };
}

/* ── codeview：复制到剪贴板的状态（真正写剪贴板由宿主绑定/调用方 onCopy 提供） ──── */
export function createCodeviewController(props = {}) {
  return defineController(
    'codeview',
    props,
    () => ({ copied: false }),
    (state, ev, p) => {
      if (ev.type === 'copy.request') {
        p.onCopy?.(p.code ?? '');
        return { state: { ...state, copied: true } };
      }
      if (ev.type === 'copy.reset') return state.copied ? { state: { ...state, copied: false } } : null;
      return null;
    },
  );
}

// A02 交互层 · Tabs 无头交互控制器（WAI-ARIA APG Tabs：漫游焦点 ArrowLeft/Right/Home/End + 选中）
// 受控字段：value（给出即受控，只回调不自行改源）；未给出由 A03 tabs-state 维护。
import { initialTabsState, tabsActions, tabsReducer, resolveTabsTarget } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createTabsController(props = {}) {
  const initial = (p) => initialTabsState(p.value !== undefined ? p.value : (p.tabs || []).find((t) => !t.disabled)?.id ?? null);
  return defineController(
    'tabs',
    props,
    initial,
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      const controlled = p.value !== undefined;
      const tabs = Array.isArray(p.tabs) ? p.tabs : [];
      const current = () => (controlled ? p.value : state.selectedId);
      const select = (id) => {
        const tab = tabs.find((t) => t.id === id);
        if (!tab || tab.disabled || id === current()) return { handled: true };
        emit('onChange', id);
        if (controlled) return { handled: true };
        return { state: tabsReducer(state, tabsActions.select(id)), handled: true };
      };
      switch (ev.type) {
        case 'tabs.select':
        case 'tab.select':
          return select(ev.id);
        case 'tabs.move':
        case 'keydown': {
          const key = ev.type === 'keydown' ? String(ev.key ?? '') : String(ev.dir ?? '');
          const map = { ArrowRight: 'next', ArrowLeft: 'prev', Home: 'first', End: 'last', next: 'next', prev: 'prev', first: 'first', last: 'last' };
          const dir = map[key];
          if (!dir) return null;
          const target = resolveTabsTarget(tabs, current(), dir);
          return target === null ? { handled: true } : select(target);
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.value === undefined) return null;
        const next = tabsReducer(state, tabsActions.sync(p.value));
        return next === state ? null : next;
      },
    },
  );
}

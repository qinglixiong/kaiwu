/**
 * tabs 的 Vue 宿主薄绑定：状态机复用 resolveActive / selectTab / togglePicker / moveFocus 纯函数。
 */
import { resolveActive, selectTab, togglePicker, moveFocus } from '../tabs.ts';
import type { TabsItem, TabsProps, TabsState } from '../tabs.ts';

export interface VueTabsApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onMounted?(fn: () => void): void;
  onUnmounted?(fn: () => void): void;
}

export type VueTabsProps = Omit<TabsProps, 'key'> & { tabsKey: string; onChange?: (value: string) => void; onReselect?: (key: string) => void };

const GRID_ICON = [['rect', { x: 2, y: 2, width: 4.5, height: 4.5, rx: 1 }], ['rect', { x: 9.5, y: 2, width: 4.5, height: 4.5, rx: 1 }], ['rect', { x: 2, y: 9.5, width: 4.5, height: 4.5, rx: 1 }], ['rect', { x: 9.5, y: 9.5, width: 4.5, height: 4.5, rx: 1 }]] as const;
const PREV_ICON = [['path', { d: 'M10 3.5 5.5 8 10 12.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;
const NEXT_ICON = [['path', { d: 'M6 3.5 10.5 8 6 12.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;

function svg(Vue: VueTabsApi, shapes: ReadonlyArray<readonly [string, Record<string, unknown>]>): unknown {
  return Vue.h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' }, shapes.map(([t, a]) => Vue.h(t, a, [])));
}

export function createVueTabsBinding(Vue: VueTabsApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueTabsBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueTabsBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuTabs',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const first = { ...(ctx?.attrs ?? {}), ...props } as unknown as VueTabsProps;
      if (typeof first.tabsKey !== 'string' || !first.tabsKey.trim()) throw new TypeError('Vue Tabs 需要非空 tabsKey');
      if (!Array.isArray(first.items) || first.items.length === 0) throw new TypeError('Tabs 至少需要一个页签项');
      const innerActive = resolveActive({ items: first.items, ...(first.value === undefined ? {} : { value: first.value }) });
      const stateRef: { value: TabsState } = Vue.shallowRef ? Vue.shallowRef({ active: innerActive, pickerOpen: false, focusIndex: Math.max(0, first.items.findIndex((i) => i.id === innerActive)) }) as { value: TabsState } : { value: { active: innerActive, pickerOpen: false, focusIndex: 0 } };
      const viewportRef: { value: { overflow: boolean; atStart: boolean; atEnd: boolean } } = Vue.shallowRef ? Vue.shallowRef({ overflow: false, atStart: true, atEnd: true }) as { value: { overflow: boolean; atStart: boolean; atEnd: boolean } } : { value: { overflow: false, atStart: true, atEnd: true } };
      let trackEl: { scrollWidth?: number; clientWidth?: number; scrollLeft?: number; scrollBy?: (o: unknown) => void; addEventListener?: (n: string, f: () => void) => void; removeEventListener?: (n: string, f: () => void) => void } | null = null;
      const syncViewport = (): void => {
        if (!trackEl) return;
        const scrollWidth = Number(trackEl.scrollWidth ?? 0), clientWidth = Number(trackEl.clientWidth ?? 0), scrollLeft = Number(trackEl.scrollLeft ?? 0);
        viewportRef.value = { overflow: scrollWidth > clientWidth + 2, atStart: scrollLeft <= 2, atEnd: scrollLeft + clientWidth >= scrollWidth - 2 };
      };
      const onDocKey = (e: KeyboardEvent): void => {
        if (e.key === 'Escape' && stateRef.value.pickerOpen) stateRef.value = togglePicker(stateRef.value, false);
      };
      if (typeof document !== 'undefined') {
        Vue.onMounted?.(() => {
          syncViewport();
          trackEl?.addEventListener?.('scroll', syncViewport);
          document.addEventListener('keydown', onDocKey);
        });
        Vue.onUnmounted?.(() => {
          trackEl?.removeEventListener?.('scroll', syncViewport);
          document.removeEventListener('keydown', onDocKey);
        });
      }
      const focusTab = (id: string): void => {
        if (typeof document === 'undefined') return;
        (document.querySelector(`[data-kw-tabs="${first.tabsKey}"] [data-kw-tabs-value="${id}"]`) as HTMLElement | null)?.focus();
      };
      return () => {
        const p = { ...(ctx?.attrs ?? {}), ...props } as unknown as VueTabsProps;
        const { tabsKey, items, value, ariaLabel = '标签页', level, inline, disablePicker, onChange, onReselect } = p;
        const noPicker = Boolean(disablePicker);
        const active = value !== undefined ? resolveActive({ items, value }) : resolveActive({ items, value: stateRef.value.active });
        const currentState: TabsState = { ...stateRef.value, active };
        const emitActive = (previous: string, next: TabsState): void => {
          stateRef.value = next;
          if (next.active !== previous && next.active) onChange?.(next.active);
        };
        const choose = (id: string, focus = false): void => {
          const item = items.find((it) => it.id === id);
          if (!item || item.disabled) return;
          const previous = currentState.active;
          if (id === previous) {
            if (noPicker) onReselect?.(tabsKey);
            else if (!inline) stateRef.value = togglePicker(currentState);
            return;
          }
          const next = selectTab(currentState, items, id);
          emitActive(previous, next);
          if (focus) focusTab(id);
        };
        const onKeyDown = (event: { key?: string; preventDefault?: () => void }): void => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
          event.preventDefault?.();
          const previous = currentState.active;
          const next = moveFocus(currentState, items, event.key);
          emitActive(previous, next);
          if (next.active) focusTab(next.active);
        };
        const vp = viewportRef.value;
        const className = ['kw-row', 'kw-tabs', level === 'secondary' ? 'is-secondary' : '', inline ? 'is-inline' : '', noPicker ? 'is-no-picker' : '', vp.overflow ? 'is-overflow' : '', vp.atStart ? 'at-start' : '', vp.atEnd ? 'at-end' : ''].filter(Boolean).join(' ');
        const kids: unknown[] = [];
        if (!noPicker) {
          kids.push(Vue.h('button', { key: 'grid', type: 'button', class: 'kw-tabs__trigger kw-tabs__grid', 'data-kw-tabs-grid': '', 'aria-label': `展开全部${ariaLabel}`, 'aria-haspopup': 'true', 'aria-expanded': currentState.pickerOpen, title: '展开全部', onClick: () => { stateRef.value = togglePicker(currentState); } }, [svg(Vue, GRID_ICON)]));
        }
        kids.push(Vue.h('div', {
          key: 'track', class: 'kw-tabs__track', role: 'tablist', 'aria-label': ariaLabel, 'data-kw-tabs-track': '',
          ref: (el: unknown) => { trackEl = el as typeof trackEl; }, onKeydown: onKeyDown,
        }, items.map((item: TabsItem) => {
          const selected = item.id === active;
          const ch: unknown[] = [Vue.h('span', { key: 'label', class: 'kw-tabs__label' }, item.label)];
          if (item.count !== undefined) ch.push(Vue.h('span', { key: 'count', class: 'kw-tabs__count' }, String(item.count)));
          return Vue.h('button', {
            key: item.id, type: 'button', class: 'kw-tabs__tab', role: 'tab', id: `${tabsKey}-tab-${item.id}`,
            'data-kw-tabs-value': item.id, 'data-kw-tabs-label': item.label, 'aria-selected': selected,
            'aria-controls': `${tabsKey}-panel-${item.id}`, tabindex: selected ? 0 : -1, disabled: Boolean(item.disabled),
            onClick: () => choose(item.id),
          }, ch);
        })));
        kids.push(Vue.h('button', { key: 'prev', type: 'button', class: 'kw-tabs__trigger kw-tabs__nav kw-tabs__nav--prev', 'data-kw-tabs-nav': '-1', 'aria-label': `向左滚动${ariaLabel}`, onClick: () => trackEl?.scrollBy?.({ left: -Math.max(160, Math.round(Number(trackEl.clientWidth ?? 0) * 0.75)), behavior: 'smooth' }) }, [svg(Vue, PREV_ICON)]));
        kids.push(Vue.h('button', { key: 'next', type: 'button', class: 'kw-tabs__trigger kw-tabs__nav kw-tabs__nav--next', 'data-kw-tabs-nav': '1', 'aria-label': `向右滚动${ariaLabel}`, onClick: () => trackEl?.scrollBy?.({ left: Math.max(160, Math.round(Number(trackEl.clientWidth ?? 0) * 0.75)), behavior: 'smooth' }) }, [svg(Vue, NEXT_ICON)]));
        if (!noPicker && currentState.pickerOpen) {
          kids.push(Vue.h('div', { key: 'popover', class: 'kw-tabs__popover', 'data-kw-tabs-popover': '' }, [
            Vue.h('div', { class: 'kw-tabs__popover-grid' }, items.map((item) => Vue.h('button', {
              key: item.id, type: 'button', class: 'kw-tabs__pick', 'data-kw-tabs-pick': item.id, 'aria-pressed': item.id === active,
              disabled: Boolean(item.disabled), onClick: () => choose(item.id),
            }, [Vue.h('span', {}, item.label), ...(item.count === undefined ? [] : [Vue.h('em', {}, String(item.count))])]))),
          ]));
        }
        return Vue.h('div', { class: className, 'data-kw-tabs': tabsKey }, kids);
      };
    },
  });
}

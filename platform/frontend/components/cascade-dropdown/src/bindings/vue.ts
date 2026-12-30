/**
 * cascade-dropdown 的 Vue 宿主薄绑定：三态开关严格复用 trigger-contract 纯函数，候选列由 Vue h() 渲染。
 */
import { initialTriggerState, decideTriggerClick, decideTriggerHover, decidePointerLeave, decideDismiss } from '../../../../primitives/trigger-contract/index.ts';
import type { TriggerState } from '../../../../primitives/trigger-contract/contract.d.ts';
import type { CascadeDropdownData, CascadeDropdownLevel } from '../dropdown.ts';

export interface CascadeDropdownOption { readonly id: string; readonly label: string; readonly disabled?: boolean }

export interface VueCascadeDropdownApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onMounted?(fn: () => void): void;
  onUnmounted?(fn: () => void): void;
}

export interface VueCascadeDropdownProps extends Omit<CascadeDropdownData, 'key'> {
  dropdownKey: string;
  level?: number;
  onSelect?: (level: number, value: string, key: string) => void;
  onBrowse?: (browse: readonly string[]) => void;
}

const CHEV = [['path', { d: 'M4.5 2.5 8 6l-3.5 3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;
const BACK = [['path', { d: 'M7.5 2.5 4 6l3.5 3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;
const CARET = [['path', { d: 'M2.5 4.5 6 8l3.5-3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;

function optionsAt(levels: readonly CascadeDropdownLevel[], data: CascadeDropdownData, currentPath: readonly string[], index: number): readonly CascadeDropdownOption[] {
  const lv = levels[index];
  if (!lv) return [];
  if (lv.transitions && index > 0) {
    const compound = currentPath.slice(0, index).join(':');
    if (lv.transitions[compound]) return lv.transitions[compound]!;
    const single = currentPath[index - 1];
    if (single !== undefined && lv.transitions[single]) return lv.transitions[single]!;
  }
  return lv.options;
}

function seedPath(data: CascadeDropdownData, level: number): string[] {
  const path = (data.browse.length ? data.browse : data.open).slice();
  while (path.length < level) path.push('');
  return path;
}

function nextPreviewPath(levels: readonly CascadeDropdownLevel[], data: CascadeDropdownData, current: readonly string[], levelIndex: number, value: string): string[] {
  const next = current.slice(0, levelIndex);
  next.push(value);
  for (let i = levelIndex + 1; i < levels.length; i += 1) {
    const opts = optionsAt(levels, data, next, i);
    next.push(opts.length ? opts[0]!.id : '');
  }
  return next;
}

export function createVueCascadeDropdownBinding(Vue: VueCascadeDropdownApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueCascadeDropdownBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueCascadeDropdownBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuCascadeDropdown',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const refOf = <T,>(init: T): { value: T } => (Vue.shallowRef ? Vue.shallowRef(init) as { value: T } : { value: init });
      const triggerRef = refOf<TriggerState>(initialTriggerState());
      const pathRef = refOf<string[]>([]);
      const drillRef = refOf(0);
      const narrowRef = refOf(false);
      const panelStyleRef = refOf<Record<string, unknown>>({});
      let domTrigger: { getBoundingClientRect?: () => { left: number; right: number; bottom: number }; focus?: () => void } | null = null;
      let rootEl: { contains?: (n: unknown) => boolean } | null = null;
      const timers: { hover: ReturnType<typeof setTimeout> | null; leave: ReturnType<typeof setTimeout> | null } = { hover: null, leave: null };
      const clearTimers = (): void => {
        if (timers.hover) { clearTimeout(timers.hover); timers.hover = null; }
        if (timers.leave) { clearTimeout(timers.leave); timers.leave = null; }
      };
      const currentProps = (): VueCascadeDropdownProps => ({ ...(ctx?.attrs ?? {}), ...props } as unknown as VueCascadeDropdownProps);
      const dataOf = (p: VueCascadeDropdownProps): CascadeDropdownData => ({ key: p.dropdownKey, ariaLabel: p.ariaLabel, levels: p.levels, browse: p.browse, open: p.open });
      const close = (): void => {
        clearTimers();
        triggerRef.value = decideDismiss(triggerRef.value).next;
        drillRef.value = 0;
        domTrigger?.focus?.();
      };
      const reposition = (): void => {
        if (typeof window === 'undefined') return;
        const rect = domTrigger?.getBoundingClientRect?.();
        if (!rect) return;
        const maxWidth = Math.max(220, window.innerWidth - 24);
        const width = Math.min(560, maxWidth);
        panelStyleRef.value = { position: 'fixed', top: Math.round(rect.bottom + 2), left: Math.round(Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))), maxWidth: Math.round(maxWidth) };
      };
      const openAt = (mode: 'hover' | 'pinned', level: number, data: CascadeDropdownData): void => {
        clearTimers();
        triggerRef.value = { mode, level };
        pathRef.value = seedPath(data, level);
        drillRef.value = 0;
        reposition();
      };
      const preview = (p: VueCascadeDropdownProps, data: CascadeDropdownData, levelIndex: number, value: string): void => {
        const next = nextPreviewPath(p.levels, data, pathRef.value, levelIndex, value);
        pathRef.value = next;
        p.onBrowse?.(next);
      };
      const onDocClick = (e: Event): void => { if (rootEl?.contains && e.target && rootEl.contains(e.target)) return; close(); };
      const onDocKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(); };
      if (typeof window !== 'undefined') {
        Vue.onMounted?.(() => {
          narrowRef.value = window.innerWidth <= 720;
          window.addEventListener('resize', () => { narrowRef.value = window.innerWidth <= 720; });
          document.addEventListener('click', onDocClick);
          document.addEventListener('keydown', onDocKey);
        });
        Vue.onUnmounted?.(() => clearTimers());
      }
      const handleTriggerClick = (p: VueCascadeDropdownProps, data: CascadeDropdownData): void => {
        const triggerLevel = typeof p.level === 'number' && p.level >= 0 && p.level < p.levels.length ? p.level : 0;
        const decision = decideTriggerClick(triggerRef.value, triggerLevel);
        if (decision.action === 'close') { close(); return; }
        if (decision.action === 'promote') { clearTimers(); triggerRef.value = decision.next; return; }
        openAt('pinned', triggerLevel, data);
      };
      const svg = (shapes: ReadonlyArray<readonly [string, Record<string, unknown>]>) => Vue.h('svg', { viewBox: '0 0 12 12', width: 10, height: 10, 'aria-hidden': 'true' }, shapes.map(([t, a]) => Vue.h(t, a, [])));
      return () => {
        const p = currentProps();
        if (typeof p.dropdownKey !== 'string' || !p.dropdownKey.trim()) throw new TypeError('CascadeDropdown 需要非空 key');
        if (!Array.isArray(p.levels) || p.levels.length === 0) throw new TypeError('CascadeDropdown 至少需要一级候选');
        const data = dataOf(p);
        const trigger = triggerRef.value;
        const path = pathRef.value.length ? pathRef.value : seedPath(data, trigger.level >= 0 ? trigger.level : 0);
        pathRef.value = path;
        const triggerLevel = typeof p.level === 'number' && Number.isInteger(p.level) && p.level >= 0 && p.level < p.levels.length ? p.level : 0;
        const narrow = narrowRef.value;
        const drill = drillRef.value;
        const isOpen = trigger.mode !== 'closed';
        const start = trigger.level >= 0 ? trigger.level : triggerLevel;
        const end = Math.min(p.levels.length, start + 3);
        const activeDrill = start + drill;

        const columns: unknown[] = [];
        for (let c = start; c < end; c += 1) {
          const lv = p.levels[c]!;
          const opts = optionsAt(p.levels, data, path, c);
          columns.push(Vue.h('div', { key: lv.id, class: `kw-cdrop__col${narrow && c === activeDrill ? ' is-drill-active' : ''}`, 'data-kw-cdrop-col': String(c), role: 'group', 'aria-label': lv.ariaLabel }, [
            Vue.h('div', { class: 'kw-cdrop__colhead' }, lv.ariaLabel),
            Vue.h('ul', { class: 'kw-cdrop__list', role: 'list' }, opts.map((option) => Vue.h('li', { key: option.id }, [
              Vue.h('button', {
                type: 'button',
                class: ['kw-cdrop__item', p.open[c] === option.id ? 'is-open' : '', p.open[c] !== option.id && path[c] === option.id ? 'is-preview' : ''].filter(Boolean).join(' '),
                'data-kw-cdrop-level': String(c), 'data-kw-cdrop-value': option.id, 'data-kw-cdrop-label': option.label,
                title: option.label, disabled: Boolean(option.disabled),
                onPointerenter: () => preview(p, data, c, option.id),
                onClick: () => {
                  if (option.disabled) return;
                  const maxColumn = Math.min(p.levels.length - 1, triggerLevel + 2);
                  if (narrowRef.value && c < p.levels.length - 1) {
                    if (c < maxColumn) drillRef.value = Math.min(Math.max(0, maxColumn - triggerLevel), drillRef.value + 1);
                    preview(p, data, c, option.id);
                    return;
                  }
                  p.onSelect?.(c, option.id, p.dropdownKey);
                  close();
                },
              }, [Vue.h('span', { class: 'kw-cdrop__chev' }, [c < end - 1 ? svg(CHEV) : null]), Vue.h('span', { class: 'kw-cdrop__text' }, option.label)]),
            ]))),
          ]));
        }
        const crumbs: string[] = [];
        for (let k = start; k < path.length && k < end; k += 1) {
          if (!path[k]) continue;
          const found = optionsAt(p.levels, data, path, k).find((o) => o.id === path[k]);
          if (found) crumbs.push(found.label);
        }
        return Vue.h('span', { class: 'kw-cdrop-anchor', 'data-kw-cdrop-host': '', ref: (el: unknown) => { rootEl = el as typeof rootEl; } }, [
          Vue.h('button', {
            ref: (el: unknown) => { domTrigger = el as typeof domTrigger; },
            type: 'button', class: 'kw-cdrop__trigger', 'data-kw-cdrop-trigger': p.dropdownKey, 'data-kw-cdrop-level': String(triggerLevel),
            'aria-label': p.ariaLabel, 'aria-expanded': isOpen, 'aria-haspopup': 'true', 'aria-controls': `${p.dropdownKey}-panel`,
            onClick: () => handleTriggerClick(p, data),
          }, [svg(CARET)]),
          Vue.h('div', { class: 'kw-cdrop', id: `${p.dropdownKey}-panel`, 'data-kw-cdrop': p.dropdownKey, 'data-kw-cdrop-mode': isOpen ? trigger.mode : undefined, hidden: !isOpen, style: panelStyleRef.value }, [
            Vue.h('div', { class: 'kw-cdrop__bar', 'data-kw-cdrop-bar': '', hidden: !narrow }, [
              Vue.h('button', { type: 'button', class: 'kw-cdrop__back', 'data-kw-cdrop-back': '', hidden: drill <= 0, onClick: () => { drillRef.value = Math.max(0, drillRef.value - 1); } }, [svg(BACK), Vue.h('span', {}, '返回')]),
              Vue.h('span', { class: 'kw-cdrop__crumb', 'data-kw-cdrop-crumb': '' }, crumbs.join(' / ')),
            ]),
            Vue.h('div', { class: 'kw-cdrop__cols', 'data-kw-cdrop-cols': '' }, columns),
          ]),
        ]);
      };
    },
  });
}

/**
 * tabs 的 React 宿主绑定：注入 React API，不 import React，不打包框架。
 * 状态机复用 resolveActive / selectTab / togglePicker / moveFocus 纯函数；渲染直接用 React 元素，
 * 不消费字符串 HTML，也不依赖页面级 runtime.ts 的全局委托。
 */
import { resolveActive, selectTab, togglePicker, moveFocus } from '../tabs.ts';
import type { TabsItem, TabsProps, TabsState } from '../tabs.ts';

export interface ReactTabsApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}

export type ReactTabsProps = Omit<TabsProps, 'key'> & {
  tabsKey: string;
  onChange?: (value: string) => void;
  onReselect?: (key: string) => void;
};

const GRID_ICON = [
  ['rect', { x: 2, y: 2, width: 4.5, height: 4.5, rx: 1 }],
  ['rect', { x: 9.5, y: 2, width: 4.5, height: 4.5, rx: 1 }],
  ['rect', { x: 2, y: 9.5, width: 4.5, height: 4.5, rx: 1 }],
  ['rect', { x: 9.5, y: 9.5, width: 4.5, height: 4.5, rx: 1 }],
] as const;

const PREV_ICON = [['path', { d: 'M10 3.5 5.5 8 10 12.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;
const NEXT_ICON = [['path', { d: 'M6 3.5 10.5 8 6 12.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;

function icon(React: ReactTabsApi, shapes: ReadonlyArray<readonly [string, Record<string, unknown>]>): unknown {
  return React.createElement(
    'svg',
    { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' },
    ...shapes.map(([tag, attrs]) => React.createElement(tag, attrs)),
  );
}

function validateProps(props: ReactTabsProps): void {
  if (!props || typeof props.tabsKey !== 'string' || !props.tabsKey.trim()) throw new TypeError('React Tabs 需要非空 tabsKey');
  if (!Array.isArray(props.items) || props.items.length === 0) throw new TypeError('Tabs 至少需要一个页签项');
}

/** 创建注入 React 运行时的 Tabs 组件；受控 value 时只通过 onChange 通知父组件，非受控时内部维护状态。 */
export function createReactTabsBinding(React: ReactTabsApi): (props: ReactTabsProps) => unknown {
  if (!React || typeof React.createElement !== 'function') throw new TypeError('createReactTabsBinding 需要注入 React.createElement');
  if (typeof React.useRef !== 'function' || typeof React.useState !== 'function') throw new TypeError('createReactTabsBinding 需要 React.useRef 与 React.useState');
  const useRef = React.useRef.bind(React);
  const useState = React.useState.bind(React);
  const useEffect = React.useEffect?.bind(React);

  return function ReactTabs(props: ReactTabsProps): unknown {
    validateProps(props);
    const { tabsKey, items, value, ariaLabel, level, inline, disablePicker, onChange, onReselect } = props;
    const noPicker = Boolean(disablePicker);
    const stateRef = useRef(null) as { current: TabsState | null };
    if (stateRef.current === null) {
      const active = resolveActive({ items, ...(value === undefined ? {} : { value }) });
      stateRef.current = { active, pickerOpen: false, focusIndex: Math.max(0, items.findIndex((item) => item.id === active)) };
    }
    const internal = stateRef.current;
    const active = value !== undefined ? resolveActive({ items, value }) : resolveActive({ items, value: internal.active });
    const currentState: TabsState = { ...internal, active };
    const rootRef = useRef(null) as { current: { querySelector?: (selector: string) => unknown; querySelectorAll?: (selector: string) => ArrayLike<unknown>; classList?: { toggle: (name: string, on: boolean) => void } } | null };
    const trackRef = useRef(null) as { current: { scrollWidth?: number; clientWidth?: number; scrollLeft?: number; scrollBy?: (options: { left: number; behavior: string }) => void; querySelector?: (selector: string) => unknown } | null };
    const [viewport, setViewport] = useState({ overflow: false, atStart: true, atEnd: true }) as [ { overflow: boolean; atStart: boolean; atEnd: boolean }, (next: { overflow: boolean; atStart: boolean; atEnd: boolean } | ((prev: { overflow: boolean; atStart: boolean; atEnd: boolean }) => { overflow: boolean; atStart: boolean; atEnd: boolean })) => void ];
    const [, setTick] = useState(0) as [number, (next: number | ((prev: number) => number)) => void];
    const rerender = (): void => setTick((n) => n + 1);

    const syncViewport = (): void => {
      const track = trackRef.current;
      if (!track) return;
      const scrollWidth = Number(track.scrollWidth ?? 0);
      const clientWidth = Number(track.clientWidth ?? 0);
      const scrollLeft = Number(track.scrollLeft ?? 0);
      const next = {
        overflow: scrollWidth > clientWidth + 2,
        atStart: scrollLeft <= 2,
        atEnd: scrollLeft + clientWidth >= scrollWidth - 2,
      };
      setViewport((prev) => (prev.overflow === next.overflow && prev.atStart === next.atStart && prev.atEnd === next.atEnd ? prev : next));
    };

    if (useEffect) {
      useEffect(() => {
        syncViewport();
        const track = trackRef.current;
        const root = rootRef.current;
        const onScroll = (): void => syncViewport();
        const onKeyDown = (event: { key?: string }): void => {
          if (event.key === 'Escape' && currentState.pickerOpen) {
            stateRef.current = togglePicker(stateRef.current ?? currentState, false);
            rerender();
          }
        };
        track?.querySelector?.('[data-kw-tabs-track]');
        const trackEl = rootRef.current?.querySelector?.('[data-kw-tabs-track]') as { addEventListener?: (name: string, fn: () => void, options?: unknown) => void; removeEventListener?: (name: string, fn: () => void) => void } | null;
        trackEl?.addEventListener?.('scroll', onScroll, { passive: true });
        const onResize = (): void => syncViewport();
        const observer = typeof ResizeObserver !== 'undefined' && trackEl ? new ResizeObserver(onResize) : null;
        if (observer && trackEl) observer.observe(trackEl as unknown as Element);
        const docKey = (e: KeyboardEvent): void => onKeyDown(e);
        document.addEventListener('keydown', docKey);
        void track; void root;
        return () => {
          trackEl?.removeEventListener?.('scroll', onScroll);
          observer?.disconnect();
          document.removeEventListener('keydown', docKey);
        };
      }, []);
    }

    const emitActive = (previous: string, nextState: TabsState): void => {
      stateRef.current = nextState;
      if (value === undefined || nextState.pickerOpen !== currentState.pickerOpen) rerender();
      if (nextState.active !== previous && nextState.active) onChange?.(nextState.active);
    };

    const focusTab = (id: string): void => {
      if (typeof document === 'undefined') return;
      const selector = `[data-kw-tabs="${tabsKey}"] [data-kw-tabs-value="${id}"]`;
      const node = document.querySelector(selector) as HTMLElement | null;
      node?.focus();
    };

    const choose = (id: string, focus = false): void => {
      const item = items.find((candidate) => candidate.id === id);
      if (!item || item.disabled) return;
      const previous = currentState.active;
      if (id === previous) {
        if (noPicker) {
          onReselect?.(tabsKey);
        } else if (!inline) {
          const next = togglePicker(currentState);
          stateRef.current = next;
          rerender();
        }
        return;
      }
      const next = selectTab(currentState, items, id);
      emitActive(previous, next);
      if (focus) focusTab(id);
    };

    const onKeyDown = (event: { key?: string; preventDefault?: () => void }): void => {
      const key = event.key;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
      event.preventDefault?.();
      const previous = currentState.active;
      const next = moveFocus(currentState, items, key);
      emitActive(previous, next);
      if (next.active) focusTab(next.active);
    };

    const scrollTrack = (direction: number): void => {
      const track = trackRef.current as { scrollBy?: (options: { left: number; behavior: string }) => void; clientWidth?: number } | null;
      track?.scrollBy?.({ left: direction * Math.max(160, Math.round(Number(track.clientWidth ?? 0) * 0.75)), behavior: 'smooth' });
    };

    const className = ['kw-row', 'kw-tabs', level === 'secondary' ? 'is-secondary' : '', inline ? 'is-inline' : '', noPicker ? 'is-no-picker' : '', viewport.overflow ? 'is-overflow' : '', viewport.atStart ? 'at-start' : '', viewport.atEnd ? 'at-end' : ''].filter(Boolean).join(' ');
    const tabs = items.map((item) => {
      const selected = item.id === active;
      const children: unknown[] = [React.createElement('span', { key: 'label', className: 'kw-tabs__label' }, item.label)];
      if (item.count !== undefined) children.push(React.createElement('span', { key: 'count', className: 'kw-tabs__count' }, String(item.count)));
      return React.createElement(
        'button',
        {
          type: 'button',
          className: 'kw-tabs__tab',
          role: 'tab',
          id: `${tabsKey}-tab-${item.id}`,
          'data-kw-tabs-value': item.id,
          'data-kw-tabs-label': item.label,
          ...(item.count === undefined ? {} : { 'data-kw-tabs-count': String(item.count) }),
          'aria-selected': selected,
          'aria-controls': `${tabsKey}-panel-${item.id}`,
          tabIndex: selected ? 0 : -1,
          disabled: Boolean(item.disabled),
          onClick: () => choose(item.id),
        },
        ...children,
      );
    });

    const children: unknown[] = [];
    if (!noPicker) {
      children.push(React.createElement(
        'button',
        {
          key: 'grid',
          type: 'button',
          className: 'kw-tabs__trigger kw-tabs__grid',
          'data-kw-tabs-grid': '',
          'aria-label': `展开全部${ariaLabel}`,
          'aria-haspopup': 'true',
          'aria-expanded': Boolean(currentState.pickerOpen),
          title: '展开全部',
          onClick: () => {
            const next = togglePicker(currentState);
            stateRef.current = next;
            rerender();
          },
        },
        icon(React, GRID_ICON),
      ));
    }
    children.push(React.createElement(
      'div',
      {
        key: 'track',
        className: 'kw-tabs__track',
        role: 'tablist',
        'aria-label': ariaLabel,
        'data-kw-tabs-track': '',
        ref: trackRef,
        onKeyDown,
      },
      ...tabs,
    ));
    children.push(React.createElement(
      'button',
      { key: 'prev', type: 'button', className: 'kw-tabs__trigger kw-tabs__nav kw-tabs__nav--prev', 'data-kw-tabs-nav': '-1', 'aria-label': `向左滚动${ariaLabel}`, title: '向左', onClick: () => scrollTrack(-1) },
      icon(React, PREV_ICON),
    ));
    children.push(React.createElement(
      'button',
      { key: 'next', type: 'button', className: 'kw-tabs__trigger kw-tabs__nav kw-tabs__nav--next', 'data-kw-tabs-nav': '1', 'aria-label': `向右滚动${ariaLabel}`, title: '向右', onClick: () => scrollTrack(1) },
      icon(React, NEXT_ICON),
    ));
    if (!noPicker && currentState.pickerOpen) {
      const picks = items.map((item) => {
        const selected = item.id === active;
        return React.createElement(
          'button',
          {
            key: item.id,
            type: 'button',
            className: 'kw-tabs__pick',
            'data-kw-tabs-pick': item.id,
            'aria-pressed': selected,
            disabled: Boolean(item.disabled),
            onClick: () => choose(item.id),
          },
          React.createElement('span', null, item.label),
          item.count === undefined ? null : React.createElement('em', null, String(item.count)),
        );
      });
      children.push(React.createElement(
        'div',
        { key: 'popover', className: 'kw-tabs__popover', 'data-kw-tabs-popover': '' },
        React.createElement('div', { className: 'kw-tabs__popover-grid' }, ...picks),
      ));
    }

    return React.createElement(
      'div',
      { className, 'data-kw-tabs': tabsKey, ref: rootRef },
      ...children,
    );
  };
}
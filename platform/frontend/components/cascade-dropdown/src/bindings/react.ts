/**
 * cascade-dropdown 的 React 宿主绑定：注入 React API，不 import React，不打包框架。
 * 三态开关严格复用 trigger-contract 的纯函数；候选列直接由 React 渲染，不再依赖页面级全局委托运行时。
 */
import { initialTriggerState, decideTriggerClick, decideTriggerHover, decidePointerLeave, decideDismiss } from '../../../../primitives/trigger-contract/index.ts';
import type { TriggerState } from '../../../../primitives/trigger-contract/contract.d.ts';
import type { CascadeDropdownData, CascadeDropdownLevel } from '../dropdown.ts';

export interface CascadeDropdownOption {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface ReactCascadeDropdownApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}

export interface ReactCascadeDropdownProps extends Omit<CascadeDropdownData, 'key'> {
  /** React 中 `key` 是保留属性，组件用 dropdownKey 作为稳定标识（对应数据里的 key）。 */
  dropdownKey: string;
  /** 触发器所在层级；缺省 0（从第一级开始展开）。 */
  level?: number;
  /** 确认候选项（桌面点击任一级 / 小屏点击末级）。 */
  onSelect?: (level: number, value: string, key: string) => void;
  /** 悬停预览时同步浏览路径（可选）。 */
  onBrowse?: (browse: readonly string[]) => void;
}

const CHEV = [['path', { d: 'M4.5 2.5 8 6l-3.5 3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;
const BACK = [['path', { d: 'M7.5 2.5 4 6l3.5 3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;
const CARET = [['path', { d: 'M2.5 4.5 6 8l3.5-3.5', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }]] as const;

function svg(React: ReactCascadeDropdownApi, className: string | undefined, width: number, height: number, viewBox: string, shapes: ReadonlyArray<readonly [string, Record<string, unknown>]>): unknown {
  return React.createElement(
    'svg',
    { ...(className ? { className } : {}), viewBox, width, height, 'aria-hidden': 'true' },
    ...shapes.map(([tag, attrs]) => React.createElement(tag, attrs)),
  );
}

function optionsAt(levels: readonly CascadeDropdownLevel[], data: CascadeDropdownData, currentPath: readonly string[], index: number): readonly CascadeDropdownOption[] {
  const level = levels[index];
  if (!level) return [];
  if (level.transitions && index > 0) {
    const compound = currentPath.slice(0, index).join(':');
    if (level.transitions[compound]) return level.transitions[compound];
    const single = currentPath[index - 1];
    if (single !== undefined && level.transitions[single]) return level.transitions[single];
  }
  return level.options;
}

function seedPath(data: CascadeDropdownData, level: number): string[] {
  const seed = (data.browse.length ? data.browse : data.open).slice();
  const path = seed.slice();
  while (path.length < level) path.push('');
  return path;
}

function nextPreviewPath(levels: readonly CascadeDropdownLevel[], data: CascadeDropdownData, current: readonly string[], levelIndex: number, value: string): string[] {
  const next = current.slice(0, levelIndex);
  next.push(value);
  for (let i = levelIndex + 1; i < levels.length; i += 1) {
    const options = optionsAt(levels, data, next, i);
    next.push(options.length ? options[0]!.id : '');
  }
  return next;
}

/** 创建注入 React 运行时的级联下拉组件：触发器与浮层一体渲染，状态机复用平台 trigger-contract。 */
export function createReactCascadeDropdownBinding(React: ReactCascadeDropdownApi): (props: ReactCascadeDropdownProps) => unknown {
  if (!React || typeof React.createElement !== 'function') throw new TypeError('createReactCascadeDropdownBinding 需要注入 React.createElement');
  if (typeof React.useRef !== 'function' || typeof React.useState !== 'function') throw new TypeError('createReactCascadeDropdownBinding 需要 React.useRef 与 React.useState');
  const useRef = React.useRef.bind(React);
  const useState = React.useState.bind(React);
  const useEffect = React.useEffect?.bind(React);

  return function ReactCascadeDropdown(props: ReactCascadeDropdownProps): unknown {
    const { dropdownKey, ariaLabel, levels, browse: browsePath, open: openPath, onSelect, onBrowse, level } = props;
    if (typeof dropdownKey !== 'string' || !dropdownKey.trim()) throw new TypeError('CascadeDropdown 需要非空 key');
    if (!Array.isArray(levels) || levels.length === 0) throw new TypeError('CascadeDropdown 至少需要一级候选');
    const triggerLevel = typeof level === 'number' && Number.isInteger(level) && level >= 0 && level < levels.length ? level : 0;
    const data: CascadeDropdownData = { key: dropdownKey, ariaLabel, levels, browse: browsePath, open: openPath };

    const [trigger, setTrigger] = useState<TriggerState>(initialTriggerState()) as [TriggerState, (next: TriggerState | ((prev: TriggerState) => TriggerState)) => void];
    const stateRef = useRef(null) as { current: TriggerState | null };
    if (stateRef.current === null) stateRef.current = trigger;
    const [path, setPath] = useState<string[]>(() => seedPath(data, triggerLevel)) as [string[], (next: string[] | ((prev: string[]) => string[])) => void];
    const pathRef = useRef(null) as { current: string[] | null };
    if (pathRef.current === null) pathRef.current = path;
    const [drill, setDrill] = useState(0) as [number, (next: number | ((prev: number) => number)) => void];
    const [narrow, setNarrow] = useState(false) as [boolean, (next: boolean) => void];
    const [panelStyle, setPanelStyle] = useState<Record<string, unknown>>({}) as [Record<string, unknown>, (next: Record<string, unknown> | ((prev: Record<string, unknown>) => Record<string, unknown>)) => void];
    const triggerRef = useRef(null) as { current: { getBoundingClientRect?: () => { left: number; right: number; bottom: number }; focus?: () => void } | null };
    const rootRef = useRef(null) as { current: { contains?: (node: unknown) => boolean } | null };
    const timersRef = useRef(null) as { current: { hover?: ReturnType<typeof setTimeout> | null; leave?: ReturnType<typeof setTimeout> | null } | null };
    if (timersRef.current === null) timersRef.current = { hover: null, leave: null };
    const timers = timersRef.current;

    const clearTimers = (): void => {
      if (timers.hover) { clearTimeout(timers.hover); timers.hover = null; }
      if (timers.leave) { clearTimeout(timers.leave); timers.leave = null; }
    };
    const applyTrigger = (next: TriggerState): void => {
      stateRef.current = next;
      setTrigger(next);
    };
    const close = (): void => {
      clearTimers();
      const next = decideDismiss(stateRef.current ?? initialTriggerState()).next;
      applyTrigger(next);
      setDrill(0);
      const node = triggerRef.current;
      if (node && typeof node.focus === 'function') node.focus();
    };
    const reposition = (): void => {
      if (typeof window === 'undefined') return;
      const rect = triggerRef.current?.getBoundingClientRect?.();
      if (!rect) return;
      const maxWidth = Math.max(220, window.innerWidth - 24);
      const width = Math.min(560, maxWidth);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      setPanelStyle({ position: 'fixed', top: Math.round(rect.bottom + 2), left: Math.round(left), maxWidth: Math.round(maxWidth) });
    };
    const openAt = (mode: 'hover' | 'pinned', nextTriggerLevel: number): void => {
      clearTimers();
      applyTrigger({ mode, level: nextTriggerLevel });
      const seeded = seedPath(data, nextTriggerLevel);
      pathRef.current = seeded;
      setPath(seeded);
      setDrill(0);
      reposition();
    };
    const preview = (levelIndex: number, value: string): void => {
      const next = nextPreviewPath(levels, data, pathRef.current ?? path, levelIndex, value);
      pathRef.current = next;
      setPath(next);
      onBrowse?.(next);
    };

    if (useEffect) {
      useEffect(() => {
        const onResize = (): void => {
          setNarrow(typeof window !== 'undefined' && window.innerWidth <= 720);
          if ((stateRef.current ?? initialTriggerState()).mode !== 'closed') {
            reposition();
            setPanelStyle((prev) => ({ ...prev }));
          }
        };
        onResize();
        window.addEventListener('resize', onResize);
        return () => { window.removeEventListener('resize', onResize); clearTimers(); };
      }, []);
      useEffect(() => {
        if (trigger.mode === 'closed') return undefined;
        const onDocClick = (event: { target?: unknown }): void => {
          const target = event.target as Node | null;
          if (target && rootRef.current?.contains?.(target)) return;
          close();
        };
        const onDocKey = (event: { key?: string }): void => {
          if (event.key === 'Escape') close();
        };
        document.addEventListener('click', onDocClick);
        document.addEventListener('keydown', onDocKey);
        return () => {
          document.removeEventListener('click', onDocClick);
          document.removeEventListener('keydown', onDocKey);
        };
      }, [trigger.mode]);
    }

    const handleTriggerClick = (): void => {
      const decision = decideTriggerClick(stateRef.current ?? initialTriggerState(), triggerLevel);
      if (decision.action === 'close') { close(); return; }
      if (decision.action === 'promote') {
        clearTimers();
        applyTrigger(decision.next);
        return;
      }
      openAt('pinned', triggerLevel);
    };
    const handlePointerEnter = (): void => {
      if (timers.leave) { clearTimeout(timers.leave); timers.leave = null; }
      if ((stateRef.current ?? initialTriggerState()).mode !== 'closed') return;
      clearTimers();
      timers.hover = setTimeout(() => {
        const decision = decideTriggerHover(stateRef.current ?? initialTriggerState(), triggerLevel);
        if (decision.action === 'open') openAt('hover', triggerLevel);
      }, 180);
    };
    const handlePointerLeave = (): void => {
      if (timers.hover) { clearTimeout(timers.hover); timers.hover = null; }
      if ((stateRef.current ?? initialTriggerState()).mode !== 'hover') return;
      timers.leave = setTimeout(() => {
        const decision = decidePointerLeave(stateRef.current ?? initialTriggerState());
        if (decision.action === 'close') close();
      }, 420);
    };
    const handleItemClick = (levelIndex: number, option: CascadeDropdownOption): void => {
      if (option.disabled) return;
      const maxColumn = Math.min(levels.length - 1, triggerLevel + 2);
      if (narrow && levelIndex < levels.length - 1) {
        const maxDrill = Math.max(0, maxColumn - triggerLevel);
        if (levelIndex < maxColumn) setDrill((d) => Math.min(maxDrill, d + 1));
        preview(levelIndex, option.id);
        return;
      }
      onSelect?.(levelIndex, option.id, dropdownKey);
      close();
    };

    const isOpen = trigger.mode !== 'closed';
    const start = trigger.level >= 0 ? trigger.level : triggerLevel;
    const end = Math.min(levels.length, start + 3);
    const activeDrill = start + drill;

    const columns: unknown[] = [];
    for (let c = start; c < end; c += 1) {
      const lv = levels[c]!;
      const opts = optionsAt(levels, data, path, c);
      const items = opts.map((option) => {
        const isOpen = openPath[c] === option.id;
        const isPreview = !isOpen && path[c] === option.id;
        const className = ['kw-cdrop__item', isOpen ? 'is-open' : '', isPreview ? 'is-preview' : ''].filter(Boolean).join(' ');
        return React.createElement(
          'li',
          { key: option.id },
          React.createElement(
            'button',
            {
              type: 'button',
              className,
              'data-kw-cdrop-level': String(c),
              'data-kw-cdrop-value': option.id,
              'data-kw-cdrop-label': option.label,
              title: option.label,
              'aria-current': isOpen ? 'true' : undefined,
              'aria-expanded': c < end - 1 ? path[c] === option.id : undefined,
              disabled: Boolean(option.disabled),
              onPointerEnter: () => preview(c, option.id),
              onClick: () => handleItemClick(c, option),
            },
            React.createElement('span', { className: 'kw-cdrop__chev' }, c < end - 1 ? svg(React, undefined, 10, 10, '0 0 12 12', CHEV) : null),
            React.createElement('span', { className: 'kw-cdrop__text' }, option.label),
          ),
        );
      });
      columns.push(React.createElement(
        'div',
        {
          key: lv.id,
          className: `kw-cdrop__col${narrow && c === activeDrill ? ' is-drill-active' : ''}`,
          'data-kw-cdrop-col': String(c),
          role: 'group',
          'aria-label': lv.ariaLabel,
        },
        React.createElement('div', { className: 'kw-cdrop__colhead' }, lv.ariaLabel),
        React.createElement('ul', { className: 'kw-cdrop__list', role: 'list' }, ...items),
      ));
    }

    const crumbs: string[] = [];
    for (let k = start; k < path.length && k < end; k += 1) {
      const id = path[k];
      if (!id) continue;
      const found = optionsAt(levels, data, path, k).find((option) => option.id === id);
      if (found) crumbs.push(found.label);
    }

    const panel = React.createElement(
      'div',
      {
        className: 'kw-cdrop',
        id: `${dropdownKey}-panel`,
        'data-kw-cdrop': dropdownKey,
        'data-kw-cdrop-mode': isOpen ? trigger.mode : undefined,
        'data-kw-cdrop-start': String(start),
        'data-kw-cdrop-drill': String(drill),
        hidden: !isOpen,
        style: panelStyle,
      },
      React.createElement(
        'div',
        { className: 'kw-cdrop__bar', 'data-kw-cdrop-bar': '', hidden: !narrow },
        React.createElement(
          'button',
          { type: 'button', className: 'kw-cdrop__back', 'data-kw-cdrop-back': '', 'aria-label': '返回上一级', hidden: drill <= 0, onClick: () => setDrill((d) => Math.max(0, d - 1)) },
          svg(React, undefined, 10, 10, '0 0 12 12', BACK),
          React.createElement('span', null, '返回'),
        ),
        React.createElement('span', { className: 'kw-cdrop__crumb', 'data-kw-cdrop-crumb': '' }, crumbs.join(' / ')),
      ),
      React.createElement('div', { className: 'kw-cdrop__cols', 'data-kw-cdrop-cols': '' }, ...columns),
    );

    const triggerButton = React.createElement(
      'button',
      {
        type: 'button',
        className: 'kw-cdrop__trigger',
        'data-kw-cdrop-trigger': dropdownKey,
        'data-kw-cdrop-level': String(triggerLevel),
        'aria-label': ariaLabel,
        'aria-expanded': isOpen,
        'aria-haspopup': 'true',
        'aria-controls': `${dropdownKey}-panel`,
        ref: triggerRef,
        onClick: handleTriggerClick,
      },
      svg(React, undefined, 10, 10, '0 0 12 12', CARET),
    );

    return React.createElement(
      'span',
      {
        className: 'kw-cdrop-anchor',
        'data-kw-cdrop-host': '',
        ref: rootRef,
        onPointerEnter: handlePointerEnter,
        onPointerLeave: handlePointerLeave,
      },
      triggerButton,
      panel,
    );
  };
}
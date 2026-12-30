/**
 * React 宿主绑定适配器（S06）：注入 React API，不 import React，不打包框架。
 * 生命周期、事件映射、受控 props 更新与 effect 顺序由 controller + 本文件共同负责。
 */
import { renderSelectView } from '../view.ts';
import type { SelectState, SelectValue } from '../core.ts';
import { createSelectController } from './controller.ts';
import type { SelectBindingProps, SelectController } from './controller.ts';

export interface ReactSelectApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?(initial: unknown): { current: unknown };
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useSyncExternalStore?(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => unknown,
    getServerSnapshot?: () => unknown,
  ): unknown;
  useId?(): string;
}

const REACT_EVENT: Readonly<Record<string, string>> = {
  click: 'onClick', dblclick: 'onDoubleClick', keydown: 'onKeyDown', keyup: 'onKeyUp', keypress: 'onKeyPress',
  input: 'onInput', change: 'onChange', focus: 'onFocus', blur: 'onBlur', submit: 'onSubmit', scroll: 'onScroll',
  pointerdown: 'onPointerDown', pointerup: 'onPointerUp', pointermove: 'onPointerMove', pointerenter: 'onPointerEnter',
  pointerleave: 'onPointerLeave', mousedown: 'onMouseDown', mouseup: 'onMouseUp', mouseenter: 'onMouseEnter',
  mouseleave: 'onMouseLeave', contextmenu: 'onContextMenu',
};

function reactEventName(domProp: string): string {
  const dom = domProp.slice(2).toLowerCase();
  return REACT_EVENT[dom] ?? ('on' + domProp.charAt(2).toUpperCase() + domProp.slice(3));
}

function isEventProp(key: string): boolean {
  return key.length > 2 && key.startsWith('on') && key.charCodeAt(2) >= 65 && key.charCodeAt(2) <= 90;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** 把 01-vnode-v1 节点翻译为 React 元素（不修改输入，不读写外部状态）。 */
export function toReactSelectNode(React: ReactSelectApi, node: unknown, key?: number | string): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (Array.isArray(node)) {
    return node.map((child, index) => toReactSelectNode(React, child, index)).filter((child) => child !== null);
  }
  if (!isRecord(node) || typeof node['tag'] !== 'string') return null;
  const props = isRecord(node['props']) ? node['props'] : {};
  const children = Array.isArray(node['children']) ? node['children'] : [];
  const translatedProps: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (rawKey === 'class') { translatedProps['className'] = value; continue; }
    if (rawKey === 'for') { translatedProps['htmlFor'] = value; continue; }
    if (rawKey === 'tabindex') { translatedProps['tabIndex'] = value; continue; }
    if (rawKey === 'readonly') { translatedProps['readOnly'] = value; continue; }
    if (isEventProp(rawKey) && typeof value === 'function') { translatedProps[reactEventName(rawKey)] = value; continue; }
    translatedProps[rawKey] = value;
  }
  if (key !== undefined) translatedProps['key'] = key;
  const translatedChildren = children
    .map((child, index) => toReactSelectNode(React, child, index))
    .filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], translatedProps, ...translatedChildren);
}

export type ReactSelectProps = SelectBindingProps & {
  id?: string | undefined;
  label?: string | undefined;
  placeholder?: string | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  invalid?: boolean | undefined;
  name?: string | undefined;
  'aria-label'?: string | undefined;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
};

export function createReactSelectBinding(React: ReactSelectApi): (props?: ReactSelectProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactSelectBinding 需要注入 React.createElement');
  }
  if (typeof React.useRef !== 'function' || typeof React.useSyncExternalStore !== 'function') {
    throw new TypeError('createReactSelectBinding 需要 React.useRef 与 React.useSyncExternalStore');
  }
  const useRef = React.useRef.bind(React);
  const useEffect = React.useEffect?.bind(React);
  const useSyncExternalStore = React.useSyncExternalStore.bind(React);
  const useId = React.useId?.bind(React);

  return function ReactSelect(props: ReactSelectProps = {}): unknown {
    const ref = useRef(null) as { current: SelectController | null };
    if (ref.current === null) ref.current = createSelectController(props);
    const controller = ref.current;
    controller.syncProps(props);
    const generatedId = useId ? useId() : undefined;
    useEffect?.(() => () => { controller.destroy(); }, []);
    const state = useSyncExternalStore(
      controller.subscribe,
      controller.getState,
      controller.getState,
    ) as SelectState;
    const viewProps = {
      ...props,
      id: typeof props.id === 'string' && props.id ? props.id : generatedId,
    };
    const vnode = renderSelectView(controller.getModel(), state, viewProps as Record<string, unknown>, controller.dispatch);
    return toReactSelectNode(React, vnode);
  };
}

export type { SelectValue };
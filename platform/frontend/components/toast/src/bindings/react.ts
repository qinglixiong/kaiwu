/**
 * toast 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 开启/关闭状态与回调由 createToastController 唯一负责；结构由 Toast() 唯一产出。
 */
import { Toast } from '../toast.ts';
import { createToastController } from '../controller.ts';
import type { ToastState } from '../state.ts';

export interface ReactToastApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useSyncExternalStore?(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => unknown,
    getServerSnapshot?: () => unknown,
  ): unknown;
  useId?(): string;
}

export interface ReactToastProps {
  tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info';
  title?: string;
  open?: boolean;
  dismissible?: boolean;
  icon?: string;
  id?: string;
  onClose?: (info?: { reason?: string }) => void;
  onOpenChange?: (open: boolean) => void;
  children?: string;
}

const REACT_ATTR: Readonly<Record<string, string>> = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly',
};

const REACT_EVENT: Readonly<Record<string, string>> = {
  click: 'onClick', dblclick: 'onDoubleClick', keydown: 'onKeyDown', keyup: 'onKeyUp', keypress: 'onKeyPress',
  input: 'onInput', change: 'onChange', focus: 'onFocus', blur: 'onBlur', submit: 'onSubmit', scroll: 'onScroll',
  pointerdown: 'onPointerDown', pointerup: 'onPointerUp', pointerover: 'onPointerOver', pointerout: 'onPointerOut',
  mousedown: 'onMouseDown', mouseup: 'onMouseUp', mouseenter: 'onMouseEnter', mouseleave: 'onMouseLeave',
  contextmenu: 'onContextMenu',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isReactElement(value: unknown): boolean {
  return isRecord(value) && typeof value['$$typeof'] === 'symbol';
}

function reactEventName(domProp: string): string {
  const dom = domProp.slice(2).toLowerCase();
  return REACT_EVENT[dom] ?? ('on' + domProp.charAt(2).toUpperCase() + domProp.slice(3));
}

function isEventProp(key: string): boolean {
  return key.length > 2 && key.startsWith('on') && key.charCodeAt(2) >= 65 && key.charCodeAt(2) <= 90;
}

/** 把 toast 的内部结构节点翻译为 React 元素。 */
export function toReactToastNode(React: ReactToastApi, node: unknown, key?: string | number): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (isReactElement(node)) return node;
  if (Array.isArray(node)) {
    return node.map((child, index) => toReactToastNode(React, child, index)).filter((child) => child !== null);
  }
  if (!isRecord(node) || typeof node['tag'] !== 'string') return null;
  const props = isRecord(node['props']) ? node['props'] : {};
  const children = Array.isArray(node['children']) ? node['children'] : [];
  const translatedProps: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined) continue;
    const mapped = REACT_ATTR[rawKey];
    if (mapped) { translatedProps[mapped] = value; continue; }
    if (isEventProp(rawKey) && typeof value === 'function') {
      translatedProps[reactEventName(rawKey)] = value;
      continue;
    }
    translatedProps[rawKey] = value;
  }
  if (key !== undefined) translatedProps['key'] = key;
  const translatedChildren = children
    .map((child, index) => toReactToastNode(React, child, index))
    .filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], translatedProps, ...translatedChildren);
}

/** 创建注入 React 运行时的 Toast 组件；点击关闭按钮走控制器 dispatch('toast.close')。 */
export function createReactToastBinding(React: ReactToastApi): (props?: ReactToastProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactToastBinding 需要注入 React.createElement');
  }
  if (typeof React.useRef !== 'function' || typeof React.useSyncExternalStore !== 'function') {
    throw new TypeError('createReactToastBinding 需要 React.useRef 与 React.useSyncExternalStore');
  }
  const useRef = React.useRef.bind(React);
  const useEffect = React.useEffect?.bind(React);
  const useSyncExternalStore = React.useSyncExternalStore.bind(React);
  const useId = React.useId?.bind(React);

  return function ReactToast(props: ReactToastProps = {}): unknown {
    const { children, ...rest } = props;
    const text = children === undefined || children === null ? '' : String(children);
    const ref = useRef(null) as { current: ReturnType<typeof createToastController> | null };
    if (ref.current === null) ref.current = createToastController({ ...rest, content: text } as Record<string, unknown>);
    const controller = ref.current;
    controller.setProps({ ...rest, content: text } as Record<string, unknown>);
    const generatedId = useId ? useId() : undefined;
    useEffect?.(() => () => { controller.destroy(); }, []);
    const state = useSyncExternalStore(
      controller.subscribe,
      controller.getState,
      controller.getState,
    ) as ToastState;
    const { onOpenChange: _onOpenChange, onClose: _onClose, ...viewRest } = rest;
    void _onOpenChange; void _onClose;
    const viewProps: Record<string, unknown> = {
      ...viewRest,
      id: typeof rest.id === 'string' && rest.id ? rest.id : generatedId,
      open: state.open,
      onClose: () => controller.dispatch({ type: 'toast.close', reason: 'dismiss' }),
    };
    const node = Toast(viewProps, text);
    return toReactToastNode(React, node);
  };
}
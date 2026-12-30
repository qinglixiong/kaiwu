/**
 * dialog 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构仍由 Dialog() 唯一产出；本文件负责把 open/close 生命周期、焦点进入/归还与 React props 接上。
 */
import { Dialog } from '../component.ts';
import type { DialogProps } from '../component.ts';

export interface ReactDialogApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  useId?(): string;
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
}

export type ReactDialogProps = Omit<DialogProps, 'footer'> & {
  children?: unknown;
  footer?: unknown;
  /** 非受控模式的初始显隐：缺省沿用声明式的 open，两者都没有时按打开渲染。 */
  defaultOpen?: boolean;
};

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

function translateNode(
  React: ReactDialogApi,
  node: unknown,
  key: string | number | undefined,
  rootMerge?: (props: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (isReactElement(node)) return node;
  if (Array.isArray(node)) {
    return node.map((child, index) => translateNode(React, child, index)).filter((child) => child !== null);
  }
  if (!isRecord(node) || typeof node['tag'] !== 'string') return null;
  const props = isRecord(node['props']) ? node['props'] : {};
  const children = Array.isArray(node['children']) ? node['children'] : [];
  const translatedProps: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined) continue;
    const mapped = REACT_ATTR[rawKey];
    if (mapped) {
      translatedProps[mapped] = value;
      continue;
    }
    if (isEventProp(rawKey) && typeof value === 'function') {
      translatedProps[reactEventName(rawKey)] = value;
      continue;
    }
    translatedProps[rawKey] = value;
  }
  if (key !== undefined) translatedProps['key'] = key;
  const finalProps = rootMerge ? rootMerge(translatedProps) : translatedProps;
  const translatedChildren = children
    .map((child, index) => translateNode(React, child, index))
    .filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], finalProps, ...translatedChildren);
}

/** 把 dialog 的声明式节点翻译为 React 元素；React 子节点原样透传，不丢失 footer/body 中的框架节点。 */
export function toReactDialogNode(React: ReactDialogApi, node: unknown, key?: string | number): unknown {
  return translateNode(React, node, key);
}

const FOCUS_SELECTOR = '[data-dialog-focus], [autofocus], button, input, select, textarea, [href]';

/** 创建注入 React 运行时的 Dialog 组件；open 缺省时走内部状态，传入 open 时为受控模式。 */
export function createReactDialogBinding(React: ReactDialogApi): (props?: ReactDialogProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactDialogBinding 需要注入 React.createElement');
  }
  const useEffect = React.useEffect?.bind(React);
  const useId = React.useId?.bind(React);
  const useState = React.useState?.bind(React);

  return function ReactDialog(props: ReactDialogProps = {}): unknown {
    const { children, footer, onClose, onOpenChange, defaultOpen, ...rest } = props;
    const generatedId = useId ? useId() : undefined;
    const id = typeof rest.id === 'string' && rest.id ? rest.id : generatedId;
    const controlled = rest.open !== undefined;
    const initialOpen = rest.open === undefined ? (defaultOpen ?? true) : Boolean(rest.open);
    const stateHook = useState ? useState(initialOpen) : [initialOpen, () => {}] as [boolean, (next: boolean) => void];
    const [innerOpen, setInnerOpen] = stateHook;
    const open = controlled ? Boolean(rest.open) : innerOpen;

    const closeCallback = onClose as ((info?: { reason?: string }) => void) | undefined;
    const openChangeCallback = onOpenChange as ((open: boolean) => void) | undefined;
    const close = (info?: { reason?: string }): void => {
      if (!open) return;
      if (!controlled) setInnerOpen(false);
      closeCallback?.(info);
      openChangeCallback?.(false);
    };

    // 页面里的对话框默认关闭，由 `kw:dialog-open` / `kw:dialog-close` 事件驱动，非受控时才接管。
    if (useEffect && !controlled) {
      useEffect(() => {
        if (typeof document === 'undefined' || id === undefined) return undefined;
        const onOpen = (event: Event): void => {
          const detail = (event as CustomEvent<{ id?: string }>).detail ?? {};
          if (detail.id === id) setInnerOpen(true);
        };
        const onClose = (event: Event): void => {
          const detail = (event as CustomEvent<{ id?: string; reason?: string }>).detail ?? {};
          if (detail.id === id) close({ reason: detail.reason ?? 'action' });
        };
        document.addEventListener('kw:dialog-open', onOpen);
        document.addEventListener('kw:dialog-close', onClose);
        return () => {
          document.removeEventListener('kw:dialog-open', onOpen);
          document.removeEventListener('kw:dialog-close', onClose);
        };
      });
    }

    if (useEffect) {
      useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        if (!open) return undefined;
        const root = id ? document.getElementById(id) : document.querySelector('.dialog[data-state="open"]');
        const previouslyFocused = document.activeElement as HTMLElement | null;
        const target = root?.querySelector(FOCUS_SELECTOR) as HTMLElement | null;
        target?.focus();
        return () => {
          if (previouslyFocused && typeof previouslyFocused.focus === 'function' && document.contains(previouslyFocused)) {
            previouslyFocused.focus();
          }
        };
      }, [open, id]);
    }

    const dialogProps: Record<string, unknown> = {
      ...rest,
      open,
      id,
      onClose: close,
      ...(footer === undefined ? {} : { footer }),
      ...(openChangeCallback === undefined ? {} : { onOpenChange: openChangeCallback }),
    };
    const vnode = Dialog(dialogProps as DialogProps, children);
    return translateNode(React, vnode, undefined, (originalProps) => {
      const originalKeyDown = originalProps['onKeyDown'];
      const originalClick = originalProps['onClick'];
      return {
        ...originalProps,
        onKeyDown: (event: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void }) => {
          if (typeof originalKeyDown === 'function') (originalKeyDown as (e: unknown) => void)(event);
          const key = event.key ?? event.nativeEvent?.key;
          if (key === 'Escape' && rest.dismissible !== false) {
            event.preventDefault?.();
            close({ reason: 'escape' });
          }
        },
        onClick: (event: { target?: { classList?: { contains(name: string): boolean } }; nativeEvent?: { target?: { classList?: { contains(name: string): boolean } } } }) => {
          if (typeof originalClick === 'function') (originalClick as (e: unknown) => void)(event);
          const target = event.target ?? event.nativeEvent?.target;
          if (rest.dismissible !== false && target?.classList?.contains('dialog__overlay')) {
            close({ reason: 'overlay' });
          }
        },
      };
    });
  };
}
/**
 * toast 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 开启/关闭状态与回调由 createToastController 唯一负责；结构由 Toast() 唯一产出。
 */
import { Toast } from '../toast.ts';
import { createToastController } from '../controller.ts';
import type { ToastState } from '../state.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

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

export function toReactToastNode(React: ReactToastApi, node: unknown, key?: string | number): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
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
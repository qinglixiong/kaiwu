/**
 * React 宿主绑定适配器（S06）：注入 React API，不 import React，不打包框架。
 * VNode→React 的翻译统一走 view-bindings 的共享实现，本文件只保留组件自身的控制器装配。
 */
import { renderSelectView } from '../view.ts';
import type { SelectState, SelectValue } from '../core.ts';
import { createSelectController } from './controller.ts';
import type { SelectBindingProps, SelectController } from './controller.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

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

/** 把 01-vnode-v1 节点翻译为 React 元素（共享翻译器，不修改输入，不读写外部状态）。 */
export function toReactSelectNode(React: ReactSelectApi, node: unknown, key?: number | string): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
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

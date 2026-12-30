/**
 * input 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 状态与校验由 createInputBehavior 唯一负责；结构由 Input() 唯一产出；本文件只做事件接线与节点翻译。
 */
import { Input } from '../component.ts';
import type { InputProps } from '../component.ts';
import { createInputBehavior } from '../behavior.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

export interface ReactInputApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useId?(): string;
}

export type ReactInputProps = InputProps & { children?: string | number };

export function toReactInputNode(React: ReactInputApi, node: unknown, key?: string | number): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
}

interface InputDomEvent {
  target?: { value?: unknown; key?: unknown } | null;
  key?: unknown;
}

/** 创建注入 React 运行时的 Input 组件；状态、校验与事件信息由 createInputBehavior 处理。 */
export function createReactInputBinding(React: ReactInputApi): (props?: ReactInputProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactInputBinding 需要注入 React.createElement');
  }
  if (typeof React.useRef !== 'function' || typeof React.useState !== 'function') {
    throw new TypeError('createReactInputBinding 需要 React.useRef 与 React.useState');
  }
  const useRef = React.useRef.bind(React);
  const useState = React.useState.bind(React);
  const useId = React.useId?.bind(React);

  return function ReactInput(props: ReactInputProps = {}): unknown {
    const { children, ...rest } = props;
    const behaviorRef = useRef(null) as { current: ReturnType<typeof createInputBehavior> | null };
    if (behaviorRef.current === null) behaviorRef.current = createInputBehavior(rest);
    const behavior = behaviorRef.current;
    behavior.setProps(rest);
    const [, setTick] = useState(0) as [number, (next: number | ((prev: number) => number)) => void];
    const rerender = (): void => setTick((value) => value + 1);
    const generatedId = useId ? useId() : undefined;
    const viewProps = behavior.toProps();
    if (typeof rest.id === 'string' && rest.id) viewProps.id = rest.id;
    else if (rest.label && !viewProps.id) viewProps.id = generatedId;
    const domProps: Record<string, unknown> = {
      ...viewProps,
      onChange: (event: InputDomEvent) => {
        const changed = behavior.dispatch({ type: 'input.change', value: event?.target?.value, source: 'input' });
        if (changed) rerender();
      },
      onBlur: (event: InputDomEvent) => {
        const changed = behavior.dispatch({ type: 'blur', value: event?.target?.value });
        if (changed) rerender();
      },
      onKeydown: (event: InputDomEvent) => {
        const key = event?.key ?? event?.target?.key;
        const changed = behavior.dispatch({ type: 'keydown', key: typeof key === 'string' ? key : undefined, value: event?.target?.value });
        if (changed) rerender();
      },
    };
    const content = children !== undefined ? children : undefined;
    const node = Input(domProps as InputProps, content as string | number | undefined);
    return toReactInputNode(React, node);
  };
}
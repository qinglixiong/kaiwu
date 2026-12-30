/**
 * input 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 状态与校验由 createInputBehavior 唯一负责；结构由 Input() 唯一产出；本文件只做事件接线与节点翻译。
 */
import { Input } from '../component.ts';
import type { InputProps } from '../component.ts';
import { createInputBehavior } from '../behavior.ts';

export interface ReactInputApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useId?(): string;
}

export type ReactInputProps = InputProps & { children?: string | number };

const REACT_ATTR: Readonly<Record<string, string>> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  autocomplete: 'autoComplete',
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

/** 把 input 的内部结构节点翻译为 React 元素；框架节点（children）原样透传。 */
export function toReactInputNode(React: ReactInputApi, node: unknown, key?: string | number): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (isReactElement(node)) return node;
  if (Array.isArray(node)) {
    return node.map((child, index) => toReactInputNode(React, child, index)).filter((child) => child !== null);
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
    .map((child, index) => toReactInputNode(React, child, index))
    .filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], translatedProps, ...translatedChildren);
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
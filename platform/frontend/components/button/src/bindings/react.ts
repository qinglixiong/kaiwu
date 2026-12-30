/**
 * button 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构仍由 Button() 唯一产出，本文件只做节点翻译与 React props 映射。
 */
import { Button } from '../button.ts';
import type { ButtonProps } from '../../contract.d.ts';

export interface ReactButtonApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
}

const REACT_ATTR: Readonly<Record<string, string>> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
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

function reactEventName(domProp: string): string {
  const dom = domProp.slice(2).toLowerCase();
  return REACT_EVENT[dom] ?? ('on' + domProp.charAt(2).toUpperCase() + domProp.slice(3));
}

function isEventProp(key: string): boolean {
  return key.length > 2 && key.startsWith('on') && key.charCodeAt(2) >= 65 && key.charCodeAt(2) <= 90;
}

/** 把 button 的声明式节点翻译为 React 元素（只输出结构与语义属性）。 */
export function toReactButtonNode(React: ReactButtonApi, node: unknown, key?: string | number): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (Array.isArray(node)) {
    return node.map((child, index) => toReactButtonNode(React, child, index)).filter((child) => child !== null);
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
  const translatedChildren = children
    .map((child, index) => toReactButtonNode(React, child, index))
    .filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], translatedProps, ...translatedChildren);
}

export type ReactButtonProps = ButtonProps & {
  children?: string | number;
};

/** 创建注入 React 运行时的 Button 组件；JSX children 映射为文案，其余 props 原样交给 Button()。 */
export function createReactButtonBinding(React: ReactButtonApi): (props?: ReactButtonProps, label?: string | number) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactButtonBinding 需要注入 React.createElement');
  }
  return function ReactButton(props: ReactButtonProps = {}, label?: string | number): unknown {
    const { children, ...rest } = props;
    const content = label !== undefined ? label : children;
    const node = Button(rest as Record<string, unknown>, content);
    return toReactButtonNode(React, node);
  };
}
/**
 * 列表页模板的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构仍由 ListTemplate() 唯一产出，本文件只把声明式槽位节点翻译为 React 元素。
 */
import { ListTemplate } from '../component.ts';
import type { ListTemplateProps } from '../component.ts';

export interface ReactListNodeApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
}

const REACT_ATTR: Readonly<Record<string, string>> = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isReactElement(value: unknown): boolean {
  return isRecord(value) && typeof value['$$typeof'] === 'symbol';
}

/** 把列表模板声明式节点翻译为 React 元素（保留 data/aria 等语义属性）。 */
export function toReactListNode(React: ReactListNodeApi, node: unknown, key?: string | number): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (isReactElement(node)) return node;
  if (Array.isArray(node)) return node.map((child, index) => toReactListNode(React, child, index)).filter((child) => child !== null);
  if (!isRecord(node) || typeof node['tag'] !== 'string') return null;
  const props = isRecord(node['props']) ? node['props'] : {};
  const children = Array.isArray(node['children']) ? node['children'] : [];
  const translatedProps: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(props)) {
    if (value === undefined) continue;
    translatedProps[REACT_ATTR[rawKey] ?? rawKey] = value;
  }
  if (key !== undefined) translatedProps['key'] = key;
  const translatedChildren = children.map((child, index) => toReactListNode(React, child, index)).filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], translatedProps, ...translatedChildren);
}

/** 创建注入 React 运行时的 ListTemplate 组件。 */
export function createReactListTemplateBinding(React: ReactListNodeApi): (props?: ListTemplateProps) => unknown {
  if (!React || typeof React.createElement !== 'function') throw new TypeError('createReactListTemplateBinding 需要注入 React.createElement');
  return function ReactListTemplate(props: ListTemplateProps = {}): unknown {
    return toReactListNode(React, ListTemplate(props));
  };
}

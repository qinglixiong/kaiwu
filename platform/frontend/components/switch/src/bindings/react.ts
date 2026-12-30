/**
 * switch 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构、role=switch 语义与状态文案由 Switch() 唯一产出；本文件只做 React props/事件映射。
 */
import { Switch } from '../component.ts';
import type { SwitchProps } from '../component.ts';

export interface ReactSwitchApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useId?(): string;
}

export type ReactSwitchProps = SwitchProps & { children?: unknown };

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
  React: ReactSwitchApi,
  node: unknown,
  key: string | number | undefined,
  inputMerge?: (props: Record<string, unknown>) => Record<string, unknown>,
): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (isReactElement(node)) return node;
  if (Array.isArray(node)) {
    return node.map((child, index) => translateNode(React, child, index, inputMerge)).filter((child) => child !== null);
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
  const finalProps = node['tag'] === 'input' && inputMerge ? inputMerge(translatedProps) : translatedProps;
  const translatedChildren = children
    .map((child, index) => translateNode(React, child, index, inputMerge))
    .filter((child) => child !== null);
  if (node['tag'] === '#fragment' || node['tag'] === '#portal') return translatedChildren;
  return React.createElement(node['tag'], finalProps, ...translatedChildren);
}

export function toReactSwitchNode(React: ReactSwitchApi, node: unknown, key?: string | number): unknown {
  return translateNode(React, node, key);
}

interface SwitchDomEvent {
  target?: { checked?: unknown; value?: unknown } | null;
}

/** 创建注入 React 运行时的 Switch 组件；onChange 输出与契约一致的 { checked, value }。 */
export function createReactSwitchBinding(React: ReactSwitchApi): (props?: ReactSwitchProps) => unknown {
  if (!React || typeof React.createElement !== 'function') {
    throw new TypeError('createReactSwitchBinding 需要注入 React.createElement');
  }
  const useId = React.useId?.bind(React);

  return function ReactSwitch(props: ReactSwitchProps = {}): unknown {
    const { children, onChange, ...rest } = props;
    const generatedId = useId ? useId() : undefined;
    const needsId = rest.id === undefined && (children !== undefined || rest.label !== undefined || rest.hint !== undefined || rest.error !== undefined);
    const viewProps: SwitchProps = {
      ...rest,
      ...(needsId ? { id: generatedId } : {}),
      onChange: (info: { checked: boolean; value?: string | undefined }): void => onChange?.(info),
    };
    const node = Switch(viewProps, children as never);
    return translateNode(React, node, undefined, (inputProps) => ({
      ...inputProps,
      ...(typeof rest.checked === 'boolean' ? { checked: rest.checked } : {}),
      onChange: (event: SwitchDomEvent) => {
        const target = event?.target;
        onChange?.({ checked: Boolean(target?.checked), value: target?.value === undefined ? undefined : String(target.value) });
      },
    }));
  };
}
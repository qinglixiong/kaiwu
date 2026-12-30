/**
 * button 的 React 宿主薄绑定：注入 React API，不 import React，不打包框架。
 * 结构仍由 Button() 唯一产出；VNode→React 的翻译走 view-bindings 的共享实现，本文件只做装配。
 */
import { Button } from '../button.ts';
import type { ButtonProps } from '../../contract.d.ts';
import { toReact, type ReactApi } from '#kaiwu/view-bindings';

export interface ReactButtonApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
}

/** 把 button 的声明式节点翻译为 React 元素（共享翻译器，只输出结构与语义属性）。 */
export function toReactButtonNode(React: ReactButtonApi, node: unknown, key?: string | number): unknown {
  return toReact(React as ReactApi, node, key === undefined ? {} : { key });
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

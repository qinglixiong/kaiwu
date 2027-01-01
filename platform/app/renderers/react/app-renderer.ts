/**
 * React 应用渲染器：非水合片段序列化（`renderToStaticMarkup`）与水合序列化（`renderToString`）
 * 分开，保证非水合片段无 React 水合注释标记，而首屏文档与导航片段与历史逐字节一致。
 */
import * as React from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import type { AppRenderer } from '../../types.ts';
import { RButton } from './ui.ts';
import { REACT_SHELL_BINDINGS } from './shell-bindings.ts';
import { createPartitionLayoutBinding } from './partition-binding.ts';

export function reactShellIcon(symbolName: string, options?: { size?: string; className?: string }): React.ReactElement {
  const className = options?.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`;
  return React.createElement('svg', {
    className, 'data-size': options?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
  }, React.createElement('use', { href: `#icon-${symbolName}` }));
}

export const reactAppRenderer: AppRenderer = {
  framework: 'react',
  render(view) {
    return renderToStaticMarkup(React.createElement(React.Fragment, null, view as React.ReactNode));
  },
  hydrate(view) {
    return renderToString(view as React.ReactElement);
  },
  notice({ text, action }) {
    return React.createElement(
      'div',
      { className: 'kw-empty' },
      React.createElement('p', null, text),
      action === undefined ? null : React.createElement(RButton, { href: action.href, variant: 'plain' }, action.label),
    );
  },
  group(view) {
    return React.createElement(React.Fragment, null, view as React.ReactNode);
  },
  icon: reactShellIcon,
  layout(layoutId, source) {
    const binding = REACT_SHELL_BINDINGS[layoutId];
    if (binding) return binding;
    // 形态资产：由 partition 摆放引擎承接，槽位内容取同一份真实数据。
    if (source) return createPartitionLayoutBinding(source, layoutId);
    throw new Error(`布局 ${layoutId} 缺少 react 框架绑定`);
  },
  clientEntry: 'platform/app/clients/react/index.ts',
};

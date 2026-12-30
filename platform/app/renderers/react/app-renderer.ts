/**
 * React 应用渲染器：序列化、平台兜底页与节点包装三件事都在这一个对象里。
 *
 * 换框架＝另写一个同形状对象并登记；`registry.ts` 只认 `AppRenderer` 接口，不认识 React。
 */
import * as React from 'react';
import type { AppRenderer } from '../../types.ts';
import { reactRenderer } from './renderer.ts';
import { RButton } from './ui.ts';

export const reactAppRenderer: AppRenderer = {
  render: reactRenderer,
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
};

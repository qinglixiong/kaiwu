/**
 * React 渲染器：把页面视图（React 节点）序列化成 HTML 片段与首屏标记。
 *
 * 这里只做「一家渲染器」的实现，与其它框架并列放在 `renderers/` 下；
 * 换框架时新增一个同形状的目录，装配点换一行，页面契约与数据装载不动。
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PageRenderer } from '../../page-definition.ts';

/** 视图节点的 HTML 序列化（`/api/page` 片段与浮层片段使用）。 */
export const reactRenderer: PageRenderer = (node) =>
  renderToStaticMarkup(React.createElement(React.Fragment, null, node as React.ReactNode));

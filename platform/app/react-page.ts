/**
 * 服务端页面辅助：只在这里使用 `react-dom/server`，让组件模块（页面、区块、壳）保持浏览器可用。
 *
 * 页面契约见 `types.ts` 的 `ModuleRoutePage`：数据装载在服务端，视图是纯框架组件，
 * 因此同一个 `view()` 既能被 `renderToStaticMarkup` 输出首屏，也能在客户端渲染。
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ModulePageResult } from './types.ts';

/** 页面结果：框架节点 + 序列化 HTML（迁移期页面与 `/api/page` 片段使用）。 */
export function reactPage(title: string, react: React.ReactNode): ModulePageResult {
  return { title, react, html: renderToStaticMarkup(React.createElement(React.Fragment, null, react)) };
}

/** 迁移期统一出口：模块若已返回框架节点则序列化为 HTML，否则沿用字符串。 */
export function modulePageHtml(page: ModulePageResult): string {
  if (page.react !== undefined) return renderToStaticMarkup(React.createElement(React.Fragment, null, page.react));
  return page.html ?? '';
}

/**
 * 服务端页面辅助：只在这里使用 `react-dom/server`，让组件模块（页面、区块、壳）保持浏览器可用。
 *
 * 页面契约见 `types.ts` 的 `ModuleRoutePage`：数据装载在服务端，视图是纯框架组件，
 * 因此同一个 `view()` 既能被 `renderToStaticMarkup` 输出首屏，也能在客户端渲染。
 * 真正的序列化在 `renderers/react/renderer.ts`；本文件只保留页面结果的构造与兼容导出。
 */
import * as React from 'react';
import { reactRenderer } from './renderers/react/renderer.ts';
import type { ModulePageResult } from './types.ts';

/** 页面结果：标题 + 框架节点。 */
export function reactPage(title: string, react: React.ReactNode): ModulePageResult {
  return { title, react };
}

/** 页面节点的 HTML 序列化（`/api/page` 片段与 `/api/overlay` 使用）；页面本身不含字符串分支。 */
export function modulePageHtml(page: ModulePageResult): string {
  return reactRenderer(page.react);
}

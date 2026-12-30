/**
 * 页面结果与序列化的兼容入口：序列化委托给 `renderers/react`，本文件不直接依赖 react-dom/server。
 *
 * 页面契约见 `types.ts` 的 `ModuleRoutePage`：数据装载在服务端，视图由选定渲染器解释，
 * 因此同一个 `view()` 既能出首屏标记，也能在客户端渲染。
 */
import * as React from 'react';
import { reactRenderer } from './renderers/react/renderer.ts';
import type { ModulePageResult } from './types.ts';

/** 页面结果：标题 + 视图节点（节点解释权在渲染器）。 */
export function reactPage(title: string, react: React.ReactNode): ModulePageResult {
  return { title, view: react };
}

/** 页面节点的 HTML 序列化（`/api/page` 片段与 `/api/overlay` 使用）；页面本身不含字符串分支。 */
export function modulePageHtml(page: ModulePageResult): string {
  return reactRenderer(page.view);
}

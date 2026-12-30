/**
 * React 渲染器侧的页面结果入口：节点构造 + 片段序列化。
 *
 * 页面契约是 `ModulePageResult`（标题 + 视图节点），节点解释权在渲染器；
 * 因此「把节点串成 HTML」属于本渲染器，不属于 app 根。框架中立的构造在 `app/page-result.ts`。
 */
import * as React from 'react';
import type { ModulePageResult } from '../../types.ts';
import { reactRenderer } from './renderer.ts';

/** 页面结果：标题 + React 节点。 */
export function reactPage(title: string, react: React.ReactNode): ModulePageResult {
  return { title, view: react };
}

/** 页面节点的 HTML 序列化（`/api/page` 片段与 `/api/overlay` 使用）；页面本身不含字符串分支。 */
export async function modulePageHtml(page: ModulePageResult): Promise<string> {
  return await reactRenderer(page.view);
}

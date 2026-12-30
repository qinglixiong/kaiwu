/**
 * `/api/page` 与 `/api/overlay` 的 HTML 片段序列化：
 * 已登记的 React 元素仍走 React 静态标记（与历史片段字节一致）；
 * 其余节点（Vue VNode 等）交给当前应用上下文的 `AppRenderer`。
 */
import { isValidElement } from 'react';
import type { AppContext, ModulePageResult } from './types.ts';
import { DEFAULT_APP_RENDERER } from './renderers/index.ts';
import { reactRenderer } from './renderers/react/renderer.ts';

export async function renderPageHtml(ctx: AppContext, page: ModulePageResult): Promise<string> {
  if (isValidElement(page.view)) return await reactRenderer(page.view);
  return await (ctx.renderer ?? DEFAULT_APP_RENDERER).render(page.view);
}

/**
 * 渲染器登记：一家框架一份实现，契约是 `PageRenderer`（`string | Promise<string>`）与 `AppRenderer`。
 *
 * 结构上并列表达「多套渲染」：装配点按名字取实现，页面契约、数据装载、资源路径都不跟着框架走。
 * 每家的实现状态显式登记（`available` 已实现 / `reserved` 保留位），默认只取 `available`；
 * 保留位被选中即抛错，不静默降级。
 */
import type { PageRenderer } from '../page-definition.ts';
import type { AppRenderer } from '../types.ts';
import { reactAppRenderer } from './react/app-renderer.ts';
import { reactRenderer } from './react/renderer.ts';
import { vueAppRenderer } from './vue/app-renderer.ts';
import { vueRenderer } from './vue/renderer.ts';

export type RendererStatus = 'available' | 'reserved';

export interface RendererEntry {
  readonly framework: string;
  readonly status: RendererStatus;
  readonly renderer: PageRenderer;
  readonly appRenderer: AppRenderer;
}

export const RENDERERS: Readonly<Record<string, RendererEntry>> = {
  react: { framework: 'react', status: 'available', renderer: reactRenderer, appRenderer: reactAppRenderer },
  vue: { framework: 'vue', status: 'available', renderer: vueRenderer, appRenderer: vueAppRenderer },
};

/** 可选渲染器：装配点与工具只认这一组，保留位不参与默认选择。 */
export function availableRenderers(): readonly RendererEntry[] {
  return Object.values(RENDERERS).filter((entry) => entry.status === 'available');
}

/** 按框架名取可用渲染器：未登记或为保留位时明确抛错。 */
export function appRendererFor(framework?: string): AppRenderer {
  const key = framework ?? 'react';
  const entry = RENDERERS[key];
  if (!entry) throw new Error(`未知渲染框架：${key}（可选 ${Object.keys(RENDERERS).join(' / ')}）`);
  if (entry.status !== 'available') throw new Error(`渲染框架 ${key} 当前为保留位，尚未实现`);
  return entry.appRenderer;
}

const defaultEntry = RENDERERS.react as RendererEntry;

/** 装配点默认渲染器。 */
export const DEFAULT_RENDERER: PageRenderer = defaultEntry.renderer;

/** 装配点默认应用渲染器：兜底页与节点包装也由它解释。 */
export const DEFAULT_APP_RENDERER: AppRenderer = defaultEntry.appRenderer;

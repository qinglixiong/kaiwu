/**
 * 预览渲染框架登记：资产 id → 预览渲染适配器的工厂表，按渲染框架一家一行。
 *
 * 资产包只声明 stories，具体渲染适配器留在平台侧；换框架＝在 `showcase/<framework>/` 补一份同形状工厂表，
 * 并在这里登记一行。保留位取用即抛错，未登记的名字也不静默退回默认框架。
 */
import { RENDERERS } from '../renderers/index.ts';
import { REACT_PREVIEW_FACTORIES, type RendererFactory } from './react/factories.ts';
import { createVuePreviewFactories } from './vue/index.ts';

/** 实现状态：`available` 可用；`reserved` 位置已留、实现未到。 */
export type PreviewRendererStatus = 'available' | 'reserved';

export interface PreviewRendererEntry {
  readonly framework: string;
  readonly status: PreviewRendererStatus;
  /** 工厂表；保留位为 `null`，被选中时调用对应保留位入口抛错。 */
  readonly factories: Readonly<Record<string, RendererFactory>> | null;
}

export const PREVIEW_RENDERERS: Readonly<Record<string, PreviewRendererEntry>> = {
  react: { framework: 'react', status: 'available', factories: REACT_PREVIEW_FACTORIES },
  vue: { framework: 'vue', status: 'reserved', factories: null },
};

/** 默认一家：预览宿主当前按 React 渲染，与统一应用的默认渲染框架一致。 */
export const DEFAULT_PREVIEW_FRAMEWORK = 'react';

/** 按框架取工厂表；名字未登记或落在保留位即抛错。 */
export function previewFactoriesFor(framework: string = DEFAULT_PREVIEW_FRAMEWORK): Readonly<Record<string, RendererFactory>> {
  const entry = PREVIEW_RENDERERS[framework];
  if (entry === undefined) {
    throw new Error(`预览渲染框架 ${framework} 未登记：可选 ${Object.keys(PREVIEW_RENDERERS).join(' / ')}`);
  }
  if (!RENDERERS[framework]) {
    throw new Error(`预览渲染框架 ${framework} 在 renderers/ 没有登记：预览框架只能是已登记的渲染框架`);
  }
  if (entry.factories === null) {
    if (framework === 'vue') createVuePreviewFactories();
    throw new Error(`预览渲染框架 ${framework} 是保留位，尚无工厂表`);
  }
  return entry.factories;
}

/** 已实现的预览渲染框架。 */
export function availablePreviewFrameworks(): readonly string[] {
  return Object.values(PREVIEW_RENDERERS)
    .filter((entry) => entry.status === 'available' && entry.factories !== null)
    .map((entry) => entry.framework);
}

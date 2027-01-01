/**
 * 资产 id → 平台侧预览渲染适配器（React 一家）。
 *
 * 资产包只声明 stories；具体渲染适配器不进入消费项目。Vue 的位置在 `../vue/index.ts`，
 * 换框架＝新增一个同形状的工厂表并在预览宿主里按渲染框架登记，不改资产声明。
 */
import type { AssetPreviewRenderer } from '../../../public/contracts/asset-preview/src/index.ts';
import { createConsolePreviewRenderer } from './console.ts';
import { createPartitionPreviewRenderer } from './partition.ts';
import { createTopnavPreviewRenderer } from './topnav.ts';
import { COMPONENT_PREVIEW_FACTORIES } from './components.ts';
import { createTemplateListRenderer } from './templates.ts';

export type RendererFactory = (frontendDir: string) => AssetPreviewRenderer;

export const REACT_PREVIEW_FACTORIES: Readonly<Record<string, RendererFactory>> = Object.freeze({
  console: createConsolePreviewRenderer,
  partition: createPartitionPreviewRenderer,
  topnav: createTopnavPreviewRenderer,
  'template-list': createTemplateListRenderer,
  ...COMPONENT_PREVIEW_FACTORIES,
});

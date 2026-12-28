/**
 * Asset preview contract (kaiwu.asset-preview/1).
 * 资产包只提供固定格式的预览描述（stories/fixtures）+ 渲染器；统一应用按该契约汇总并在隔离预览宿主中渲染。
 */
export type AssetPreviewKind = 'layout' | 'component' | 'theme' | 'contract';
export type AssetPreviewTheme = 'light' | 'dark';

export interface AssetPreviewViewport {
  width: number;
  height: number;
  label?: string;
}

export interface AssetPreviewStory {
  id: string;
  title: string;
  description?: string;
  viewport: AssetPreviewViewport;
  themes?: readonly AssetPreviewTheme[];
  defaultTheme?: AssetPreviewTheme;
  /** 传递给资产渲染器的故事参数（如 variant、状态预置），不写死页面路径。 */
  props?: Readonly<Record<string, unknown>>;
}

export interface AssetPreviewCatalog {
  schema: 'kaiwu.asset-preview/1';
  asset: string;
  version: string;
  kind: AssetPreviewKind;
  title: string;
  description?: string;
  stories: readonly AssetPreviewStory[];
}

export interface AssetPreviewRenderOptions {
  theme: AssetPreviewTheme;
}

/** 返回完整独立 HTML 文档（不含应用壳），由通用预览宿主通过隔离 iframe/整页路由提供。 */
export type AssetPreviewRenderer = (story: AssetPreviewStory, options: AssetPreviewRenderOptions) => string;

export interface AssetPreviewModule {
  catalog: AssetPreviewCatalog;
  render: AssetPreviewRenderer;
}

export interface AssetPreviewValidationResult {
  ok: boolean;
  errors: readonly string[];
}

export declare const ASSET_PREVIEW_SCHEMA_ID: 'kaiwu.asset-preview/1';
export declare const ASSET_PREVIEW_KINDS: readonly AssetPreviewKind[];
export declare const ASSET_PREVIEW_THEMES: readonly AssetPreviewTheme[];
export declare function validateAssetPreviewCatalog(value: unknown): AssetPreviewValidationResult;
export declare function assetPreviewUrl(asset: string, storyId?: string, options?: { theme?: AssetPreviewTheme }): string;
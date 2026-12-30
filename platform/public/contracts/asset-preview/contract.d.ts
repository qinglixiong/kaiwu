/**
 * Asset preview contract (kaiwu.asset-preview/1).
 * 资产包只提供固定格式的预览描述（stories/fixtures）+ 渲染器；统一应用按该契约汇总并在隔离预览宿主中渲染。
 */
export type AssetPreviewKind = 'layout' | 'component' | 'theme' | 'contract';
export type AssetPreviewTheme = 'light' | 'dark';
export type AssetPreviewEnd = 'desktop' | 'tablet' | 'mobile';
export type AssetPreviewCategory = 'app-shell' | 'page-template' | 'block' | 'component' | 'theme' | 'contract';

export interface AssetPreviewViewport {
  width: number;
  height: number;
  label?: string;
}

export interface AssetPreviewEndViewport {
  label: string;
  width: number;
  height: number;
}

export interface AssetPreviewStory {
  id: string;
  title: string;
  description?: string;
  /** 旧式单端视口；与 catalog.ends 二选一。 */
  viewport?: AssetPreviewViewport;
  /** 该故事适用的端；省略时使用 catalog.ends 的全部端。 */
  ends?: readonly AssetPreviewEnd[];
  defaultEnd?: AssetPreviewEnd;
  themes?: readonly AssetPreviewTheme[];
  defaultTheme?: AssetPreviewTheme;
  /** 传递给资产渲染器的故事参数（如 variant、状态预置），不写死页面路径。 */
  props?: Readonly<Record<string, unknown>>;
}

export interface AssetPreviewCatalog {
  schema: 'kaiwu.asset-preview/1';
  asset: string;
  /** 资产版本；省略时宿主取资产 manifest 的 version，同一版本号不必写两遍。 */
  version?: string;
  kind: AssetPreviewKind;
  /** 资产在工作台六层分类里的归属；省略时由统一应用按 kind 退化归类。 */
  category?: AssetPreviewCategory;
  title: string;
  description?: string;
  /** 多端是预览维度：同一资产声明支持的端与视口尺寸，故事可按需收窄。 */
  ends?: Partial<Record<AssetPreviewEnd, AssetPreviewEndViewport>>;
  stories: readonly AssetPreviewStory[];
}

export interface AssetPreviewRenderOptions {
  theme: AssetPreviewTheme;
  end: AssetPreviewEnd;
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
export declare const ASSET_PREVIEW_ENDS: readonly AssetPreviewEnd[];
export declare const ASSET_PREVIEW_CATEGORIES: readonly AssetPreviewCategory[];
export declare function validateAssetPreviewCatalog(value: unknown): AssetPreviewValidationResult;
export declare function assetPreviewUrl(asset: string, storyId?: string, options?: { theme?: AssetPreviewTheme; end?: AssetPreviewEnd }): string;

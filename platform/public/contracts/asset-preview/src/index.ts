/** 资产预览契约（kaiwu.asset-preview/1）的纯校验与路由拼装；不依赖 Node、DOM 或任何具体资产。 */
export const ASSET_PREVIEW_SCHEMA_ID = 'kaiwu.asset-preview/1' as const;
export const ASSET_PREVIEW_KINDS = ['layout', 'component', 'theme', 'contract'] as const;
export const ASSET_PREVIEW_THEMES = ['light', 'dark'] as const;

export type AssetPreviewKind = (typeof ASSET_PREVIEW_KINDS)[number];
export type AssetPreviewTheme = (typeof ASSET_PREVIEW_THEMES)[number];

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

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function validateAssetPreviewCatalog(value: unknown): AssetPreviewValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['catalog 必须是对象'] };
  if (value.schema !== ASSET_PREVIEW_SCHEMA_ID) errors.push(`schema 必须是 ${ASSET_PREVIEW_SCHEMA_ID}`);
  if (typeof value.asset !== 'string' || !SLUG.test(value.asset)) errors.push('asset 必须是 kebab-case 标识');
  if (typeof value.version !== 'string' || !SEMVER.test(value.version)) errors.push('version 必须是 SemVer');
  if (typeof value.kind !== 'string' || !(ASSET_PREVIEW_KINDS as readonly string[]).includes(value.kind)) errors.push('kind 必须是 layout/component/theme/contract');
  if (typeof value.title !== 'string' || !value.title.trim()) errors.push('title 不能为空');
  if (value.description !== undefined && typeof value.description !== 'string') errors.push('description 必须是字符串');
  if (!Array.isArray(value.stories) || value.stories.length === 0) {
    errors.push('stories 必须是非空数组');
    return { ok: errors.length === 0, errors };
  }
  const storyIds = new Set<string>();
  value.stories.forEach((story: unknown, index: number) => {
    const at = `stories[${index}]`;
    if (!isRecord(story)) { errors.push(`${at} 必须是对象`); return; }
    if (typeof story.id !== 'string' || !SLUG.test(story.id)) errors.push(`${at}.id 必须是 kebab-case 标识`);
    else if (storyIds.has(story.id)) errors.push(`${at}.id 重复：${story.id}`);
    else storyIds.add(story.id);
    if (typeof story.title !== 'string' || !story.title.trim()) errors.push(`${at}.title 不能为空`);
    if (story.description !== undefined && typeof story.description !== 'string') errors.push(`${at}.description 必须是字符串`);
    if (!isRecord(story.viewport) || !isPositiveInteger(story.viewport.width) || !isPositiveInteger(story.viewport.height)) {
      errors.push(`${at}.viewport 必须包含正整数 width/height`);
    } else if (story.viewport.label !== undefined && typeof story.viewport.label !== 'string') {
      errors.push(`${at}.viewport.label 必须是字符串`);
    }
    const themes = story.themes === undefined ? [...ASSET_PREVIEW_THEMES] : story.themes;
    if (!Array.isArray(themes) || themes.length === 0 || themes.some((theme: unknown) => typeof theme !== 'string' || !(ASSET_PREVIEW_THEMES as readonly string[]).includes(theme))) {
      errors.push(`${at}.themes 只能是 light/dark 的非空数组`);
    } else if (story.defaultTheme !== undefined && !themes.includes(story.defaultTheme)) {
      errors.push(`${at}.defaultTheme 必须包含在 themes 里`);
    }
    if (story.props !== undefined && !isRecord(story.props)) errors.push(`${at}.props 必须是对象`);
  });
  return { ok: errors.length === 0, errors };
}

export function assetPreviewUrl(asset: string, storyId?: string, options: { theme?: AssetPreviewTheme } = {}): string {
  const params: string[] = [];
  if (storyId) params.push(`story=${encodeURIComponent(storyId)}`);
  if (options.theme) params.push(`theme=${encodeURIComponent(options.theme)}`);
  return `/assets/preview/${encodeURIComponent(asset)}${params.length ? `?${params.join('&')}` : ''}`;
}
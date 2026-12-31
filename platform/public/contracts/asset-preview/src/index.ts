/** 资产预览契约（kaiwu.asset-preview/1）的纯校验与路由拼装；不依赖 Node、DOM 或任何具体资产。 */
export const ASSET_PREVIEW_SCHEMA_ID = 'kaiwu.asset-preview/1' as const;
export const ASSET_PREVIEW_KINDS = ['layout', 'component', 'theme', 'contract'] as const;
export const ASSET_PREVIEW_THEMES = ['light', 'dark'] as const;
export const ASSET_PREVIEW_ENDS = ['desktop', 'tablet', 'mobile'] as const;
export const ASSET_PREVIEW_CATEGORIES = ['app-shell', 'page-template', 'block', 'component', 'theme', 'contract'] as const;

export type AssetPreviewKind = (typeof ASSET_PREVIEW_KINDS)[number];
export type AssetPreviewTheme = (typeof ASSET_PREVIEW_THEMES)[number];
export type AssetPreviewEnd = (typeof ASSET_PREVIEW_ENDS)[number];
export type AssetPreviewCategory = (typeof ASSET_PREVIEW_CATEGORIES)[number];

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
  /** 该故事适用的端；省略时使用 catalog.ends 的全部端。需要 catalog.ends 已声明。 */
  ends?: readonly AssetPreviewEnd[];
  /** 单端直达或默认渲染使用的端；必须包含在故事支持的端里。 */
  defaultEnd?: AssetPreviewEnd;
  themes?: readonly AssetPreviewTheme[];
  defaultTheme?: AssetPreviewTheme;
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
  /** 主题族；缺省为平台默认 cockpit。每套主题自带浅深明暗模式。 */
  themeFamily?: string;
  /** 案例内容变量覆盖；只改文案与数据，不改结构坐标。 */
  caseValues?: Readonly<Record<string, string>>;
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

function validateViewport(value: unknown, at: string, errors: string[], requireLabel: boolean): void {
  if (!isRecord(value) || !isPositiveInteger(value.width) || !isPositiveInteger(value.height)) {
    errors.push(`${at} 必须包含正整数 width/height`);
    return;
  }
  if (requireLabel && (typeof value.label !== 'string' || !value.label.trim())) errors.push(`${at}.label 不能为空`);
  else if (value.label !== undefined && typeof value.label !== 'string') errors.push(`${at}.label 必须是字符串`);
}

function validateEnds(value: unknown, errors: string[]): string[] {
  if (!isRecord(value)) {
    errors.push('ends 必须是对象');
    return [];
  }
  const keys = Object.keys(value);
  if (keys.length === 0) {
    errors.push('ends 至少声明一个端');
    return [];
  }
  const valid: string[] = [];
  for (const key of keys) {
    const at = `ends.${key}`;
    if (!(ASSET_PREVIEW_ENDS as readonly string[]).includes(key)) {
      errors.push(`${at} 不是支持的端（desktop/tablet/mobile）`);
      continue;
    }
    validateViewport(value[key], at, errors, true);
    if (isRecord(value[key]) && isPositiveInteger(value[key].width) && isPositiveInteger(value[key].height) && typeof value[key].label === 'string' && value[key].label.trim()) valid.push(key);
  }
  return valid;
}

export function validateAssetPreviewCatalog(value: unknown): AssetPreviewValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['catalog 必须是对象'] };
  if (value.schema !== ASSET_PREVIEW_SCHEMA_ID) errors.push(`schema 必须是 ${ASSET_PREVIEW_SCHEMA_ID}`);
  if (typeof value.asset !== 'string' || !SLUG.test(value.asset)) errors.push('asset 必须是 kebab-case 标识');
  if (value.version !== undefined && (typeof value.version !== 'string' || !SEMVER.test(value.version))) errors.push('version 必须是 SemVer');
  if (typeof value.kind !== 'string' || !(ASSET_PREVIEW_KINDS as readonly string[]).includes(value.kind)) errors.push('kind 必须是 layout/component/theme/contract');
  if (value.category !== undefined && (typeof value.category !== 'string' || !(ASSET_PREVIEW_CATEGORIES as readonly string[]).includes(value.category))) errors.push('category 必须是 app-shell/page-template/block/component/theme/contract');
  if (typeof value.title !== 'string' || !value.title.trim()) errors.push('title 不能为空');
  if (value.description !== undefined && typeof value.description !== 'string') errors.push('description 必须是字符串');
  const catalogEnds = value.ends === undefined ? [] : validateEnds(value.ends, errors);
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
    const hasViewport = story.viewport !== undefined;
    if (hasViewport) validateViewport(story.viewport, `${at}.viewport`, errors, false);
    if (catalogEnds.length > 0 && hasViewport) errors.push(`${at}.viewport 与 catalog.ends 只能二选一`);
    let storyEnds: string[] = [];
    if (story.ends !== undefined) {
      if (!Array.isArray(story.ends) || story.ends.length === 0 || new Set(story.ends).size !== story.ends.length || story.ends.some((end: unknown) => typeof end !== 'string' || !(ASSET_PREVIEW_ENDS as readonly string[]).includes(end))) {
        errors.push(`${at}.ends 必须是 desktop/tablet/mobile 的非空无重复数组`);
      } else if (catalogEnds.length === 0) {
        errors.push(`${at}.ends 需要先在 catalog.ends 声明对应端`);
      } else {
        const invalid = story.ends.filter((end: AssetPreviewEnd) => !catalogEnds.includes(end));
        for (const end of invalid) errors.push(`${at}.ends 引用了 catalog.ends 未声明的端：${end}`);
        storyEnds = story.ends.filter((end: AssetPreviewEnd) => catalogEnds.includes(end));
      }
    } else if (catalogEnds.length > 0) {
      storyEnds = [...catalogEnds];
    }
    if (catalogEnds.length === 0 && !hasViewport) errors.push(`${at} 必须提供 viewport 或通过 catalog.ends 声明端`);
    if (story.defaultEnd !== undefined) {
      if (typeof story.defaultEnd !== 'string' || !(ASSET_PREVIEW_ENDS as readonly string[]).includes(story.defaultEnd)) errors.push(`${at}.defaultEnd 必须是 desktop/tablet/mobile`);
      else if (storyEnds.length === 0) errors.push(`${at}.defaultEnd 只能在声明 ends 时使用`);
      else if (!storyEnds.includes(story.defaultEnd)) errors.push(`${at}.defaultEnd 必须包含在故事支持的端里`);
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

export function assetPreviewUrl(asset: string, storyId?: string, options: { theme?: AssetPreviewTheme; end?: AssetPreviewEnd; themeFamily?: string; caseId?: string } = {}): string {
  const params: string[] = [];
  if (storyId) params.push(`story=${encodeURIComponent(storyId)}`);
  if (options.theme) params.push(`theme=${encodeURIComponent(options.theme)}`);
  if (options.themeFamily) params.push(`themeFamily=${encodeURIComponent(options.themeFamily)}`);
  if (options.caseId) params.push(`case=${encodeURIComponent(options.caseId)}`);
  if (options.end) params.push(`end=${encodeURIComponent(options.end)}`);
  return `/assets/preview/${encodeURIComponent(asset)}${params.length ? `?${params.join('&')}` : ''}`;
}

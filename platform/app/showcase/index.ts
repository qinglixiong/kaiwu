/** 资产体验中心（第二层）：扫描资产 manifest.preview → 校验 stories → 汇总工作台视图与通用预览宿主。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assetPreviewUrl,
  validateAssetPreviewCatalog,
  type AssetPreviewCatalog,
  type AssetPreviewCategory,
  type AssetPreviewEnd,
  type AssetPreviewRenderer,
  type AssetPreviewStory,
  type AssetPreviewTheme,
} from '../../public/contracts/asset-preview/src/index.ts';
import { memoized, trackReadDir, trackReadText } from '../fs-track.ts';
import { loadAssetProjection } from './model/projection.ts';
import { dimensionsOf, loadTemplateInstances } from '../template-catalog/index.ts';
import { previewFactoriesFor, DEFAULT_PREVIEW_FRAMEWORK } from './preview-renderers.ts';
import type { RendererFactory } from './react/factories.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FRONTEND_DIR = path.resolve(HERE, '../../frontend');

export interface ShowcaseEndView {
  id: AssetPreviewEnd;
  label: string;
  width: number;
  height: number;
}

export interface ShowcaseStoryView {
  id: string;
  title: string;
  description?: string;
  /** 故事通过 props.slots 声明的固定语义槽位；供资产中心按槽位树归类。 */
  slots: readonly string[];
  /** 故事声明的原始参数透传（预览渲染器与资产中心都按同一份读取，不各自再解析一遍）。 */
  props: Readonly<Record<string, unknown>>;
  ends: readonly ShowcaseEndView[];
  defaultEnd: AssetPreviewEnd;
  themes: readonly AssetPreviewTheme[];
  defaultTheme: AssetPreviewTheme;
  previewUrl: string;
  previewUrls: Readonly<Record<AssetPreviewTheme, Readonly<Partial<Record<AssetPreviewEnd, string>>>>>;
}

export interface ShowcaseCatalogView {
  asset: string;
  version: string;
  kind: AssetPreviewCatalog['kind'];
  category: AssetPreviewCategory;
  title: string;
  description?: string;
  renderable: boolean;
  diagnostic?: string;
  stories: readonly ShowcaseStoryView[];
}

interface LoadedCatalog {
  /** 版本在装载时已解析：stories 可省略，缺失就取资产 manifest 的版本。 */
  catalog: AssetPreviewCatalog & { version: string };
  storiesPath: string;
  diagnostic?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function categoryOf(catalog: AssetPreviewCatalog): AssetPreviewCategory {
  if (catalog.category) return catalog.category;
  if (catalog.kind === 'layout') return 'page-template';
  return catalog.kind;
}

function frontendManifestPaths(frontendDir: string): string[] {
  const found: string[] = [];
  const skip = new Set(['node_modules', 'evidence', 'tests', 'stories', 'appearance', 'data', 'src', 'schemas']);
  const walk = (dir: string, depth: number): void => {
    if (depth > 3) return;
    let entries: fs.Dirent[];
    try { entries = trackReadDir(dir); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (skip.has(entry.name)) continue;
        walk(abs, depth + 1);
      } else if (entry.isFile() && entry.name === 'manifest.json') {
        found.push(abs);
      }
    }
  };
  walk(frontendDir, 0);
  return found.sort();
}

function loadCatalogs(frontendDir: string, framework: string): LoadedCatalog[] {
  const factories = previewFactoriesFor(framework);
  return memoized(`catalogs:${frontendDir}:${framework}`, () => scanCatalogs(frontendDir, factories));
}

function scanCatalogs(frontendDir: string, factories: Readonly<Record<string, RendererFactory>>): LoadedCatalog[] {
  const loaded: LoadedCatalog[] = [];
  for (const manifestPath of frontendManifestPaths(frontendDir)) {
    let manifest: unknown;
    try { manifest = JSON.parse(trackReadText(manifestPath)); } catch { continue; }
    if (!isRecord(manifest) || !isRecord(manifest.preview) || typeof manifest.preview.stories !== 'string') continue;
    const storiesPath = path.resolve(path.dirname(manifestPath), manifest.preview.stories);
    let raw: unknown;
    try { raw = JSON.parse(trackReadText(storiesPath)); } catch {
      loaded.push({ catalog: { schema: 'kaiwu.asset-preview/1', asset: String(manifest.capability ?? path.basename(path.dirname(manifestPath))), version: String(manifest.version ?? '0.0.0'), kind: 'layout', title: String(manifest.capability ?? 'unknown'), stories: [] }, storiesPath, diagnostic: `stories 文件无法读取：${manifest.preview.stories}` });
      continue;
    }
    const validation = validateAssetPreviewCatalog(raw);
    if (!validation.ok) {
      loaded.push({ catalog: { schema: 'kaiwu.asset-preview/1', asset: String(manifest.capability ?? 'unknown'), version: String(manifest.version ?? '0.0.0'), kind: 'layout', title: String(manifest.capability ?? 'unknown'), stories: [] }, storiesPath, diagnostic: `stories 校验失败：${validation.errors.join('；')}` });
      continue;
    }
    // 版本只有一处事实（资产 manifest）：stories 不再重复声明，这里补上再往下游传。
    const declared = raw as AssetPreviewCatalog;
    const catalog: AssetPreviewCatalog & { version: string } = {
      ...declared,
      version: declared.version ?? String(manifest.version ?? '0.0.0'),
    };
    const diagnostic = factories[catalog.asset] === undefined ? `缺少资产 ${catalog.asset} 的平台预览渲染适配器` : undefined;
    loaded.push({ catalog, storiesPath, ...(diagnostic === undefined ? {} : { diagnostic }) });
  }
  return loaded;
}

/** 解析故事实际支持的端：catalog.ends（可用 story.ends 收窄），或旧式单端 viewport。 */
function resolveStoryEnds(catalog: AssetPreviewCatalog, story: AssetPreviewStory): ShowcaseEndView[] {
  const catalogEnds = catalog.ends;
  if (catalogEnds && Object.keys(catalogEnds).length > 0) {
    const ids = story.ends && story.ends.length > 0 ? story.ends : (Object.keys(catalogEnds) as AssetPreviewEnd[]);
    const ends: ShowcaseEndView[] = [];
    for (const id of ids) {
      const view = catalogEnds[id];
      if (view) ends.push({ id, label: view.label, width: view.width, height: view.height });
    }
    return ends;
  }
  if (story.viewport) {
    return [{ id: story.defaultEnd ?? 'desktop', label: story.viewport.label ?? '桌面', width: story.viewport.width, height: story.viewport.height }];
  }
  return [];
}

/** 供 AppContext 消费的只读工作台视图：不暴露渲染器函数，可在页面与 API 中安全序列化。 */
export function showcaseCatalogViews(
  frontendDir: string = DEFAULT_FRONTEND_DIR,
  framework: string = DEFAULT_PREVIEW_FRAMEWORK,
): ShowcaseCatalogView[] {
  return loadCatalogs(frontendDir, framework).map(({ catalog, diagnostic }) => {
    const renderable = diagnostic === undefined;
    const stories: ShowcaseStoryView[] = catalog.stories.map((story) => {
      const themes = (story.themes && story.themes.length > 0 ? story.themes : ['light', 'dark']) as readonly AssetPreviewTheme[];
      const defaultTheme = (story.defaultTheme && themes.includes(story.defaultTheme) ? story.defaultTheme : themes[0]) as AssetPreviewTheme;
      const ends = resolveStoryEnds(catalog, story);
      const defaultEnd = (story.defaultEnd && ends.some((end) => end.id === story.defaultEnd) ? story.defaultEnd : ends[0]?.id ?? 'desktop') as AssetPreviewEnd;
      const previewUrls: Record<AssetPreviewTheme, Partial<Record<AssetPreviewEnd, string>>> = { light: {}, dark: {} };
      for (const theme of themes) {
        for (const end of ends) previewUrls[theme][end.id] = assetPreviewUrl(catalog.asset, story.id, { theme, end: end.id });
      }
      const declaredSlots = story.props && Array.isArray(story.props.slots)
        ? [...new Set(story.props.slots.filter((slot): slot is string => typeof slot === 'string'))]
        : [];
      return {
        id: story.id,
        title: story.title,
        ...(story.description === undefined ? {} : { description: story.description }),
        slots: declaredSlots,
        props: story.props ?? {},
        ends,
        defaultEnd,
        themes,
        defaultTheme,
        previewUrl: assetPreviewUrl(catalog.asset, story.id, { theme: defaultTheme, end: defaultEnd }),
        previewUrls,
      };
    });
    return {
      asset: catalog.asset,
      version: catalog.version,
      kind: catalog.kind,
      category: categoryOf(catalog),
      title: catalog.title,
      ...(catalog.description === undefined ? {} : { description: catalog.description }),
      renderable,
      ...(diagnostic === undefined ? {} : { diagnostic }),
      stories,
    };
  });
}

export interface ShowcasePreviewResult {
  status: number;
  html: string;
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

function previewError(title: string, message: string): ShowcasePreviewResult {
  const safeTitle = esc(title);
  const safeMessage = esc(message);
  return {
    status: 404,
    html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${safeTitle}</title></head><body><main><h1>${safeTitle}</h1><p>${safeMessage}</p></main></body></html>`,
  };
}

/** 案例内容变量只来自已登记实例；未登记案例明确返回空，不伪造变量。 */
function resolveCaseValues(caseId: string, frontendDir: string): Readonly<Record<string, string>> | undefined {
  const projection = loadAssetProjection(frontendDir);
  const { instances } = loadTemplateInstances('local-fs', dimensionsOf(projection));
  for (const instance of instances) {
    const hit = instance.content.cases.find((item) => item.id === caseId);
    if (hit) return hit.values;
  }
  return undefined;
}

/** 通用预览宿主：按 asset + story + theme + end 调用平台渲染适配器，返回独立整页 HTML（不包应用壳）。 */
export function renderShowcasePreview(
  assetId: string,
  query: { story?: string | null; theme?: string | null; end?: string | null; themeFamily?: string | null; case?: string | null },
  frontendDir: string = DEFAULT_FRONTEND_DIR,
  framework: string = DEFAULT_PREVIEW_FRAMEWORK,
): ShowcasePreviewResult {
  const loaded = loadCatalogs(frontendDir, framework).find((entry) => entry.catalog.asset === assetId);
  if (!loaded) return previewError('预览不存在', `没有注册资产预览：${assetId}`);
  if (loaded.diagnostic) return previewError('预览不可用', loaded.diagnostic);
  const story: AssetPreviewStory | undefined = query.story
    ? loaded.catalog.stories.find((item) => item.id === query.story)
    : loaded.catalog.stories[0];
  if (!story) return previewError('预览故事不存在', `资产 ${assetId} 没有故事：${query.story ?? ''}`);
  const themes = (story.themes && story.themes.length > 0 ? story.themes : ['light', 'dark']) as readonly AssetPreviewTheme[];
  const fallbackTheme = (story.defaultTheme && themes.includes(story.defaultTheme) ? story.defaultTheme : themes[0]) as AssetPreviewTheme;
  if (query.theme !== null && query.theme !== undefined && !(themes as readonly string[]).includes(query.theme)) {
    return { ...previewError('预览主题不支持', `资产 ${assetId} 不支持主题：${query.theme}`), status: 400 };
  }
  const ends = resolveStoryEnds(loaded.catalog, story);
  const end = (query.end ?? story.defaultEnd ?? ends[0]?.id ?? 'desktop') as AssetPreviewEnd;
  if (!ends.some((item) => item.id === end)) {
    return { ...previewError('预览端不支持', `资产 ${assetId} 故事 ${story.id} 不支持端：${query.end ?? ''}`), status: 400 };
  }
  const theme = (query.theme ?? fallbackTheme) as AssetPreviewTheme;
  const projection = loadAssetProjection(frontendDir);
  const themeFamilies = projection.themes;
  const themeFamily = query.themeFamily ?? themeFamilies[0]?.id ?? 'cockpit-theme';
  if (!themeFamilies.some((item) => item.id === themeFamily)) {
    return { ...previewError('预览主题族不支持', `没有登记主题族：${themeFamily}`), status: 400 };
  }
  const factory = previewFactoriesFor(framework)[assetId];
  if (!factory) return previewError('预览不可用', `缺少资产 ${assetId} 的平台预览渲染适配器`);
  const caseValues = query.case === null || query.case === undefined
    ? undefined
    : resolveCaseValues(query.case, frontendDir);
  return {
    status: 200,
    html: factory(frontendDir)(story, {
      theme, end, themeFamily,
      ...(caseValues === undefined ? {} : { caseValues }),
    }),
  };
}

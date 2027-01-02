/** 资产体验中心（第二层）：扫描资产 manifest.preview → 校验 views → 汇总工作台视图与通用预览宿主。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSET_PREVIEW_VIEWPORTS,
  assetPreviewUrl,
  validateAssetPreviewCatalog,
  type AssetPreviewCatalog,
  type AssetPreviewCategory,
  type AssetPreviewEnd,
  type AssetPreviewRenderer,
  type AssetPreviewView,
  type AssetPreviewTheme,
} from '../../public/contracts/asset-preview/src/index.ts';
import { memoized, trackReadDir, trackReadText } from '../fs-track.ts';
import { loadAssetProjection } from './model/projection.ts';
import { shellFormsDir } from '../../frontend/shells/registry.ts';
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

export interface ShowcaseAssetView {
  id: string;
  title: string;
  description?: string;
  /** 视图通过 props.slots 声明的固定语义槽位；供资产中心按槽位树归类。 */
  slots: readonly string[];
  /** 视图声明的原始参数透传（预览渲染器与资产中心都按同一份读取，不各自再解析一遍）。 */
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
  /** 画这个资产的渲染适配器名；多数资产自己画自己，形态资产由归属实现画。 */
  renderer: string;
  version: string;
  kind: AssetPreviewCatalog['kind'];
  category: AssetPreviewCategory;
  title: string;
  description?: string;
  renderable: boolean;
  diagnostic?: string;
  views: readonly ShowcaseAssetView[];
}

interface LoadedCatalog {
  readonly renderer: string;
  readonly viewsPath: string;
  /** 版本在装载时已解析：views 可省略，缺失就取资产 manifest 的版本。 */
  catalog: AssetPreviewCatalog & { version: string };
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
  const skip = new Set(['node_modules', 'evidence', 'tests', 'views', 'appearance', 'data', 'src', 'schemas']);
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
    if (!isRecord(manifest) || !isRecord(manifest.preview)) continue;
    const capability = String(manifest.capability ?? path.basename(path.dirname(manifestPath)));
    const renderer = typeof manifest.preview.renderer === 'string' ? manifest.preview.renderer : capability;
    if (typeof manifest.preview.views !== 'string') {
      // 资产没写视图清单：它就是自己那一个视图，宿主派生，不在资产里编一份。
      loaded.push({
        catalog: {
          schema: 'kaiwu.asset-preview/1',
          asset: capability,
          version: String(manifest.version ?? '0.0.0'),
          kind: 'layout',
          category: 'app-shell',
          title: typeof manifest.title === 'string' ? manifest.title : capability,
          ends: ASSET_PREVIEW_VIEWPORTS,
          views: [],
        },
        renderer,
        viewsPath: manifestPath,
        ...(factories[renderer] === undefined ? { diagnostic: `缺少渲染适配器 ${renderer}` } : {}),
      });
      continue;
    }
    const viewsPath = path.resolve(path.dirname(manifestPath), manifest.preview.views);
    let raw: unknown;
    try { raw = JSON.parse(trackReadText(viewsPath)); } catch {
      loaded.push({ catalog: { schema: 'kaiwu.asset-preview/1', asset: capability, version: String(manifest.version ?? '0.0.0'), kind: 'layout', title: capability, views: [] }, renderer, viewsPath, diagnostic: `views 文件无法读取：${manifest.preview.views}` });
      continue;
    }
    const validation = validateAssetPreviewCatalog(raw);
    if (!validation.ok) {
      loaded.push({ catalog: { schema: 'kaiwu.asset-preview/1', asset: capability, version: String(manifest.version ?? '0.0.0'), kind: 'layout', title: capability, views: [] }, renderer, viewsPath, diagnostic: `views 校验失败：${validation.errors.join('；')}` });
      continue;
    }
    // 版本只有一处事实（资产 manifest）：views 不再重复声明，这里补上再往下游传。
    const declared = raw as AssetPreviewCatalog;
    const catalog: AssetPreviewCatalog & { version: string } = {
      ...declared,
      version: declared.version ?? String(manifest.version ?? '0.0.0'),
    };
    const diagnostic = factories[renderer] === undefined ? `缺少渲染适配器 ${renderer}` : undefined;
    loaded.push({ catalog, renderer, viewsPath, ...(diagnostic === undefined ? {} : { diagnostic }) });
  }
  return loaded;
}

/** 解析视图实际支持的端：catalog.ends（可用 view.ends 收窄），或旧式单端 viewport。 */
function resolveAssetViewEnds(catalog: AssetPreviewCatalog, view: AssetPreviewView): ShowcaseEndView[] {
  const catalogEnds = catalog.ends;
  if (catalogEnds && Object.keys(catalogEnds).length > 0) {
    const ids = view.ends && view.ends.length > 0 ? view.ends : (Object.keys(catalogEnds) as AssetPreviewEnd[]);
    const ends: ShowcaseEndView[] = [];
    for (const id of ids) {
      const view = catalogEnds[id];
      if (view) ends.push({ id, label: view.label, width: view.width, height: view.height });
    }
    return ends;
  }
  if (view.viewport) {
    return [{ id: view.defaultEnd ?? 'desktop', label: view.viewport.label ?? '桌面', width: view.viewport.width, height: view.viewport.height }];
  }
  return [];
}

/** 供 AppContext 消费的只读工作台视图：不暴露渲染器函数，可在页面与 API 中安全序列化。 */
export function showcaseCatalogViews(
  frontendDir: string = DEFAULT_FRONTEND_DIR,
  framework: string = DEFAULT_PREVIEW_FRAMEWORK,
): ShowcaseCatalogView[] {
  return loadCatalogs(frontendDir, framework).map(({ catalog, renderer, diagnostic }) => {
    const renderable = diagnostic === undefined;
    // 没写视图清单的资产只有一个视图——它自己。视图 id 用 `default`，不另造名字。
    const declaredViews: readonly AssetPreviewView[] = catalog.views.length > 0
      ? catalog.views
      : [{ id: 'default', title: catalog.title, props: { asset: catalog.asset } }];
    const views: ShowcaseAssetView[] = declaredViews.map((view) => {
      const themes = (view.themes && view.themes.length > 0 ? view.themes : ['light', 'dark']) as readonly AssetPreviewTheme[];
      const defaultTheme = (view.defaultTheme && themes.includes(view.defaultTheme) ? view.defaultTheme : themes[0]) as AssetPreviewTheme;
      const ends = resolveAssetViewEnds(catalog, view);
      const defaultEnd = (view.defaultEnd && ends.some((end) => end.id === view.defaultEnd) ? view.defaultEnd : ends[0]?.id ?? 'desktop') as AssetPreviewEnd;
      const previewUrls: Record<AssetPreviewTheme, Partial<Record<AssetPreviewEnd, string>>> = { light: {}, dark: {} };
      for (const theme of themes) {
        for (const end of ends) previewUrls[theme][end.id] = assetPreviewUrl(catalog.asset, view.id, { theme, end: end.id });
      }
      const declaredSlots = view.props && Array.isArray(view.props.slots)
        ? [...new Set(view.props.slots.filter((slot): slot is string => typeof slot === 'string'))]
        : [];
      return {
        id: view.id,
        title: view.title,
        ...(view.description === undefined ? {} : { description: view.description }),
        slots: declaredSlots,
        props: view.props ?? {},
        ends,
        defaultEnd,
        themes,
        defaultTheme,
        previewUrl: assetPreviewUrl(catalog.asset, view.id, { theme: defaultTheme, end: defaultEnd }),
        previewUrls,
      };
    });
    return {
      asset: catalog.asset,
      renderer,
      version: catalog.version,
      kind: catalog.kind,
      category: categoryOf(catalog),
      title: catalog.title,
      ...(catalog.description === undefined ? {} : { description: catalog.description }),
      renderable,
      ...(diagnostic === undefined ? {} : { diagnostic }),
      views,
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

/** 通用预览宿主：按 asset + view + theme + end 调用平台渲染适配器，返回独立整页 HTML（不包应用壳）。 */
export function renderShowcasePreview(
  assetId: string,
  query: { view?: string | null; theme?: string | null; end?: string | null; themeFamily?: string | null; case?: string | null; algorithm?: string | null; trail?: boolean },

  frontendDir: string = DEFAULT_FRONTEND_DIR,
  framework: string = DEFAULT_PREVIEW_FRAMEWORK,
): ShowcasePreviewResult {
  const loaded = loadCatalogs(frontendDir, framework).find((entry) => entry.catalog.asset === assetId);
  if (!loaded) return previewError('预览不存在', `没有注册资产预览：${assetId}`);
  if (loaded.diagnostic) return previewError('预览不可用', loaded.diagnostic);
  const declared: readonly AssetPreviewView[] = loaded.catalog.views.length > 0
    ? loaded.catalog.views
    : [{ id: 'default', title: loaded.catalog.title, props: { asset: loaded.catalog.asset } }];
  const view: AssetPreviewView | undefined = query.view
    ? declared.find((item) => item.id === query.view) ?? (declared.length === 1 ? declared[0] : undefined)
    : declared[0];
  if (!view) return previewError('预览视图不存在', `资产 ${assetId} 没有视图：${query.view ?? ''}`);
  const themes = (view.themes && view.themes.length > 0 ? view.themes : ['light', 'dark']) as readonly AssetPreviewTheme[];
  const fallbackTheme = (view.defaultTheme && themes.includes(view.defaultTheme) ? view.defaultTheme : themes[0]) as AssetPreviewTheme;
  if (query.theme !== null && query.theme !== undefined && !(themes as readonly string[]).includes(query.theme)) {
    return { ...previewError('预览主题不支持', `资产 ${assetId} 不支持主题：${query.theme}`), status: 400 };
  }
  const ends = resolveAssetViewEnds(loaded.catalog, view);
  const end = (query.end ?? view.defaultEnd ?? ends[0]?.id ?? 'desktop') as AssetPreviewEnd;
  if (!ends.some((item) => item.id === end)) {
    return { ...previewError('预览端不支持', `资产 ${assetId} 视图 ${view.id} 不支持端：${query.end ?? ''}`), status: 400 };
  }
  const theme = (query.theme ?? fallbackTheme) as AssetPreviewTheme;
  const projection = loadAssetProjection(frontendDir);
  const themeFamilies = projection.themes;
  const themeFamily = query.themeFamily ?? themeFamilies[0]?.id ?? 'cockpit-theme';
  if (!themeFamilies.some((item) => item.id === themeFamily)) {
    return { ...previewError('预览主题族不支持', `没有登记主题族：${themeFamily}`), status: 400 };
  }
  // 点名的布局必须真的挂在这套外壳下：写错的档名直接报错，不静默回到默认档。
  const algorithm = typeof query.algorithm === 'string' && query.algorithm !== '' ? query.algorithm : undefined;
  if (algorithm !== undefined) {
    const algorithmFile = path.join(shellFormsDir(frontendDir), assetId, 'layouts', `${algorithm}.json`);
    if (fs.existsSync(path.join(shellFormsDir(frontendDir), assetId)) && !fs.existsSync(algorithmFile)) {
      return { ...previewError('布局不存在', `外壳 ${assetId} 下没有布局：${algorithm}`), status: 400 };
    }
  }
  const factory = previewFactoriesFor(framework)[loaded.renderer];
  if (!factory) return previewError('预览不可用', `缺少渲染适配器 ${loaded.renderer}`);
  const caseValues = query.case === null || query.case === undefined
    ? undefined
    : resolveCaseValues(query.case, frontendDir);
  return {
    status: 200,
    html: factory(frontendDir)(view, {
      theme, end, themeFamily, asset: assetId,
      ...(caseValues === undefined ? {} : { caseValues }),
      ...(algorithm === undefined ? {} : { algorithm }),
      ...(query.trail === true ? { trail: true } : {}),
    }),
  };
}

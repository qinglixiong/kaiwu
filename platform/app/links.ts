/**
 * 链接口径（ADR-20261230 D4）：一个路由对应一个目录路径，`ssr`、`csr`、静态产物共用同一套 URL。
 *
 * 页面与外壳不得各自硬编码 URL，否则静态导出会出现点不动的链接、三种形态也会各有各的写法。
 * `#/routeId` 只作为旧链接的一次性兼容入口（客户端接管时重定向到目录路径），不是主通道。
 */
import { RENDER_MODES } from './render-modes/index.ts';
import type { AppContext } from './types.ts';
import { assetPreviewUrl } from '../public/contracts/asset-preview/src/index.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../public/contracts/asset-preview/src/index.ts';

export type RouteParams = Readonly<Record<string, string>>;

/** 静态状态索引键：路由 + 规范化查询（与 `queryString` 同序，避免两种拼法对不上）。 */
export function staticStateKey(routeId: string, params: RouteParams | undefined): string {
  const query = queryString(params);
  return query === '' ? routeId : `${routeId}?${query}`;
}

function queryString(params: RouteParams | undefined): string {
  const entries = Object.entries(params ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length === 0) return '';
  return entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
}

/** 路由 → 目录路径：`workbench.home` → `/workbench/home/`。三种渲染形态与静态导出共用这一条规则。 */
export function routePath(routeId: string): string {
  return `/${routeId.split('.').map((segment) => encodeURIComponent(segment)).join('/')}/`;
}

/**
 * 目录路径 → 路由命中：按最长前缀匹配已有路由，其余段是状态目录（如 `asset-button-default`）。
 *
 * 只做结构映射，不认识的路由返回 null；是否可用由调用方按自己的路由清单判断。
 */
export function resolveRoutePath(pathname: string, routeIds: Iterable<string>): { routeId: string; stateId?: string } | null {
  let segments: string[];
  try {
    segments = pathname.split('/').filter((segment) => segment !== '').map((segment) => decodeURIComponent(segment));
  } catch {
    return null;
  }
  if (segments.length === 0) return null;
  const known = new Set(routeIds);
  for (let take = segments.length; take >= 1; take -= 1) {
    const candidate = segments.slice(0, take).join('.');
    if (!known.has(candidate)) continue;
    const rest = segments.slice(take);
    return rest.length === 0 ? { routeId: candidate } : { routeId: candidate, stateId: rest.join('/') };
  }
  return null;
}

/** 路由规格（`routeId?query`）→ URL：客户端 pushState 与外壳链接共用同一拼法。 */
export function specHref(spec: string): string {
  const [base = '', ...rest] = spec.split('?');
  const query = rest.join('?');
  const path = routePath(base === '' ? 'workbench.home' : base);
  return query === '' ? path : `${path}?${query}`;
}

/**
 * 页面内链接出口：可序列化的 `{ base, states }`。`states` 是静态状态索引的切片（查询串 → 目录），
 * 服务端与客户端同用一份，页面据此产出链接，不需要把函数带过数据边界。
 */
export interface RouteLinks {
  base: string;
  states: Record<string, string>;
}

export function routeLinks(ctx: AppContext, routeId: string): RouteLinks {
  const states: Record<string, string> = {};
  const prefix = `${routeId}?`;
  for (const [key, file] of ctx.staticStates ?? []) {
    if (!key.startsWith(prefix)) continue;
    states[key.slice(prefix.length)] = `/${file.replace(/index\.html$/, '')}`;
  }
  return { base: routePath(routeId), states };
}

/** 页面内链接：命中静态状态目录就用目录，否则用路由目录 + 查询串。 */
export function linksHref(links: RouteLinks, params: RouteParams = {}): string {
  const query = queryString(params);
  const exported = links.states[query];
  if (exported !== undefined) return exported;
  return query === '' ? links.base : `${links.base}?${query}`;
}

/** 预览状态索引键：资产 + 规范化查询（与 `assetPreviewUrl` 的拼法一致）。 */
export function previewStateKey(asset: string, storyId: string | undefined, options: { theme?: AssetPreviewTheme; end?: AssetPreviewEnd; themeFamily?: string }): string {
  const params: string[] = [];
  if (storyId !== undefined) params.push(`story=${storyId}`);
  if (options.theme !== undefined) params.push(`theme=${options.theme}`);
  if (options.themeFamily !== undefined) params.push(`themeFamily=${options.themeFamily}`);
  if (options.end !== undefined) params.push(`end=${options.end}`);
  return params.length === 0 ? asset : `${asset}?${params.join('&')}`;
}

/**
 * 预览 → 链接：与页面链接同一口径。静态形态命中已导出的预览状态就用目录路径，
 * 否则回落到预览宿主路由（需要服务端，仅 ssr/csr 可用）。
 */
export function previewHref(
  ctx: AppContext,
  asset: string,
  storyId?: string,
  options: { theme?: AssetPreviewTheme; end?: AssetPreviewEnd; themeFamily?: string } = {},
): string {
  if (RENDER_MODES[ctx.renderMode].usesStaticIndex) {
    const exported = ctx.staticPreviews?.get(previewStateKey(asset, storyId, options));
    if (exported !== undefined) return `/${exported.replace(/index\.html$/, '')}`;
  }
  return assetPreviewUrl(asset, storyId, options);
}

/** 路由 → 链接：ssr/csr/static 同一条规则，静态形态优先落到已导出的状态目录。 */
export function appHref(ctx: AppContext, routeId: string, params?: RouteParams): string {
  return linksHref(routeLinks(ctx, routeId), params);
}

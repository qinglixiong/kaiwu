/**
 * 链接口径：同一份页面与导航代码，链接形态由应用形态声明决定。
 *
 * - 需要服务端（ssr/csr）时用行内 hash 路由，切页不刷新文档；
 * - static 用目录路径，交给静态主机按目录索引寻址。
 *
 * 页面与外壳不得各自硬编码 `#/...`，否则静态导出会出现点不动的链接。
 */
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

/** 预览状态索引键：资产 + 规范化查询（与 `assetPreviewUrl` 的拼法一致）。 */
export function previewStateKey(asset: string, storyId: string | undefined, options: { theme?: AssetPreviewTheme; end?: AssetPreviewEnd }): string {
  const params: string[] = [];
  if (storyId !== undefined) params.push(`story=${storyId}`);
  if (options.theme !== undefined) params.push(`theme=${options.theme}`);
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
  options: { theme?: AssetPreviewTheme; end?: AssetPreviewEnd } = {},
): string {
  if (ctx.renderMode === 'static') {
    const exported = ctx.staticPreviews?.get(previewStateKey(asset, storyId, options));
    if (exported !== undefined) return `/${exported.replace(/index\.html$/, '')}`;
  }
  return assetPreviewUrl(asset, storyId, options);
}

/** 路由 → 链接。静态形态落到 `/<route 目录>/`，其余形态落到 `#/<routeId>`。 */
export function appHref(ctx: AppContext, routeId: string, params?: RouteParams): string {
  const query = queryString(params);
  if (ctx.renderMode === 'static') {
    // 已导出该状态的静态页就落到状态目录，否则退回带查询的目录路径（由静态主机忽略查询）。
    const exported = ctx.staticStates?.get(staticStateKey(routeId, params));
    if (exported !== undefined) return `/${exported.replace(/index\.html$/, '')}`;
    const path = `/${routeId.replace(/\./g, '/')}/`;
    return query === '' ? path : `${path}?${query}`;
  }
  return query === '' ? `#/${routeId}` : `#/${routeId}?${query}`;
}

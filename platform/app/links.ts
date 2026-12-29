/**
 * 链接口径：同一份页面与导航代码，链接形态由应用形态声明决定。
 *
 * - 需要服务端（ssr/csr）时用行内 hash 路由，切页不刷新文档；
 * - static 用目录路径，交给静态主机按目录索引寻址。
 *
 * 页面与外壳不得各自硬编码 `#/...`，否则静态导出会出现点不动的链接。
 */
import type { AppContext } from './types.ts';

export type RouteParams = Readonly<Record<string, string>>;

function queryString(params: RouteParams | undefined): string {
  const entries = Object.entries(params ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length === 0) return '';
  return entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
}

/** 路由 → 链接。静态形态落到 `/<route 目录>/`，其余形态落到 `#/<routeId>`。 */
export function appHref(ctx: AppContext, routeId: string, params?: RouteParams): string {
  const query = queryString(params);
  if (ctx.renderMode === 'static') {
    const path = `/${routeId.replace(/\./g, '/')}/`;
    return query === '' ? path : `${path}?${query}`;
  }
  return query === '' ? `#/${routeId}` : `#/${routeId}?${query}`;
}

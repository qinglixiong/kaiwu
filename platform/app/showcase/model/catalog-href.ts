/** 资产目录链接出口：页面渲染时注入真实出口，单独换算事实时回落到资产目录路由。 */
import { linksHref, routePath, type RouteLinks } from '../../links.ts';

export type CatalogHref = (params: Readonly<Record<string, string>>) => string;

export const DEFAULT_CATALOG_HREF: CatalogHref = (params) => linksHref({ base: routePath('assets.catalog'), states: {} } satisfies RouteLinks, params);

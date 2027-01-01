/**
 * Kaiwu 统一应用宿主入口（应用装配契约 D4/D6 的宿主侧唯一实现）。
 *
 * 一次请求到「出哪份文档」的判定只在这里做：布局是否可用、地址是否缺尾斜杠要先重定向、
 * 路径是否命中已登记路由、未命中就出 404 外壳。服务端（`hosts/node-http/server.ts`）、静态导出（`hosts/static-export/export.ts`）、
 * 产品模板与客户端导航都消费同一个 `routePath`/`resolveRouteRequest`，不允许各写一套判定。
 *
 * 宿主只吃「已装配的应用上下文 + 前端资源根」，不关心上下文从哪来、进程是 Node 还是别的运行时，
 * 因此产品项目可以复用同一份文档装配，不需要自造 mini 应用。
 */
import { appRegistry, resolveRouteRequest } from './registry.ts';
import { routePath } from './links.ts';
import { renderShellDocumentCached } from './render.ts';
import type { AppContext } from './types.ts';
import { esc } from './html.ts';

export type AppDocumentOutcome =
  | { kind: 'redirect'; status: 301; location: string }
  | { kind: 'document'; status: number; html: string };

export interface AppDocumentHostOptions {
  /** 前端资产根；缺省由渲染层定位仓库开发态目录。 */
  frontendDir?: string;
  /** 当前应用实例支持的外壳与它登记过的算法档（外壳 id → 算法档 id 列表），用于校验 `?layout=` 与 `?algorithm=`。 */
  layouts: Readonly<Record<string, readonly string[]>>;
  /** 布局是否真正可装配（槽位声明与样式表都到位）；缺省只校验登记表。 */
  requireLayout?: (layoutId: string) => boolean;
  /** 文档语言，默认 zh-CN。 */
  lang?: string;
}

/** 宿主自身的兜底页面：只在布局不可用或渲染失败时出现，不参与正常渲染路径。 */
function fallbackPage(title: string, body: string, lang: string): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

export interface AppDocumentHost {
  /** 请求 → 文档：重定向、正式文档、404 外壳都在这里收敛。 */
  resolve(url: URL): Promise<AppDocumentOutcome>;
  /** 直接渲染某个路由的文档（静态导出与预览复用）。 */
  render(routeId: string | undefined, params: Record<string, string> | undefined, layoutId?: string, algorithmId?: string): Promise<string>;
}

export function createAppDocumentHost(ctx: AppContext, options: AppDocumentHostOptions): AppDocumentHost {
  const lang = options.lang ?? 'zh-CN';
  const layouts = Object.keys(options.layouts);
  const renderWith = (layoutId: string, routeId: string | undefined, params: Record<string, string> | undefined, algorithmId?: string): Promise<string> =>
    renderShellDocumentCached(ctx, {
      ...(options.frontendDir === undefined ? {} : { frontendDir: options.frontendDir }),
      layoutId,
      ...(algorithmId === undefined ? {} : { algorithm: algorithmId }),
      ...(routeId === undefined ? {} : { routeId }),
      ...(params === undefined ? {} : { params }),
    });

  const documentOrFailure = async (layoutId: string, routeId: string | undefined, params: Record<string, string> | undefined, status = 200, algorithmId?: string): Promise<AppDocumentOutcome> => {
    try {
      return { kind: 'document', status, html: await renderWith(layoutId, routeId, params, algorithmId) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        kind: 'document',
        status: 500,
        html: fallbackPage('布局无法承载当前导航', `<p>${esc(message)}</p>`, lang),
      };
    }
  };

  return {
    async resolve(url: URL): Promise<AppDocumentOutcome> {
      const layoutId = url.searchParams.get('layout') ?? 'region-5';
      if (!Object.prototype.hasOwnProperty.call(options.layouts, layoutId)
        || (options.requireLayout !== undefined && !options.requireLayout(layoutId))) {
        return {
          kind: 'document',
          status: 400,
          html: fallbackPage('布局不可用', `<p>不支持的布局：${esc(layoutId)}。可用布局：${esc(layouts.join('、'))}。</p>`, lang),
        };
      }
      const pathname = decodeURIComponent(url.pathname);
      // 算法档：同一套外壳下的并列排法。校验它的唯一事实源是外壳登记的那份清单，
      // 不在清单里就是 400，不静默落回默认档——否则「切了没反应」会被当成渲染 bug。
      const requestedAlgorithm = url.searchParams.get('algorithm');
      const algorithmId = requestedAlgorithm === null || requestedAlgorithm === '' ? undefined : requestedAlgorithm;
      if (algorithmId !== undefined && !(options.layouts[layoutId] ?? []).includes(algorithmId)) {
        return {
          kind: 'document',
          status: 400,
          html: fallbackPage('算法档不可用', `<p>${esc(layoutId)} 没有算法档 ${esc(algorithmId)}。可用算法：${esc((options.layouts[layoutId] ?? []).join('、'))}。</p>`, lang),
        };
      }
      const legacyRoute = url.searchParams.get('route');
      const resolved = legacyRoute !== null && appRegistry().routes.has(legacyRoute)
        ? { routeId: legacyRoute, params: {} }
        : resolveRouteRequest(ctx, pathname, url.searchParams);
      if (resolved === null) {
        // 未命中任何已登记路由：仍然给外壳文档（导航可用），但状态必须是 404。
        return documentOrFailure(layoutId, undefined, undefined, 404, algorithmId);
      }
      // 目录路径是唯一地址：缺尾斜杠先重定向，避免同一页拿到两个地址（ADR-20261230 D4）。
      if (pathname !== '/' && !pathname.endsWith('/')) {
        const query = url.searchParams.toString();
        return { kind: 'redirect', status: 301, location: `${routePath(resolved.routeId)}${query === '' ? '' : `?${query}`}` };
      }
      return documentOrFailure(layoutId, resolved.routeId, resolved.params, 200, algorithmId);
    },
    render(routeId, params, layoutId = 'region-5', algorithmId): Promise<string> {
      return renderWith(layoutId, routeId, params, algorithmId);
    },
  };
}

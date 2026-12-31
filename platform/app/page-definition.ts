import type { PageLayoutId } from '../public/contracts/page-layout/src/index.ts';
/**
 * 页面声明契约：路由只声明 `load`（取数）与 `view`（纯视图函数），平台负责匹配、求值与文档拼装。
 *
 * 这一层是全平台唯一的页面声明模型（ADR-20261230 D2 / D9）：
 * - 产品站点按 URL 路径声明（`path` + `PageLoadContext`）；
 * - 控制台模块按路由表登记同一契约（见 `types.ts` 的 `ModuleRoutePage`，共享 `view` 纯函数与 `load` 异步能力）；
 * - `view` 返回框架节点（类型为 `unknown`），本文件不 import React / Vue；序列化经注入的渲染器完成。
 */
import type { ProductDocument } from './product-host.ts';

export interface PageLoadContext {
  /** 请求地址：`load` 只从它取值，不读全局。 */
  readonly url: URL;
  /** 路径参数，来自 `:name` 段。 */
  readonly params: Readonly<Record<string, string>>;
}

export interface PageDefinition<Data> {
  /** 路由路径，参数段写作 `:name`；`/` 表示站点根。 */
  readonly path: string;
  /** 取数：构建期、服务端或客户端求值，支持同步与异步，返回可序列化数据。 */
  readonly load: (context: PageLoadContext) => Data | Promise<Data>;
  /** 视图：纯函数，输入数据输出框架节点，不做取数、不读全局状态。 */
  readonly view: (data: Data) => unknown;
  /** 文档标题：常量或由数据推导。 */
  readonly title?: string | ((data: Data) => string);
  /** 标题随数据推导的显式写法；优先于 `title` 函数之外时与模块页 `titleOf` 对齐。 */
  readonly titleOf?: (data: Data) => string;
  /** 该页额外样式表（相对站点根）。 */
  readonly stylesheets?: readonly string[];
  /** 该页内容区分区；缺省 single。要主从/双栏必须显式声明，外壳据此切格。 */
  readonly layout?: PageLayoutId;
  /** 该页渲染时机；缺省跟随应用形态。 */
  readonly renderMode?: 'static' | 'ssr' | 'csr';
}

/** 页面标题的唯一推导规则：titleOf 优先，其次函数型 title / 静态 title，最后兜底。 */
export function resolvePageTitle<Data>(
  declaration: { readonly title?: string | ((data: Data) => string); readonly titleOf?: (data: Data) => string },
  data: Data,
  fallback = '',
): string {
  if (declaration.titleOf !== undefined) return declaration.titleOf(data);
  const title = declaration.title;
  return typeof title === 'function' ? title(data) : title ?? fallback;
}

/** 把框架节点变成标记：React 用 renderToStaticMarkup/renderToString，Vue 用异步 renderToString，管线统一 await。 */
export type PageRenderer = (node: unknown) => string | Promise<string>;

export interface PageResolverOptions {
  readonly render: PageRenderer;
  /** 声明未给标题时的兜底标题。 */
  readonly fallbackTitle?: string;
  /** 站点默认渲染时机；页面自身 `renderMode` 优先。`csr` 首屏只产空挂载点与数据。 */
  readonly renderMode?: 'static' | 'ssr' | 'csr';
}

/** 编好的路由条目：路径匹配用 `segments`，内容求值用 `evaluate`，类型已在闭包里收敛。 */
export interface PageEntry {
  readonly path: string;
  readonly segments: readonly string[];
  readonly renderMode?: 'static' | 'ssr' | 'csr';
  readonly evaluate: (url: URL, params: Readonly<Record<string, string>>, options: PageResolverOptions) => Promise<ProductDocument>;
}

/** 归一化路径：去掉尾部斜杠，根保持 `/`。 */
export function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** 把页面声明编成路由条目：这是声明的唯一入口，路由表只装编好的条目。 */
export function definePage<Data>(definition: PageDefinition<Data>): PageEntry {
  const segments = normalizePath(definition.path).split('/').filter((segment) => segment !== '');
  return {
    path: definition.path,
    segments,
    ...(definition.renderMode === undefined ? {} : { renderMode: definition.renderMode }),
    async evaluate(url, params, options) {
      const data = await definition.load({ url, params });
      const mode = definition.renderMode ?? options.renderMode ?? 'ssr';
      // `csr` 首屏只产空挂载点：既没有服务端标记，也不下发应用载荷（客户端自己取数与渲染）。
      const hydrated = mode === 'csr'
        ? {}
        : { markup: await options.render(definition.view(data)), data };
      return {
        title: resolvePageTitle(definition, data, options.fallbackTitle ?? ''),
        ...hydrated,
        ...(definition.stylesheets === undefined ? {} : { stylesheets: definition.stylesheets }),
      };
    },
  };
}

function match(segments: readonly string[], pathname: string): Record<string, string> | null {
  const parts = normalizePath(pathname).split('/').filter((segment) => segment !== '');
  if (parts.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let index = 0; index < segments.length; index += 1) {
    const expected = segments[index] as string;
    const actual = parts[index] as string;
    if (expected.startsWith(':')) {
      params[expected.slice(1)] = decodeURIComponent(actual);
      continue;
    }
    if (expected !== actual) return null;
  }
  return params;
}

/**
 * 把路由条目编成「请求地址 → 文档」的解析器：命中返回文档，未命中返回 `null` 交给宿主统一 404。
 */
export function createPageResolver(
  entries: readonly PageEntry[],
  options: PageResolverOptions,
): (url: URL) => Promise<ProductDocument | null> {
  return async (url) => {
    for (const entry of entries) {
      const params = match(entry.segments, url.pathname);
      if (params === null) continue;
      return await entry.evaluate(url, params, options);
    }
    return null;
  };
}

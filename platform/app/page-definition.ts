/**
 * 页面声明契约：路由只声明 `load`（取数）与 `view`（纯组件），平台负责匹配、求值与文档拼装。
 *
 * 这一层的意义是让「页面」不再等于「一段拼 HTML 的脚本」：换框架只换 `PageRenderer`，
 * 静态导出、SSR、纯前端三种形态消费同一份声明（ADR-20261230 D2 / D9）。
 *
 * 路由表里有不同数据类型，用 `definePage` 把它们编成同一条不透明条目，
 * 类型在闭包里各自收敛，路由表本身不需要 `any`。
 *
 * 运行时无关：只用标准 URL 与普通对象；标记由注入的渲染器产出，平台不假定 React 或 Vue。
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
  /** 取数：构建期或服务端求值，返回可序列化数据。 */
  readonly load: (context: PageLoadContext) => Data | Promise<Data>;
  /** 视图：纯函数，输入数据输出框架节点，不做取数、不读全局状态。 */
  readonly view: (data: Data) => unknown;
  /** 文档标题：常量或由数据推导。 */
  readonly title?: string | ((data: Data) => string);
  /** 该页额外样式表（相对站点根）。 */
  readonly stylesheets?: readonly string[];
  /** 该页渲染时机；缺省跟随应用形态。 */
  readonly renderMode?: 'static' | 'ssr' | 'csr';
}

/** 把框架节点变成标记：React 用 renderToStaticMarkup，Vue 用 renderToString，平台不关心。 */
export type PageRenderer = (node: unknown) => string;

export interface PageResolverOptions {
  readonly render: PageRenderer;
  /** 声明未给标题时的兜底标题。 */
  readonly fallbackTitle?: string;
}

/** 编好的路由条目：路径匹配用 `segments`，内容求值用 `evaluate`，类型已在闭包里收敛。 */
export interface PageEntry {
  readonly path: string;
  readonly segments: readonly string[];
  readonly evaluate: (url: URL, params: Readonly<Record<string, string>>, options: PageResolverOptions) => Promise<ProductDocument>;
}

/** 归一化路径：去掉尾部斜杠，根保持 `/`。 */
export function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * 把页面声明编成路由条目：这是声明的唯一入口，路由表只装编好的条目。
 */
export function definePage<Data>(definition: PageDefinition<Data>): PageEntry {
  const segments = normalizePath(definition.path).split('/').filter((segment) => segment !== '');
  return {
    path: definition.path,
    segments,
    async evaluate(url, params, options) {
      const data = await definition.load({ url, params });
      const title = definition.title;
      return {
        title: typeof title === 'function' ? title(data) : title ?? options.fallbackTitle ?? '',
        // 路由级形态优先于应用形态：`csr` 的页不出首屏标记，交给浏览器求值。
        markup: definition.renderMode === 'csr' ? '' : options.render(definition.view(data)),
        data,
        ...(definition.stylesheets ? { stylesheets: definition.stylesheets } : {}),
        ...(definition.renderMode ? { renderMode: definition.renderMode } : {}),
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

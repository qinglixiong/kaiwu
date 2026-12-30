/**
 * 产品应用宿主：把「用框架渲染出来的页面」拼成完整文档，并处理静态资源与业务接口。
 *
 * 与 `host.ts` 的区别：那个是平台控制台自己的宿主，带布局解析与控制台外壳；这里是产品项目复用的
 * 通用骨架——文档由平台生成（不再是模板里手写 `<!--ssr-outlet-->` 占位再字符串替换），
 * 页面内容由产品用自己选定的框架渲染，数据以同一份 JSON 下发供客户端 hydration。
 *
 * 运行时无关：本文件只用 `node:http` 之外的标准数据（字符串、URL），静态文件读取由调用方注入的目录决定；
 * 要在 Workers 等环境运行时，替换本文件底部的 `serveStatic` 实现即可（ADR-0079）。
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export interface ProductDocument {
  readonly title: string;
  /** 首屏标记：由产品用自己的框架渲染，平台不关心它是 React、Vue 还是别的。 */
  readonly markup: string;
  /** 与首屏标记同源的数据，序列化后在同一份文档里下发。 */
  readonly data: unknown;
  /** 额外样式表（相对站点根），按顺序注入。 */
  readonly stylesheets?: readonly string[];
  /** 该页渲染时机；`csr` 表示首屏标记交给浏览器求值，服务端只出骨架。 */
  readonly renderMode?: 'static' | 'ssr' | 'csr';
}

export interface ProductAppHostOptions {
  /** 构建产物目录，静态资源只从这里读。 */
  readonly distDir: string;
  /** 页面路由：返回文档或 null（未命中，交给静态资源与 404）。 */
  readonly renderPage: (url: URL) => Promise<ProductDocument | null>;
  /** 业务接口：路径 → 处理函数，返回可 JSON 序列化的值。 */
  readonly api?: Readonly<Record<string, (url: URL) => Promise<unknown> | unknown>>;
  /** 客户端入口脚本（相对站点根），缺省 `app.js`。 */
  readonly clientEntry?: string;
  /** 页面解析器：给了就自动提供 `/api/data`，让客户端按路径取同一份 `load` 结果。 */
  readonly pageResolver?: (url: URL) => Promise<ProductDocument | null>;
}

/** 数据接口载荷上限：超过说明页面 `load` 返回了不该塞进响应体的东西。 */
const DATA_PAYLOAD_LIMIT = 1024 * 1024;

/** 缓存语义：文档不缓存，静态资源可短缓存；带摘要的产物才给长缓存。 */
function cacheControl(contentType: string): string {
  if (contentType.startsWith('text/html')) return 'no-cache';
  return 'public, max-age=3600';
}

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

/** 序列化进内联脚本：`<` 转义，避免数据里出现 `</script>` 提前闭合。 */
function inlineJson(value: unknown): string {
  return JSON.stringify(value ?? null).replace(/</g, '\\u003c');
}

/** 文档渲染选项：客户端入口地址、资源前缀、或直接内联客户端脚本（静态导出用）。 */
export interface RenderProductOptions {
  /** 客户端入口脚本（站点根相对），缺省 `app.js`。 */
  readonly clientEntry?: string;
  /** 资源地址前缀：服务端 `/`，静态导出 `./`。 */
  readonly base?: string;
  /** 内联客户端脚本源码：给了就内联，不再外链（`file://` 打开也能跑）。 */
  readonly inlineClient?: string;
}

export function renderProductDocument(document: ProductDocument, options: RenderProductOptions = {}): string {
  const base = options.base ?? '/';
  const assetUrl = (href: string): string => base + href.replace(/^\//, '');
  const sheets = (document.stylesheets ?? []).map((href) => `<link rel="stylesheet" href="${escapeHtml(assetUrl(href))}" />`).join('');
  const client = options.inlineClient === undefined
    ? `<script type="module" src="${escapeHtml(assetUrl(options.clientEntry ?? 'app.js'))}"></script>`
    : `<script type="module">${options.inlineClient.replace(/<\/script/gi, '<\\/script')}</script>`;
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(document.title)}</title>`,
    sheets,
    '</head>',
    '<body>',
    `<div id="app">${document.markup}</div>`,
    `<script>window.__KAIWU_PRODUCT__=${inlineJson(document.data)};</script>`,
    client,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** 未命中页面：给一个能读的 404，而不是裸文本；路由不命中由平台统一兜底。 */
function notFoundPage(pathname: string): string {
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>找不到页面</title></head>',
    '<body><main><h1>找不到页面</h1>',
    `<p>地址不存在：${escapeHtml(pathname)}</p>`,
    '<p><a href="/">回到首页</a></p></main></body>',
    '</html>',
    '',
  ].join('\n');
}

export function createProductAppHost(options: ProductAppHostOptions): (request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse) => void {
  const distDir = path.resolve(options.distDir);
  const clientEntry = options.clientEntry ?? 'app.js';

  const serveStatic = async (url: URL): Promise<{ status: number; contentType: string; body: string | Buffer }> => {
    const decoded = decodeURIComponent(url.pathname);
    const target = path.resolve(distDir, decoded.replace(/^\//, ''));
    if (target !== distDir && !target.startsWith(distDir + path.sep)) {
      return { status: 403, contentType: 'text/plain; charset=utf-8', body: 'Forbidden\n' };
    }
    try {
      const body = await readFile(target);
      return { status: 200, contentType: MIME[path.extname(target)] ?? 'application/octet-stream', body };
    } catch {
      return { status: 404, contentType: 'text/plain; charset=utf-8', body: 'Not Found\n' };
    }
  };

  return (request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === '/api/data') {
        const target = new URL(url.searchParams.get('path') ?? '/', url.origin);
        const document = await options.pageResolver?.(target);
        if (!document) {
          response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
          response.end(JSON.stringify({ error: 'not-found', path: target.pathname }) + '\n');
          return;
        }
        const body = JSON.stringify({ data: document.data ?? null });
        if (body.length > DATA_PAYLOAD_LIMIT) {
          response.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
          response.end(JSON.stringify({ error: 'payload-too-large', limit: DATA_PAYLOAD_LIMIT }) + '\n');
          return;
        }
        response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        response.end(body + '\n');
        return;
      }
      const handler = options.api?.[url.pathname];
      if (handler) {
        const payload = await handler(url);
        response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(payload ?? null) + '\n');
        return;
      }
      const document = await options.renderPage(url);
      if (document) {
        // 路由级 `csr`：服务端不输出首屏标记，避免与浏览器求值结果不一致。
        const payload = document.renderMode === 'csr' ? { ...document, markup: '' } : document;
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
        response.end(renderProductDocument(payload, { clientEntry }));
        return;
      }
      if (url.pathname === '/' || path.posix.extname(url.pathname) === '') {
        response.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
        response.end(notFoundPage(url.pathname));
        return;
      }
      const asset = await serveStatic(url);
      response.writeHead(asset.status, { 'content-type': asset.contentType, 'cache-control': cacheControl(asset.contentType) });
      response.end(asset.body);
    })().catch(() => {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Internal Server Error\n');
      }
    });
  };
}

/**
 * 产品应用宿主：把静态资源与业务接口挂到一个 `node:http` 处理器上。
 *
 * 文档骨架不在这里，在 `product-document.ts`（纯函数、零运行时依赖）：构建期静态导出与运行期宿主
 * 共用同一份骨架，模板不再保存静态 html 副本。本文件只负责「请求进来怎么分发」——接口、页面、静态资源。
 *
 * 与 `host.ts` 的区别：那个是平台控制台自己的宿主，带布局解析与控制台外壳；这里是产品项目复用的
 * 通用宿主，页面内容由产品用自己选定的框架渲染，数据以同一份 JSON 下发供客户端 hydration。
 *
 * 运行时无关：静态文件读取由调用方注入的目录决定；要在 Workers 等环境运行时，替换本文件底部的
 * `serveStatic` 实现即可（ADR-0079）。
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { renderProductDocument, type ProductDocument } from './product-document.ts';

export { renderProductDocument };
export type { ProductDocument, RenderProductOptions } from './product-document.ts';

export interface ProductAppHostOptions {
  /** 构建产物目录，静态资源只从这里读。 */
  readonly distDir: string;
  /** 页面路由：返回文档或 null（未命中，交给静态资源与 404）。 */
  readonly renderPage: (url: URL) => Promise<ProductDocument | null>;
  /** 业务接口：路径 → 处理函数，返回可 JSON 序列化的值。 */
  readonly api?: Readonly<Record<string, (url: URL) => Promise<unknown> | unknown>>;
  /** 客户端入口脚本（相对站点根），缺省 `app.js`。 */
  readonly clientEntry?: string;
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
      const handler = options.api?.[url.pathname];
      if (handler) {
        const payload = await handler(url);
        response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(payload ?? null) + '\n');
        return;
      }
      const document = await options.renderPage(url);
      if (document) {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(renderProductDocument(document, { clientEntry }));
        return;
      }
      if (url.pathname === '/' || path.posix.extname(url.pathname) === '') {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Not Found\n');
        return;
      }
      const asset = await serveStatic(url);
      response.writeHead(asset.status, { 'content-type': asset.contentType });
      response.end(asset.body);
    })().catch(() => {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('Internal Server Error\n');
      }
    });
  };
}

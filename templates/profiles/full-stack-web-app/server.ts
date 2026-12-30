/**
 * 全栈入口：文档由平台宿主生成，页面标记用 React 渲染后交给同一份宿主；
 * 静态资源、404 与业务接口都由 `#kaiwu/app-host` 处理，模板只写自己的数据和路由。
 */
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createProductAppHost, renderProductDocument, type ProductDocument } from '#kaiwu/app-host';
import { build } from './build.ts';
import { createPageResolver } from '#kaiwu/page-definition';
import { homeData, pages } from './src/pages.ts';
import type { AppData } from './src/app.ts';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');

/** 路由求值器：页面只声明 `load` 与 `view`，匹配、取数与拼装都由平台契约完成。 */
const resolvePage = createPageResolver(pages, {
  render: (node) => renderToStaticMarkup(node as React.ReactElement),
  fallbackTitle: '{{title}}',
});

/** 首页数据：与页面声明同源，接口与健康检查不另写一份。 */
export function appData(): AppData {
  return homeData();
}

/** 一页文档：标题、首屏标记、同源数据与样式表；内容由产品决定，文档骨架由平台决定。 */
export async function pageDocument(url: URL = new URL('/', 'http://localhost')): Promise<ProductDocument> {
  const document = await resolvePage(url);
  if (document === null) throw new Error(`没有匹配的页面声明：${url.pathname}`);
  return document;
}

/** 渲染完整文档：不读占位模板，也不做字符串替换。 */
export async function renderDocument(url: URL = new URL('/', 'http://localhost')): Promise<string> {
  return renderProductDocument(await pageDocument(url));
}

async function main(): Promise<void> {
  await build();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const handler = createProductAppHost({
    distDir: dist,
    renderPage: resolvePage,
    pageResolver: resolvePage,
    api: {
      '/api/health': () => {
        const data = appData();
        return { ok: data.serviceOk, name: '{{id}}', greeting: data.greeting };
      },
    },
  });
  const server = createServer(handler);
  server.listen(port, host, () => console.log(`[{{id}}] 已启动：http://${host}:${port}/`));
  const shutdown = (): void => { server.close(() => process.exit(0)); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();

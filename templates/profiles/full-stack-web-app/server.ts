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
import { App, type AppData } from './src/app.ts';
import { formatGreeting } from './src/shared.ts';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');

/** 页面数据：服务端唯一来源，序列化后与首屏标记一起下发，客户端用同一份数据 hydration。 */
export function appData(): AppData {
  return { title: '{{title}}', greeting: formatGreeting('{{title}}'), serviceOk: true };
}

/** 一页文档：标题、首屏标记、同源数据与样式表；内容由产品决定，文档骨架由平台决定。 */
export function pageDocument(data: AppData = appData()): ProductDocument {
  return {
    title: data.title,
    markup: renderToStaticMarkup(React.createElement(App, data)),
    data,
    stylesheets: ['/components.css', '/styles.css'],
  };
}

/** 渲染完整文档：不读占位模板，也不做字符串替换。 */
export async function renderDocument(data: AppData = appData()): Promise<string> {
  return renderProductDocument(pageDocument(data));
}

async function main(): Promise<void> {
  await build();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const handler = createProductAppHost({
    distDir: dist,
    renderPage: async (url) => (url.pathname === '/' ? pageDocument() : null),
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

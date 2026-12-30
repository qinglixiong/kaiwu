/**
 * 全栈入口：服务端用框架渲染页面标记并注入同一份数据，静态资源直接读 dist。
 * 渲染与 hydration 使用同一份组件，客户端脚本由构建期打包，运行时零第三方依赖。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from './build.ts';
import { App, type AppData } from './src/app.ts';
import { formatGreeting } from './src/shared.ts';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
const OUTLET = '<!--ssr-outlet-->';
const DATA_SLOT = '/*app-data*/null';
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

/** 页面数据：服务端唯一来源，序列化后与首屏标记一起下发，客户端用同一份数据 hydration。 */
export function appData(): AppData {
  return { title: '{{title}}', greeting: formatGreeting('{{title}}'), serviceOk: true };
}

/** 把 dist 页面模板替换为完整文档：预渲染出口与数据槽位都必须命中，避免出现半渲染页面。 */
export async function renderDocument(data: AppData = appData()): Promise<string> {
  const template = await readFile(join(dist, 'index.html'), 'utf8');
  if (!template.includes(OUTLET)) throw new Error('页面模板缺少预渲染出口：' + OUTLET);
  if (!template.includes(DATA_SLOT)) throw new Error('页面模板缺少数据槽位：' + DATA_SLOT);
  const markup = renderToStaticMarkup(React.createElement(App, data));
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return template.replace(OUTLET, markup).replace(DATA_SLOT, json);
}

async function main(): Promise<void> {
  await build();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createServer((req, res) => {
    void (async () => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (pathname === '/api/health') {
        const data = appData();
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: data.serviceOk, name: '{{id}}', greeting: data.greeting }) + '\n');
        return;
      }
      if (pathname === '/') {
        const html = await renderDocument();
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      const file = resolve(dist, decodeURIComponent(pathname.slice(1)));
      if (file !== dist && !file.startsWith(dist + sep)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Forbidden\n');
        return;
      }
      try {
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not Found\n');
      }
    })().catch(() => {
      if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Internal Server Error\n'); }
    });
  });
  server.listen(port, host, () => console.log(`[{{id}}] 已启动：http://${host}:${port}/`));
  const shutdown = (): void => { server.close(() => process.exit(0)); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();

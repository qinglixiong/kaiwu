/**
 * 独立启动入口：node server.ts
 * 自带前端静态服务 + /api/* 接口 + 本地 JSON 持久化；不经过任何平台装配或配置。
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.ts';

const root = dirname(fileURLToPath(import.meta.url));
const frontendDir = join(root, 'frontend');
const assetsDir = join(root, 'assets');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.md': 'text/plain; charset=utf-8',
};

/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
async function importBuilt<T>(specifier: string): Promise<T> {
  return import(specifier) as Promise<T>;
}

function safeResolve(baseDir: string, relPath: string): string | null {
  const full = resolve(baseDir, relPath);
  return full === baseDir || full.startsWith(`${baseDir}${sep}`) ? full : null;
}

async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
  let baseDir = frontendDir;
  let relPath = 'index.html';
  if (pathname.startsWith('/frontend')) {
    relPath = pathname.replace(/^\/frontend\/?/, '') || 'index.html';
  } else if (pathname.startsWith('/assets/')) {
    baseDir = assetsDir;
    relPath = pathname.replace(/^\/assets\//, '');
  } else if (pathname !== '/' && pathname !== '/index.html') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not Found\n');
    return;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(relPath);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad Request\n');
    return;
  }
  const file = safeResolve(baseDir, decoded);
  if (!file) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Forbidden\n');
    return;
  }
  try {
    const content = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(content);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not Found\n');
  }
}

interface StartOptions {
  port?: number;
  host?: string;
  dataFile?: string;
}

export async function startServer(options: StartOptions = {}) {
  await build();
  const { handleApi } = await importBuilt<typeof import('./backend/http.ts')>('./backend/dist/http.mjs');
  const port = options.port ?? Number(process.env.PORT || 5199);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const dataFile = options.dataFile ?? process.env.STANDALONE_DATA_FILE ?? join(root, '.data', 'todos.json');
  const ctx = { store: { dataFile }, serviceName: 'standalone-todos' };

  const server = createServer((req, res) => {
    void (async () => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (await handleApi(req, res, ctx)) return;
      await serveStatic(req, res, pathname);
    })().catch(() => {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error\n');
      }
    });
  });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, () => done());
  });
  return { server, port, host, dataFile, root };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = await startServer();
  console.log(`[standalone] 独立服务已启动：http://${started.host}:${started.port}/`);
  console.log(`[standalone] 数据文件：${started.dataFile}`);
  const shutdown = () => started.server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

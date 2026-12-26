/** 独立启动入口：node server.ts（自带静态页面、/admin-api/* 与本地 JSON 持久化）。 */
import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import CONSTANTS from './contracts/constants.json' with { type: 'json' };
import { build } from './build.ts';

const root = dirname(fileURLToPath(import.meta.url));
const frontendDir = join(root, 'frontend');
const assetsDir = join(root, 'frontend', 'static');
const copiedAssetsDir = join(root, 'assets');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.md': 'text/plain; charset=utf-8',
};

/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
async function importBuilt<T>(specifier: string): Promise<T> {
  return import(specifier) as Promise<T>;
}

function safeResolve(baseDir: string, relPath: string): string | null {
  const full = resolve(baseDir, relPath);
  return full === baseDir || full.startsWith(`${baseDir}${sep}`) ? full : null;
}

async function serveStatic(res: ServerResponse, pathname: string): Promise<void> {
  let baseDir = frontendDir;
  let relPath = 'index.html';
  if (pathname.startsWith('/frontend/')) relPath = pathname.replace(/^\/frontend\//, '');
  else if (pathname.startsWith('/assets/')) {
    baseDir = assetsDir;
    relPath = pathname.replace(/^\/assets\//, '');
  } else if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  } else if (pathname !== '/' && pathname !== '/index.html' && pathname !== '/logo.png') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not Found\n');
    return;
  }
  let decoded;
  try { decoded = decodeURIComponent(relPath); } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad Request\n');
    return;
  }
  let file = safeResolve(baseDir, decoded);
  if (pathname.startsWith('/assets/') && (!file || !existsSync(file))) {
    const copied = safeResolve(copiedAssetsDir, decoded);
    if (copied && existsSync(copied)) file = copied;
  }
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
  const [{ handleApi }, { createStore }, data] = await Promise.all([
    importBuilt<typeof import('./backend/http.ts')>('./backend/dist/http.mjs'),
    importBuilt<typeof import('./backend/store.ts')>('./backend/dist/store.mjs'),
    importBuilt<typeof import('./backend/data.ts')>('./backend/dist/data.mjs'),
  ]);
  const port = options.port ?? Number(process.env.PORT || CONSTANTS.DEFAULT_PORT);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const dataFile = options.dataFile ?? process.env.COOLADMIN_DATA_FILE ?? join(root, '.data', 'cooladmin.json');
  const store = createStore(dataFile);
  const saved = await store.read();
  if (saved) data.restore(saved);
  else await store.write(data.snapshot());
  const ctx = {
    serviceName: CONSTANTS.SERVICE_NAME,
    persist: () => store.write(data.snapshot()),
  };

  const server = createServer((req, res) => {
    void (async () => {
      const method = (req.method ?? 'GET').toUpperCase();
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      const handled = await handleApi(req, res, ctx);
      if (handled && (method === 'POST' || method === 'PUT' || method === 'DELETE')) await ctx.persist();
      if (handled) return;
      await serveStatic(res, pathname);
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
  console.log(`[cooladmin] 独立服务已启动：http://${started.host}:${started.port}/`);
  console.log(`[cooladmin] 数据文件：${started.dataFile}`);
  const shutdown = () => started.server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

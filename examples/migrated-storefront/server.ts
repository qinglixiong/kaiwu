/**
 * 独立启动入口：一条 node server.ts 即可运行。
 * 自带静态页面服务 + /api/* + 本地持久化（file / sqlite），不经过任何平台装配或配置。
 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import CONSTANTS from './contracts/constants.json' with { type: 'json' };
import type { StoreKind } from './contracts/types.d.ts';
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
};

/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
async function importBuilt<T>(specifier: string): Promise<T> {
  return import(specifier) as Promise<T>;
}

function storeKindOf(value: string): StoreKind {
  if (value === 'file' || value === 'sqlite') return value;
  throw new Error(`未知数据后端：${value}`);
}

function safeResolve(baseDir: string, relPath: string): string | null {
  const full = resolve(baseDir, relPath);
  return full === baseDir || full.startsWith(`${baseDir}${sep}`) ? full : null;
}

async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
  let baseDir = frontendDir;
  let relPath = 'index.html';
  if (pathname === '/catalog' || pathname === '/orders') {
    relPath = 'index.html';
  } else if (pathname.startsWith('/frontend/')) {
    relPath = pathname.replace(/^\/frontend\//, '');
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
  backend?: StoreKind;
  port?: number;
  host?: string;
  dataFile?: string;
}

export async function startServer(options: StartOptions = {}) {
  await build();
  const [{ handleApi }, { createStore }, { createAuth }, { seed }] = await Promise.all([
    importBuilt<typeof import('./backend/http.ts')>('./backend/dist/http.mjs'),
    importBuilt<typeof import('./backend/store.ts')>('./backend/dist/store.mjs'),
    importBuilt<typeof import('./backend/auth.ts')>('./backend/dist/auth.mjs'),
    importBuilt<typeof import('./backend/seed.ts')>('./backend/dist/seed.mjs'),
  ]);
  const backend = storeKindOf(options.backend ?? process.env.STOREFRONT_BACKEND ?? CONSTANTS.DEFAULT_BACKEND);
  const port = options.port ?? Number(process.env.PORT || CONSTANTS.DEFAULT_PORT);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const dataFile = options.dataFile
    ?? process.env.STOREFRONT_DATA_FILE
    ?? join(root, '.data', backend === 'sqlite' ? 'storefront.sqlite' : 'storefront.json');
  const store = createStore(backend, dataFile);
  await store.init(seed);
  const ctx = { store, auth: createAuth(), backend, serviceName: 'migrated-storefront' };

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
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  return { server, port: actualPort, host, backend, dataFile, root, close: () => { store.close(); return new Promise<void>((done) => server.close(() => done())); } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = await startServer();
  console.log(`[migrated-storefront] 独立服务已启动：http://${started.host}:${started.port}/`);
  console.log(`[migrated-storefront] 数据后端：${started.backend} · 数据文件：${started.dataFile}`);
  const shutdown = () => { started.server.close(() => process.exit(0)); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

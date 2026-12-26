/**
 * 独立启动入口：node server.ts 即可运行；启动前自动构建 dist。
 * 自带静态页面与 /api/* 路由，不经过平台装配或配置。
 */
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ApiResponse } from './contracts/types.d.ts';
import CONSTANTS from './contracts/constants.json' with { type: 'json' };
import { build } from './build.ts';

const root = dirname(fileURLToPath(import.meta.url));
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

interface BackendHttpModule {
  routeApi(method: string, pathname: string): ApiResponse | null;
}

function safeResolve(baseDir: string, relPath: string): string | null {
  const full = resolve(baseDir, relPath);
  return full === baseDir || full.startsWith(`${baseDir}${sep}`) ? full : null;
}

export async function startServer(options: { port?: number; host?: string } = {}): Promise<{
  server: Server;
  port: number;
  host: string;
  root: string;
  close: () => Promise<void>;
}> {
  await build();
  const { routeApi } = await import(pathToFileURL(join(root, 'backend/dist/http.mjs')).href) as BackendHttpModule;
  const port = options.port ?? Number(process.env.PORT || CONSTANTS.DEFAULT_PORT);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const server = createServer((req, res) => {
    void (async () => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      const routed = routeApi((req.method ?? 'GET').toUpperCase(), pathname);
      if (routed) {
        res.writeHead(routed.status, { 'content-type': 'application/json; charset=utf-8' });
        res.end(`${JSON.stringify(routed.body)}\n`);
        return;
      }
      let baseDir = join(root, 'frontend');
      let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/frontend\//, '');
      if (pathname.startsWith('/frontend/')) baseDir = join(root, 'frontend');
      else if (pathname !== '/' && pathname !== '/index.html') {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not Found\n');
        return;
      }
      const file = safeResolve(baseDir, decodeURIComponent(relPath));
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
  return { server, port: actualPort, host, root, close: () => new Promise<void>((done) => server.close(() => done())) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = await startServer();
  console.log(`[${CONSTANTS.SERVICE_NAME}] 独立服务已启动：http://${started.host}:${started.port}/`);
  const shutdown = () => { started.server.close(() => process.exit(0)); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
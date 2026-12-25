/** 独立启动入口：node server.ts（纯静态布局 + 轻量 /api，不依赖派生站点生成器）。 */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import CONSTANTS from './contracts/constants.json' with { type: 'json' };
import { build } from './build.ts';

const root = dirname(fileURLToPath(import.meta.url));
const frontendDir = join(root, 'frontend');
const assetsDir = join(root, 'assets');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.md': 'text/plain; charset=utf-8',
};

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
  } else if (pathname !== '/' && pathname !== '/index.html') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not Found\n');
    return;
  }
  let decoded: string;
  try { decoded = decodeURIComponent(relPath); } catch {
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

interface StartServerOptions {
  port?: number | undefined;
  host?: string | undefined;
  notesFile?: string | undefined;
}

async function importTyped<T>(specifier: string): Promise<T> {
  return (await import(specifier)) as T;
}

export async function startServer(options: StartServerOptions = {}) {
  await build();
  const { handleApi } = await importTyped<typeof import('./backend/http.ts')>('./backend/dist/http.mjs');
  const port = options.port ?? Number(process.env.PORT || CONSTANTS.DEFAULT_PORT);
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const notesFile = options.notesFile ?? process.env.CONSOLE_NOTES_FILE ?? join(root, CONSTANTS.NOTES_FILE);
  const ctx = { notesFile };

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (await handleApi(req, res, ctx)) return;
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
  return { server, port, host, notesFile, root };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = await startServer();
  console.log(`[console] 独立服务已启动：http://${started.host}:${started.port}/`);
  console.log(`[console] 笔记文件：${started.notesFile}`);
  const shutdown = () => started.server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

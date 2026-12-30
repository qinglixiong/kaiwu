/**
 * 产品通用 Node HTTP Host（不依赖平台控制台模块）：把 Node HTTP 请求桥接为 Web 标准 `Request` / `Response`。
 * 只导出工厂函数，不在模块加载时监听端口；调用方注入 `handle` 处理函数即可复用页面渲染器。
 */
import http from 'node:http';
import { Readable } from 'node:stream';

export interface NodeHttpHostApplication {
  handle(request: Request): Promise<Response> | Response;
}

export interface NodeHttpHostOptions {
  readonly port?: number;
  readonly hostname?: string;
}

export interface NodeHttpHostHandle {
  readonly address: string;
  close(): Promise<void>;
}

function toRequest(req: http.IncomingMessage, baseOrigin: string): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else headers.set(key, value);
  }
  const method = req.method ?? 'GET';
  const url = new URL(req.url ?? '/', baseOrigin).toString();
  if (method === 'GET' || method === 'HEAD') return new Request(url, { method, headers });
  const init: RequestInit & { duplex: 'half' } = {
    method,
    headers,
    body: Readable.toWeb(req) as unknown as ReadableStream,
    duplex: 'half',
  };
  return new Request(url, init);
}

async function writeResponse(res: http.ServerResponse, response: Response): Promise<void> {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  res.writeHead(response.status, headers);
  if (response.body === null) {
    res.end();
    return;
  }
  const buf = Buffer.from(await response.arrayBuffer());
  res.end(buf);
}

/** 启动产品 Node HTTP Host；端口传 0 时由系统分配空闲端口，`address` 返回可访问 origin。 */
export async function startNodeHttpHost(
  app: NodeHttpHostApplication,
  options: NodeHttpHostOptions = {},
): Promise<NodeHttpHostHandle> {
  const server = http.createServer((req, res) => {
    const hostHeader = typeof req.headers.host === 'string' && req.headers.host ? req.headers.host : '127.0.0.1';
    Promise.resolve(app.handle(toRequest(req, `http://${hostHeader}`)))
      .then((response) => writeResponse(res, response))
      .catch(() => {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      });
  });
  const hostname = options.hostname ?? '127.0.0.1';
  const port = options.port ?? 0;
  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error): void => reject(err);
    server.once('error', onError);
    server.listen(port, hostname, () => {
      server.off('error', onError);
      resolve();
    });
  });
  const addr = server.address();
  if (addr === null || typeof addr === 'string') {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw new Error('startNodeHttpHost: server did not bind a TCP address');
  }
  return {
    address: `http://${hostname}:${addr.port}`,
    close: () => new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    }),
  };
}

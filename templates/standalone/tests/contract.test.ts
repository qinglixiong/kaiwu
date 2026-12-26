import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../build.ts';

interface FrontendAppModule {
  createHomeViewModel(title: string, health: { status: 'ok'; service: string } | null): {
    title: string;
    service: string;
    healthy: boolean;
    statusText: string;
  };
}

interface BackendRouteResult {
  status: number;
  body: {
    ok: boolean;
    data?: { status?: string; service?: string };
    error?: { code?: string; message?: string };
  };
}

interface BackendHttpModule {
  routeApi(method: string, pathname: string): BackendRouteResult | null;
}

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as {
  SERVICE_NAME: string;
  DEFAULT_PORT: number;
  HEALTH_PATH: string;
};
const { createHomeViewModel } = await import(pathToFileURL(join(root, 'frontend/dist/app.mjs')).href) as FrontendAppModule;
const { routeApi } = await import(pathToFileURL(join(root, 'backend/dist/http.mjs')).href) as BackendHttpModule;

test('前端纯视图模型：健康/等待两态', () => {
  const ok = createHomeViewModel('演示', { status: 'ok', service: constants.SERVICE_NAME });
  assert.equal(ok.healthy, true);
  assert.equal(ok.statusText, '服务健康');
  const waiting = createHomeViewModel('演示', null);
  assert.equal(waiting.healthy, false);
  assert.equal(waiting.statusText, '等待服务');
});

test('后端路由：health 与未知接口', async () => {
  const health = routeApi('GET', constants.HEALTH_PATH);
  assert.ok(health);
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.data?.service, constants.SERVICE_NAME);
  const missing = routeApi('GET', '/api/nope');
  assert.ok(missing);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error?.code, 'NOT_FOUND');
  assert.equal(routeApi('GET', '/'), null);
});

test('HTTP 端到端：首页与 /api/health', async () => {
  const server = createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    const routed = routeApi((req.method ?? 'GET').toUpperCase(), pathname);
    if (routed) {
      res.writeHead(routed.status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(routed.body));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>demo</title>');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  try {
    const html = await fetch(`${base}/`);
    assert.equal(html.status, 200);
    assert.match(await html.text(), /<title>demo<\/title>/);
    const health = await fetch(`${base}${constants.HEALTH_PATH}`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).data.status, 'ok');
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});
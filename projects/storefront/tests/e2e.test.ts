/**
 * 端到端冒烟：独立进程启动 server.ts，验证页面与 /api/*、CRUD、筛选、权限/错误码与重启持久化。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8'));
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8'));

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', () => done()));
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('无法获取探测端口');
  const port = address.port;
  await new Promise<void>((done) => probe.close(() => done()));
  return port;
}

async function start(port: number, dataFile: string): Promise<{ child: ChildProcess; base: string }> {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.ts'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', STOREFRONT_DATA_FILE: dataFile, STOREFRONT_BACKEND: 'file' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout?.on('data', (chunk: Buffer | string) => { logs += String(chunk); });
  child.stderr?.on('data', (chunk: Buffer | string) => { logs += String(chunk); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i += 1) {
    if (child.exitCode !== null) throw new Error(`server.ts 提前退出：${logs}`);
    try {
      const res = await fetch(`${base}${constants.HEALTH_PATH}`);
      if (res.ok) return { child, base };
    } catch {
      // 等待监听就绪
    }
    await new Promise<void>((done) => setTimeout(() => done(), 50));
  }
  await stop(child);
  throw new Error(`server.ts 启动超时：${logs}`);
}

async function stop(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((done) => child.once('exit', () => done())),
    new Promise<void>((done) => setTimeout(() => done(), 1500)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

interface ApiRow {
  id: string;
  name: string;
  sku: string;
  price: number;
  amount: number;
  orderNo: string;
  status: string;
}

interface ApiJson {
  ok: boolean;
  data: {
    backend: string;
    products: number;
    csrf: string;
    row: ApiRow;
    rows: ApiRow[];
  };
  error: { code: string; message: string };
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  withCsrf?: boolean;
}

function makeClient(base: string) {
  let cookie = '';
  let csrf = '';
  return {
    async request(path: string, { method = 'GET', body, withCsrf = false }: RequestOptions = {}): Promise<{ status: number; headers: Headers; body: ApiJson }> {
      const headers: Record<string, string> = {};
      if (cookie) headers.cookie = cookie;
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (withCsrf) headers['x-csrf-token'] = csrf;
      const init: RequestInit = { method, headers };
      if (body !== undefined) init.body = JSON.stringify(body);
      const res = await fetch(`${base}${path}`, init);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0] ?? '';
      const result = { status: res.status, headers: res.headers, body: await res.json() as ApiJson };
      if (result.body?.data?.csrf) csrf = result.body.data.csrf;
      return result;
    },
    async login(username: string, password: string) {
      return this.request(constants.LOGIN_PATH, { method: 'POST', body: { username, password } });
    },
    get csrf() { return csrf; },
  };
}

test('独立启动与端到端冒烟：页面 / API / CRUD / 筛选 / 权限 / 持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'storefront-e2e-'));
  const dataFile = join(dir, 'storefront.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  const admin = makeClient(`http://127.0.0.1:${port}`);
  try {
    running = await start(port, dataFile);
    const { base } = running;

    for (const path of ['/', '/catalog', '/orders']) {
      const page = await fetch(`${base}${path}`);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.ok(html.includes(constants.PAGE_TITLE));
      assert.ok(html.includes('./dist/app.mjs'));
    }
    const bundle = await fetch(`${base}/frontend/dist/app.mjs`);
    assert.equal(bundle.status, 200);
    assert.ok((await bundle.text()).includes('fetch('));
    const distContract = await fetch(`${base}/frontend/dist/contracts/constants.json`);
    assert.equal(distContract.status, 200);
    assert.equal((await distContract.json()).LOW_STOCK_THRESHOLD, constants.LOW_STOCK_THRESHOLD);
    const token = await fetch(`${base}/assets/design-tokens/.provenance.json`);
    assert.equal(token.status, 200);
    const traversal = await fetch(`${base}/${['..', '..', 'etc', 'passwd'].join('/')}`);
    assert.ok(traversal.status === 403 || traversal.status === 404);

    const health = await admin.request(constants.HEALTH_PATH);
    assert.equal(health.status, 200);
    assert.equal(health.body.data.backend, 'file');
    assert.equal(health.body.data.products, 4);
    assert.equal((await admin.request(constants.PRODUCTS_LIST_PATH)).body.error.code, errorCodes.UNAUTHORIZED);
    assert.equal((await admin.request(constants.LOGIN_PATH, { method: 'POST', body: { username: 'admin', password: 'wrong' } })).status, 401);
    assert.equal((await admin.login('admin', 'admin123')).status, 200);
    assert.ok(admin.csrf);

    // 商品 CRUD 与筛选
    const bad = await admin.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true, body: { name: '', price: -1 },
    });
    assert.equal(bad.status, 422);
    assert.equal(bad.body.error.code, errorCodes.VALIDATION_FAILED);
    assert.equal(bad.body.error.message, '商品名称必填');
    const created = await admin.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { name: '端到端商品', sku: 'E2E-1', price: 19.9, stock: 8, status: '在售', note: '冒烟' },
    });
    assert.equal(created.status, 200);
    const productId = created.body.data.row.id;
    const edited = await admin.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { id: productId, name: '端到端商品改', sku: 'E2E-1', price: 29, stock: 6, status: '在售', note: '已编辑' },
    });
    assert.equal(edited.body.data.row.price, 29);
    const filtered = await admin.request(`${constants.PRODUCTS_LIST_PATH}?q=${encodeURIComponent('E2E-1')}`);
    assert.equal(filtered.body.data.rows.length, 1);
    assert.equal(filtered.body.data.rows[0]?.name, '端到端商品改');
    const offShelf = await admin.request(`${constants.PRODUCTS_LIST_PATH}?status=${encodeURIComponent('下架')}`);
    assert.equal(offShelf.body.data.rows.length, 1);
    assert.equal(offShelf.body.data.rows[0]?.sku, 'KW-OLD');

    // 订单 CRUD、状态流转与筛选
    const order = await admin.request(constants.ORDERS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { customer: '端到端客户', orderNo: 'SO-E2E-1', amount: 88.5, status: '待支付', note: '' },
    });
    assert.equal(order.body.data.row.amount, 88.5);
    const orderId = order.body.data.row.id;
    const byCustomer = await admin.request(`${constants.ORDERS_LIST_PATH}?q=${encodeURIComponent('端到端')}`);
    assert.equal(byCustomer.body.data.rows.length, 1);
    assert.equal(byCustomer.body.data.rows[0]?.orderNo, 'SO-E2E-1');
    const byOrderNo = await admin.request(`${constants.ORDERS_LIST_PATH}?q=${encodeURIComponent('SO-E2E')}`);
    assert.equal(byOrderNo.body.data.rows[0]?.id, orderId);
    assert.equal((await admin.request(`${constants.ORDERS_LIST_PATH}?q=${encodeURIComponent('端到端')}&status=${encodeURIComponent('已支付')}`)).body.data.rows.length, 0);
    const flow = await admin.request(constants.ORDERS_STATUS_PATH, {
      method: 'POST', withCsrf: true, body: { id: orderId, status: '已支付' },
    });
    assert.equal(flow.body.data.row.status, '已支付');
    const paid = await admin.request(`${constants.ORDERS_LIST_PATH}?status=${encodeURIComponent('已支付')}`);
    assert.ok(paid.body.data.rows.some((row) => row.orderNo === 'SO-E2E-1'));
    const canceled = await admin.request(`${constants.ORDERS_LIST_PATH}?status=${encodeURIComponent('已取消')}`);
    assert.ok(!canceled.body.data.rows.some((row) => row.orderNo === 'SO-E2E-1'));
    const missing = await admin.request(constants.ORDERS_STATUS_PATH, {
      method: 'POST', withCsrf: true, body: { id: 'ord-missing', status: '已支付' },
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, errorCodes.NOT_FOUND);

    // 只读角色与退出登录
    const viewer = makeClient(base);
    assert.equal((await viewer.login('viewer', 'viewer123')).status, 200);
    const forbiddenWrite = await viewer.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true, body: { name: '越权商品', price: 1 },
    });
    assert.equal(forbiddenWrite.status, 403);
    assert.equal(forbiddenWrite.body.error.code, errorCodes.FORBIDDEN);
    assert.equal((await viewer.request(constants.LOGOUT_PATH, { method: 'POST', withCsrf: true })).status, 200);
    assert.equal((await viewer.request(constants.SESSION_PATH)).status, 401);

    // 重启后数据仍在
    await stop(running.child);
    running = await start(port, dataFile);
    const afterRestart = await fetch(`${base}${constants.PRODUCTS_LIST_PATH}`);
    assert.equal(afterRestart.status, 401);
    const relogin = makeClient(base);
    await relogin.login('admin', 'admin123');
    const persisted = await relogin.request(`${constants.PRODUCTS_LIST_PATH}?q=${encodeURIComponent('E2E-1')}`);
    assert.equal(persisted.body.data.rows[0]?.name, '端到端商品改');
    assert.equal((await relogin.request(constants.PRODUCTS_REMOVE_PATH, {
      method: 'POST', withCsrf: true, body: { id: productId },
    })).status, 200);
    assert.equal((await relogin.request(constants.ORDERS_REMOVE_PATH, {
      method: 'POST', withCsrf: true, body: { id: orderId },
    })).status, 200);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

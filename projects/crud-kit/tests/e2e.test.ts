/** 端到端冒烟：独立进程启动 server.ts，验证页面、登录、权限、CRUD、工作流与主从事务。 */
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
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as {
  PAGE_TITLE: string; DEFAULT_PASSWORD: string;
};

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
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', CRUDKIT_DATA_FILE: dataFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout?.on('data', (c: Buffer | string) => { logs += String(c); });
  child.stderr?.on('data', (c: Buffer | string) => { logs += String(c); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i += 1) {
    if (child.exitCode !== null) throw new Error(`server.ts 提前退出：${logs}`);
    try { const res = await fetch(`${base}/api/health`); if (res.ok) return { child, base }; } catch { /* 等待就绪 */ }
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

interface ApiData {
  token?: string;
  contracts: unknown[];
  pilot: { count: number };
  total: number;
  phone: string;
  id: string;
  soft: boolean;
  restored: number;
  status: string;
  order: { id: string; amount: number };
  stock: number;
  idempotentReplay: boolean;
  automation: { notifications: unknown[] };
  rows: unknown[];
  amount: string;
}

interface ApiJson {
  ok: boolean;
  data: ApiData;
  error?: { code?: string; message?: string };
}

function client(base: string) {
  let token = '';
  return {
    async req(path: string, method = 'GET', body?: unknown, extraHeaders: Record<string, string> = {}): Promise<{ status: number; json: ApiJson }> {
      const headers: Record<string, string> = { 'x-tenant': 't1', ...extraHeaders };
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const payload = method === 'GET' || method === 'HEAD' || body === undefined ? undefined : JSON.stringify(body);
      const init: RequestInit = { method, headers };
      if (payload !== undefined) init.body = payload;
      const res = await fetch(`${base}${path}`, init);
      const json = await res.json() as ApiJson;
      if (json?.data?.token) token = json.data.token;
      return { status: res.status, json };
    },
    login(username: string, password = constants.DEFAULT_PASSWORD) {
      return this.req('/api/login', 'POST', { username, password });
    },
  };
}

test('独立启动：页面 / 登录 / 14 契约 / 租户与权限 / CRUD / 工作流 / 主从事务', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'crud-kit-e2e-'));
  const dataFile = join(dir, 'crud-kit.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, dataFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const health = await (await fetch(`${base}/api/health`)).json() as { data: { contracts: number } };
    assert.equal(health.data.contracts, 14);
    assert.equal((await fetch(`${base}/api/customers/list`)).status, 401);

    const admin = client(base);
    assert.equal((await admin.login('admin', 'wrong')).status, 401);
    assert.equal((await admin.login('admin')).status, 200);
    assert.equal((await admin.req('/api/contracts')).json.data.contracts.length, 14);
    assert.equal((await admin.req('/api/modules')).json.data.pilot.count, 14);
    assert.equal((await admin.req('/api/customers/list')).json.data.total, 2);
    assert.equal((await admin.req('/api/customers/list', 'GET', {}, { 'x-tenant': 't2' })).json.data.total, 0);

    const created = await admin.req('/api/customers/add', 'POST', { name: 'E2E 客户', phone: '13800008888', level: 'vip' });
    assert.equal(created.status, 200);
    assert.equal(created.json.data.phone, '13800008888');
    assert.equal((await admin.req('/api/customers/remove', 'POST', { id: created.json.data.id })).json.data.soft, true);
    assert.equal((await admin.req('/api/customers/restore', 'POST', { id: created.json.data.id })).json.data.restored, true);

    const submitted = await admin.req('/api/orders/submit', 'POST', { id: 'o-1' });
    assert.equal(submitted.json.data.status, 'submitted');
    const paid = await admin.req('/api/orders/pay', 'POST', { id: 'o-1' });
    assert.equal(paid.json.data.status, 'paid');
    assert.equal((await admin.req('/api/outbox')).json.data.automation.notifications.length, 1);
    const usecase = await admin.req('/api/use-cases/createOrderWithItems', 'POST', { customerId: 'c-1', items: [{ sku: 'CU-BV25', qty: 2, price: 1500 }] }, { 'x-idempotency-key': 'e2e-1' });
    assert.equal(usecase.json.data.order.amount, 3000);
    assert.equal(usecase.json.data.stock, 8);
    assert.equal((await admin.req('/api/use-cases/createOrderWithItems', 'POST', { customerId: 'c-1', items: [{ sku: 'CU-BV25', qty: 2, price: 1500 }] }, { 'x-idempotency-key': 'e2e-1' })).json.data.idempotentReplay, true);
    assert.equal((await admin.req('/api/use-cases/cancelOrderWithStock', 'POST', { id: usecase.json.data.order.id })).json.data.restored, 1);
    assert.equal((await admin.req('/api/reports/orderByStatus')).json.data.rows.length > 0, true);
    assert.equal((await admin.req('/api/approvals', 'POST', { orderId: 'o-1' })).json.data.status, 'pending');

    const viewer = client(base);
    assert.equal((await viewer.login('viewer')).status, 200);
    assert.equal((await viewer.req('/api/customers/add', 'POST', { name: '越权' })).status, 403);
    assert.equal((await viewer.req('/api/orders/info?id=o-1')).json.data.amount, '***');
    assert.equal((await admin.req('/api/logout', 'POST')).status, 200);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

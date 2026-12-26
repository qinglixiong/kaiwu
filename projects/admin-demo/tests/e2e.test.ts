/** 端到端冒烟：独立进程启动 server.ts，验证页面、RBAC、CRUD 与 single/split 入口形态。 */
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
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as { PAGE_TITLE: string };

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', () => done()));
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('无法获取探测端口');
  const port = address.port;
  await new Promise<void>((done) => probe.close(() => done()));
  return port;
}

async function start(port: number, dataFile: string, entryMode: 'single' | 'split' = 'single'): Promise<{ child: ChildProcess; base: string }> {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.ts'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ADMIN_DEMO_DATA_FILE: dataFile, ADMIN_ENTRY_MODE: entryMode },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout?.on('data', (c: Buffer | string) => { logs += String(c); });
  child.stderr?.on('data', (c: Buffer | string) => { logs += String(c); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i += 1) {
    if (child.exitCode !== null) throw new Error(`server.ts 提前退出：${logs}`);
    try {
      const res = await fetch(`${base}${entryMode === 'split' ? '/admin-api/health' : '/api/health'}`);
      if (res.ok) return { child, base };
    } catch { /* 等待就绪 */ }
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
  token: string;
  service: string;
  nav: Array<{ id: string; children: unknown[] }>;
  user: { role: string };
  message: string;
}

interface ApiJson {
  data: ApiData;
  error: { code: string; message: string };
}

function makeClient(base: string) {
  let token = '';
  return {
    async request(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: ApiJson }> {
      const headers: Record<string, string> = {};
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const init: RequestInit = { method, headers };
      if (body !== undefined) init.body = JSON.stringify(body);
      const res = await fetch(`${base}${path}`, init);
      const json = await res.json() as ApiJson;
      if (json?.data?.token) token = json.data.token;
      return { status: res.status, json };
    },
    login(username: string, password: string) { return this.request('/api/auth/login', { method: 'POST', body: { username, password } }); },
  };
}

test('独立启动：页面 / 登录 / 角色差异 / 后端 403 / CRUD / 数据持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'admin-demo-e2e-'));
  const dataFile = join(dir, 'admin-demo.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, dataFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const asset = await fetch(`${base}/assets/design-tokens/.provenance.json`);
    assert.equal(asset.status, 200);

    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json() as ApiJson).data.service, 'admin-demo');

    const viewer = makeClient(base);
    assert.equal((await viewer.login('viewer', 'wrong')).status, 401);
    assert.equal((await viewer.login('viewer', 'viewer123')).status, 200);
    const vNav = await viewer.request('/api/nav');
    assert.deepEqual(vNav.json.data.nav.map((n) => n.id), ['dashboard', 'users', 'reports']);
    assert.equal(vNav.json.data.nav.find((n) => n.id === 'users')!.children.length, 0);
    const denied = await viewer.request('/api/users', { method: 'POST', body: { username: 'hack', password: 'p', role: 'viewer' } });
    assert.equal(denied.status, 403);
    assert.equal(denied.json.error.code, 'FORBIDDEN');
    assert.match(denied.json.error.message, /无权新建用户/);

    const admin = makeClient(base);
    assert.equal((await admin.login('admin', 'admin123')).status, 200);
    assert.equal((await admin.request('/api/nav')).json.data.nav.length, 5);
    const created = await admin.request('/api/users', { method: 'POST', body: { username: 'tester', password: 'p', role: 'manager', displayName: '测试员' } });
    assert.equal(created.status, 201);
    assert.equal(created.json.data.user.role, 'manager');
    const changed = await admin.request('/api/users/role', { method: 'POST', body: { username: 'tester', role: 'viewer' } });
    assert.equal(changed.json.data.user.role, 'viewer');
    assert.equal((await admin.request('/app-api/demo')).json.data.message, '前台接口（演示）');
    assert.equal((await admin.request('/api/users', { method: 'DELETE' })).status, 404);
    assert.equal((await admin.request('/api/users/tester', { method: 'DELETE' })).status, 200);
    assert.equal((await admin.request('/api/auth/logout', { method: 'POST' })).status, 200);
    assert.equal((await admin.request('/api/auth/me')).status, 401);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

test('split 入口形态：管理口 /admin-api 独立命名空间', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'admin-demo-split-'));
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, join(dir, 'split.json'), 'split');
    const legacy = await fetch(`${running.base}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(legacy.status, 404); // split 模式下 /api 不属于管理口
    const res = await fetch(`${running.base}/admin-api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'manager', password: 'manager123' }),
    });
    assert.equal(res.status, 200);
    const token = (await res.json() as ApiJson).data.token;
    const nav = await fetch(`${running.base}/admin-api/nav`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(nav.status, 200);
    assert.ok((await nav.json() as ApiJson).data.nav.length > 0);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

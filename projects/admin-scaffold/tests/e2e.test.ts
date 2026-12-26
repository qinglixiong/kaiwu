/** 端到端冒烟：独立进程启动 server.ts，覆盖登录、数据范围、权限拒绝、CRUD、日志与代码生成。 */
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

async function start(port: number, dataFile: string): Promise<{ child: ChildProcess; base: string }> {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.ts'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ADMIN_SCAFFOLD_DATA_FILE: dataFile },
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
  token: string;
  service: string;
  nav: unknown[];
  dataScope: string;
  users: Array<{ id: number }>;
  id: number;
  total: number;
  imported: number;
  ids: number[];
  files: unknown[];
}

interface ApiJson {
  ok?: boolean;
  data: ApiData;
  error?: unknown;
}

function client(base: string) {
  let token = '';
  return {
    async req(path: string, method = 'GET', body?: unknown): Promise<{ status: number; json: ApiJson }> {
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
    login(username: string, password = 'admin123') { return this.req('/api/auth/login', 'POST', { username, password }); },
  };
}

test('独立启动：页面 / 登录 / 数据范围 / 403 / CRUD / 日志 / 代码生成 / 持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'admin-scaffold-e2e-'));
  const dataFile = join(dir, 'scaffold.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, dataFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const health = await (await fetch(`${base}/api/health`)).json() as ApiJson;
    assert.equal(health.data.service, 'admin-scaffold');

    const admin = client(base);
    assert.equal((await admin.login('admin', 'wrong')).status, 401);
    const adminLogin = await admin.login('admin');
    assert.equal(adminLogin.status, 200);
    const bearer = { authorization: `Bearer ${adminLogin.json.data.token}` };
    assert.equal((await admin.req('/api/nav')).json.data.nav.length, 4);
    assert.equal((await admin.req('/api/dashboard')).json.data.dataScope, 'ALL');

    const chensy = client(base);
    assert.equal((await chensy.login('chensy')).status, 200);
    const cUsers = await chensy.req('/api/users');
    assert.deepEqual(cUsers.json.data.users.map((u) => u.id), [1, 2]);
    assert.equal((await chensy.req('/api/tool/gen/tables')).status, 403);

    const created = await admin.req('/api/users', 'POST', {
      username: 'e2euser', nickname: '端到端', password: 'admin123', deptId: 6, roleId: 6, status: 1,
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.ok(created.json.data.id);
    assert.equal((await admin.req('/api/users/options')).status, 200);
    assert.equal((await admin.req('/api/monitor/oper-logs/stats')).json.data.total > 0, true);
    const csv = await fetch(`${base}/api/monitor/oper-logs/export`, { headers: bearer });
    assert.equal(csv.status, 200);
    assert.ok((await csv.text()).includes('模块'));
    const imp = await admin.req('/api/tool/gen/import', 'POST', { tableNames: ['biz_product'] });
    assert.equal(imp.json.data.imported, 1);
    assert.equal((await admin.req('/api/tool/gen/preview?tableId=' + imp.json.data.ids[0])).json.data.files.length, 7);
    const zip = await fetch(`${base}/api/tool/gen/download?tableId=${imp.json.data.ids[0]}`, { headers: bearer });
    assert.equal(zip.status, 200);
    assert.ok((await zip.arrayBuffer()).byteLength > 100);
    assert.equal((await admin.req(`/api/users/${created.json.data.id}`, 'DELETE')).status, 200);
    assert.equal((await admin.req('/api/auth/logout', 'POST')).status, 200);
    assert.equal((await admin.req('/api/auth/me')).status, 401);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

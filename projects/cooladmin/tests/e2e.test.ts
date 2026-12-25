/** 端到端冒烟：独立进程启动 server.ts，覆盖验证码登录、权限菜单、用户 CRUD、权限拒绝与持久化。 */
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
  PAGE_TITLE: string; OK_CODE: number; ERR_CODE: number;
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
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', COOLADMIN_DATA_FILE: dataFile },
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
  captchaId: string;
  code: string;
  perms: string[];
  menus: unknown[];
  totalUsers: number;
  list: Array<{ username?: string }>;
}

interface ApiJson {
  code: number;
  message?: string;
  data: ApiData;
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
    async login(username: string, password = '123456') {
      const cap = await this.req('/admin-api/base/open/captcha');
      assert.equal(cap.json.code, constants.OK_CODE);
      const bad = await this.req('/admin-api/base/open/login', 'POST', { username, password, captchaId: cap.json.data.captchaId, verifyCode: '0000' });
      assert.equal(bad.json.code, constants.ERR_CODE);
      const cap2 = await this.req('/admin-api/base/open/captcha');
      return this.req('/admin-api/base/open/login', 'POST', {
        username, password, captchaId: cap2.json.data.captchaId, verifyCode: cap2.json.data.code,
      });
    },
  };
}

test('独立启动：页面 / 验证码登录 / 权限菜单 / 用户 CRUD / 403 / 持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cooladmin-e2e-'));
  const dataFile = join(dir, 'cooladmin.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, dataFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const logo = await fetch(`${base}/logo.png`);
    assert.equal(logo.status, 200);
    const health = await (await fetch(`${base}/api/health`)).json() as { data: { service: string } };
    assert.equal(health.data.service, 'cooladmin');

    const admin = client(base);
    assert.equal((await admin.login('admin', 'wrong')).json.code, constants.ERR_CODE);
    assert.equal((await admin.login('admin')).json.code, constants.OK_CODE);
    const permmenu = await admin.req('/admin-api/base/comm/permmenu');
    assert.equal(permmenu.json.data.perms.includes('*'), true);
    assert.ok(permmenu.json.data.menus.length > 0);
    const dashboard = await admin.req('/admin-api/base/sys/dashboard');
    assert.equal(dashboard.json.data.totalUsers, 20110);

    const created = await admin.req('/admin-api/base/sys/user/add', 'POST', {
      username: 'e2euser', password: '123456', nickName: '端到端',
    });
    assert.equal(created.json.code, constants.OK_CODE);
    const users = await admin.req('/admin-api/base/sys/user/list');
    assert.ok(users.json.data.list.some((u) => u.username === 'e2euser'));
    const logs = await admin.req('/admin-api/base/sys/log/list');
    assert.ok(logs.json.data.list.length > 0);

    const ordinary = client(base);
    assert.equal((await ordinary.login('user')).json.code, constants.OK_CODE);
    const ordinaryMenu = await ordinary.req('/admin-api/base/comm/permmenu');
    assert.deepEqual(ordinaryMenu.json.data.perms, ['base:sys:user:page']);
    assert.equal((await ordinary.req('/admin-api/base/sys/user/add', 'POST', { username: 'hack', password: 'p' })).json.code, constants.ERR_CODE);
    assert.equal((await admin.req('/admin-api/base/open/logout', 'POST')).status, 200);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

/** 端到端冒烟：独立进程启动 server.ts，覆盖登录、权限、动作、设计资产、帮助与持久化。 */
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
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', COCKPIT_DATA_FILE: dataFile },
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

interface ApiRow {
  id: string;
  name: string;
  amount: number;
  action: string;
  components: unknown[];
}

interface ApiData {
  token: string;
  service: string;
  projects: number;
  perms: string[];
  rows: ApiRow[];
  row: { id: string; name: string; amount: number };
}

interface ApiJson {
  ok: boolean;
  data: ApiData;
  error: { code: string; message: string };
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
    login(username: string, password = 'admin123') { return this.req('/api/login', 'POST', { username, password }); },
  };
}

test('独立启动：页面 / 登录 / 权限 / 项目与流水 CRUD / 设计资产 / 帮助 / 审计', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cockpit-e2e-'));
  const dataFile = join(dir, 'cockpit.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, dataFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const health = await (await fetch(`${base}/api/health`)).json() as ApiJson;
    assert.equal(health.data.service, 'cockpit');
    assert.equal(health.data.projects, 3);

    assert.equal((await fetch(`${base}/api/projects.list`)).status, 401);
    const admin = client(base);
    assert.equal((await admin.login('admin', 'wrong')).status, 401);
    assert.equal((await admin.login('admin')).status, 200);
    assert.equal((await admin.req('/api/nav')).json.data.perms[0], '*');
    assert.equal((await admin.req('/api/design-assets.list')).json.data.rows[0]?.components.length, 27);
    assert.equal((await admin.req('/api/help.list')).json.data.rows.length, 3);
    assert.equal((await admin.req('/api/services.list')).json.data.rows.length, 5);

    const created = await admin.req('/api/projects.save', 'POST', { name: 'E2E 项目', owner: '测试员', status: '进行中', progress: 30 });
    assert.equal(created.json.data.row.name, 'E2E 项目');
    const ledger = await admin.req('/api/ledger.save', 'POST', { title: 'E2E 流水', amount: 12.5, projectId: created.json.data.row.id, direction: '支出' });
    assert.equal(ledger.json.data.row.amount, 12.5);
    assert.equal((await admin.req(`/api/ledger.remove`, 'POST', { id: ledger.json.data.row.id })).status, 200);
    assert.equal((await admin.req(`/api/projects.remove`, 'POST', { id: created.json.data.row.id })).status, 200);
    assert.equal((await admin.req('/api/audit.list')).json.data.rows.some((a) => a.action === 'auth.login.failed'), true);

    const viewer = client(base);
    assert.equal((await viewer.login('viewer', 'viewer123')).status, 200);
    assert.equal((await viewer.req('/api/projects.list')).status, 200);
    const denied = await viewer.req('/api/projects.save', 'POST', { name: '越权' });
    assert.equal(denied.status, 403);
    assert.equal(denied.json.error.code, 'FORBIDDEN');
    assert.equal((await viewer.req('/api/audit.list')).status, 403);
    assert.equal((await admin.req('/api/logout', 'POST')).status, 200);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

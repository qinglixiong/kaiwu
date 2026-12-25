/** 端到端冒烟：独立进程启动 server.mjs，覆盖登录、权限、动作、设计资产、帮助与持久化。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8'));

async function freePort() {
  const probe = createServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const port = probe.address().port;
  await new Promise((done) => probe.close(done));
  return port;
}

async function start(port, dataFile) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', COCKPIT_DATA_FILE: dataFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (c) => { logs += c; });
  child.stderr.on('data', (c) => { logs += c; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 200; i += 1) {
    if (child.exitCode !== null) throw new Error(`server.mjs 提前退出：${logs}`);
    try { const res = await fetch(`${base}/api/health`); if (res.ok) return { child, base }; } catch { /* 等待就绪 */ }
    await new Promise((done) => setTimeout(done, 50));
  }
  await stop(child);
  throw new Error(`server.mjs 启动超时：${logs}`);
}

async function stop(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([new Promise((done) => child.once('exit', done)), new Promise((done) => setTimeout(done, 1500))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

function client(base) {
  let token = '';
  return {
    async req(path, method = 'GET', body) {
      const headers = {};
      if (token) headers.authorization = `Bearer ${token}`;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const json = await res.json();
      if (json?.data?.token) token = json.data.token;
      return { status: res.status, json };
    },
    login(username, password = 'admin123') { return this.req('/api/login', 'POST', { username, password }); },
  };
}

test('独立启动：页面 / 登录 / 权限 / 项目与流水 CRUD / 设计资产 / 帮助 / 审计', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cockpit-e2e-'));
  const dataFile = join(dir, 'cockpit.json');
  const port = await freePort();
  let running;
  try {
    running = await start(port, dataFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.data.service, 'cockpit');
    assert.equal(health.data.projects, 3);

    assert.equal((await fetch(`${base}/api/projects.list`)).status, 401);
    const admin = client(base);
    assert.equal((await admin.login('admin', 'wrong')).status, 401);
    assert.equal((await admin.login('admin')).status, 200);
    assert.equal((await admin.req('/api/nav')).json.data.perms[0], '*');
    assert.equal((await admin.req('/api/design-assets.list')).json.data.rows[0].components.length, 27);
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

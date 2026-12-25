/**
 * 端到端冒烟：真实启动 server.ts，验证静态页面、API 增删改查、重启持久化与进程清理。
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

async function start(port: number, dataFile: string): Promise<{ child: ChildProcess; base: string; logs: () => string }> {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.ts'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', STANDALONE_DATA_FILE: dataFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout?.on('data', (chunk: Buffer | string) => { logs += String(chunk); });
  child.stderr?.on('data', (chunk: Buffer | string) => { logs += String(chunk); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) throw new Error(`server.ts 提前退出：${logs}`);
    try {
      const res = await fetch(`${base}${constants.HEALTH_PATH}`);
      if (res.ok) return { child, base, logs: () => logs };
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

test('独立启动与端到端冒烟：页面 / API / 持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'standalone-e2e-'));
  const dataFile = join(dir, 'todos.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string; logs: () => string } | undefined;
  try {
    running = await start(port, dataFile);
    const { base } = running;

    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes('开物 · 独立待办样板'));
    assert.ok(html.includes('./dist/app.mjs'));

    const bundle = await fetch(`${base}/frontend/dist/app.mjs`);
    assert.equal(bundle.status, 200);
    assert.ok((await bundle.text()).includes('fetch('));
    const distContract = await fetch(`${base}/frontend/dist/contracts/constants.json`);
    assert.equal(distContract.status, 200);
    assert.equal((await distContract.json()).TODOS_PATH, constants.TODOS_PATH);

    const health = await fetch(`${base}${constants.HEALTH_PATH}`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');

    const empty = await fetch(`${base}${constants.TODOS_PATH}`);
    assert.deepEqual(await empty.json(), { todos: [] });

    const badJson = await fetch(`${base}${constants.TODOS_PATH}`, { method: 'POST', body: '{bad' });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.code, errorCodes.BAD_JSON);

    const invalid = await fetch(`${base}${constants.TODOS_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '' }),
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, errorCodes.VALIDATION_ERROR);

    const created = await fetch(`${base}${constants.TODOS_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '端到端待办' }),
    });
    assert.equal(created.status, 201);
    const { todo } = await created.json();
    assert.equal(todo.title, '端到端待办');

    const patched = await fetch(`${base}${constants.TODOS_PATH}/${todo.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '已修改待办', completed: true }),
    });
    assert.equal(patched.status, 200);
    assert.equal((await patched.json()).todo.completed, true);

    const listed = await fetch(`${base}${constants.TODOS_PATH}`);
    assert.equal((await listed.json()).todos[0].title, '已修改待办');

    const notFound = await fetch(`${base}/api/unknown`);
    assert.equal(notFound.status, 404);
    assert.equal((await notFound.json()).error.code, errorCodes.NOT_FOUND);
    const methodNotAllowed = await fetch(`${base}${constants.TODOS_PATH}`, { method: 'PUT' });
    assert.equal(methodNotAllowed.status, 405);
    assert.equal((await methodNotAllowed.json()).error.code, errorCodes.METHOD_NOT_ALLOWED);
    const traversal = await fetch(`${base}/${['..', '..', 'etc', 'passwd'].join('/')}`);
    assert.ok(traversal.status === 403 || traversal.status === 404);

    // 重启后数据仍在，验证本地 JSON 持久化
    await stop(running.child);
    running = await start(port, dataFile);
    const afterRestart = await fetch(`${base}${constants.TODOS_PATH}`);
    const persisted = (await afterRestart.json()).todos;
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].title, '已修改待办');

    const deleted = await fetch(`${base}${constants.TODOS_PATH}/${todo.id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 204);
    assert.deepEqual(await (await fetch(`${base}${constants.TODOS_PATH}`)).json(), { todos: [] });
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

/** 端到端冒烟：独立进程启动 server.mjs，验证静态页面、切片 API、文档正文与笔记持久化。 */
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

async function start(port, notesFile) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', CONSOLE_NOTES_FILE: notesFile },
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

test('独立启动：页面 / 切片 / 目录树元数据 / 文档正文 / 笔记持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'console-e2e-'));
  const notesFile = join(dir, 'notes.json');
  const port = await freePort();
  let running;
  try {
    running = await start(port, notesFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const asset = await fetch(`${base}/assets/design-tokens/.provenance.json`);
    assert.equal(asset.status, 200);

    const health = await (await fetch(`${base}/api/health`)).json();
    assert.deepEqual(health.data.slices, 6);
    assert.equal(health.data.directoryMetadataOnly, true);
    const tree = await (await fetch(`${base}/api/tree`)).json();
    assert.equal(tree.data.metadataOnly, true);
    assert.deepEqual(tree.data.slices.map((s) => s.id), constants.SLICES);
    const nodes = tree.data.directory.flatMap((n) => [n, ...(n.children ?? [])]);
    assert.ok(nodes.length > 0);
    for (const node of nodes) assert.equal('body' in node, false);

    const docs = await (await fetch(`${base}/api/docs`)).json();
    assert.ok(docs.data.docs.length >= 6);
    const first = await (await fetch(`${base}/api/docs/${encodeURIComponent(docs.data.docs[0].id)}`)).json();
    assert.ok(first.data.body.length > 0);
    assert.equal((await fetch(`${base}/api/docs/not-exists`)).status, 404);

    const saved = await fetch(`${base}/api/notes`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: docs.data.docs[0].id, text: '端到端笔记' }),
    });
    assert.equal(saved.status, 200);
    const notes = await (await fetch(`${base}/api/notes`)).json();
    assert.equal(notes.data.notes[docs.data.docs[0].id], '端到端笔记');
    assert.equal((await fetch(`${base}/api/notes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 422);
    assert.equal((await fetch(`${base}/not-a-page`)).status, 404);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

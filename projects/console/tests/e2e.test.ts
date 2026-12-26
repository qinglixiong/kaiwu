/** 端到端冒烟：独立进程启动 server.ts，验证静态页面、切片 API、文档正文与笔记持久化。 */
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
import type { DirectoryNode, Notes, SliceMeta } from '../contracts/types.d.ts';
import type { DocSummary } from '../frontend/view-model.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as {
  PAGE_TITLE: string;
  SLICES: string[];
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

async function start(port: number, notesFile: string): Promise<{ child: ChildProcess; base: string }> {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.ts'], {
    cwd: root,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', CONSOLE_NOTES_FILE: notesFile },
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

interface HealthJson {
  data: { slices: number; directoryMetadataOnly: boolean };
}

interface TreeJson {
  data: { metadataOnly: boolean; slices: SliceMeta[]; directory: DirectoryNode[] };
}

interface DocsJson {
  data: { docs: DocSummary[] };
}

interface DocJson {
  data: { body: string };
}

interface NotesJson {
  data: { notes: Notes };
}

test('独立启动：页面 / 切片 / 目录树元数据 / 文档正文 / 笔记持久化', { timeout: 30000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'console-e2e-'));
  const notesFile = join(dir, 'notes.json');
  const port = await freePort();
  let running: { child: ChildProcess; base: string } | undefined;
  try {
    running = await start(port, notesFile);
    const { base } = running;
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(constants.PAGE_TITLE));
    const asset = await fetch(`${base}/assets/design-tokens/.provenance.json`);
    assert.equal(asset.status, 200);

    const health = await (await fetch(`${base}/api/health`)).json() as HealthJson;
    assert.deepEqual(health.data.slices, 6);
    assert.equal(health.data.directoryMetadataOnly, true);
    const tree = await (await fetch(`${base}/api/tree`)).json() as TreeJson;
    assert.equal(tree.data.metadataOnly, true);
    assert.deepEqual(tree.data.slices.map((s) => s.id), constants.SLICES);
    const nodes = tree.data.directory.flatMap((n) => [n, ...(n.children ?? [])]);
    assert.ok(nodes.length > 0);
    for (const node of nodes) assert.equal('body' in node, false);

    const docs = await (await fetch(`${base}/api/docs`)).json() as DocsJson;
    assert.ok(docs.data.docs.length >= 6);
    const firstDoc = docs.data.docs[0];
    assert.ok(firstDoc);
    const first = await (await fetch(`${base}/api/docs/${encodeURIComponent(firstDoc.id)}`)).json() as DocJson;
    assert.ok(first.data.body.length > 0);
    assert.equal((await fetch(`${base}/api/docs/not-exists`)).status, 404);

    const saved = await fetch(`${base}/api/notes`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: firstDoc.id, text: '端到端笔记' }),
    });
    assert.equal(saved.status, 200);
    const notes = await (await fetch(`${base}/api/notes`)).json() as NotesJson;
    assert.equal(notes.data.notes[firstDoc.id], '端到端笔记');
    assert.equal((await fetch(`${base}/api/notes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 422);
    assert.equal((await fetch(`${base}/not-a-page`)).status, 404);
  } finally {
    await stop(running?.child);
    await rm(dir, { recursive: true, force: true });
  }
});

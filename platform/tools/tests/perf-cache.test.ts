import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../../app/hosts/node-http/server.ts';
import { memoized, memoizedAsync, trackReadDir, trackReadText } from '../../app/fs-track.ts';
import { loadAppContext } from '../../app/context.ts';
import { createStudioDraft, draftPath, writeStudioDraft } from '../../studio/core.ts';
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace } from '../../../tooling/workspace/manager/workspace.ts';

test('依赖签名缓存：未变化复用结果，文件改写或目录增删后重算', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-track-')));
  try {
    const file = path.join(root, 'data.json');
    fs.writeFileSync(file, '{"v":1}');
    let calls = 0;
    const readFile = (): string => memoized('test:file', () => { calls += 1; return trackReadText(file); });
    assert.equal(readFile(), '{"v":1}');
    assert.equal(readFile(), '{"v":1}');
    assert.equal(calls, 1, '未改文件应复用记忆结果');
    fs.writeFileSync(file, '{"v":2}');
    assert.equal(readFile(), '{"v":2}');
    assert.equal(calls, 2, '文件内容变化后必须重算（等长改写同样失效）');

    const dir = path.join(root, 'dir');
    fs.mkdirSync(dir);
    const listDir = (): string => memoized('test:dir', () => { calls += 1; return trackReadDir(dir).map((entry) => entry.name).join(','); });
    assert.equal(listDir(), '');
    const before = calls;
    fs.writeFileSync(path.join(dir, 'a.txt'), '');
    assert.equal(listDir(), 'a.txt');
    assert.equal(calls, before + 1, '目录新增文件后必须重算');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('应用服务：样式表走 ETag 条件请求，文档与接口仍不缓存', async () => {
  const handle = createAppServer({ port: 0 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const address = handle.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const base = `http://127.0.0.1:${port}`;
  try {
    const css = await fetch(base + '/assets/button.css');
    assert.equal(css.status, 200);
    assert.equal(css.headers.get('cache-control'), 'no-cache');
    const etag = css.headers.get('etag');
    assert.ok(etag, '样式表必须带 ETag');
    assert.ok((await css.text()).length > 0);
    const revalidated = await fetch(base + '/assets/button.css', { headers: { 'if-none-match': etag } });
    assert.equal(revalidated.status, 304);
    assert.equal((await revalidated.text()).length, 0, '条件命中只回 304，不重发正文');
    const missing = await fetch(base + '/assets/not-exist.css');
    assert.equal(missing.status, 404);

    const home = await fetch(base + '/');
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('cache-control'), 'no-store');
    const page = await fetch(base + '/api/page?route=workbench.home');
    assert.equal(page.headers.get('cache-control'), 'no-store');
  } finally {
    await new Promise<void>((resolve) => handle.server.close(() => resolve()));
  }
});

test('异步记忆：工作区视图复用结果，草稿与项目变化立即失效', async () => {
  installPlatformPorts();
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-track-async-')));
  try {
    const wsRoot = path.join(dir, 'ws');
    await initializeWorkspace({ dir: wsRoot, name: '异步记忆实测', cwd: dir });
    const options = { workspace: wsRoot, cwd: dir };
    const first = await loadAppContext(options);
    assert.equal(first.workspace?.members.length, 0);
    const again = await loadAppContext(options);
    assert.equal(again.workspace?.members.length, 0);

    const draft = createStudioDraft('我想做一个事件报名页', { name: 'perf-draft' });
    writeStudioDraft(draftPath(wsRoot, draft.name), draft);
    const withDraft = await loadAppContext(options);
    assert.equal(withDraft.pendingStudioDrafts.length, 1, '新增草稿后工作区视图必须重算');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const file = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-track-async2-'))), 'value.txt');
  try {
    fs.writeFileSync(file, 'v1');
    let calls = 0;
    const read = (): Promise<string> => memoizedAsync('test:async-file', async () => {
      calls += 1;
      return trackReadText(file);
    });
    assert.equal(await read(), 'v1');
    assert.equal(await read(), 'v1');
    assert.equal(calls, 1, '异步计算未失效时应复用');
    fs.writeFileSync(file, 'v2');
    assert.equal(await read(), 'v2');
    assert.equal(calls, 2, '依赖文件变化后异步计算必须重算');

    fs.writeFileSync(file, 'race-v1');
    let raceCalls = 0;
    const race = (): Promise<string> => memoizedAsync('test:async-race', async () => {
      raceCalls += 1;
      const value = trackReadText(file);
      if (raceCalls === 1) fs.writeFileSync(file, 'race-v2-long');
      return value;
    });
    assert.equal(await race(), 'race-v1');
    assert.equal(await race(), 'race-v2-long', '计算期间文件变化时不得把旧结果按新签名写入缓存');
    assert.equal(raceCalls, 2, '竞态结果未缓存，下一次必须重算');
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
});

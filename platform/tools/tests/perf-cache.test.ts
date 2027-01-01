import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../../app/hosts/node-http/server.ts';
import { memoized, memoizedAsync, trackReadDir, trackReadText } from '../../app/fs-track.ts';
import { loadAppContext } from '../../app/context.ts';
import { createStudioDraft, draftPath, writeStudioDraft } from '../../studio-core/core.ts';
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

    // 粗时钟竞争回归：连续 20 次同长度改写即便撞上同一文件系统时间戳节拍，也必须逐次读到新内容且重复读命中缓存
    let rapidCalls = 0;
    const rapidKey = 'test:rapid-same-size';
    for (let i = 0; i < 20; i += 1) {
      const body = `w${String(i).padStart(2, '0')}`;
      fs.writeFileSync(file, body);
      const readRapid = (): string => memoized(rapidKey, () => { rapidCalls += 1; return trackReadText(file); });
      assert.equal(readRapid(), body);
      assert.equal(readRapid(), body);
      assert.equal(rapidCalls, i + 1, `第 ${i} 次改写必须重算，未再改写时必须命中缓存`);
    }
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
    await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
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

test('嵌套记忆：外层异步包裹内层同步时，内层独立持有依赖并在父层命中时正常传递', async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-track-nested-')));
  try {
    const file = path.join(root, 'inner.json');
    fs.writeFileSync(file, 'A');
    let innerCalls = 0;
    const inner = (): string => memoized('test:nested-inner-' + root, () => { innerCalls += 1; return trackReadText(file); });
    let outerCalls = 0;
    const outer = (): Promise<string> => memoizedAsync('test:nested-outer-' + root, async () => {
      outerCalls += 1;
      return 'outer:' + inner() + trackReadText(file);
    });

    assert.equal(await outer(), 'outer:AA');
    assert.equal(await outer(), 'outer:AA');
    assert.equal(outerCalls, 1, '外层未变时应复用');
    assert.equal(inner(), 'A');
    assert.equal(innerCalls, 1, '内层命中不能被外层吞掉依赖而永久假命中，也不应多算');

    fs.writeFileSync(file, 'B-longer');
    assert.equal(inner(), 'B-longer', '经外层嵌套调用过的内层，单独调用时文件修改也必须立刻失效');
    assert.equal(innerCalls, 2);
    assert.equal(await outer(), 'outer:B-longerB-longer', '内层依赖变化必须使外层同时失效');

    // 内层 HIT 路径也要把依赖交给外层：外层 Miss 时若内层已热，外层仍须感知后续文件修改
    assert.equal(await outer(), 'outer:B-longerB-longer');
    fs.writeFileSync(file, 'C');
    assert.equal(await outer(), 'outer:CC', '外层重算命中热内层时仍须拿到内层依赖');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Single-flight：并发 20 个同键异步请求底层只算 1 次，改文件后立刻失效且不串父层依赖', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-sf-'))),
    file = path.join(dir, 'state.txt');
  fs.writeFileSync(file, 's1');
  try {
    let calls = 0;
    const compute = async (): Promise<string> => {
      calls += 1;
      const text = trackReadText(file);
      await new Promise((resolve) => setTimeout(resolve, 10));
      return text;
    };
    const key = 'test:single-flight:' + file;
    const results = await Promise.all(Array.from({ length: 20 }, () => memoizedAsync(key, compute)));
    assert.deepEqual(results, Array.from({ length: 20 }, () => 's1'));
    assert.equal(calls, 1, '20 个并发同键请求只应执行一次底层 compute');

    fs.writeFileSync(file, 's2');
    assert.equal(await memoizedAsync(key, compute), 's2');
    assert.equal(calls, 2, '改文件后 Single-flight 不得复用旧结果');

    // 父层异步记忆包含并发子任务时，子层依赖须如实传给父层
    const parentKey = 'test:single-flight-parent:' + file;
    const outer = (): Promise<string> => memoizedAsync(parentKey, async () => {
      const [a] = await Promise.all([memoizedAsync(key, compute)]);
      return a;
    });
    assert.equal(await outer(), 's2');
    fs.writeFileSync(file, 's3');
    assert.equal(await outer(), 's3');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

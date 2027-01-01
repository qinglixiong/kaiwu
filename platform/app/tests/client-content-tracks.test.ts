import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../context.ts';
import { contentTracksModel } from '../content-tracks.ts';
import { renderShellDocument } from '../render.ts';
import { REACT_SHELL_BINDINGS } from '../renderers/react/shell-bindings.ts';

function payloadOf(html: string): { model: { contentTracks?: { layoutId?: string; cells?: unknown[]; detail?: unknown } } } {
  const marker = 'window.__KAIWU_APP__ = ';
  const start = html.indexOf(marker);
  assert.ok(start >= 0, '外壳文档应带客户端载荷');
  const from = start + marker.length;
  // 载荷里含脚本与字符串，按大括号配平截取真正的 JSON 段。
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = from; index < html.length; index += 1) {
    const char = html[index] as string;
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return JSON.parse(html.slice(from, index + 1)) as never;
    }
  }
  throw new Error('客户端载荷不是合法 JSON');
}

test('客户端载荷只带结构：分区与格留在载荷里，detail 元素由客户端按数据自求', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ct-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const html = await renderShellDocument(ctx, { routeId: 'assets.catalog', params: { component: 'table' } });
    const tracks = payloadOf(html).model.contentTracks;
    assert.equal(tracks?.layoutId, 'split-detail', '载荷带的是分区身份，客户端据此重算');
    assert.equal(tracks?.cells?.length, 2, '格（每格放什么）属于结构，随载荷下发');
    assert.ok(!('detail' in (tracks ?? {})), 'detail 是框架元素，序列化后只剩壳子，不许进载荷');
    assert.ok(!html.slice(html.indexOf('window.__KAIWU_APP__')).includes('"aw-detail--component-inspector"'), '载荷里不该再塞一份从区内容');

    const binding = REACT_SHELL_BINDINGS['console'];
    const model = contentTracksModel(binding!, 'split-detail', {
      insertions: [{ point: 'primary-content', kind: 'content' }, { point: 'contextual-detail', kind: 'detail' }],
      contents: { 'contextual-detail': { type: 'section' } },
    });
    const shape = (cells: readonly unknown[] | undefined) => (cells as readonly { region: string; content: string }[] | undefined)?.map((cell) => `${cell.region}:${cell.content}`);
    assert.deepEqual(shape(model?.cells), shape(tracks?.cells), '客户端算出的格与服务端首屏逐格一致');
    assert.ok(model?.cells.find((cell) => cell.region === 'detail')?.node !== undefined, '客户端那一格带自己插入点的内容');
    assert.equal(contentTracksModel(binding!, 'single'), undefined, '单栏不凭空加网格');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

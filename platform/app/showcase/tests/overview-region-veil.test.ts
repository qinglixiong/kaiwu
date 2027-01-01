import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../context.ts';
import { renderShellDocument } from '../../render.ts';

/**
 * 分区标注是「按需显形」的检查层，不是常驻的调试图层：
 * 不指到分区时画布上应该只有真实外壳，指到或选中才出现描边与编号。
 * 这条契约只有样式能表达，所以直接查文档里的样式规则，防止被改回常显。
 */
test('分区标注默认淡出：编号默认不可见，悬停与选中才显形', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-veil-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const html = await renderShellDocument(ctx, { routeId: 'assets.catalog', params: {} });
    const tagRule = html.slice(html.indexOf('.aw-ov-region-tag{'), html.indexOf('.aw-ov-region-tag b{'));
    assert.ok(tagRule.includes('opacity:0'), '编号默认不可见，画布上先看到外壳本身');
    assert.ok(/\.aw-ov-region-hot:hover \.aw-ov-region-tag/.test(html), '指到分区时编号显形');
    assert.ok(/\.aw-ov-region-hot\[aria-pressed="true"\] \.aw-ov-region-tag/.test(html), '选中分区时编号常显');
    const hotBase = html.slice(html.indexOf('.aw-ov-region-hot{'), html.indexOf('.aw-ov-region-hot:hover{'));
    assert.ok(hotBase.includes('background:transparent'), '默认不铺底色，避免盖住真实外壳的表面');
    assert.ok(hotBase.includes('color-mix(in srgb,var(--ov-tone) 18%,transparent)'), '默认只留一条极淡的界线');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
